-- 0008_worksheets.sql — the six structured worksheets
create table public.worksheets (
  id         text primary key,
  week       int  not null check (week between 1 and 8),
  sort       int  not null default 0,
  title_ar   text not null, title_en text not null,
  intro_ar   text not null default '', intro_en text not null default '',
  fields     jsonb not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.worksheet_answers (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  worksheet_id text not null references public.worksheets(id) on delete cascade,
  answers      jsonb not null default '{}'::jsonb,
  updated_at   timestamptz not null default now(),
  primary key (user_id, worksheet_id)
);
create index worksheet_answers_user_idx on public.worksheet_answers (user_id);

create trigger worksheets_touch before update on public.worksheets
for each row execute function public.touch_updated_at();
create trigger worksheet_answers_touch before update on public.worksheet_answers
for each row execute function public.touch_updated_at();

create or replace function public.worksheet_is_open(p_worksheet text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select public.has_paid_access()
        or exists (
          select 1
          from public.worksheets w
          join public.lessons l on l.week = w.week and l.status = 'published'
          cross join public.app_settings s
          where w.id = p_worksheet and s.id = 1 and l.sort <= s.free_lessons
        )
  ), false);
$$;

-- Stale-write-safe autosave RPC (prevents an older tab/request overwriting newer answers)
create or replace function public.save_worksheet_answers(
  p_worksheet text,
  p_answers jsonb,
  p_known_updated_at timestamptz default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing timestamptz;
  v_now timestamptz;
begin
  if not public.worksheet_is_open(p_worksheet) then
    raise exception 'worksheet is locked';
  end if;

  select updated_at into v_existing
    from public.worksheet_answers
   where user_id = auth.uid() and worksheet_id = p_worksheet
   for update;

  if v_existing is not null and p_known_updated_at is not null and p_known_updated_at < v_existing then
    return jsonb_build_object('ok', true, 'ignored', true, 'updated_at', v_existing);
  end if;

  insert into public.worksheet_answers (user_id, worksheet_id, answers, updated_at)
  values (auth.uid(), p_worksheet, coalesce(p_answers, '{}'::jsonb), now())
  on conflict (user_id, worksheet_id)
  do update set answers = excluded.answers, updated_at = now()
  returning updated_at into v_now;

  return jsonb_build_object('ok', true, 'ignored', false, 'updated_at', v_now);
end $$;

alter table public.worksheets        enable row level security;
alter table public.worksheet_answers enable row level security;

create policy worksheets_read  on public.worksheets for select to authenticated
  using (active or public.is_coach());
create policy worksheets_write on public.worksheets for all to authenticated
  using (public.is_coach()) with check (public.is_coach());

create policy worksheet_answers_read on public.worksheet_answers for select to authenticated
  using (public.is_coach() or (user_id = auth.uid() and public.worksheet_is_open(worksheet_id)));
create policy worksheet_answers_write on public.worksheet_answers for insert to authenticated
  with check (user_id = auth.uid() and public.worksheet_is_open(worksheet_id));
create policy worksheet_answers_update on public.worksheet_answers for update to authenticated
  using (user_id = auth.uid() and public.worksheet_is_open(worksheet_id))
  with check (user_id = auth.uid() and public.worksheet_is_open(worksheet_id));

revoke execute on function public.worksheet_is_open(text) from public, anon;
revoke execute on function public.save_worksheet_answers(text, jsonb, timestamptz) from public, anon;
grant  execute on function public.worksheet_is_open(text) to authenticated;
grant  execute on function public.save_worksheet_answers(text, jsonb, timestamptz) to authenticated;

-- ── seed: the six worksheets ──────────────────────────────────────────────
insert into public.worksheets (id, week, sort, title_ar, title_en, intro_ar, intro_en, fields) values
('confidence-evidence',1,1,'سجل أدلة الثقة','Confidence Evidence Log',
 'اكتب المواقف التي فعلت فيها شيئًا كنت خايفًا منه. الدليل أقوى من الشعور.',
 'Write down the times you did something you were afraid of. Evidence beats feeling.',
 '[{"key":"wins","type":"rows","min":3,"label_ar":"مواقف وأدلة","label_en":"Situations and evidence","columns":[{"key":"situation","type":"text","label_ar":"الموقف","label_en":"Situation"},{"key":"did","type":"text","label_ar":"اللي عملته","label_en":"What I did"},{"key":"evidence","type":"text","label_ar":"الدليل إنه نجح","label_en":"Evidence it worked"},{"key":"felt","type":"scale","min":1,"max":5,"label_ar":"شعوري بعده","label_en":"How I felt after"}],"help_ar":"ثلاثة مواقف على الأقل، ولو صغيرة.","help_en":"At least three situations, however small."},{"key":"pattern","type":"textarea","rows":4,"label_ar":"إيه القاسم المشترك بينهم؟","label_en":"What do these have in common?"}]'::jsonb),
('thought-action',2,2,'من الفكرة إلى الفعل','Thought-to-Action Sheet',
 'فكرة واحدة تضايقك، نفكّكها، ونطلع منها بخطوة.',
 'One thought that bothers you: take it apart and leave with a step.',
 '[{"key":"situation","type":"text","label_ar":"الموقف","label_en":"The situation"},{"key":"thought","type":"textarea","rows":3,"label_ar":"الفكرة اللي جت في دماغك","label_en":"The thought that came"},{"key":"feeling","type":"text","label_ar":"الشعور اللي جاء معاها","label_en":"The feeling that came with it"},{"key":"evidence_for","type":"textarea","rows":3,"label_ar":"أدلة تؤيدها","label_en":"Evidence for it"},{"key":"evidence_against","type":"textarea","rows":3,"label_ar":"أدلة تناقضها","label_en":"Evidence against it"},{"key":"balanced","type":"textarea","rows":3,"label_ar":"فكرة أكثر توازنًا","label_en":"A more balanced thought"},{"key":"next_action","type":"text","label_ar":"الخطوة القادمة","label_en":"The next action"},{"key":"when","type":"date","label_ar":"هتعملها إمتى","label_en":"When I will do it"}]'::jsonb),
('fear-ladder',4,3,'سلّم الخوف','Fear Ladder',
 'ابدأ من أسهل درجة واطلع واحدة واحدة.',
 'Start at the easiest rung and climb one at a time.',
 '[{"key":"goal","type":"text","label_ar":"الهدف النهائي","label_en":"The goal at the top"},{"key":"rungs","type":"rows","min":5,"label_ar":"درجات السلّم","label_en":"The rungs","columns":[{"key":"situation","type":"text","label_ar":"الموقف اللي بخاف منه","label_en":"The situation I fear"},{"key":"fear","type":"scale","min":1,"max":10,"label_ar":"مستوى الخوف","label_en":"Fear level"},{"key":"first_step","type":"text","label_ar":"أول خطوة","label_en":"The first step"},{"key":"target_date","type":"date","label_ar":"تاريخ مستهدف","label_en":"Target date"}],"help_ar":"خمس درجات على الأقل، من الأسهل للأصعب.","help_en":"At least five rungs, easiest to hardest."}]'::jsonb),
('weekly-contract',5,4,'عقد الأسبوع','Weekly Action Contract',
 'التزام واحد لكل أسبوع، مكتوب ومحدد.',
 'One commitment per week, written and specific.',
 '[{"key":"contracts","type":"rows","min":1,"label_ar":"عقود الأسابيع","label_en":"Weekly contracts","columns":[{"key":"week","type":"scale","min":1,"max":8,"label_ar":"الأسبوع","label_en":"Week"},{"key":"commitment","type":"text","label_ar":"الالتزام","label_en":"The commitment"},{"key":"why","type":"textarea","rows":2,"label_ar":"ليه مهم","label_en":"Why it matters"},{"key":"when","type":"text","label_ar":"إمتى","label_en":"When"},{"key":"where","type":"text","label_ar":"فين","label_en":"Where"},{"key":"support","type":"text","label_ar":"مين يسندك","label_en":"Who supports me"},{"key":"reward","type":"text","label_ar":"المكافأة","label_en":"The reward"}]}]'::jsonb),
('setback-plan',6,5,'خطة الرجوع بعد التعثر','Setback Recovery Plan',
 'التعثر مش فشل. الخطة هي الفرق.',
 'A setback is not a failure. The plan is the difference.',
 '[{"key":"trigger","type":"textarea","rows":3,"label_ar":"إيه اللي عادة بيوقعك؟","label_en":"What usually knocks me off"},{"key":"early_signs","type":"textarea","rows":3,"label_ar":"العلامات المبكرة","label_en":"Early signs"},{"key":"what_i_do","type":"textarea","rows":4,"label_ar":"هعمل إيه بالظبط","label_en":"What I will do exactly"},{"key":"who_i_tell","type":"text","label_ar":"هقول لمين","label_en":"Who I will tell"},{"key":"what_i_say","type":"textarea","rows":3,"label_ar":"هقول لنفسي إيه","label_en":"What I will tell myself"},{"key":"restart_on","type":"date","label_ar":"تاريخ الرجوع","label_en":"Restart date"}]'::jsonb),
('growth-90',8,6,'خطة التسعين يومًا','90-Day Growth Plan',
 'ثلاث محطات: ٣٠ و٦٠ و٩٠ يومًا.',
 'Three checkpoints: 30, 60 and 90 days.',
 '[{"key":"goals","type":"rows","min":3,"label_ar":"محطات الخطة","label_en":"The checkpoints","columns":[{"key":"horizon","type":"text","label_ar":"المدة","label_en":"Horizon"},{"key":"goal","type":"text","label_ar":"الهدف","label_en":"The goal"},{"key":"evidence","type":"text","label_ar":"إزاي هعرف إنه حصل","label_en":"How I will know it happened"},{"key":"first_action","type":"text","label_ar":"أول خطوة","label_en":"The first action"}]},{"key":"review_on","type":"date","label_ar":"تاريخ المراجعة","label_en":"Review date"}]'::jsonb);
