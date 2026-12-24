-- 0003_client_data.sql — everything a client produces
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default current_date,
  mood int not null check (mood between 1 and 5),
  energy int not null check (energy between 1 and 5),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);

create table public.lesson_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id text not null references public.lessons(id) on delete cascade,
  done boolean not null default false,
  completed_at timestamptz,
  primary key (user_id, lesson_id)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  target int not null default 1,
  progress int not null default 0,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.habit_entries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  habit_id text not null references public.habits(id) on delete cascade,
  day date not null default current_date,
  done boolean not null default true,
  primary key (user_id, habit_id, day)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','complete')),
  answers jsonb not null default '{}'::jsonb,
  scores jsonb,
  total int not null default 0,
  advice jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index assessments_one_draft on public.assessments (user_id) where status = 'draft';
create index assessments_complete_idx on public.assessments (user_id, completed_at desc) where status = 'complete';

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workout_id text references public.workouts(id) on delete set null,
  minutes int,
  effort int check (effort between 1 and 5),
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  week int not null check (week between 1 and 8),
  wins text,
  drags text,
  next text,
  created_at timestamptz not null default now()
);

create table public.coaching_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic text not null,
  preferred_at timestamptz,
  note text,
  status text not null default 'open' check (status in ('open','accepted','done','declined')),
  created_at timestamptz not null default now()
);

create index checkins_user_day_idx on public.checkins (user_id, day desc);
create index progress_user_idx     on public.lesson_progress (user_id);
create index goals_user_idx        on public.goals (user_id, created_at desc);
create index journal_user_idx      on public.journal_entries (user_id, created_at desc);
create index assessments_user_idx  on public.assessments (user_id, created_at desc);
create index reviews_user_idx      on public.reviews (user_id, week desc);
create index requests_user_idx     on public.coaching_requests (user_id, created_at desc);

-- ── RLS: own rows for the client, everything for the coach ────────────────
do $$
declare t text;
begin
  foreach t in array array['checkins','lesson_progress','goals','journal_entries',
                           'habit_entries','assessments','workout_logs','reviews','coaching_requests']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($f$
      create policy %1$s_own on public.%1$I for all to authenticated
        using (user_id = auth.uid() or public.is_coach())
        with check (user_id = auth.uid() or public.is_coach())
    $f$, t);
  end loop;
end $$;

-- ── the assessment: draft autosave, and scoring on the server ─────────────
create or replace function public.save_assessment_draft(p_answers jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.assessments (user_id, status, answers)
  values (auth.uid(), 'draft', coalesce(p_answers, '{}'::jsonb))
  on conflict (user_id) where status = 'draft'
  do update set answers = excluded.answers
  where public.assessments.answers is distinct from excluded.answers;
end $$;

create or replace function public.submit_assessment(p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_scores   jsonb := '{}'::jsonb;
  v_sum      int := 0;
  v_dims     int := 0;
  v_dim      record;
  v_n        int;
  v_answered int;
  v_score    int;
  v_min_dim  text;
  v_min      int := 101;
  v_band     public.assessment_bands;
  v_advice   jsonb;
  v_total    int;
  v_id       uuid;
begin
  for v_dim in select id from public.dimensions order by sort loop
    select count(*) into v_n from public.assessment_questions q
     where q.dimension_id = v_dim.id and q.active;
    if v_n = 0 then continue; end if;

    select count(*) into v_answered from public.assessment_questions q
     where q.dimension_id = v_dim.id and q.active and p_answers ? q.id::text;
    if v_answered < v_n then raise exception 'assessment incomplete'; end if;

    select round(100.0 * sum(case when q.reverse then 6 - (p_answers->>q.id::text)::int
                                  else (p_answers->>q.id::text)::int end) / (5.0 * v_n))::int
      into v_score
      from public.assessment_questions q
     where q.dimension_id = v_dim.id and q.active;

    v_scores := v_scores || jsonb_build_object(v_dim.id, v_score);
    v_sum := v_sum + v_score;
    v_dims := v_dims + 1;
    if v_score < v_min then v_min := v_score; v_min_dim := v_dim.id; end if;
  end loop;

  if v_dims = 0 then raise exception 'no assessment questions'; end if;
  v_total := round(v_sum::numeric / v_dims);

  select * into v_band from public.assessment_bands b
   where v_min between b.min_score and b.max_score order by b.sort limit 1;

  v_advice := jsonb_build_object('dimension', v_min_dim, 'band', v_band.id, 'score', v_min);

  update public.assessments
     set status = 'complete', answers = p_answers, scores = v_scores,
         total = v_total, advice = v_advice, completed_at = now()
   where user_id = auth.uid() and status = 'draft'
  returning id into v_id;

  if v_id is null then
    insert into public.assessments (user_id, status, answers, scores, total, advice, completed_at)
    values (auth.uid(), 'complete', p_answers, v_scores, v_total, v_advice, now())
    returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'scores', v_scores,
                            'total', v_total, 'advice', v_advice);
end $$;

revoke execute on function public.save_assessment_draft(jsonb) from public, anon;
revoke execute on function public.submit_assessment(jsonb) from public, anon;
grant  execute on function public.save_assessment_draft(jsonb) to authenticated;
grant  execute on function public.submit_assessment(jsonb) to authenticated;
