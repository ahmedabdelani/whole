-- 0001_core.sql — settings, profiles, roles, audit
create extension if not exists pgcrypto;
create extension if not exists citext;

-- ── settings: one row, editable from the dashboard ────────────────────────
create table public.app_settings (
  id                  int primary key default 1 check (id = 1),
  coach_email         citext not null,
  price_plus          int  not null default 100,
  price_pro           int  not null default 800,
  days_plus           int  not null default 30,
  days_pro            int  not null default 365,
  grace_days          int  not null default 2,
  free_lessons        int  not null default 2,
  pay_instapay        text not null default '01055686742',
  pay_wallet          text not null default '01055686742',
  pay_name            text not null default 'WHOLE Coaching',
  whatsapp_number     text not null default '201055686742',
  whatsapp_message_ar text not null default 'مرحبًا كوتش، أنا {name} (كودي {code}). حوّلت مبلغ {amount} جنيه لاشتراك باقة {plan} في WHOLE.',
  whatsapp_message_en text not null default 'Hello Coach, I am {name} (code {code}). I transferred {amount} EGP for the {plan} plan on WHOLE.',
  updated_at          timestamptz not null default now()
);

insert into public.app_settings (id, coach_email)
values (1, 'aahmd.bdalghny.135246@gmail.com')
on conflict (id) do nothing;

-- ── profiles: one row per auth user ───────────────────────────────────────
create table public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          citext not null,
  full_name      text,
  role           text not null default 'client' check (role in ('client','coach')),
  client_code    text unique,
  requested_plan text check (requested_plan in ('plus','pro')),
  requested_at   timestamptz,
  request_key    uuid,
  blocked        boolean not null default false,
  goal           text,
  focus          text[] not null default '{}',
  days_per_week  int not null default 3,
  preferred_time text not null default 'evening',
  locale         text not null default 'ar' check (locale in ('ar','en')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index profiles_role_idx    on public.profiles (role);
create index profiles_code_idx    on public.profiles (client_code);
create index profiles_created_idx on public.profiles (created_at desc);

-- ── audit: who did what, when ─────────────────────────────────────────────
create table public.audit_log (
  id           bigserial primary key,
  actor_id     uuid,
  actor_email  citext,
  action       text not null,
  target_table text,
  target_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_created_idx on public.audit_log (created_at desc);

-- ── helpers ───────────────────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.make_client_code()
returns text language plpgsql as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no I, O, 0, 1
  candidate text;
  i int;
begin
  loop
    candidate := 'WHOLE-';
    for i in 1..3 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where client_code = candidate);
  end loop;
  return candidate;
end $$;

-- The client code is created once and can never be rewritten, by anyone.
create or replace function public.keep_client_code()
returns trigger language plpgsql as $$
begin
  if old.client_code is not null and new.client_code is distinct from old.client_code then
    raise exception 'client_code is permanent';
  end if;
  return new;
end $$;

create or replace function public.is_coach()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.profiles p
    join public.app_settings s on s.id = 1
    where p.id = auth.uid()
      and p.role = 'coach'
      and lower(p.email) = lower(s.coach_email)
  );
$$;

-- A new auth user gets a profile, a permanent code, and the role that its
-- email deserves. Signup never grants coach; only the settings row does.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_coach citext;
  v_name  text;
begin
  select coach_email into v_coach from public.app_settings where id = 1;
  v_name := coalesce(new.raw_user_meta_data->>'full_name',
                     new.raw_user_meta_data->>'name',
                     split_part(new.email, '@', 1));
  insert into public.profiles (id, email, full_name, role, client_code)
  values (new.id, new.email, v_name,
          case when lower(new.email) = lower(v_coach) then 'coach' else 'client' end,
          public.make_client_code())
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();
create trigger profiles_code  before update on public.profiles
for each row execute function public.keep_client_code();

create or replace function public.log_audit(
  p_action text,
  p_target_table text default null,
  p_target_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (actor_id, actor_email, action, target_table, target_id, details)
  values (auth.uid(),
          (select email from public.profiles where id = auth.uid()),
          p_action, p_target_table, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Safety net: if a profile row is ever missing for a signed-in user, the app
-- calls this once and reloads.
create or replace function public.ensure_profile()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_email citext; v_coach citext;
begin
  if auth.uid() is null then return; end if;
  select email into v_email from auth.users where id = auth.uid();
  select coach_email into v_coach from public.app_settings where id = 1;
  insert into public.profiles (id, email, full_name, role, client_code)
  values (auth.uid(), v_email, split_part(v_email, '@', 1),
          case when lower(v_email) = lower(v_coach) then 'coach' else 'client' end,
          public.make_client_code())
  on conflict (id) do nothing;
end $$;
revoke execute on function public.ensure_profile() from public, anon;
grant  execute on function public.ensure_profile() to authenticated;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table public.app_settings enable row level security;
alter table public.profiles     enable row level security;
alter table public.audit_log    enable row level security;

-- settings: public + authenticated can read (legal pages show live prices & WhatsApp on public routes)
create policy settings_read on public.app_settings for select to anon, authenticated using (true);

-- profiles: own row, or coach. Column-level grants below stop a client from
-- touching role, client_code, blocked or notes.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_coach());

revoke insert, update, delete on public.profiles from authenticated, anon;
grant  update (full_name, locale, goal, focus, days_per_week, preferred_time)
  on public.profiles to authenticated;

create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- audit: coach reads, nobody writes directly (functions write it).
create policy audit_coach_read on public.audit_log for select to authenticated using (public.is_coach());

revoke insert, update, delete on public.app_settings from anon, authenticated;
revoke all on public.audit_log from anon;
revoke insert, update, delete on public.audit_log from authenticated;
revoke execute on function public.make_client_code() from public, anon;
revoke execute on function public.keep_client_code() from public, anon;
revoke execute on function public.handle_new_user() from public, anon;
revoke execute on function public.is_coach() from public, anon;
revoke execute on function public.log_audit(text, text, uuid, jsonb) from public, anon;
grant  execute on function public.is_coach() to authenticated;
grant  execute on function public.log_audit(text, text, uuid, jsonb) to authenticated;
