-- 0007_push.sql — push subscriptions and the cron
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh   text not null,
  auth     text not null,
  timezone text not null default 'Africa/Cairo',
  nudge_time time not null default '19:00',
  nudge_enabled boolean not null default true,
  last_sent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid() or public.is_coach())
  with check (user_id = auth.uid());

create trigger push_touch before update on public.push_subscriptions
for each row execute function public.touch_updated_at();

create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text,
  p_timezone text default 'Africa/Cairo'
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, timezone)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, coalesce(p_timezone, 'Africa/Cairo'))
  on conflict (endpoint) do update
    set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
        timezone = excluded.timezone, updated_at = now();
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.set_nudge(p_time time, p_enabled boolean, p_timezone text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.push_subscriptions
     set nudge_time    = coalesce(p_time, nudge_time),
         nudge_enabled = coalesce(p_enabled, nudge_enabled),
         timezone      = coalesce(p_timezone, timezone)
   where user_id = auth.uid();
end $$;

revoke execute on function public.save_push_subscription(text,text,text,text) from public, anon;
revoke execute on function public.delete_push_subscription(text) from public, anon;
revoke execute on function public.set_nudge(time,boolean,text) from public, anon;
grant  execute on function public.save_push_subscription(text,text,text,text) to authenticated;
grant  execute on function public.delete_push_subscription(text) to authenticated;
grant  execute on function public.set_nudge(time,boolean,text) to authenticated;

-- scheduling: pg_cron calls the Edge Function every five minutes, and closes
-- expired subscriptions once a day. Replace placeholders before running in SQL editor.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'project_url');
select vault.create_secret('<PUSH_SECRET>', 'push_secret');

select cron.schedule('whole-push-every-5-min', '*/5 * * * *', $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret')),
    body := '{}'::jsonb);
$cron$);

select cron.schedule('whole-expire-daily', '10 0 * * *', $cron$ select public.expire_subscriptions(); $cron$);
