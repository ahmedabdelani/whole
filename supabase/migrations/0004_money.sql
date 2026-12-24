-- 0004_money.sql — subscriptions, payments, and every money rule
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('plus','pro')),
  status text not null default 'active' check (status in ('active','cancelled','expired')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index subscriptions_one_active on public.subscriptions (user_id) where status = 'active';
create index subscriptions_expiry_idx on public.subscriptions (expires_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('plus','pro')),
  amount int not null,
  method text not null default 'instapay',
  status text not null default 'approved' check (status in ('approved','cancelled','refunded')),
  request_id uuid unique,
  requested_at timestamptz,
  approved_at timestamptz default now(),
  approved_by uuid,
  cancelled_at timestamptz,
  cancel_reason text,
  note text
);
create index payments_user_idx   on public.payments (user_id, approved_at desc);
create index payments_status_idx on public.payments (status, approved_at desc);

create trigger subscriptions_touch before update on public.subscriptions
for each row execute function public.touch_updated_at();

-- ── access and state ──────────────────────────────────────────────────────
create or replace function public.has_paid_access(p_user uuid default null)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with u as (select coalesce(p_user, auth.uid()) as id),
       g as (select grace_days from public.app_settings where id = 1)
  select coalesce((
    select s.expires_at + make_interval(days => (select grace_days from g)) > now()
    from public.subscriptions s
    where s.user_id = (select id from u) and s.status = 'active'
    order by s.expires_at desc limit 1
  ), false);
$$;

-- Now that paid access can be answered, guard the lesson text itself.
create policy lessons_read on public.lessons for select to authenticated
  using (
    public.is_coach()
    or (
      status = 'published'
      and (
        sort <= (select free_lessons from public.app_settings where id = 1)
        or public.has_paid_access()
      )
    )
  );

-- Metadata-only catalog RPC so free clients can list locked lesson titles/weeks
-- without ever being able to read locked lesson body_ar / body_en / video_path.
create or replace function public.list_lesson_catalog()
returns table (
  id text, dimension_id text, week int, sort int, type text, minutes int,
  title_ar text, title_en text, summary_ar text, summary_en text,
  image_path text, status text, rights text, is_open boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.dimension_id, l.week, l.sort, l.type, l.minutes,
         l.title_ar, l.title_en, l.summary_ar, l.summary_en,
         l.image_path, l.status, l.rights,
         (public.is_coach() or public.has_paid_access()
          or l.sort <= (select free_lessons from public.app_settings where id = 1)) as is_open
  from public.lessons l
  where l.status = 'published' or public.is_coach()
  order by l.sort asc;
$$;

create or replace function public.subscription_state(p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := coalesce(p_user, auth.uid());
  s public.subscriptions;
  g int;
  phase text;
  days_left int := 0;
  grace_left int := 0;
begin
  select grace_days into g from public.app_settings where id = 1;
  select * into s from public.subscriptions
   where user_id = u order by (status = 'active') desc, expires_at desc limit 1;

  if s.id is null then
    return jsonb_build_object('plan', null, 'status', 'none', 'phase', 'none',
                              'starts_at', null, 'expires_at', null,
                              'days_left', 0, 'grace_left', 0, 'blocked',
                              (select blocked from public.profiles where id = u));
  end if;

  if s.status = 'cancelled' then
    phase := 'cancelled';
  elsif now() < s.expires_at then
    phase := case when s.expires_at - now() <= interval '1 day' then 'last_day' else 'active' end;
    days_left := ceil(extract(epoch from (s.expires_at - now())) / 86400)::int;
  elsif now() < s.expires_at + make_interval(days => g) then
    phase := 'grace';
    grace_left := ceil(extract(epoch from (s.expires_at + make_interval(days => g) - now())) / 86400)::int;
  else
    phase := 'expired';
  end if;

  return jsonb_build_object(
    'plan', s.plan, 'status', s.status, 'phase', phase,
    'starts_at', s.starts_at, 'expires_at', s.expires_at,
    'days_left', greatest(days_left, 0), 'grace_left', greatest(grace_left, 0),
    'cancelled_at', s.cancelled_at,
    'blocked', (select blocked from public.profiles where id = u));
end $$;

-- ── the client asks for a plan ────────────────────────────────────────────
create or replace function public.request_plan(p_plan text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_plan not in ('plus','pro') then raise exception 'unknown plan'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and blocked) then
    raise exception 'account blocked';
  end if;
  update public.profiles
     set requested_plan = p_plan, requested_at = now(), request_key = gen_random_uuid()
   where id = auth.uid();
  perform public.log_audit('plan.request', 'profiles', auth.uid(), jsonb_build_object('plan', p_plan));
  return jsonb_build_object('ok', true, 'plan', p_plan);
end $$;

-- ── the coach approves it ─────────────────────────────────────────────────
create or replace function public.approve_plan_request(
  p_client uuid,
  p_method text default null,
  p_idempotency uuid default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_profile public.profiles;
  v_set public.app_settings;
  v_plan text; v_amount int; v_days int;
  v_key uuid; v_payment uuid; v_sub public.subscriptions;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  select * into v_set from public.app_settings where id = 1;
  select * into v_profile from public.profiles where id = p_client;
  if v_profile.id is null then raise exception 'no such client'; end if;

  v_plan   := coalesce(v_profile.requested_plan, 'plus');
  v_amount := case v_plan when 'pro' then v_set.price_pro else v_set.price_plus end;
  v_days   := case v_plan when 'pro' then v_set.days_pro  else v_set.days_plus  end;
  v_key    := coalesce(p_idempotency, v_profile.request_key, gen_random_uuid());

  insert into public.payments (user_id, plan, amount, method, status, request_id,
                               requested_at, approved_at, approved_by)
  values (p_client, v_plan, v_amount, coalesce(p_method, 'manual'), 'approved', v_key,
          v_profile.requested_at, now(), auth.uid())
  on conflict (request_id) do nothing
  returning id into v_payment;

  if v_payment is null then
    return public.subscription_state(p_client) || jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into v_sub from public.subscriptions
   where user_id = p_client and status = 'active' for update;

  if v_sub.id is null then
    insert into public.subscriptions (user_id, plan, status, starts_at, expires_at)
    values (p_client, v_plan, 'active', now(), now() + make_interval(days => v_days))
    returning * into v_sub;
  else
    update public.subscriptions
       set plan = v_plan,
           expires_at = greatest(v_sub.expires_at, now()) + make_interval(days => v_days)
     where id = v_sub.id returning * into v_sub;
  end if;

  update public.profiles
     set requested_plan = null, requested_at = null, request_key = null
   where id = p_client;

  perform public.log_audit('payment.approve', 'payments', v_payment,
    jsonb_build_object('client', p_client, 'plan', v_plan, 'amount', v_amount,
                       'expires_at', v_sub.expires_at));
  return public.subscription_state(p_client)
         || jsonb_build_object('ok', true, 'duplicate', false,
                               'amount', v_amount, 'plan', v_plan);
end $$;

-- ── cancel, extend, refund ────────────────────────────────────────────────
create or replace function public.cancel_subscription(p_client uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  update public.subscriptions
     set status = 'cancelled', cancelled_at = now(),
         cancel_reason = coalesce(p_reason, 'cancelled by coach')
   where user_id = p_client and status = 'active';
  perform public.log_audit('subscription.cancel', 'subscriptions', p_client,
                           jsonb_build_object('reason', p_reason));
  return public.subscription_state(p_client);
end $$;

create or replace function public.extend_subscription(p_client uuid, p_days int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_sub public.subscriptions;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  if p_days is null or p_days = 0 then raise exception 'days required'; end if;

  select * into v_sub from public.subscriptions
   where user_id = p_client and status = 'active' for update;

  if v_sub.id is null then
    insert into public.subscriptions (user_id, plan, status, starts_at, expires_at)
    values (p_client,
            coalesce((select requested_plan from public.profiles where id = p_client), 'plus'),
            'active', now(), now() + make_interval(days => p_days))
    returning * into v_sub;
  else
    update public.subscriptions
       set expires_at = greatest(v_sub.expires_at, now()) + make_interval(days => p_days)
     where id = v_sub.id returning * into v_sub;
  end if;

  perform public.log_audit('subscription.extend', 'subscriptions', p_client,
                           jsonb_build_object('days', p_days, 'expires_at', v_sub.expires_at));
  return public.subscription_state(p_client);
end $$;

create or replace function public.refund_payment(p_payment uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_pay public.payments;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  select * into v_pay from public.payments where id = p_payment for update;
  if v_pay.id is null then raise exception 'no such payment'; end if;
  if v_pay.status = 'refunded' then return jsonb_build_object('ok', true, 'duplicate', true); end if;

  update public.payments
     set status = 'refunded', cancelled_at = now(),
         cancel_reason = coalesce(p_reason, 'refunded by coach')
   where id = p_payment;

  update public.subscriptions
     set status = 'cancelled', cancelled_at = now(), cancel_reason = 'payment refunded'
   where user_id = v_pay.user_id and status = 'active';

  perform public.log_audit('payment.refund', 'payments', p_payment,
                           jsonb_build_object('amount', v_pay.amount, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'duplicate', false);
end $$;

create or replace function public.expire_subscriptions()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update public.subscriptions s
     set status = 'expired'
   where s.status = 'active'
     and now() > s.expires_at + make_interval(days => (select grace_days from public.app_settings where id = 1));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.is_coach() then raise exception 'the coach account cannot be deleted'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ── RLS + grants ──────────────────────────────────────────────────────────
alter table public.subscriptions enable row level security;
alter table public.payments      enable row level security;

create policy subscriptions_read on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_coach());
create policy payments_read on public.payments for select to authenticated
  using (user_id = auth.uid() or public.is_coach());

revoke insert, update, delete on public.subscriptions, public.payments from authenticated, anon;

do $$
declare f text;
begin
  foreach f in array array[
    'public.has_paid_access(uuid)','public.list_lesson_catalog()','public.subscription_state(uuid)',
    'public.request_plan(text)','public.approve_plan_request(uuid, text, uuid)',
    'public.cancel_subscription(uuid, text)','public.extend_subscription(uuid, int)',
    'public.refund_payment(uuid, text)','public.expire_subscriptions()','public.delete_my_account()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant  execute on function %s to authenticated', f);
  end loop;
end $$;
