-- 0005_admin.sql — notifications, reports, exports, admin actions
create table public.client_notes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  body text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.client_notes enable row level security;
create policy client_notes_coach on public.client_notes for all to authenticated
  using (public.is_coach()) with check (public.is_coach());
revoke insert, update, delete on public.client_notes from anon;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  title_ar text not null, title_en text not null,
  body_ar  text not null, body_en  text not null,
  url      text not null default '/app',
  audience text not null default 'all' check (audience in ('all','one')),
  user_id  uuid references public.profiles(id) on delete cascade,
  scheduled_at timestamptz not null default now(),
  sent_at  timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index notifications_due_idx on public.notifications (sent_at, scheduled_at);

alter table public.notifications enable row level security;
create policy notifications_read on public.notifications for select to authenticated using (public.is_coach());
revoke insert, update, delete on public.notifications from authenticated, anon;

create or replace function public.queue_notification(
  p_title_ar text, p_title_en text, p_body_ar text, p_body_en text,
  p_user uuid default null, p_url text default '/app', p_send_at timestamptz default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  insert into public.notifications (title_ar, title_en, body_ar, body_en, url,
                                    audience, user_id, scheduled_at, created_by)
  values (p_title_ar, p_title_en, p_body_ar, p_body_en, coalesce(p_url,'/app'),
          case when p_user is null then 'all' else 'one' end, p_user,
          coalesce(p_send_at, now()), auth.uid())
  returning id into v_id;
  perform public.log_audit('notification.queue', 'notifications', v_id,
                           jsonb_build_object('audience', case when p_user is null then 'all' else 'one' end,
                                              'at', p_send_at));
  return v_id;
end $$;

create or replace function public.set_client_blocked(p_client uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  update public.profiles set blocked = p_blocked where id = p_client;
  perform public.log_audit(case when p_blocked then 'client.block' else 'client.unblock' end,
                           'profiles', p_client, '{}'::jsonb);
end $$;

create or replace function public.set_client_notes(p_client uuid, p_notes text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  insert into public.client_notes (user_id, body, updated_at)
  values (p_client, coalesce(p_notes, ''), now())
  on conflict (user_id) do update set body = excluded.body, updated_at = now();
  perform public.log_audit('client.notes', 'client_notes', p_client, '{}'::jsonb);
end $$;

create or replace function public.update_settings(p jsonb)
returns public.app_settings language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.app_settings;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  update public.app_settings set
    price_plus          = coalesce((p->>'price_plus')::int,   price_plus),
    price_pro           = coalesce((p->>'price_pro')::int,    price_pro),
    days_plus           = coalesce((p->>'days_plus')::int,    days_plus),
    days_pro            = coalesce((p->>'days_pro')::int,     days_pro),
    grace_days          = coalesce((p->>'grace_days')::int,   grace_days),
    free_lessons        = coalesce((p->>'free_lessons')::int, free_lessons),
    pay_instapay        = coalesce(p->>'pay_instapay',        pay_instapay),
    pay_wallet          = coalesce(p->>'pay_wallet',          pay_wallet),
    pay_name            = coalesce(p->>'pay_name',            pay_name),
    whatsapp_number     = coalesce(p->>'whatsapp_number',     whatsapp_number),
    whatsapp_message_ar = coalesce(p->>'whatsapp_message_ar', whatsapp_message_ar),
    whatsapp_message_en = coalesce(p->>'whatsapp_message_en', whatsapp_message_en),
    updated_at          = now()
  where id = 1 returning * into v;
  perform public.log_audit('settings.update', 'app_settings', null, p);
  return v;
end $$;

-- One call that powers the whole coach client page.
create or replace function public.coach_client_detail(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  return jsonb_build_object(
    'profile',       (select to_jsonb(p) from public.profiles p where p.id = p_client),
    'notes',         (select body from public.client_notes where user_id = p_client),
    'state',         public.subscription_state(p_client),
    'payments',      (select coalesce(jsonb_agg(to_jsonb(x) order by x.approved_at desc), '[]'::jsonb)
                      from public.payments x where x.user_id = p_client),
    'lessons_done',  (select count(*) from public.lesson_progress where user_id = p_client and done),
    'lessons_total', (select count(*) from public.lessons where status = 'published'),
    'lesson_progress', (select coalesce(jsonb_agg(jsonb_build_object(
                        'lesson_id', lp.lesson_id, 'done', lp.done, 'completed_at', lp.completed_at,
                        'title_ar', l.title_ar, 'title_en', l.title_en, 'week', l.week)
                        order by l.sort asc), '[]'::jsonb)
                        from public.lesson_progress lp
                        join public.lessons l on l.id = lp.lesson_id
                        where lp.user_id = p_client and lp.done),
    'goals',         (select coalesce(jsonb_agg(to_jsonb(g) order by g.created_at desc), '[]'::jsonb)
                      from public.goals g where g.user_id = p_client),
    'assessments',   (select coalesce(jsonb_agg(to_jsonb(a) order by a.completed_at desc), '[]'::jsonb)
                      from (select * from public.assessments where user_id = p_client and status = 'complete'
                            order by completed_at desc limit 2) a),
    'worksheets',    (select coalesce(jsonb_agg(jsonb_build_object(
                        'worksheet_id', wa.worksheet_id, 'answers', wa.answers, 'updated_at', wa.updated_at,
                        'title_ar', w.title_ar, 'title_en', w.title_en, 'week', w.week, 'fields', w.fields)
                        order by w.sort asc), '[]'::jsonb)
                      from public.worksheet_answers wa
                      join public.worksheets w on w.id = wa.worksheet_id
                      where wa.user_id = p_client),
    'sessions',      (select coalesce(jsonb_agg(jsonb_build_object(
                        'id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'status', s.status,
                        'client_note', s.client_note, 'coach_feedback', s.coach_feedback,
                        'private_note', sn.body, 'completed_at', s.completed_at)
                        order by s.starts_at desc), '[]'::jsonb)
                      from public.sessions s
                      left join public.session_notes sn on sn.session_id = s.id
                      where s.user_id = p_client),
    'checkins',      (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'mood', mood, 'energy', energy, 'note', note)
                      order by day desc), '[]'::jsonb) from (select * from public.checkins where user_id = p_client
                      order by day desc limit 30) c),
    'last_checkin',  (select max(day) from public.checkins where user_id = p_client),
    'requests',      (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb)
                      from public.coaching_requests r where r.user_id = p_client));
end $$;

-- Roster summary helper for the coach dashboard
create or replace function public.coach_roster()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'email', p.email,
      'full_name', p.full_name,
      'client_code', p.client_code,
      'requested_plan', p.requested_plan,
      'requested_at', p.requested_at,
      'blocked', p.blocked,
      'created_at', p.created_at,
      'state', public.subscription_state(p.id),
      'last_checkin', (select max(day) from public.checkins where user_id = p.id),
      'lessons_done', (select count(*) from public.lesson_progress where user_id = p.id and done)
    ) order by p.created_at desc), '[]'::jsonb)
    from public.profiles p
    where p.role = 'client'
  );
end $$;

create or replace function public.coach_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_from timestamptz := p_from::timestamptz;
  v_to   timestamptz := (p_to + 1)::timestamptz;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  return jsonb_build_object(
    'active_clients',  (select count(*) from public.profiles p
                        where p.role = 'client'
                          and public.subscription_state(p.id)->>'phase' in ('active','last_day','grace')),
    'total_clients',   (select count(*) from public.profiles where role = 'client'),
    'revenue',         (select coalesce(sum(amount),0) from public.payments
                        where status = 'approved' and approved_at >= v_from and approved_at < v_to),
    'payments_count',  (select count(*) from public.payments
                        where status = 'approved' and approved_at >= v_from and approved_at < v_to),
    'renewal_rate',    (select case when count(distinct user_id) = 0 then 0
                         else round(100.0 * count(distinct user_id) filter (where n > 1)
                                    / count(distinct user_id)) end
                        from (select user_id, count(*) n from public.payments
                              where status = 'approved' group by user_id) t),
    'most_opened',     (select l.title_en from public.lessons l
                        join public.lesson_progress lp on lp.lesson_id = l.id and lp.done
                        group by l.id, l.title_en order by count(*) desc limit 1),
    'most_opened_ar',  (select l.title_ar from public.lessons l
                        join public.lesson_progress lp on lp.lesson_id = l.id and lp.done
                        group by l.id, l.title_ar order by count(*) desc limit 1),
    'completion_rate', (select case when count(distinct lp.user_id) = 0 then 0 else
                         round(100.0 * count(*) filter (where lp.done)
                               / (count(distinct lp.user_id) *
                                  (select greatest(count(*),1) from public.lessons where status = 'published'))) end
                        from public.lesson_progress lp));
end $$;

create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  return jsonb_build_object(
    'profile',      (select to_jsonb(p) from public.profiles p where p.id = u),
    'subscription', public.subscription_state(u),
    'payments',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.payments x where x.user_id = u),
    'checkins',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.checkins x where x.user_id = u),
    'progress',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.lesson_progress x where x.user_id = u),
    'goals',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.goals x where x.user_id = u),
    'journal',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.journal_entries x where x.user_id = u),
    'habits',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.habit_entries x where x.user_id = u),
    'assessments',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.assessments x where x.user_id = u),
    'workouts',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.workout_logs x where x.user_id = u),
    'reviews',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.reviews x where x.user_id = u),
    'worksheets',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.worksheet_answers x where x.user_id = u),
    'sessions',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.sessions x where x.user_id = u));
end $$;

create or replace function public.export_all_data()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  perform public.log_audit('export.backup', 'audit_log', null, jsonb_build_object('format', 'json'));
  return jsonb_build_object(
    'generated_at',      now(),
    'profiles',          (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) from public.profiles p),
    'subscriptions',     (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.subscriptions s),
    'payments',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.payments x),
    'checkins',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.checkins x),
    'progress',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.lesson_progress x),
    'goals',             (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.goals x),
    'journal',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.journal_entries x),
    'assessments',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.assessments x),
    'workouts',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.workout_logs x),
    'reviews',           (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.reviews x),
    'habit_entries',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.habit_entries x),
    'worksheets',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.worksheet_answers x),
    'sessions',          (select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at desc), '[]'::jsonb) from public.sessions x),
    'session_notes',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.session_notes x),
    'client_notes',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.client_notes x),
    'coaching_requests', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.coaching_requests x),
    'notifications',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.notifications x),
    'settings',          (select to_jsonb(x) from public.app_settings x where id = 1),
    'audit',             (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from public.audit_log x));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.queue_notification(text,text,text,text,uuid,text,timestamptz)',
    'public.set_client_blocked(uuid,boolean)','public.set_client_notes(uuid,text)',
    'public.update_settings(jsonb)','public.coach_client_detail(uuid)',
    'public.coach_roster()','public.coach_report(date,date)',
    'public.export_my_data()','public.export_all_data()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant  execute on function %s to authenticated', f);
  end loop;
end $$;
