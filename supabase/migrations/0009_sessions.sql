-- 0009_sessions.sql — availability, booking, feedback
create table public.session_slots (
  id         uuid primary key default gen_random_uuid(),
  starts_at  timestamptz not null,
  minutes    int not null default 45 check (minutes between 15 and 180),
  mode       text not null default 'online' check (mode in ('online','phone','in_person')),
  place      text,
  status     text not null default 'open' check (status in ('open','booked','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (starts_at)
);
create index session_slots_open_idx on public.session_slots (status, starts_at);

create table public.sessions (
  id             uuid primary key default gen_random_uuid(),
  slot_id        uuid unique references public.session_slots(id) on delete set null,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  request_id     uuid references public.coaching_requests(id) on delete set null,
  starts_at      timestamptz not null,
  minutes        int not null default 45,
  status         text not null default 'requested'
                 check (status in ('requested','confirmed','declined','completed','cancelled')),
  client_note    text,
  coach_feedback text,
  decided_at     timestamptz,
  completed_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index sessions_user_idx  on public.sessions (user_id, starts_at desc);
create index sessions_coach_idx on public.sessions (starts_at desc);

-- what the coach writes for himself: the client must never read this row
create table public.session_notes (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  body       text not null default '',
  updated_at timestamptz not null default now()
);

create trigger session_slots_touch before update on public.session_slots
for each row execute function public.touch_updated_at();
create trigger sessions_touch before update on public.sessions
for each row execute function public.touch_updated_at();

-- ── the four moves ────────────────────────────────────────────────────────
create or replace function public.book_session(
  p_slot uuid,
  p_note text default null,
  p_request uuid default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_slot public.session_slots; v_id uuid;
begin
  if not public.has_paid_access() then raise exception 'paid plan required'; end if;
  select * into v_slot from public.session_slots where id = p_slot for update;
  if v_slot.id is null then raise exception 'no such slot'; end if;
  if v_slot.status <> 'open' or v_slot.starts_at <= now() then raise exception 'slot is not available'; end if;

  insert into public.sessions (slot_id, user_id, request_id, starts_at, minutes, client_note)
  values (p_slot, auth.uid(), p_request, v_slot.starts_at, v_slot.minutes, p_note)
  returning id into v_id;

  update public.session_slots set status = 'booked' where id = p_slot;
  perform public.log_audit('session.book', 'sessions', v_id, jsonb_build_object('slot', p_slot));
  return jsonb_build_object('ok', true, 'session', v_id);
end $$;

create or replace function public.decide_session(
  p_session uuid,
  p_accept boolean,
  p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.sessions;
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  select * into v from public.sessions where id = p_session for update;
  if v.id is null then raise exception 'no such session'; end if;
  if v.status <> 'requested' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v.status);
  end if;

  update public.sessions
     set status = case when p_accept then 'confirmed' else 'declined' end,
         decided_at = now(),
         coach_feedback = case when not p_accept then coalesce(p_reason, coach_feedback) else coach_feedback end
   where id = p_session;

  if not p_accept and v.slot_id is not null then
    update public.session_slots set status = 'open' where id = v.slot_id;
  end if;

  perform public.log_audit(case when p_accept then 'session.confirm' else 'session.decline' end,
                           'sessions', p_session, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('ok', true, 'duplicate', false,
                            'status', case when p_accept then 'confirmed' else 'declined' end);
end $$;

create or replace function public.complete_session(
  p_session uuid,
  p_feedback text,
  p_private text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_coach() then raise exception 'coach only'; end if;
  update public.sessions
     set status = 'completed', completed_at = now(), coach_feedback = p_feedback
   where id = p_session and status in ('requested','confirmed');
  if not found then raise exception 'session is not open'; end if;

  if p_private is not null then
    insert into public.session_notes (session_id, body, updated_at)
    values (p_session, p_private, now())
    on conflict (session_id) do update set body = excluded.body, updated_at = now();
  end if;

  perform public.log_audit('session.complete', 'sessions', p_session, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cancel_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.sessions;
begin
  select * into v from public.sessions where id = p_session for update;
  if v.id is null then raise exception 'no such session'; end if;
  if not public.is_coach() and v.user_id <> auth.uid() then raise exception 'not your session'; end if;
  if v.status not in ('requested','confirmed') then return jsonb_build_object('ok', true, 'duplicate', true); end if;

  update public.sessions set status = 'cancelled' where id = p_session;
  if v.slot_id is not null and v.starts_at > now() then
    update public.session_slots set status = 'open' where id = v.slot_id;
  end if;
  perform public.log_audit('session.cancel', 'sessions', p_session, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table public.session_slots enable row level security;
alter table public.sessions      enable row level security;
alter table public.session_notes enable row level security;

create policy slots_read on public.session_slots for select to authenticated
  using (
    public.is_coach()
    or (status = 'open' and starts_at > now())
    or exists (select 1 from public.sessions s where s.slot_id = session_slots.id and s.user_id = auth.uid())
  );
create policy slots_coach_write on public.session_slots for all to authenticated
  using (public.is_coach()) with check (public.is_coach());

create policy sessions_read on public.sessions for select to authenticated
  using (user_id = auth.uid() or public.is_coach());
revoke insert, update, delete on public.sessions, public.session_slots from authenticated, anon;

create policy session_notes_coach on public.session_notes for all to authenticated
  using (public.is_coach()) with check (public.is_coach());

do $$
declare f text;
begin
  foreach f in array array[
    'public.book_session(uuid, text, uuid)','public.decide_session(uuid, boolean, text)',
    'public.complete_session(uuid, text, text)','public.cancel_session(uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant  execute on function %s to authenticated', f);
  end loop;
end $$;
