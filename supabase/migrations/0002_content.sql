-- 0002_content.sql — dimensions, lessons, workouts, habits, questions, bands
create table public.dimensions (
  id          text primary key,
  title_ar    text not null, title_en text not null,
  blurb_ar    text not null, blurb_en text not null,
  sort        int  not null default 0
);

create table public.lessons (
  id            text primary key,
  dimension_id  text references public.dimensions(id) on delete set null,
  week          int  not null default 1 check (week between 1 and 8),
  sort          int  not null default 0,
  type          text not null default 'reading' check (type in ('video','reading')),
  minutes       int  not null default 5,
  title_ar      text not null, title_en   text not null,
  summary_ar    text not null, summary_en text not null,
  body_ar       text not null, body_en    text not null,
  video_path    text,
  image_path    text,
  status        text not null default 'draft' check (status in ('draft','published')),
  rights        text not null default 'owned'
                check (rights in ('owned','licensed','permission_pending','source_noted')),
  rights_source text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index lessons_sort_idx on public.lessons (status, sort);

create table public.workouts (
  id            text primary key,
  title_ar      text not null, title_en   text not null,
  summary_ar    text not null, summary_en text not null,
  level_ar      text not null default '', level_en text not null default '',
  minutes       int  not null default 15,
  exercises     jsonb not null default '[]'::jsonb,
  sort          int  not null default 0,
  status        text not null default 'draft' check (status in ('draft','published')),
  rights        text not null default 'owned'
                check (rights in ('owned','licensed','permission_pending','source_noted')),
  rights_source text
);

create table public.habits (
  id         text primary key,
  title_ar   text not null, title_en text not null,
  sort       int  not null default 0,
  active     boolean not null default true
);

create table public.assessment_questions (
  id           uuid primary key default gen_random_uuid(),
  dimension_id text not null references public.dimensions(id) on delete cascade,
  text_ar      text not null, text_en text not null,
  reverse      boolean not null default false,
  sort         int  not null default 0,
  active       boolean not null default true
);

create table public.assessment_bands (
  id        text primary key,
  min_score int  not null check (min_score between 0 and 100),
  max_score int  not null check (max_score between 0 and 100),
  label_ar  text not null, label_en text not null,
  advice_ar text not null, advice_en text not null,
  sort      int  not null default 0
);

insert into public.assessment_bands (id, min_score, max_score, label_ar, label_en, advice_ar, advice_en, sort) values
('critical', 0, 39, 'يحتاج انتباهًا الآن', 'Needs attention now',
 'ابدأ من {dimension} هذا الأسبوع، ودرسًا واحدًا فقط. لا تحاول إصلاح الستة معًا.',
 'Start with {dimension} this week, and one lesson only. Do not try to fix all six at once.', 1),
('low', 40, 59, 'متوسط', 'Low',
 'أقرب خطوة لك هي {dimension}: عادة واحدة صغيرة كل يوم لمدة أسبوعين.',
 'Your nearest step is {dimension}: one small daily habit for two weeks.', 2),
('steady', 60, 74, 'ثابت', 'Steady',
 '{dimension} هو أضعف الأبعاد عندك، وهو أيضًا أسرع ما يمكن تحسينه الآن.',
 '{dimension} is your weakest dimension, and it is also the fastest one to improve right now.', 3),
('strong', 75, 100, 'قوي', 'Strong',
 'أنت مستقر في الستة. الأضعف نسبيًا هو {dimension}، فثبّت العادات الحالية قبل أن تضيف.',
 'You are steady across all six. The relatively weakest is {dimension}; keep the habits you have before adding more.', 4);

create trigger lessons_touch before update on public.lessons
for each row execute function public.touch_updated_at();

-- ── RLS for content: everyone signed in reads, only the coach writes ──────
alter table public.dimensions           enable row level security;
alter table public.lessons              enable row level security;
alter table public.workouts             enable row level security;
alter table public.habits               enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_bands     enable row level security;

create policy dimensions_read on public.dimensions for select to anon, authenticated using (true);
create policy questions_read  on public.assessment_questions for select to authenticated using (active or public.is_coach());
create policy bands_read      on public.assessment_bands for select to authenticated using (true);
create policy workouts_read   on public.workouts for select to authenticated using (status = 'published' or public.is_coach());
create policy habits_read     on public.habits   for select to authenticated using (active or public.is_coach());

-- the read policy for lessons is created in 0004, after has_paid_access()
create policy lessons_write    on public.lessons  for insert to authenticated with check (public.is_coach());
create policy lessons_edit     on public.lessons  for update to authenticated using (public.is_coach());
create policy lessons_remove   on public.lessons  for delete to authenticated using (public.is_coach());
create policy workouts_write   on public.workouts for all    to authenticated using (public.is_coach()) with check (public.is_coach());
create policy habits_write     on public.habits   for all    to authenticated using (public.is_coach()) with check (public.is_coach());
create policy dimensions_write on public.dimensions for all  to authenticated using (public.is_coach()) with check (public.is_coach());
create policy questions_write  on public.assessment_questions for all to authenticated using (public.is_coach()) with check (public.is_coach());
create policy bands_write      on public.assessment_bands for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- ── seed: six dimensions ──────────────────────────────────────────────────
insert into public.dimensions (id, title_ar, title_en, blurb_ar, blurb_en, sort) values
 ('body',      'الجسم',   'Body',      'الحركة والقوة وشعورك بجسمك يوميًا.',      'Movement, strength and how your body feels day to day.', 1),
 ('nutrition', 'الغذاء',  'Nutrition', 'ما تأكله، ومدى ثبات طاقتك.',              'What you eat, and how steady your energy is.',           2),
 ('sleep',     'النوم',   'Sleep',     'كيف تنام وتستمر نومك وتستيقظ.',           'How you fall asleep, stay asleep and wake up.',          3),
 ('mind',      'العقل',   'Mind',      'تركيزك وهدوءك وقدرتك على الرجوع بعد يوم صعب.', 'Focus, calm, and how you recover from a hard day.', 4),
 ('connection','العلاقات','Connection','قربك من الناس الذين يهمّون.',              'How close you are to the people who matter.',            5),
 ('purpose',   'الهدف',   'Purpose',   'وضوح ما تعمل من أجله هذا الأسبوع.',        'Clarity about what you are working towards this week.',  6);

-- ── seed: twelve questions (two per dimension, three negatively worded) ───
insert into public.assessment_questions (dimension_id, text_ar, text_en, reverse, sort) values
 ('body','أتحرّك بجسمي بوعي في معظم الأيام.','I move my body on purpose most days.',false,1),
 ('body','أشعر بإنهاك جسدي قبل منتصف اليوم.','I feel physically drained before the middle of the day.',true,2),
 ('nutrition','وجباتي تمنحني طاقة ثابتة خلال اليوم.','My meals give me steady energy through the day.',false,1),
 ('nutrition','أتناول الخضار والبروتين في معظم الأيام.','I eat vegetables and protein most days.',false,2),
 ('sleep','أستيقظ نشيطًا في معظم الصباحات.','I wake up feeling rested most mornings.',false,1),
 ('sleep','أجد صعوبة في النوم أو أستيقظ متقطعًا في أغلب الليالي.','I struggle to fall asleep or wake up repeatedly most nights.',true,2),
 ('mind','أستطيع التركيز في مهمة واحدة دون تشتّت.','I can focus on one task without drifting.',false,1),
 ('mind','يبقى التوتر معي لساعات طويلة بعد يوم صعب.','Stress stays with me for hours after a hard day.',true,2),
 ('connection','أتواصل مع شخص يهمّني كل أسبوع.','I talk to someone who matters to me every week.',false,1),
 ('connection','أشعر أن هناك من يمكنني طلب المساعدة منه.','I have someone I can ask for help.',false,2),
 ('purpose','أعرف ما أركّز عليه هذا الأسبوع.','I know what I am focusing on this week.',false,1),
 ('purpose','أعمالي اليومية مرتبطة بشيء أكبر مني.','My daily actions connect to something bigger.',false,2);

-- ── seed: eight lessons (one per week, sort 1..8) ─────────────────────────
insert into public.lessons (id, dimension_id, week, sort, type, minutes,
                            title_ar, title_en, summary_ar, summary_en, body_ar, body_en,
                            status, rights) values
('why-whole','body',1,1,'video',6,
 'لماذا الكل، لا اللياقة وحدها','Why the whole self, not just fitness',
 'لماذا يتوقف التقدم عندما تدرّب الجسم وتترك العقل.','Why training the body without the mind runs out of road.',
 'معظم البرامج تطلب شيئًا واحدًا: جهدًا أكبر. هذا ينجح لثلاثة أسابيع، ثم يأتي النوم أو التوتر أو شهر صعب، فتسقط الخطة لأن شيئًا لم يكن يسندها.

WHOLE ينظر إلى ستة أبعاد معًا: الجسم، الغذاء، النوم، العقل، العلاقات، والهدف. لا يُطلب منك أن تكون قويًا في الستة، بل أن تعرف أين أنت الآن.

في الأسبوع الأول لن تصلح شيئًا بالقوة. ستقيس فقط: كيف تتحرك، كيف تنام، ومتى تهبط طاقتك. القياس الصادق هو أول عمل حقيقي.

خذ خمس دقائق بعد هذا الدرس لفتح التقييم الأول، ثم اكتب ثلاث مواقف صغيرة في ورقة أدلة الثقة. هذا يكفي تمامًا للأسبوع الأول.',
 'Most programmes ask for one thing: more effort. That works for three weeks. Then sleep, stress or a bad month arrives, and the plan collapses because nothing was holding it up.

WHOLE looks at six dimensions at once: body, nutrition, sleep, mind, connection and purpose. You do not have to be strong in all six. You only have to know where you are.

In week one you will not force a transformation. You will measure: how you move, how you sleep, and when your energy drops. An honest measurement is the first real piece of work.

Take five minutes after this lesson to complete your baseline assessment, then write three small entries in your Confidence Evidence Log. That is enough for week one.','published','owned'),

('eight-week-map','purpose',2,2,'reading',5,
 'خريطة أسابيعك الثمانية','Your eight-week map',
 'ما يطلبه كل أسبوع منك، وما يتركه لك.','What each week asks of you, and what it leaves out.',
 'كل أسبوع له تركيز واحد وثلاثة أفعال يومية، ولا يُطلب غيرها. عندما تتراكم القوائم الطويلة يختفي الفعل الأول، لذلك نحذف الزائد قبل أن نبدأ.

في الأسابيع الأربعة الأولى نبني القاعدة: قياس صادق، نوم منتظم، طعام يثبّت الطاقة، وحركة خفيفة متكررة. في الأسابيع الأربعة التالية نوسّع الأثر: هدوء العقل، دعم العلاقات، الاستمرار تحت الضغط، وخطة التسعين يومًا.

إذا ساء أسبوع بسبب عمل أو سفر أو مرض، لا تعيد البرنامج من أوله ولا تنتظر الاثنين القادم. انتقل للأسبوع التالي واحمل معك العادة الناقصة بحجم أصغر.

الاستمرارية الهادئة تهزم الحماس المتقطع في كل مرة. افتح ورقة "من الفكرة إلى الفعل" هذا الأسبوع وطبقها على فكرة واحدة تعيقك.',
 'Each week has one focus and three daily actions. Nothing else is required. When checklists grow too long the first action disappears, so we cut the noise before we begin.

In the first four weeks we build the floor: an honest baseline, steady sleep, meals that hold energy, and repeatable movement. In the next four weeks we widen the foundation: mental recovery, supportive relationships, training through friction, and a ninety-day plan.

If a week goes badly because of work, travel or illness, you do not restart the programme and you do not wait for next Monday. Move to the next week and carry the unfinished habit at a smaller size.

Quiet consistency beats bursts of motivation every time. Open the Thought-to-Action sheet this week and run it on a single thought that keeps slowing you down.','published','owned'),

('sleep-first','sleep',3,3,'reading',7,
 'النوم هو الرافعة الأولى','Sleep is the first lever',
 'كيف يغيّر ضبط ساعة واحدة قبل النوم طاقتك وقراراتك طوال اليوم.','How protecting one hour before bed changes your energy and decisions all day.',
 'كثير من مشاكل الشهية والتشتت وضعف التمرين ليست مشاكل إرادة، بل ديون نوم متراكمة. ساعتان ناقصتان لثلاث ليالٍ كفيلتان برفع التوتر وإضعاف التركيز.

لا تبدأ بمحاولة النوم مبكرًا فجأة بساعتين. ابدأ بتثبيت وقت الاستيقاظ، ثم اصنع ممرًا هادئًا طوله ثلاثون دقيقة قبل النوم: إضاءة أقل، شاشة بعيدة عن السرير، وماء أو تنفس بطيء.

الكافيين المتأخر والوجبات الثقيلة قبل النوم بساعة يسرقان عمق النوم حتى لو نمت سبع ساعات. جرّب إيقاف الكافيين قبل موعد نومك بثماني ساعات لمدة أسبوع ولاحظ الفارق في أول ثلاثين دقيقة من صباحك.

سجّل طاقتك الصباحية في التسجيل اليومي لسبعة أيام متصلة. البيانات البسيطة ستريك فورًا ما ينفعك وما يسرق نومك.',
 'Many struggles with cravings, focus and skipped workouts are not willpower failures—they are accumulated sleep debt. Losing two hours for three nights is enough to raise stress and blunt judgment.

Do not try to pull bedtime earlier by two hours overnight. Start by anchoring your wake time, then build a calm thirty-minute landing strip before sleep: dimmer light, phone away from the bed, and slow breathing.

Late caffeine and heavy meals an hour before bed steal sleep depth even when you stay in bed for seven hours. Try stopping caffeine eight hours before sleep for one week and watch the first thirty minutes of your morning.

Log your morning energy in the daily check-in for seven straight days. Simple numbers will show you immediately what helps and what costs you rest.','published','owned'),

('food-steady','nutrition',4,4,'video',8,
 'طعام يحفظ طاقتك ثابتة','Food that holds your energy steady',
 'قاعدة بسيطة للوجبات بلا حرمان وبلا جداول معقدة.','A simple meal pattern without restriction or complicated charts.',
 'النظام الغذائي القاسي يعمل فقط عندما يكون يومك مثاليًا. في الحياة الحقيقية تحتاج قاعدة تستطيع تطبيقها في المكتب وفي البيت وفي السفر.

القاعدة في WHOLE ثلاثية: بروتين واضح في كل وجبة، خضار أو ألياف تبطئ امتصاص السكر، وماء كافٍ قبل أن تخلط بين العطش والجوع. هذه الثلاثة وحدها توقف هبوط الطاقة الحاد بعد الظهر.

تناول وجبة واحدة يوميًا بدون شاشة. عندما تأكل وأنت تشاهد الهاتف تفقد إشارة الشبع الطبيعية وتنتهي الوجبة قبل أن تشعر بها.

لا تبحث عن الكمال في سبع وجبات مثالية. ابدأ بإصلاح وجبة واحدة فقط هذا الأسبوع—عادة الإفطار أو الغداء—واجعلها متكررة وسهلة التحضير.',
 'Strict diets only work on ideal days. In real life you need a rule you can apply at the office, at home and while travelling.

The WHOLE rule has three parts: clear protein at every meal, vegetables or fibre to steady blood sugar, and enough water before thirst disguises itself as hunger. Those three alone prevent the sharp afternoon energy crash.

Eat at least one meal a day without a screen. Eating while scrolling hides your natural fullness cues and ends the meal before you have noticed it.

Do not chase seven perfect days. Fix a single meal this week—usually breakfast or lunch—and make it repeatable and easy to prepare.','published','owned'),

('mind-reset','mind',5,5,'reading',6,
 'دقيقتان للرجوع إلى الهدوء','Two minutes back to calm',
 'أدوات قصيرة تقطع حلقة التوتر قبل أن تتحول إلى إنهاك.','Short tools that interrupt the stress loop before it turns into burnout.',
 'العقل المرهق لا يحتاج محاضرة طويلة عن الإيجابية؛ يحتاج إشارة جسدية سريعة تقول للجهاز العصبي إن الخطر انتهى.

ابدأ بالتنفس البطيء مع إطالة الزفير: شهيق هادئ لأربع ثوانٍ، وزفير ناعم لست ثوانٍ لمدة دقيقتين. هذا الإيقاع البسيط يخفض التوتر الحاد ويسمح لك برؤية الموقف بحجمه الحقيقي.

الأداة الثانية هي التفريغ المكتوب: افتح اليوميات واكتب ثلاثة أسطر فقط—ما الذي يثقلني الآن، ما الذي أتحكم فيه، وما الخطوة التالية التي تستغرق عشر دقائق.

طبّق "عقد الأسبوع" هذا الأسبوع واختر التزامًا واحدًا صغيرًا يحمي هدوءك اليومي، وكرره في نفس الوقت والمكان.',
 'An overloaded mind does not need a long lecture about positivity; it needs a quick physical signal telling the nervous system the emergency has passed.

Start with slow breathing that lengthens the exhale: a steady four-second inhale and a smooth six-second exhale for two minutes. That simple rhythm lowers acute tension and restores perspective.

The second tool is a short written dump: open the journal and write three lines—what is weighing on me right now, what is inside my control, and what single ten-minute step comes next.

Fill in your Weekly Action Contract this week and choose one small commitment that protects your daily calm, anchored to the same time and place.','published','owned'),

('people-around','connection',6,6,'video',7,
 'الناس الذين يسندونك','The people who hold you up',
 'لماذا يصعب التغيير في عزلة، وكيف تبني دائرة دعم صغيرة وصادقة.','Why change stalls in isolation, and how to build a small honest circle.',
 'نحن نتبنى عادات الناس الذين نقضي معهم أغلب وقتنا. عندما تحاول تغيير نمط حياتك وحدك بصمت، يبدو كل تعثر وكأنه عيب شخصي.

لا تحتاج جمهورًا كبيرًا ولا إعلانًا على وسائل التواصل. يكفي شخص واحد أو اثنان تثق بهما وتخبرهما بما تعمل عليه هذا الشهر وكيف يمكنهما سؤالك عنه بلطف.

خصّص مكالمة أو لقاءً قصيرًا كل أسبوع مع شخص يهمّك، بلا شاشات وبحضور كامل. العلاقات الصحية ليست رفاهية إضافية؛ إنها شبكة الأمان التي تعيدك للمسار حين تضعف طاقتك.

استخدم ورقة "خطة الرجوع بعد التعثر" هذا الأسبوع واكتب اسم الشخص الذي ستراسله حين تشعر أنك على وشك التوقف.',
 'We absorb the habits of the people we spend the most time with. When you try to change your routine alone and in silence, every slip feels like a personal flaw.

You do not need a large audience or a public announcement. One or two trusted people who know what you are working on this month—and can check in calmly—make the difference.

Set aside one short call or walk each week with someone who matters, with full presence and no screens. Healthy connection is not a luxury extra; it is the safety net that brings you back when energy dips.

Use the Setback Recovery Plan worksheet this week and write the name of the person you will message the moment you feel yourself drifting off track.','published','owned'),

('body-again','body',7,7,'video',8,
 'التمرين في أسبوع يقاومك','Training on a week that fights back',
 'كيف تحافظ على إيقاع الحركة حين يمتلئ الجدول وتقل الطاقة.','How to keep moving when the calendar fills up and energy drops.',
 'الاختبار الحقيقي لبرنامج الحركة ليس الأسبوع الهادئ الذي تملك فيه ساعة فارغة، بل الأسبوع المزدحم الذي تغري فيه كل الظروف بالتأجيل.

في WHOLE نستخدم "الحد الأدنى المشرف": إذا لم تستطع إكمال تمرين العشرين دقيقة، افعل عشر دقائق من الإحماء الصباحي أو المشي السريع. القاعدة هي ألا تترك السلسلة تنقطع مرتين متتاليتين.

احترم إشارات جسمك: التعب الطبيعي يزول بعد أول خمس دقائق من الحركة، أما الألم الحاد أو قلة النوم الشديدة فتطلب تمرين مرونة أو استرخاء مسائي بدل الضغط الزائد.

جرّب أحد التمارين الستة في قسم "تدرّب" هذا الأسبوع وسجّل الدقائق ومستوى الجهد؛ ستكتشف أن التزامًا قصيرًا صادقًا يحفظ قوتك وثقتك أكثر من خطة مثالية مؤجلة.',
 'The real test of a training habit is not the quiet week with a free hour; it is the crowded week when every circumstance invites you to skip.

In WHOLE we use the honourable minimum: if you cannot finish the twenty-minute session, do ten minutes of morning mobility or a brisk walk. The rule is simple—never miss twice in a row.

Respect your body''s signals: ordinary sluggishness fades after the first five minutes of movement, whereas sharp pain or severe sleep loss calls for mobility or evening wind-down instead of pushing harder.

Pick one of the six sessions in Train this week and log your minutes and effort. A short honest session protects your strength and confidence far better than an ideal plan left on paper.','published','owned'),

('purpose-90','purpose',8,8,'reading',6,
 'خطتك للتسعين يومًا القادمة','Your ninety-day plan',
 'كيف تحوّل الأسابيع الثمانية إلى أسلوب حياة ثابت ومقاس.','How to turn eight weeks into a steady, measurable way of living.',
 'نهاية الأسبوع الثامن ليست نهاية الرحلة، بل اللحظة التي تتحول فيها من متابعة تعليمات إلى قيادة إيقاعك بنفسك.

أعد التقييم الثاني الآن وقارنه بتقييم الأسبوع الأول. انظر إلى الأبعاد التي ارتفعت، وتعرّف إلى ما صنعته العادات اليومية الصغيرة حين تكررت بانتظام.

افتح ورقة "خطة التسعين يومًا" وحدّد ثلاث محطات واضحة: ٣٠ و٦٠ و٩٠ يومًا. اجعل لكل محطة هدفًا واحدًا فقط ودليلًا ملموسًا تعرف به أنه تحقق.

احفظ عادة المراجعة الأسبوعية مرة كل أسبوع لمدة عشر دقائق، واحجز جلسة متابعة مع المدرب حين تحتاج ضبط المسار. أنت الآن تملك النظام والأدوات معًا.',
 'The end of week eight is not the finish line; it is the moment you move from following instructions to leading your own rhythm.

Retake the assessment now and compare it side by side with week one. Look at the dimensions that moved and notice what small daily habits built when repeated steadily.

Open your 90-Day Growth Plan worksheet and set three clear checkpoints: 30, 60 and 90 days. Give each checkpoint a single goal and concrete evidence of how you will know it happened.

Keep the ten-minute weekly review every week, and book a coaching session whenever you need to recalibrate. You now have both the system and the tools.','published','owned');

-- ── seed: five habits ─────────────────────────────────────────────────────
insert into public.habits (id, title_ar, title_en, sort) values
 ('water','ماء قبل القهوة','Water before coffee',1),
 ('walk','مشي 10 دقائق','10-minute walk',2),
 ('breathe','تنفّس دقيقتين','2-minute breathing',3),
 ('sleep','النوم قبل 11 مساءً','Lights out by 11 pm',4),
 ('screen','وجبة بدون شاشة','Screen-free meal',5);

-- ── seed: six workouts (5 exercises each) ─────────────────────────────────
insert into public.workouts (id, title_ar, title_en, summary_ar, summary_en,
                             level_ar, level_en, minutes, exercises, sort, status, rights) values
('full-body-foundation','أساس الجسم الكامل','Full-body foundation','خمس حركات، دورتان، بدون أدوات.','Five movements, two rounds, no equipment.','مبتدئ','Beginner',20,
 '[{"name_ar":"قرفصاء بوزن الجسم","name_en":"Bodyweight squat","dose":"10 reps","note_ar":"الرُّكبتان تتبعان أصابع القدم.","note_en":"Knees track over toes."},{"name_ar":"ضغط مائل","name_en":"Incline push-up","dose":"8 reps","note_ar":"اليدان على طاولة أو حائط.","note_en":"Hands on a table or wall."},{"name_ar":"ثني الورك","name_en":"Hip hinge","dose":"10 reps","note_ar":"الظهر مستقيم والصدر مفتوح.","note_en":"Back flat, chest proud."},{"name_ar":"قرفصاء متبادلة","name_en":"Split squat","dose":"6 each side","note_ar":"استند إلى الحائط عند الحاجة.","note_en":"Hold a wall if needed."},{"name_ar":"بلانك","name_en":"Plank","dose":"20 seconds","note_ar":"اضمم أضلاعك وتنفّس.","note_en":"Ribs down, breathe."}]'::jsonb,
 1,'published','owned'),

('morning-mobility','مرونة الصباح','Morning mobility','عشر دقائق لفك التيبس وتنشيط المفاصل.','Ten minutes to unlock stiffness and wake your joints.','كل المستويات','All levels',10,
 '[{"name_ar":"حركة القطة والبقرة","name_en":"Cat-cow flow","dose":"8 reps","note_ar":"حركة بطيئة مع التنفس.","note_en":"Move slowly with each breath."},{"name_ar":"تدوير الكتفين","name_en":"Shoulder circles","dose":"10 each way","note_ar":"الرقبة مرتخية والكتفان بعيدان عن الأذنين.","note_en":"Keep neck relaxed."},{"name_ar":"فتح الورك بالتناوب","name_en":"World''s greatest stretch","dose":"5 each side","note_ar":"توقف لثانيتين في كل فتح.","note_en":"Pause two seconds in each twist."},{"name_ar":"إطالة أوتار الركبة","name_en":"Standing hamstring sweep","dose":"8 each side","note_ar":"انحناء خفيف بدون شد مؤلم.","note_en":"Gentle reach, no forcing."},{"name_ar":"تنفس عميق واقفًا","name_en":"Standing overhead reach","dose":"5 breaths","note_ar":"شهيق طويل وزفير بطيء.","note_en":"Long inhale, slow exhale."}]'::jsonb,
 2,'published','owned'),

('upper-body-strength','قوة الجزء العلوي','Upper-body strength','دفع وسحب وثبات للكتفين والذراعين.','Push, pull and shoulder stability with bodyweight.','متوسط','Intermediate',18,
 '[{"name_ar":"ضغط قياسي أو مائل","name_en":"Push-up (floor or incline)","dose":"10 reps","note_ar":"انزل ببطء وادفع بقوة.","note_en":"Controlled lower, strong press."},{"name_ar":"سحب بمنشفة على الأرض","name_en":"Prone towel pull","dose":"10 reps","note_ar":"اقرب لوحي الكتف للخلف.","note_en":"Squeeze shoulder blades back."},{"name_ar":"لمس الكتف في وضع البلانك","name_en":"Plank shoulder tap","dose":"12 taps","note_ar":"حافظ على ثبات الحوض.","note_en":"Keep hips steady."},{"name_ar":"ترايسبس على كرسي ثابت","name_en":"Chair tricep dip","dose":"8 reps","note_ar":"المرفقان للخلف وليسا للخارج.","note_en":"Elbows track straight back."},{"name_ar":"ملائكة الحائط","name_en":"Wall angels","dose":"10 reps","note_ar":"الظهر والمرفقان ملاصقان للحائط.","note_en":"Keep back and elbows against the wall."}]'::jsonb,
 3,'published','owned'),

('core-stability','ثبات الجذع','Core stability','حماية أسفل الظهر وبناء قوة مركزية هادئة.','Lower-back protection and steady trunk control.','كل المستويات','All levels',15,
 '[{"name_ar":"ديد بج","name_en":"Dead bug","dose":"8 each side","note_ar":"أسفل الظهر ثابت على الأرض.","note_en":"Press lower back gently into the floor."},{"name_ar":"بيرد دوج","name_en":"Bird dog","dose":"8 each side","note_ar":"امتداد طويل دون تقويس الظهر.","note_en":"Reach long without arching."},{"name_ar":"بلانك جانبي","name_en":"Side plank","dose":"20s each side","note_ar":"ارفع الورك في خط واحد.","note_en":"Lift hips into one straight line."},{"name_ar":"جسر الألوية","name_en":"Glute bridge","dose":"12 reps","note_ar":"توقف ثانية في الأعلى.","note_en":"Pause one second at the top."},{"name_ar":"نقر الكعبين","name_en":"Supine heel taps","dose":"10 each side","note_ar":"زفير مع كل نزول.","note_en":"Exhale as each heel lowers."}]'::jsonb,
 4,'published','owned'),

('walking-cardio','كارديو المشي الذكي','Smart walking cardio','مشي متغير الإيقاع لرفع اللياقة بلا إجهاد للمفاصل.','Paced interval walking for steady aerobic fitness.','كل المستويات','All levels',25,
 '[{"name_ar":"إحماء بمشي هادئ","name_en":"Easy warm-up walk","dose":"5 minutes","note_ar":"تنفس من الأنف وخطوات طبيعية.","note_en":"Nasal breathing, easy stride."},{"name_ar":"مشي سريع متواصل","name_en":"Brisk pace interval","dose":"3 minutes x 4","note_ar":"تستطيع التحدث بجمل قصيرة فقط.","note_en":"Able to speak short sentences only."},{"name_ar":"مشي تعافٍ بين الجولات","name_en":"Recovery stroll","dose":"2 minutes x 3","note_ar":"أرخِ الكتفين وأعد النفس.","note_en":"Drop shoulders and reset breath."},{"name_ar":"صعود درج أو ميل خفيف","name_en":"Gentle incline or stairs","dose":"2 minutes","note_ar":"خطوات ثابتة بلا اندفاع.","note_en":"Steady steps without rushing."},{"name_ar":"تهدئة وإطالة الساقين","name_en":"Cool-down & calf stretch","dose":"3 minutes","note_ar":"أنهِ التمرين بطاقة أعلى من بدايته.","note_en":"Finish with more energy than you started."}]'::jsonb,
 5,'published','owned'),

('evening-wind-down','تهدئة المساء','Evening wind-down','حركات خفيفة وتنفس لتهيئة الجسم لنوم عميق.','Gentle release and breathwork to prepare for deep sleep.','كل المستويات','All levels',12,
 '[{"name_ar":"وضعية الطفل","name_en":"Child''s pose","dose":"60 seconds","note_ar":"اترك الكتفين يذوبان نحو الأرض.","note_en":"Let shoulders melt towards the floor."},{"name_ar":"إطالة الرقبة الجانبية","name_en":"Seated neck release","dose":"30s each side","note_ar":"بلا شد باليد، وزن الرأس يكفي.","note_en":"No pulling; weight of head is enough."},{"name_ar":"التواء العمود الفقري مستلقيًا","name_en":"Supine spinal twist","dose":"45s each side","note_ar":"الكتفان مستريحان على الأرض.","note_en":"Keep both shoulders heavy."},{"name_ar":"الساقان على الحائط","name_en":"Legs up the wall","dose":"3 minutes","note_ar":"أغلق عينيك وأرخِ الفك.","note_en":"Close your eyes and unclench your jaw."},{"name_ar":"تنفس 4-6 قبل النوم","name_en":"4-6 exhale breathing","dose":"2 minutes","note_ar":"شهيق 4 ثوانٍ، زفير 6 ثوانٍ.","note_en":"Inhale 4 seconds, exhale 6 seconds."}]'::jsonb,
 6,'published','owned');
