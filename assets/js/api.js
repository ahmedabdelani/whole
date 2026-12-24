import { CONFIG, isSupabaseConfigured } from "./config.js";
import {
  setCache,
  getCache,
  enqueueWrite,
  flushQueue,
  getPlanDetails,
  computeSubscriptionState,
  hasPaidAccessFromState,
  isFree,
  isWorksheetOpen,
  normaliseClientCode,
  scoreAssessment,
} from "./store.js";

// ── Seed data mirror (matches 0001..0009 migrations, used when Supabase is not yet configured) ──
const SANDBOX_KEY = "whole.sandbox.db.v1";
const SANDBOX_SESSION_KEY = "whole.sandbox.session.v1";

function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function makeCode(existingProfiles) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const taken = new Set(existingProfiles.map((p) => p.client_code));
  for (let tries = 0; tries < 500; tries++) {
    let code = "WHOLE-";
    for (let i = 0; i < 3; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    if (!taken.has(code)) return code;
  }
  return `WHOLE-${Math.floor(100 + Math.random() * 900)}`;
}

function defaultSettings() {
  return {
    id: 1,
    coach_email: "aahmd.bdalghny.135246@gmail.com",
    price_plus: 100,
    price_pro: 800,
    days_plus: 30,
    days_pro: 365,
    grace_days: 2,
    free_lessons: 2,
    pay_instapay: "01055686742",
    pay_wallet: "01055686742",
    pay_name: "WHOLE Coaching",
    whatsapp_number: "201055686742",
    whatsapp_message_ar:
      "مرحبًا كوتش، أنا {name} (كودي {code}). حوّلت مبلغ {amount} جنيه لاشتراك باقة {plan} في WHOLE.",
    whatsapp_message_en:
      "Hello Coach, I am {name} (code {code}). I transferred {amount} EGP for the {plan} plan on WHOLE.",
    updated_at: new Date().toISOString(),
  };
}

function buildSeedDb() {
  const now = new Date();
  const daysFromNow = (d) => new Date(now.getTime() + d * 86400000).toISOString();
  const coachId = "00000000-0000-4000-8000-000000000001";
  const demoClientId = "00000000-0000-4000-8000-000000000002";
  const graceClientId = "00000000-0000-4000-8000-000000000003";

  const dimensions = [
    { id: "body", title_ar: "الجسم", title_en: "Body", blurb_ar: "الحركة والقوة وشعورك بجسمك يوميًا.", blurb_en: "Movement, strength and how your body feels day to day.", sort: 1 },
    { id: "nutrition", title_ar: "الغذاء", title_en: "Nutrition", blurb_ar: "ما تأكله، ومدى ثبات طاقتك.", blurb_en: "What you eat, and how steady your energy is.", sort: 2 },
    { id: "sleep", title_ar: "النوم", title_en: "Sleep", blurb_ar: "كيف تنام وتستمر نومك وتستيقظ.", blurb_en: "How you fall asleep, stay asleep and wake up.", sort: 3 },
    { id: "mind", title_ar: "العقل", title_en: "Mind", blurb_ar: "تركيزك وهدوءك وقدرتك على الرجوع بعد يوم صعب.", blurb_en: "Focus, calm, and how you recover from a hard day.", sort: 4 },
    { id: "connection", title_ar: "العلاقات", title_en: "Connection", blurb_ar: "قربك من الناس الذين يهمّون.", blurb_en: "How close you are to the people who matter.", sort: 5 },
    { id: "purpose", title_ar: "الهدف", title_en: "Purpose", blurb_ar: "وضوح ما تعمل من أجله هذا الأسبوع.", blurb_en: "Clarity about what you are working towards this week.", sort: 6 },
  ];

  const assessment_questions = [
    { id: "q-body-1", dimension_id: "body", text_ar: "أتحرّك بجسمي بوعي في معظم الأيام.", text_en: "I move my body on purpose most days.", reverse: false, sort: 1, active: true },
    { id: "q-body-2", dimension_id: "body", text_ar: "أشعر بإنهاك جسدي قبل منتصف اليوم.", text_en: "I feel physically drained before the middle of the day.", reverse: true, sort: 2, active: true },
    { id: "q-nut-1", dimension_id: "nutrition", text_ar: "وجباتي تمنحني طاقة ثابتة خلال اليوم.", text_en: "My meals give me steady energy through the day.", reverse: false, sort: 1, active: true },
    { id: "q-nut-2", dimension_id: "nutrition", text_ar: "أتناول الخضار والبروتين في معظم الأيام.", text_en: "I eat vegetables and protein most days.", reverse: false, sort: 2, active: true },
    { id: "q-slp-1", dimension_id: "sleep", text_ar: "أستيقظ نشيطًا في معظم الصباحات.", text_en: "I wake up feeling rested most mornings.", reverse: false, sort: 1, active: true },
    { id: "q-slp-2", dimension_id: "sleep", text_ar: "أجد صعوبة في النوم أو أستيقظ متقطعًا في أغلب الليالي.", text_en: "I struggle to fall asleep or wake up repeatedly most nights.", reverse: true, sort: 2, active: true },
    { id: "q-mnd-1", dimension_id: "mind", text_ar: "أستطيع التركيز في مهمة واحدة دون تشتّت.", text_en: "I can focus on one task without drifting.", reverse: false, sort: 1, active: true },
    { id: "q-mnd-2", dimension_id: "mind", text_ar: "يبقى التوتر معي لساعات طويلة بعد يوم صعب.", text_en: "Stress stays with me for hours after a hard day.", reverse: true, sort: 2, active: true },
    { id: "q-con-1", dimension_id: "connection", text_ar: "أتواصل مع شخص يهمّني كل أسبوع.", text_en: "I talk to someone who matters to me every week.", reverse: false, sort: 1, active: true },
    { id: "q-con-2", dimension_id: "connection", text_ar: "أشعر أن هناك من يمكنني طلب المساعدة منه.", text_en: "I have someone I can ask for help.", reverse: false, sort: 2, active: true },
    { id: "q-pur-1", dimension_id: "purpose", text_ar: "أعرف ما أركّز عليه هذا الأسبوع.", text_en: "I know what I am focusing on this week.", reverse: false, sort: 1, active: true },
    { id: "q-pur-2", dimension_id: "purpose", text_ar: "أعمالي اليومية مرتبطة بشيء أكبر مني.", text_en: "My daily actions connect to something bigger.", reverse: false, sort: 2, active: true },
  ];

  const assessment_bands = [
    { id: "critical", min_score: 0, max_score: 39, label_ar: "يحتاج انتباهًا الآن", label_en: "Needs attention now", advice_ar: "ابدأ من {dimension} هذا الأسبوع، ودرسًا واحدًا فقط. لا تحاول إصلاح الستة معًا.", advice_en: "Start with {dimension} this week, and one lesson only. Do not try to fix all six at once.", sort: 1 },
    { id: "low", min_score: 40, max_score: 59, label_ar: "متوسط", label_en: "Low", advice_ar: "أقرب خطوة لك هي {dimension}: عادة واحدة صغيرة كل يوم لمدة أسبوعين.", advice_en: "Your nearest step is {dimension}: one small daily habit for two weeks.", sort: 2 },
    { id: "steady", min_score: 60, max_score: 74, label_ar: "ثابت", label_en: "Steady", advice_ar: "{dimension} هو أضعف الأبعاد عندك، وهو أيضًا أسرع ما يمكن تحسينه الآن.", advice_en: "{dimension} is your weakest dimension, and it is also the fastest one to improve right now.", sort: 3 },
    { id: "strong", min_score: 75, max_score: 100, label_ar: "قوي", label_en: "Strong", advice_ar: "أنت مستقر في الستة. الأضعف نسبيًا هو {dimension}، فثبّت العادات الحالية قبل أن تضيف.", advice_en: "You are steady across all six. The relatively weakest is {dimension}; keep the habits you have before adding more.", sort: 4 },
  ];

  const lessons = [
    {
      id: "why-whole", dimension_id: "body", week: 1, sort: 1, type: "video", minutes: 6,
      title_ar: "لماذا الكل، لا اللياقة وحدها", title_en: "Why the whole self, not just fitness",
      summary_ar: "لماذا يتوقف التقدم عندما تدرّب الجسم وتترك العقل.", summary_en: "Why training the body without the mind runs out of road.",
      body_ar: "معظم البرامج تطلب شيئًا واحدًا: جهدًا أكبر. هذا ينجح لثلاثة أسابيع، ثم يأتي النوم أو التوتر أو شهر صعب، فتسقط الخطة لأن شيئًا لم يكن يسندها.\n\nWHOLE ينظر إلى ستة أبعاد معًا: الجسم، الغذاء، النوم، العقل، العلاقات، والهدف. لا يُطلب منك أن تكون قويًا في الستة، بل أن تعرف أين أنت الآن.\n\nفي الأسبوع الأول لن تصلح شيئًا بالقوة. ستقيس فقط: كيف تتحرك، كيف تنام، ومتى تهبط طاقتك. القياس الصادق هو أول عمل حقيقي.\n\nخذ خمس دقائق بعد هذا الدرس لفتح التقييم الأول، ثم اكتب ثلاث مواقف صغيرة في ورقة أدلة الثقة. هذا يكفي تمامًا للأسبوع الأول.",
      body_en: "Most programmes ask for one thing: more effort. That works for three weeks. Then sleep, stress or a bad month arrives, and the plan collapses because nothing was holding it up.\n\nWHOLE looks at six dimensions at once: body, nutrition, sleep, mind, connection and purpose. You do not have to be strong in all six. You only have to know where you are.\n\nIn week one you will not force a transformation. You will measure: how you move, how you sleep, and when your energy drops. An honest measurement is the first real piece of work.\n\nTake five minutes after this lesson to complete your baseline assessment, then write three small entries in your Confidence Evidence Log. That is enough for week one.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "eight-week-map", dimension_id: "purpose", week: 2, sort: 2, type: "reading", minutes: 5,
      title_ar: "خريطة أسابيعك الثمانية", title_en: "Your eight-week map",
      summary_ar: "ما يطلبه كل أسبوع منك، وما يتركه لك.", summary_en: "What each week asks of you, and what it leaves out.",
      body_ar: "كل أسبوع له تركيز واحد وثلاثة أفعال يومية، ولا يُطلب غيرها. عندما تتراكم القوائم الطويلة يختفي الفعل الأول، لذلك نحذف الزائد قبل أن نبدأ.\n\nفي الأسابيع الأربعة الأولى نبني القاعدة: قياس صادق، نوم منتظم، طعام يثبّت الطاقة، وحركة خفيفة متكررة. في الأسابيع الأربعة التالية نوسّع الأثر: هدوء العقل، دعم العلاقات، الاستمرار تحت الضغط، وخطة التسعين يومًا.\n\nإذا ساء أسبوع بسبب عمل أو سفر أو مرض، لا تعيد البرنامج من أوله ولا تنتظر الاثنين القادم. انتقل للأسبوع التالي واحمل معك العادة الناقصة بحجم أصغر.\n\nالاستمرارية الهادئة تهزم الحماس المتقطع في كل مرة. افتح ورقة «من الفكرة إلى الفعل» هذا الأسبوع وطبقها على فكرة واحدة تعيقك.",
      body_en: "Each week has one focus and three daily actions. Nothing else is required. When checklists grow too long the first action disappears, so we cut the noise before we begin.\n\nIn the first four weeks we build the floor: an honest baseline, steady sleep, meals that hold energy, and repeatable movement. In the next four weeks we widen the foundation: mental recovery, supportive relationships, training through friction, and a ninety-day plan.\n\nIf a week goes badly because of work, travel or illness, you do not restart the programme and you do not wait for next Monday. Move to the next week and carry the unfinished habit at a smaller size.\n\nQuiet consistency beats bursts of motivation every time. Open the Thought-to-Action sheet this week and run it on a single thought that keeps slowing you down.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "sleep-first", dimension_id: "sleep", week: 3, sort: 3, type: "reading", minutes: 7,
      title_ar: "النوم هو الرافعة الأولى", title_en: "Sleep is the first lever",
      summary_ar: "كيف يغيّر ضبط ساعة واحدة قبل النوم طاقتك وقراراتك طوال اليوم.", summary_en: "How protecting one hour before bed changes your energy and decisions all day.",
      body_ar: "كثير من مشاكل الشهية والتشتت وضعف التمرين ليست مشاكل إرادة، بل ديون نوم متراكمة. ساعتان ناقصتان لثلاث ليالٍ كفيلتان برفع التوتر وإضعاف التركيز.\n\nلا تبدأ بمحاولة النوم مبكرًا فجأة بساعتين. ابدأ بتثبيت وقت الاستيقاظ، ثم اصنع ممرًا هادئًا طوله ثلاثون دقيقة قبل النوم: إضاءة أقل، شاشة بعيدة عن السرير، وتنفس بطيء.\n\nالكافيين المتأخر والوجبات الثقيلة قبل النوم بساعة يسرقان عمق النوم حتى لو نمت سبع ساعات. جرّب إيقاف الكافيين قبل موعد نومك بثماني ساعات لمدة أسبوع ولاحظ الفارق في أول ثلاثين دقيقة من صباحك.\n\nسجّل طاقتك الصباحية في التسجيل اليومي لسبعة أيام متصلة. البيانات البسيطة ستريك فورًا ما ينفعك وما يسرق نومك.",
      body_en: "Many struggles with cravings, focus and skipped workouts are not willpower failures—they are accumulated sleep debt. Losing two hours for three nights is enough to raise stress and blunt judgment.\n\nDo not try to pull bedtime earlier by two hours overnight. Start by anchoring your wake time, then build a calm thirty-minute landing strip before sleep: dimmer light, phone away from the bed, and slow breathing.\n\nLate caffeine and heavy meals an hour before bed steal sleep depth even when you stay in bed for seven hours. Try stopping caffeine eight hours before sleep for one week and watch the first thirty minutes of your morning.\n\nLog your morning energy in the daily check-in for seven straight days. Simple numbers will show you immediately what helps and what costs you rest.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "food-steady", dimension_id: "nutrition", week: 4, sort: 4, type: "video", minutes: 8,
      title_ar: "طعام يحفظ طاقتك ثابتة", title_en: "Food that holds your energy steady",
      summary_ar: "قاعدة بسيطة للوجبات بلا حرمان وبلا جداول معقدة.", summary_en: "A simple meal pattern without restriction or complicated charts.",
      body_ar: "النظام الغذائي القاسي يعمل فقط عندما يكون يومك مثاليًا. في الحياة الحقيقية تحتاج قاعدة تستطيع تطبيقها في المكتب وفي البيت وفي السفر.\n\nالقاعدة في WHOLE ثلاثية: بروتين واضح في كل وجبة، خضار أو ألياف تبطئ امتصاص السكر، وماء كافٍ قبل أن تخلط بين العطش والجوع.\n\nتناول وجبة واحدة يوميًا بدون شاشة. عندما تأكل وأنت تشاهد الهاتف تفقد إشارة الشبع الطبيعية وتنتهي الوجبة قبل أن تشعر بها.\n\nلا تبحث عن الكمال في سبع وجبات مثالية. ابدأ بإصلاح وجبة واحدة فقط هذا الأسبوع واجعلها متكررة وسهلة التحضير.",
      body_en: "Strict diets only work on ideal days. In real life you need a rule you can apply at the office, at home and while travelling.\n\nThe WHOLE rule has three parts: clear protein at every meal, vegetables or fibre to steady blood sugar, and enough water before thirst disguises itself as hunger.\n\nEat at least one meal a day without a screen. Eating while scrolling hides your natural fullness cues and ends the meal before you have noticed it.\n\nDo not chase seven perfect days. Fix a single meal this week and make it repeatable and easy to prepare.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "mind-reset", dimension_id: "mind", week: 5, sort: 5, type: "reading", minutes: 6,
      title_ar: "دقيقتان للرجوع إلى الهدوء", title_en: "Two minutes back to calm",
      summary_ar: "أدوات قصيرة تقطع حلقة التوتر قبل أن تتحول إلى إنهاك.", summary_en: "Short tools that interrupt the stress loop before it turns into burnout.",
      body_ar: "العقل المرهق لا يحتاج محاضرة طويلة عن الإيجابية؛ يحتاج إشارة جسدية سريعة تقول للجهاز العصبي إن الخطر انتهى.\n\nابدأ بالتنفس البطيء مع إطالة الزفير: شهيق هادئ لأربع ثوانٍ، وزفير ناعم لست ثوانٍ لمدة دقيقتين.\n\nالأداة الثانية هي التفريغ المكتوب: افتح اليوميات واكتب ثلاثة أسطر فقط—ما الذي يثقلني الآن، ما الذي أتحكم فيه، وما الخطوة التالية.\n\nطبّق «عقد الأسبوع» هذا الأسبوع واختر التزامًا واحدًا صغيرًا يحمي هدوءك اليومي.",
      body_en: "An overloaded mind does not need a long lecture about positivity; it needs a quick physical signal telling the nervous system the emergency has passed.\n\nStart with slow breathing that lengthens the exhale: a steady four-second inhale and a smooth six-second exhale for two minutes.\n\nThe second tool is a short written dump: open the journal and write three lines—what is weighing on me now, what is inside my control, and what single ten-minute step comes next.\n\nFill in your Weekly Action Contract this week and choose one small commitment that protects your daily calm.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "people-around", dimension_id: "connection", week: 6, sort: 6, type: "video", minutes: 7,
      title_ar: "الناس الذين يسندونك", title_en: "The people who hold you up",
      summary_ar: "لماذا يصعب التغيير في عزلة، وكيف تبني دائرة دعم صغيرة وصادقة.", summary_en: "Why change stalls in isolation, and how to build a small honest circle.",
      body_ar: "نحن نتبنى عادات الناس الذين نقضي معهم أغلب وقتنا. عندما تحاول تغيير نمط حياتك وحدك بصمت، يبدو كل تعثر وكأنه عيب شخصي.\n\nلا تحتاج جمهورًا كبيرًا ولا إعلانًا على وسائل التواصل. يكفي شخص واحد أو اثنان تثق بهما وتخبرهما بما تعمل عليه هذا الشهر.\n\nخصّص مكالمة أو لقاءً قصيرًا كل أسبوع مع شخص يهمّك، بلا شاشات وبحضور كامل.\n\nاستخدم ورقة «خطة الرجوع بعد التعثر» هذا الأسبوع واكتب اسم الشخص الذي ستراسله حين تشعر أنك على وشك التوقف.",
      body_en: "We absorb the habits of the people we spend the most time with. When you try to change your routine alone and in silence, every slip feels like a personal flaw.\n\nYou do not need a large audience or a public announcement. One or two trusted people who know what you are working on this month make the difference.\n\nSet aside one short call or walk each week with someone who matters, with full presence and no screens.\n\nUse the Setback Recovery Plan worksheet this week and write the name of the person you will message the moment you feel yourself drifting off track.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "body-again", dimension_id: "body", week: 7, sort: 7, type: "video", minutes: 8,
      title_ar: "التمرين في أسبوع يقاومك", title_en: "Training on a week that fights back",
      summary_ar: "كيف تحافظ على إيقاع الحركة حين يمتلئ الجدول وتقل الطاقة.", summary_en: "How to keep moving when the calendar fills up and energy drops.",
      body_ar: "الاختبار الحقيقي لبرنامج الحركة ليس الأسبوع الهادئ الذي تملك فيه ساعة فارغة، بل الأسبوع المزدحم الذي تغري فيه كل الظروف بالتأجيل.\n\nفي WHOLE نستخدم «الحد الأدنى المشرف»: إذا لم تستطع إكمال تمرين العشرين دقيقة، افعل عشر دقائق من الإحماء الصباحي أو المشي السريع.\n\nاحترم إشارات جسمك: التعب الطبيعي يزول بعد أول خمس دقائق من الحركة، أما الألم الحاد أو قلة النوم الشديدة فتطلب تمرين مرونة.\n\nجرّب أحد التمارين الستة في قسم «تدرّب» هذا الأسبوع وسجّل الدقائق ومستوى الجهد.",
      body_en: "The real test of a training habit is not the quiet week with a free hour; it is the crowded week when every circumstance invites you to skip.\n\nIn WHOLE we use the honourable minimum: if you cannot finish the twenty-minute session, do ten minutes of morning mobility or a brisk walk.\n\nRespect your body's signals: ordinary sluggishness fades after the first five minutes of movement, whereas sharp pain or severe sleep loss calls for mobility instead.\n\nPick one of the six sessions in Train this week and log your minutes and effort.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
    {
      id: "purpose-90", dimension_id: "purpose", week: 8, sort: 8, type: "reading", minutes: 6,
      title_ar: "خطتك للتسعين يومًا القادمة", title_en: "Your ninety-day plan",
      summary_ar: "كيف تحوّل الأسابيع الثمانية إلى أسلوب حياة ثابت ومقاس.", summary_en: "How to turn eight weeks into a steady, measurable way of living.",
      body_ar: "نهاية الأسبوع الثامن ليست نهاية الرحلة، بل اللحظة التي تتحول فيها من متابعة تعليمات إلى قيادة إيقاعك بنفسك.\n\nأعد التقييم الثاني الآن وقارنه بتقييم الأسبوع الأول. انظر إلى الأبعاد التي ارتفعت.\n\nافتح ورقة «خطة التسعين يومًا» وحدّد ثلاث محطات واضحة: ٣٠ و٦٠ و٩٠ يومًا.\n\nاحفظ عادة المراجعة الأسبوعية مرة كل أسبوع لمدة عشر دقائق، واحجز جلسة متابعة مع المدرب حين تحتاج ضبط المسار.",
      body_en: "The end of week eight is not the finish line; it is the moment you move from following instructions to leading your own rhythm.\n\nRetake the assessment now and compare it side by side with week one. Look at the dimensions that moved.\n\nOpen your 90-Day Growth Plan worksheet and set three clear checkpoints: 30, 60 and 90 days.\n\nKeep the ten-minute weekly review every week, and book a coaching session whenever you need to recalibrate.",
      video_path: null, image_path: null, status: "published", rights: "owned", rights_source: "",
    },
  ];

  const habits = [
    { id: "water", title_ar: "ماء قبل القهوة", title_en: "Water before coffee", sort: 1, active: true },
    { id: "walk", title_ar: "مشي 10 دقائق", title_en: "10-minute walk", sort: 2, active: true },
    { id: "breathe", title_ar: "تنفّس دقيقتين", title_en: "2-minute breathing", sort: 3, active: true },
    { id: "sleep", title_ar: "النوم قبل 11 مساءً", title_en: "Lights out by 11 pm", sort: 4, active: true },
    { id: "screen", title_ar: "وجبة بدون شاشة", title_en: "Screen-free meal", sort: 5, active: true },
  ];

  const workouts = [
    {
      id: "full-body-foundation", title_ar: "أساس الجسم الكامل", title_en: "Full-body foundation",
      summary_ar: "خمس حركات، دورتان، بدون أدوات.", summary_en: "Five movements, two rounds, no equipment.",
      level_ar: "مبتدئ", level_en: "Beginner", minutes: 20, sort: 1, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "قرفصاء بوزن الجسم", name_en: "Bodyweight squat", dose: "10 reps", note_ar: "الركبتان تتبعان أصابع القدم.", note_en: "Knees track over toes." },
        { name_ar: "ضغط مائل", name_en: "Incline push-up", dose: "8 reps", note_ar: "اليدان على طاولة أو حائط.", note_en: "Hands on a table or wall." },
        { name_ar: "ثني الورك", name_en: "Hip hinge", dose: "10 reps", note_ar: "الظهر مستقيم والصدر مفتوح.", note_en: "Back flat, chest proud." },
        { name_ar: "قرفصاء متبادلة", name_en: "Split squat", dose: "6 each side", note_ar: "استند إلى الحائط عند الحاجة.", note_en: "Hold a wall if needed." },
        { name_ar: "بلانك", name_en: "Plank", dose: "20 seconds", note_ar: "اضمم أضلاعك وتنفّس.", note_en: "Ribs down, breathe." },
      ],
    },
    {
      id: "morning-mobility", title_ar: "مرونة الصباح", title_en: "Morning mobility",
      summary_ar: "عشر دقائق لفك التيبس وتنشيط المفاصل.", summary_en: "Ten minutes to unlock stiffness and wake your joints.",
      level_ar: "كل المستويات", level_en: "All levels", minutes: 10, sort: 2, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "حركة القطة والبقرة", name_en: "Cat-cow flow", dose: "8 reps", note_ar: "حركة بطيئة مع التنفس.", note_en: "Move slowly with each breath." },
        { name_ar: "تدوير الكتفين", name_en: "Shoulder circles", dose: "10 each way", note_ar: "الرقبة مرتخية والكتفان بعيدان عن الأذنين.", note_en: "Keep neck relaxed." },
        { name_ar: "فتح الورك بالتناوب", name_en: "World's greatest stretch", dose: "5 each side", note_ar: "توقف لثانيتين في كل فتح.", note_en: "Pause two seconds in each twist." },
        { name_ar: "إطالة أوتار الركبة", name_en: "Standing hamstring sweep", dose: "8 each side", note_ar: "انحناء خفيف بدون شد مؤلم.", note_en: "Gentle reach, no forcing." },
        { name_ar: "تنفس عميق واقفًا", name_en: "Standing overhead reach", dose: "5 breaths", note_ar: "شهيق طويل وزفير بطيء.", note_en: "Long inhale, slow exhale." },
      ],
    },
    {
      id: "upper-body-strength", title_ar: "قوة الجزء العلوي", title_en: "Upper-body strength",
      summary_ar: "دفع وسحب وثبات للكتفين والذراعين.", summary_en: "Push, pull and shoulder stability with bodyweight.",
      level_ar: "متوسط", level_en: "Intermediate", minutes: 18, sort: 3, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "ضغط قياسي أو مائل", name_en: "Push-up (floor or incline)", dose: "10 reps", note_ar: "انزل ببطء وادفع بقوة.", note_en: "Controlled lower, strong press." },
        { name_ar: "سحب بمنشفة على الأرض", name_en: "Prone towel pull", dose: "10 reps", note_ar: "اقرب لوحي الكتف للخلف.", note_en: "Squeeze shoulder blades back." },
        { name_ar: "لمس الكتف في وضع البلانك", name_en: "Plank shoulder tap", dose: "12 taps", note_ar: "حافظ على ثبات الحوض.", note_en: "Keep hips steady." },
        { name_ar: "ترايسبس على كرسي ثابت", name_en: "Chair tricep dip", dose: "8 reps", note_ar: "المرفقان للخلف وليسا للخارج.", note_en: "Elbows track straight back." },
        { name_ar: "ملائكة الحائط", name_en: "Wall angels", dose: "10 reps", note_ar: "الظهر والمرفقان ملاصقان للحائط.", note_en: "Keep back and elbows against wall." },
      ],
    },
    {
      id: "core-stability", title_ar: "ثبات الجذع", title_en: "Core stability",
      summary_ar: "حماية أسفل الظهر وبناء قوة مركزية هادئة.", summary_en: "Lower-back protection and steady trunk control.",
      level_ar: "كل المستويات", level_en: "All levels", minutes: 15, sort: 4, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "ديد بج", name_en: "Dead bug", dose: "8 each side", note_ar: "أسفل الظهر ثابت على الأرض.", note_en: "Press lower back gently into floor." },
        { name_ar: "بيرد دوج", name_en: "Bird dog", dose: "8 each side", note_ar: "امتداد طويل دون تقويس الظهر.", note_en: "Reach long without arching." },
        { name_ar: "بلانك جانبي", name_en: "Side plank", dose: "20s each side", note_ar: "ارفع الورك في خط واحد.", note_en: "Lift hips into one straight line." },
        { name_ar: "جسر الألوية", name_en: "Glute bridge", dose: "12 reps", note_ar: "توقف ثانية في الأعلى.", note_en: "Pause one second at the top." },
        { name_ar: "نقر الكعبين", name_en: "Supine heel taps", dose: "10 each side", note_ar: "زفير مع كل نزول.", note_en: "Exhale as each heel lowers." },
      ],
    },
    {
      id: "walking-cardio", title_ar: "كارديو المشي الذكي", title_en: "Smart walking cardio",
      summary_ar: "مشي متغير الإيقاع لرفع اللياقة بلا إجهاد للمفاصل.", summary_en: "Paced interval walking for steady aerobic fitness.",
      level_ar: "كل المستويات", level_en: "All levels", minutes: 25, sort: 5, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "إحماء بمشي هادئ", name_en: "Easy warm-up walk", dose: "5 minutes", note_ar: "تنفس من الأنف وخطوات طبيعية.", note_en: "Nasal breathing, easy stride." },
        { name_ar: "مشي سريع متواصل", name_en: "Brisk pace interval", dose: "3 min x 4", note_ar: "تستطيع التحدث بجمل قصيرة فقط.", note_en: "Able to speak short sentences only." },
        { name_ar: "مشي تعافٍ بين الجولات", name_en: "Recovery stroll", dose: "2 min x 3", note_ar: "أرخِ الكتفين وأعد النفس.", note_en: "Drop shoulders and reset breath." },
        { name_ar: "صعود درج أو ميل خفيف", name_en: "Gentle incline or stairs", dose: "2 minutes", note_ar: "خطوات ثابتة بلا اندفاع.", note_en: "Steady steps without rushing." },
        { name_ar: "تهدئة وإطالة الساقين", name_en: "Cool-down & calf stretch", dose: "3 minutes", note_ar: "أنهِ التمرين بطاقة أعلى من بدايته.", note_en: "Finish with more energy than you started." },
      ],
    },
    {
      id: "evening-wind-down", title_ar: "تهدئة المساء", title_en: "Evening wind-down",
      summary_ar: "حركات خفيفة وتنفس لتهيئة الجسم لنوم عميق.", summary_en: "Gentle release and breathwork to prepare for deep sleep.",
      level_ar: "كل المستويات", level_en: "All levels", minutes: 12, sort: 6, status: "published", rights: "owned", rights_source: "",
      exercises: [
        { name_ar: "وضعية الطفل", name_en: "Child's pose", dose: "60 seconds", note_ar: "اترك الكتفين يذوبان نحو الأرض.", note_en: "Let shoulders melt towards floor." },
        { name_ar: "إطالة الرقبة الجانبية", name_en: "Seated neck release", dose: "30s each side", note_ar: "بلا شد باليد، وزن الرأس يكفي.", note_en: "No pulling; weight of head is enough." },
        { name_ar: "التواء العمود الفقري مستلقيًا", name_en: "Supine spinal twist", dose: "45s each side", note_ar: "الكتفان مستريحان على الأرض.", note_en: "Keep both shoulders heavy." },
        { name_ar: "الساقان على الحائط", name_en: "Legs up the wall", dose: "3 minutes", note_ar: "أغلق عينيك وأرخِ الفك.", note_en: "Close eyes and unclench jaw." },
        { name_ar: "تنفس 4-6 قبل النوم", name_en: "4-6 exhale breathing", dose: "2 minutes", note_ar: "شهيق 4 ثوانٍ، زفير 6 ثوانٍ.", note_en: "Inhale 4s, exhale 6s." },
      ],
    },
  ];

  const worksheets = [
    {
      id: "confidence-evidence", week: 1, sort: 1, active: true,
      title_ar: "سجل أدلة الثقة", title_en: "Confidence Evidence Log",
      intro_ar: "اكتب المواقف التي فعلت فيها شيئًا كنت خايفًا منه. الدليل أقوى من الشعور.",
      intro_en: "Write down the times you did something you were afraid of. Evidence beats feeling.",
      fields: [
        {
          key: "wins", type: "rows", min: 3, label_ar: "مواقف وأدلة", label_en: "Situations and evidence",
          help_ar: "ثلاثة مواقف على الأقل، ولو صغيرة.", help_en: "At least three situations, however small.",
          columns: [
            { key: "situation", type: "text", label_ar: "الموقف", label_en: "Situation" },
            { key: "did", type: "text", label_ar: "اللي عملته", label_en: "What I did" },
            { key: "evidence", type: "text", label_ar: "الدليل إنه نجح", label_en: "Evidence it worked" },
            { key: "felt", type: "scale", min: 1, max: 5, label_ar: "شعوري بعده", label_en: "How I felt after" },
          ],
        },
        { key: "pattern", type: "textarea", rows: 4, label_ar: "إيه القاسم المشترك بينهم؟", label_en: "What do these have in common?" },
      ],
    },
    {
      id: "thought-action", week: 2, sort: 2, active: true,
      title_ar: "من الفكرة إلى الفعل", title_en: "Thought-to-Action Sheet",
      intro_ar: "فكرة واحدة تضايقك، نفكّكها، ونطلع منها بخطوة.",
      intro_en: "One thought that bothers you: take it apart and leave with a step.",
      fields: [
        { key: "situation", type: "text", label_ar: "الموقف", label_en: "The situation" },
        { key: "thought", type: "textarea", rows: 3, label_ar: "الفكرة اللي جت في دماغك", label_en: "The thought that came" },
        { key: "feeling", type: "text", label_ar: "الشعور اللي جاء معاها", label_en: "The feeling that came with it" },
        { key: "evidence_for", type: "textarea", rows: 3, label_ar: "أدلة تؤيدها", label_en: "Evidence for it" },
        { key: "evidence_against", type: "textarea", rows: 3, label_ar: "أدلة تناقضها", label_en: "Evidence against it" },
        { key: "balanced", type: "textarea", rows: 3, label_ar: "فكرة أكثر توازنًا", label_en: "A more balanced thought" },
        { key: "next_action", type: "text", label_ar: "الخطوة القادمة", label_en: "The next action" },
        { key: "when", type: "date", label_ar: "هتعملها إمتى", label_en: "When I will do it" },
      ],
    },
    {
      id: "fear-ladder", week: 4, sort: 3, active: true,
      title_ar: "سلّم الخوف", title_en: "Fear Ladder",
      intro_ar: "ابدأ من أسهل درجة واطلع واحدة واحدة.",
      intro_en: "Start at the easiest rung and climb one at a time.",
      fields: [
        { key: "goal", type: "text", label_ar: "الهدف النهائي", label_en: "The goal at the top" },
        {
          key: "rungs", type: "rows", min: 5, label_ar: "درجات السلّم", label_en: "The rungs",
          help_ar: "خمس درجات على الأقل، من الأسهل للأصعب.", help_en: "At least five rungs, easiest to hardest.",
          columns: [
            { key: "situation", type: "text", label_ar: "الموقف اللي بخاف منه", label_en: "The situation I fear" },
            { key: "fear", type: "scale", min: 1, max: 10, label_ar: "مستوى الخوف", label_en: "Fear level" },
            { key: "first_step", type: "text", label_ar: "أول خطوة", label_en: "The first step" },
            { key: "target_date", type: "date", label_ar: "تاريخ مستهدف", label_en: "Target date" },
          ],
        },
      ],
    },
    {
      id: "weekly-contract", week: 5, sort: 4, active: true,
      title_ar: "عقد الأسبوع", title_en: "Weekly Action Contract",
      intro_ar: "التزام واحد لكل أسبوع، مكتوب ومحدد.",
      intro_en: "One commitment per week, written and specific.",
      fields: [
        {
          key: "contracts", type: "rows", min: 1, label_ar: "عقود الأسابيع", label_en: "Weekly contracts",
          columns: [
            { key: "week", type: "scale", min: 1, max: 8, label_ar: "الأسبوع", label_en: "Week" },
            { key: "commitment", type: "text", label_ar: "الالتزام", label_en: "The commitment" },
            { key: "why", type: "textarea", rows: 2, label_ar: "ليه مهم", label_en: "Why it matters" },
            { key: "when", type: "text", label_ar: "إمتى", label_en: "When" },
            { key: "where", type: "text", label_ar: "فين", label_en: "Where" },
            { key: "support", type: "text", label_ar: "مين يسندك", label_en: "Who supports me" },
            { key: "reward", type: "text", label_ar: "المكافأة", label_en: "The reward" },
          ],
        },
      ],
    },
    {
      id: "setback-plan", week: 6, sort: 5, active: true,
      title_ar: "خطة الرجوع بعد التعثر", title_en: "Setback Recovery Plan",
      intro_ar: "التعثر مش فشل. الخطة هي الفرق.",
      intro_en: "A setback is not a failure. The plan is the difference.",
      fields: [
        { key: "trigger", type: "textarea", rows: 3, label_ar: "إيه اللي عادة بيوقعك؟", label_en: "What usually knocks me off" },
        { key: "early_signs", type: "textarea", rows: 3, label_ar: "العلامات المبكرة", label_en: "Early signs" },
        { key: "what_i_do", type: "textarea", rows: 4, label_ar: "هعمل إيه بالظبط", label_en: "What I will do exactly" },
        { key: "who_i_tell", type: "text", label_ar: "هقول لمين", label_en: "Who I will tell" },
        { key: "what_i_say", type: "textarea", rows: 3, label_ar: "هقول لنفسي إيه", label_en: "What I will tell myself" },
        { key: "restart_on", type: "date", label_ar: "تاريخ الرجوع", label_en: "Restart date" },
      ],
    },
    {
      id: "growth-90", week: 8, sort: 6, active: true,
      title_ar: "خطة التسعين يومًا", title_en: "90-Day Growth Plan",
      intro_ar: "ثلاث محطات: ٣٠ و٦٠ و٩٠ يومًا.",
      intro_en: "Three checkpoints: 30, 60 and 90 days.",
      fields: [
        {
          key: "goals", type: "rows", min: 3, label_ar: "محطات الخطة", label_en: "The checkpoints",
          columns: [
            { key: "horizon", type: "text", label_ar: "المدة", label_en: "Horizon" },
            { key: "goal", type: "text", label_ar: "الهدف", label_en: "The goal" },
            { key: "evidence", type: "text", label_ar: "إزاي هعرف إنه حصل", label_en: "How I will know it happened" },
            { key: "first_action", type: "text", label_ar: "أول خطوة", label_en: "The first action" },
          ],
        },
        { key: "review_on", type: "date", label_ar: "تاريخ المراجعة", label_en: "Review date" },
      ],
    },
  ];

  return {
    app_settings: defaultSettings(),
    users: [
      { id: coachId, email: "aahmd.bdalghny.135246@gmail.com", password: "coach-password-123" },
      { id: demoClientId, email: "omar@example.com", password: "client-password-123" },
      { id: graceClientId, email: "salma@example.com", password: "client-password-123" },
    ],
    profiles: [
      {
        id: coachId, email: "aahmd.bdalghny.135246@gmail.com", full_name: "الكوتش أحمد", role: "coach",
        client_code: "WHOLE-CCH", requested_plan: null, requested_at: null, request_key: null, blocked: false,
        goal: null, focus: [], days_per_week: 4, preferred_time: "morning", locale: "ar",
        created_at: daysFromNow(-60), updated_at: now.toISOString(),
      },
      {
        id: demoClientId, email: "omar@example.com", full_name: "عمر حسن", role: "client",
        client_code: "WHOLE-VXV", requested_plan: "plus", requested_at: daysFromNow(-1), request_key: uuid(), blocked: false,
        goal: "نوم منتظم وثبات طاقة", focus: ["sleep", "body"], days_per_week: 3, preferred_time: "evening", locale: "ar",
        created_at: daysFromNow(-14), updated_at: now.toISOString(),
      },
      {
        id: graceClientId, email: "salma@example.com", full_name: "سلمى محمود", role: "client",
        client_code: "WHOLE-SLM", requested_plan: null, requested_at: null, request_key: null, blocked: false,
        goal: "هدوء العقل والانتظام في المشي", focus: ["mind", "nutrition"], days_per_week: 4, preferred_time: "morning", locale: "ar",
        created_at: daysFromNow(-35), updated_at: now.toISOString(),
      },
    ],
    dimensions,
    lessons,
    workouts,
    habits,
    assessment_questions,
    assessment_bands,
    worksheets,
    worksheet_answers: [],
    checkins: [
      { id: uuid(), user_id: demoClientId, day: daysFromNow(-1).slice(0, 10), mood: 4, energy: 3, note: "نوم أفضل بعد تقليل القهوة مساءً.", created_at: daysFromNow(-1) },
    ],
    lesson_progress: [
      { user_id: demoClientId, lesson_id: "why-whole", done: true, completed_at: daysFromNow(-10) },
      { user_id: salmaId(graceClientId), lesson_id: "why-whole", done: true, completed_at: daysFromNow(-30) },
      { user_id: salmaId(graceClientId), lesson_id: "eight-week-map", done: true, completed_at: daysFromNow(-22) },
    ],
    goals: [],
    journal_entries: [],
    habit_entries: [],
    assessments: [],
    workout_logs: [],
    reviews: [],
    coaching_requests: [
      { id: uuid(), user_id: demoClientId, topic: "مراجعة روتين النوم", preferred_at: daysFromNow(3), note: "أحتاج ضبط موعد النوم مع جدول العمل.", status: "open", created_at: daysFromNow(-1) },
    ],
    subscriptions: [
      { id: uuid(), user_id: graceClientId, plan: "plus", status: "active", starts_at: daysFromNow(-31), expires_at: daysFromNow(-1), cancelled_at: null, cancel_reason: null, created_at: daysFromNow(-31), updated_at: daysFromNow(-31) },
    ],
    payments: [
      { id: uuid(), user_id: graceClientId, plan: "plus", amount: 100, method: "instapay", status: "approved", request_id: uuid(), requested_at: daysFromNow(-31), approved_at: daysFromNow(-31), approved_by: coachId, cancelled_at: null, cancel_reason: null, note: null },
    ],
    client_notes: [{ user_id: demoClientId, body: "ملتزم بالتسجيل اليومي، التركيز القادم على النوم.", updated_at: daysFromNow(-2) }],
    notifications: [],
    push_subscriptions: [],
    session_slots: [
      { id: uuid(), starts_at: daysFromNow(2), minutes: 45, mode: "online", place: "Google Meet", status: "open", created_at: now.toISOString(), updated_at: now.toISOString() },
      { id: uuid(), starts_at: daysFromNow(4), minutes: 45, mode: "phone", place: "", status: "open", created_at: now.toISOString(), updated_at: now.toISOString() },
    ],
    sessions: [],
    session_notes: [],
    audit_log: [
      { id: 1, actor_id: coachId, actor_email: "aahmd.bdalghny.135246@gmail.com", action: "payment.approve", target_table: "payments", target_id: graceClientId, details: { plan: "plus", amount: 100 }, created_at: daysFromNow(-31) },
    ],
  };
}

function salmaId(id) {
  return id;
}

export function loadSandboxDb() {
  try {
    const raw = localStorage.getItem(SANDBOX_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {
    /* reset */
  }
  const db = buildSeedDb();
  saveSandboxDb(db);
  return db;
}

export function saveSandboxDb(db) {
  try {
    localStorage.setItem(SANDBOX_KEY, JSON.stringify(db));
  } catch (_) {
    /* ignore */
  }
}

export function getSandboxUserId() {
  try {
    return localStorage.getItem(SANDBOX_SESSION_KEY) || null;
  } catch {
    return null;
  }
}

export function setSandboxUserId(id) {
  try {
    if (id) localStorage.setItem(SANDBOX_SESSION_KEY, id);
    else localStorage.removeItem(SANDBOX_SESSION_KEY);
  } catch (_) {
    /* ignore */
  }
}

function sandboxIsCoach(db, uid) {
  const p = db.profiles.find((x) => x.id === uid);
  return Boolean(p && p.role === "coach" && p.email.toLowerCase() === db.app_settings.coach_email.toLowerCase());
}

function sandboxAudit(db, uid, action, target_table = null, target_id = null, details = {}) {
  const actor = db.profiles.find((p) => p.id === uid);
  const nextId = db.audit_log.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
  db.audit_log.unshift({
    id: nextId,
    actor_id: uid,
    actor_email: actor?.email || null,
    action,
    target_table,
    target_id,
    details,
    created_at: new Date().toISOString(),
  });
}

function sandboxSubState(db, uid) {
  const p = db.profiles.find((x) => x.id === uid);
  const subs = db.subscriptions
    .filter((s) => s.user_id === uid)
    .sort((a, b) => (b.status === "active") - (a.status === "active") || new Date(b.expires_at) - new Date(a.expires_at));
  return computeSubscriptionState(subs[0] || null, db.app_settings, new Date(), Boolean(p?.blocked));
}

function sandboxHasPaid(db, uid) {
  return hasPaidAccessFromState(sandboxSubState(db, uid));
}

// ── Real Supabase lazy client ───────────────────────────────────────────────
let sbClient = null;
export async function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (sbClient) return sbClient;
  const mod = await import("https://esm.sh/@supabase/supabase-js@2.45.4");
  sbClient = mod.createClient(CONFIG.supabase.url, CONFIG.supabase.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return sbClient;
}

async function cachedRead(cacheKey, fetcher) {
  try {
    const data = await fetcher();
    setCache(cacheKey, data);
    return { data, fromCache: false };
  } catch (err) {
    const cached = getCache(cacheKey);
    if (cached !== null) return { data: cached, fromCache: true };
    throw err;
  }
}

// ── Public & Shared Reads ───────────────────────────────────────────────────
export async function getSettings() {
  return cachedRead("settings", async () => {
    const sb = await getSupabase();
    if (!sb) return loadSandboxDb().app_settings;
    const { data, error } = await sb.from("app_settings").select("*").eq("id", 1).single();
    if (error) throw error;
    return data;
  });
}

export async function getDimensions() {
  return cachedRead("dimensions", async () => {
    const sb = await getSupabase();
    if (!sb) return [...loadSandboxDb().dimensions].sort((a, b) => a.sort - b.sort);
    const { data, error } = await sb.from("dimensions").select("*").order("sort", { ascending: true });
    if (error) throw error;
    return data || [];
  });
}

export async function getProfile(userId) {
  return cachedRead(`profile.${userId}`, async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      return db.profiles.find((p) => p.id === userId) || null;
    }
    const { data, error } = await sb.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error) throw error;
    return data;
  });
}

export async function ensureProfile() {
  const sb = await getSupabase();
  if (!sb) return;
  const { error } = await sb.rpc("ensure_profile");
  if (error) throw error;
}

export async function updateOwnProfile(patch) {
  const allowed = {};
  for (const k of ["full_name", "locale", "goal", "focus", "days_per_week", "preferred_time"]) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const p = db.profiles.find((x) => x.id === uid);
    if (!p) throw new Error("not signed in");
    Object.assign(p, allowed, { updated_at: new Date().toISOString() });
    saveSandboxDb(db);
    setCache(`profile.${uid}`, p);
    return p;
  }
  const { data: userData } = await sb.auth.getUser();
  const uid = userData?.user?.id;
  const { data, error } = await sb.from("profiles").update(allowed).eq("id", uid).select().single();
  if (error) throw error;
  setCache(`profile.${uid}`, data);
  return data;
}

// ── Money & Subscription State ──────────────────────────────────────────────
export async function getSubscriptionState(userId = null) {
  return cachedRead(`sub.${userId || "me"}`, async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      return sandboxSubState(db, userId || getSandboxUserId());
    }
    const { data, error } = await sb.rpc("subscription_state", userId ? { p_user: userId } : {});
    if (error) throw error;
    return data;
  });
}

export async function requestPlan(plan) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const p = db.profiles.find((x) => x.id === uid);
    if (!p) throw new Error("not signed in");
    if (p.blocked) throw new Error("account blocked");
    if (plan !== "plus" && plan !== "pro") throw new Error("unknown plan");
    p.requested_plan = plan;
    p.requested_at = new Date().toISOString();
    p.request_key = uuid();
    sandboxAudit(db, uid, "plan.request", "profiles", uid, { plan });
    saveSandboxDb(db);
    return { ok: true, plan };
  }
  const { data, error } = await sb.rpc("request_plan", { p_plan: plan });
  if (error) throw error;
  return data;
}

// ── Lessons, Media, Progress ────────────────────────────────────────────────
export async function getLessonCatalog() {
  return cachedRead("lesson_catalog", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const coach = sandboxIsCoach(db, uid);
      const paid = sandboxHasPaid(db, uid);
      return db.lessons
        .filter((l) => coach || l.status === "published")
        .sort((a, b) => a.sort - b.sort)
        .map((l) => ({
          id: l.id,
          dimension_id: l.dimension_id,
          week: l.week,
          sort: l.sort,
          type: l.type,
          minutes: l.minutes,
          title_ar: l.title_ar,
          title_en: l.title_en,
          summary_ar: l.summary_ar,
          summary_en: l.summary_en,
          image_path: l.image_path,
          status: l.status,
          rights: l.rights,
          is_open: coach || paid || isFree(l, db.app_settings),
        }));
    }
    const { data, error } = await sb.rpc("list_lesson_catalog");
    if (error) throw error;
    return data || [];
  });
}

export async function getLesson(id) {
  return cachedRead(`lesson.${id}`, async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const coach = sandboxIsCoach(db, uid);
      const paid = sandboxHasPaid(db, uid);
      const l = db.lessons.find((x) => x.id === id);
      if (!l) return null;
      if (!coach && (l.status !== "published" || (!paid && !isFree(l, db.app_settings)))) {
        return null; // mirrors lessons_read RLS policy
      }
      return { ...l };
    }
    const { data, error } = await sb.from("lessons").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  });
}

// Single storage access point (section 4.6)
export async function getSignedMediaUrl(bucket, path) {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) return path;
  const sb = await getSupabase();
  if (!sb) return null;
  if (bucket === CONFIG.storage.bucketImages) {
    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    return data?.publicUrl || null;
  }
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, CONFIG.storage.signedUrlSeconds);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function uploadMedia(bucket, path, file) {
  const sb = await getSupabase();
  if (!sb) {
    // Sandbox: store a local metadata path so coach editor shows the uploaded filename cleanly
    return path;
  }
  const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: true });
  if (error) throw error;
  return path;
}

export async function getLessonProgress() {
  return cachedRead("lesson_progress", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().lesson_progress.filter((r) => r.user_id === uid);
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb.from("lesson_progress").select("*").eq("user_id", u.user.id);
    if (error) throw error;
    return data || [];
  });
}

export async function setLessonDone(lessonId, done = true) {
  const payload = { lesson_id: lessonId, done, completed_at: done ? new Date().toISOString() : null };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const idx = db.lesson_progress.findIndex((r) => r.user_id === uid && r.lesson_id === lessonId);
      const row = { user_id: uid, ...payload };
      if (idx >= 0) db.lesson_progress[idx] = row;
      else db.lesson_progress.push(row);
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("lesson_progress").upsert({ user_id: u.user.id, ...payload });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`lesson:${lessonId}`, "lesson_progress", payload);
    return { ok: true, queued: true };
  }
}

// ── Workouts & Logs ─────────────────────────────────────────────────────────
export async function getWorkouts(includeDrafts = false) {
  return cachedRead(includeDrafts ? "workouts_all" : "workouts", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const coach = sandboxIsCoach(db, getSandboxUserId());
      return db.workouts
        .filter((w) => (includeDrafts && coach) || w.status === "published")
        .sort((a, b) => a.sort - b.sort);
    }
    let q = sb.from("workouts").select("*").order("sort", { ascending: true });
    if (!includeDrafts) q = q.eq("status", "published");
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  });
}

export async function getWorkoutLogs() {
  return cachedRead("workout_logs", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().workout_logs
        .filter((r) => r.user_id === uid)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("workout_logs")
      .select("*")
      .eq("user_id", u.user.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    return data || [];
  });
}

export async function addWorkoutLog({ workout_id, minutes, effort }) {
  const payload = { id: uuid(), workout_id, minutes: Number(minutes), effort: Number(effort), created_at: new Date().toISOString() };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      db.workout_logs.unshift({ user_id: uid, ...payload });
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("workout_logs").upsert({ user_id: u.user.id, ...payload });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`workout:${payload.id}`, "workout_log", payload);
    return { ok: true, queued: true };
  }
}

// ── Daily Tools: Checkins, Habits, Goals, Journal, Weekly Reviews ───────────
export async function getCheckins() {
  return cachedRead("checkins", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().checkins
        .filter((c) => c.user_id === uid)
        .sort((a, b) => b.day.localeCompare(a.day));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("checkins")
      .select("*")
      .eq("user_id", u.user.id)
      .order("day", { ascending: false })
      .limit(60);
    if (error) throw error;
    return data || [];
  });
}

export async function saveCheckin({ day, mood, energy, note }) {
  const d = day || new Date().toISOString().slice(0, 10);
  const payload = { day: d, mood: Number(mood), energy: Number(energy), note: note || "" };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const idx = db.checkins.findIndex((c) => c.user_id === uid && c.day === d);
      const row = { id: idx >= 0 ? db.checkins[idx].id : uuid(), user_id: uid, ...payload, created_at: new Date().toISOString() };
      if (idx >= 0) db.checkins[idx] = row;
      else db.checkins.unshift(row);
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("checkins").upsert({ user_id: u.user.id, ...payload }, { onConflict: "user_id,day" });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`checkin:${d}`, "checkin", payload);
    return { ok: true, queued: true };
  }
}

export async function getHabits(includeInactive = false) {
  return cachedRead(includeInactive ? "habits_all" : "habits", async () => {
    const sb = await getSupabase();
    if (!sb) {
      return loadSandboxDb().habits
        .filter((h) => includeInactive || h.active)
        .sort((a, b) => a.sort - b.sort);
    }
    let q = sb.from("habits").select("*").order("sort", { ascending: true });
    if (!includeInactive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  });
}

export async function getHabitEntries() {
  return cachedRead("habit_entries", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().habit_entries.filter((e) => e.user_id === uid);
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb.from("habit_entries").select("*").eq("user_id", u.user.id);
    if (error) throw error;
    return data || [];
  });
}

export async function toggleHabitEntry(habit_id, day, done) {
  const d = day || new Date().toISOString().slice(0, 10);
  const payload = { habit_id, day: d, done: Boolean(done) };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const idx = db.habit_entries.findIndex((e) => e.user_id === uid && e.habit_id === habit_id && e.day === d);
      if (idx >= 0) db.habit_entries[idx] = { user_id: uid, ...payload };
      else db.habit_entries.push({ user_id: uid, ...payload });
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb
      .from("habit_entries")
      .upsert({ user_id: u.user.id, ...payload }, { onConflict: "user_id,habit_id,day" });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`habit:${habit_id}:${d}`, "habit_entry", payload);
    return { ok: true, queued: true };
  }
}

export async function getGoals() {
  return cachedRead("goals", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().goals
        .filter((g) => g.user_id === uid)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb.from("goals").select("*").eq("user_id", u.user.id).order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  });
}

export async function upsertGoal(goal) {
  const payload = {
    id: goal.id || uuid(),
    label: goal.label,
    target: Math.max(1, Number(goal.target || 1)),
    progress: Math.max(0, Number(goal.progress || 0)),
    done: Boolean(goal.done),
    created_at: goal.created_at || new Date().toISOString(),
  };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const idx = db.goals.findIndex((g) => g.id === payload.id && g.user_id === uid);
      if (idx >= 0) db.goals[idx] = { user_id: uid, ...payload };
      else db.goals.unshift({ user_id: uid, ...payload });
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("goals").upsert({ user_id: u.user.id, ...payload });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`goal:${payload.id}`, "goal", payload);
    return { ok: true, queued: true };
  }
}

export async function deleteGoal(id) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    db.goals = db.goals.filter((g) => !(g.id === id && g.user_id === uid));
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.from("goals").delete().eq("id", id);
  if (error) throw error;
}

export async function getJournalEntries() {
  return cachedRead("journal", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().journal_entries
        .filter((j) => j.user_id === uid)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("journal_entries")
      .select("*")
      .eq("user_id", u.user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  });
}

export async function addJournalEntry(body) {
  const payload = { id: uuid(), body, created_at: new Date().toISOString() };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      db.journal_entries.unshift({ user_id: uid, ...payload });
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("journal_entries").upsert({ user_id: u.user.id, ...payload });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`journal:${payload.id}`, "journal", payload);
    return { ok: true, queued: true };
  }
}

export async function getReviews() {
  return cachedRead("reviews", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().reviews
        .filter((r) => r.user_id === uid)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("reviews")
      .select("*")
      .eq("user_id", u.user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  });
}

export async function addReview({ week, wins, drags, next }) {
  const payload = { id: uuid(), week: Number(week), wins: wins || "", drags: drags || "", next: next || "", created_at: new Date().toISOString() };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      db.reviews.unshift({ user_id: uid, ...payload });
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { data: u } = await sb.auth.getUser();
    const { error } = await sb.from("reviews").upsert({ user_id: u.user.id, ...payload });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite(`review:${payload.id}`, "review", payload);
    return { ok: true, queued: true };
  }
}

// ── Assessment ──────────────────────────────────────────────────────────────
export async function getAssessmentData() {
  return cachedRead("assessment_bundle", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const questions = db.assessment_questions.filter((q) => q.active).sort((a, b) => a.sort - b.sort);
      const bands = [...db.assessment_bands].sort((a, b) => a.sort - b.sort);
      const mine = db.assessments.filter((a) => a.user_id === uid);
      const draft = mine.find((a) => a.status === "draft") || null;
      const completed = mine
        .filter((a) => a.status === "complete")
        .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
      return { questions, bands, draft, completed };
    }
    const { data: u } = await sb.auth.getUser();
    const [qRes, bRes, aRes] = await Promise.all([
      sb.from("assessment_questions").select("*").eq("active", true).order("sort", { ascending: true }),
      sb.from("assessment_bands").select("*").order("sort", { ascending: true }),
      sb.from("assessments").select("*").eq("user_id", u.user.id).order("created_at", { ascending: false }),
    ]);
    if (qRes.error) throw qRes.error;
    if (bRes.error) throw bRes.error;
    if (aRes.error) throw aRes.error;
    const rows = aRes.data || [];
    return {
      questions: qRes.data || [],
      bands: bRes.data || [],
      draft: rows.find((a) => a.status === "draft") || null,
      completed: rows
        .filter((a) => a.status === "complete")
        .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at)),
    };
  });
}

export async function saveAssessmentDraft(answers) {
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const existing = db.assessments.find((a) => a.user_id === uid && a.status === "draft");
      if (existing) {
        existing.answers = { ...answers };
      } else {
        db.assessments.push({
          id: uuid(),
          user_id: uid,
          status: "draft",
          answers: { ...answers },
          scores: null,
          total: 0,
          advice: null,
          created_at: new Date().toISOString(),
          completed_at: null,
        });
      }
      saveSandboxDb(db);
      return { ok: true, queued: false };
    }
    const { error } = await sb.rpc("save_assessment_draft", { p_answers: answers });
    if (error) throw error;
    return { ok: true, queued: false };
  } catch {
    enqueueWrite("assessment:draft", "assessment_draft", { answers });
    return { ok: true, queued: true };
  }
}

export async function submitAssessment(answers) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const res = scoreAssessment(db.assessment_questions, db.dimensions, db.assessment_bands, answers);
    const now = new Date().toISOString();
    const draft = db.assessments.find((a) => a.user_id === uid && a.status === "draft");
    if (draft) {
      draft.status = "complete";
      draft.answers = { ...answers };
      draft.scores = res.scores;
      draft.total = res.total;
      draft.advice = res.advice;
      draft.completed_at = now;
      saveSandboxDb(db);
      return { ok: true, id: draft.id, ...res };
    }
    const row = {
      id: uuid(),
      user_id: uid,
      status: "complete",
      answers: { ...answers },
      scores: res.scores,
      total: res.total,
      advice: res.advice,
      created_at: now,
      completed_at: now,
    };
    db.assessments.push(row);
    saveSandboxDb(db);
    return { ok: true, id: row.id, ...res };
  }
  const { data, error } = await sb.rpc("submit_assessment", { p_answers: answers });
  if (error) throw error;
  return data;
}

// ── Worksheets ──────────────────────────────────────────────────────────────
export async function getWorksheets(includeInactive = false) {
  return cachedRead(includeInactive ? "worksheets_all" : "worksheets", async () => {
    const sb = await getSupabase();
    if (!sb) {
      return loadSandboxDb().worksheets
        .filter((w) => includeInactive || w.active)
        .sort((a, b) => a.sort - b.sort);
    }
    let q = sb.from("worksheets").select("*").order("sort", { ascending: true });
    if (!includeInactive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  });
}

export async function getMyWorksheetAnswers() {
  return cachedRead("my_worksheet_answers", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().worksheet_answers.filter((a) => a.user_id === uid);
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb.from("worksheet_answers").select("*").eq("user_id", u.user.id);
    if (error) throw error;
    return data || [];
  });
}

export async function saveWorksheetAnswers(worksheetId, answers, knownUpdatedAt = null) {
  const payload = { worksheet_id: worksheetId, answers, known_updated_at: knownUpdatedAt };
  try {
    const sb = await getSupabase();
    if (!sb) {
      const db = loadSandboxDb();
      const uid = getSandboxUserId();
      const ws = db.worksheets.find((w) => w.id === worksheetId);
      const paid = sandboxHasPaid(db, uid);
      if (!isWorksheetOpen(ws, db.lessons, db.app_settings, paid)) {
        throw new Error("worksheet is locked");
      }
      const existing = db.worksheet_answers.find((a) => a.user_id === uid && a.worksheet_id === worksheetId);
      if (existing && knownUpdatedAt && new Date(knownUpdatedAt) < new Date(existing.updated_at)) {
        return { ok: true, ignored: true, updated_at: existing.updated_at, queued: false };
      }
      const now = new Date().toISOString();
      if (existing) {
        existing.answers = answers;
        existing.updated_at = now;
      } else {
        db.worksheet_answers.push({ user_id: uid, worksheet_id: worksheetId, answers, updated_at: now });
      }
      saveSandboxDb(db);
      return { ok: true, ignored: false, updated_at: now, queued: false };
    }
    const { data, error } = await sb.rpc("save_worksheet_answers", {
      p_worksheet: worksheetId,
      p_answers: answers,
      p_known_updated_at: knownUpdatedAt,
    });
    if (error) throw error;
    return { ...data, queued: false };
  } catch (err) {
    if (String(err?.message || "").includes("locked")) throw err;
    enqueueWrite(`ws:${worksheetId}`, "worksheet_answers", payload);
    return { ok: true, queued: true, updated_at: new Date().toISOString() };
  }
}

// ── Coaching Requests & Sessions ────────────────────────────────────────────
export async function getCoachingRequests() {
  return cachedRead("coaching_requests", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      return loadSandboxDb().coaching_requests
        .filter((r) => r.user_id === uid)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("coaching_requests")
      .select("*")
      .eq("user_id", u.user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  });
}

export async function addCoachingRequest({ topic, preferred_at, note }) {
  const payload = { id: uuid(), topic, preferred_at: preferred_at || null, note: note || "", status: "open", created_at: new Date().toISOString() };
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    db.coaching_requests.unshift({ user_id: uid, ...payload });
    saveSandboxDb(db);
    return payload;
  }
  const { data: u } = await sb.auth.getUser();
  const { data, error } = await sb.from("coaching_requests").insert({ user_id: u.user.id, ...payload }).select().single();
  if (error) throw error;
  return data;
}

export async function getOpenSessionSlots() {
  return cachedRead("open_slots", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const now = Date.now();
      return loadSandboxDb().session_slots
        .filter((s) => s.status === "open" && new Date(s.starts_at).getTime() > now)
        .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    }
    const { data, error } = await sb
      .from("session_slots")
      .select("*")
      .eq("status", "open")
      .gt("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true });
    if (error) throw error;
    return data || [];
  });
}

export async function getMySessions() {
  return cachedRead("my_sessions", async () => {
    const sb = await getSupabase();
    if (!sb) {
      const uid = getSandboxUserId();
      const db = loadSandboxDb();
      return db.sessions
        .filter((s) => s.user_id === uid)
        .map((s) => {
          const slot = db.session_slots.find((x) => x.id === s.slot_id);
          return { ...s, mode: slot?.mode || "online", place: slot?.place || "" };
        })
        .sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
    }
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from("sessions")
      .select("*, session_slots(mode, place)")
      .eq("user_id", u.user.id)
      .order("starts_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((s) => ({
      ...s,
      mode: s.session_slots?.mode || "online",
      place: s.session_slots?.place || "",
    }));
  });
}

export async function bookSession(slotId, note = "") {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxHasPaid(db, uid)) throw new Error("paid plan required");
    const slot = db.session_slots.find((s) => s.id === slotId);
    if (!slot || slot.status !== "open" || new Date(slot.starts_at) <= new Date()) {
      throw new Error("slot is not available");
    }
    const id = uuid();
    db.sessions.unshift({
      id,
      slot_id: slot.id,
      user_id: uid,
      request_id: null,
      starts_at: slot.starts_at,
      minutes: slot.minutes,
      status: "requested",
      client_note: note || null,
      coach_feedback: null,
      decided_at: null,
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    slot.status = "booked";
    sandboxAudit(db, uid, "session.book", "sessions", id, { slot: slot.id });
    saveSandboxDb(db);
    return { ok: true, session: id };
  }
  const { data, error } = await sb.rpc("book_session", { p_slot: slotId, p_note: note || null });
  if (error) throw error;
  return data;
}

export async function cancelSession(sessionId) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new Error("no such session");
    if (!sandboxIsCoach(db, uid) && s.user_id !== uid) throw new Error("not your session");
    if (s.status !== "requested" && s.status !== "confirmed") return { ok: true, duplicate: true };
    s.status = "cancelled";
    s.updated_at = new Date().toISOString();
    if (s.slot_id && new Date(s.starts_at) > new Date()) {
      const slot = db.session_slots.find((x) => x.id === s.slot_id);
      if (slot) slot.status = "open";
    }
    sandboxAudit(db, uid, "session.cancel", "sessions", s.id, {});
    saveSandboxDb(db);
    return { ok: true };
  }
  const { data, error } = await sb.rpc("cancel_session", { p_session: sessionId });
  if (error) throw error;
  return data;
}

// ── Push & Nudge Preferences ────────────────────────────────────────────────
export async function getMyPushPreference() {
  const sb = await getSupabase();
  if (!sb) {
    const uid = getSandboxUserId();
    return loadSandboxDb().push_subscriptions.find((p) => p.user_id === uid) || null;
  }
  const { data: u } = await sb.auth.getUser();
  const { data } = await sb.from("push_subscriptions").select("*").eq("user_id", u.user.id).limit(1).maybeSingle();
  return data || null;
}

export async function savePushSubscription(endpoint, p256dh, auth, timezone) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const existing = db.push_subscriptions.find((p) => p.endpoint === endpoint);
    if (existing) {
      Object.assign(existing, { user_id: uid, p256dh, auth, timezone, updated_at: new Date().toISOString() });
    } else {
      db.push_subscriptions.push({
        id: uuid(), user_id: uid, endpoint, p256dh, auth,
        timezone: timezone || "Africa/Cairo", nudge_time: "19:00", nudge_enabled: true, last_sent_on: null,
      });
    }
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.rpc("save_push_subscription", {
    p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_timezone: timezone,
  });
  if (error) throw error;
}

export async function deletePushSubscription(endpoint) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    db.push_subscriptions = db.push_subscriptions.filter((p) => !(p.endpoint === endpoint && p.user_id === uid));
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.rpc("delete_push_subscription", { p_endpoint: endpoint });
  if (error) throw error;
}

export async function setNudgePreference(time, enabled, timezone) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    let row = db.push_subscriptions.find((p) => p.user_id === uid);
    if (!row) {
      row = {
        id: uuid(), user_id: uid, endpoint: `local://${uid}`, p256dh: "local", auth: "local",
        timezone: timezone || "Africa/Cairo", nudge_time: time || "19:00", nudge_enabled: Boolean(enabled), last_sent_on: null,
      };
      db.push_subscriptions.push(row);
    } else {
      if (time) row.nudge_time = time;
      if (enabled !== null && enabled !== undefined) row.nudge_enabled = Boolean(enabled);
      if (timezone) row.timezone = timezone;
    }
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.rpc("set_nudge", {
    p_time: time || null, p_enabled: enabled, p_timezone: timezone || null,
  });
  if (error) throw error;
}

export async function exportMyData() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    return {
      profile: db.profiles.find((p) => p.id === uid) || null,
      subscription: sandboxSubState(db, uid),
      payments: db.payments.filter((x) => x.user_id === uid),
      checkins: db.checkins.filter((x) => x.user_id === uid),
      progress: db.lesson_progress.filter((x) => x.user_id === uid),
      goals: db.goals.filter((x) => x.user_id === uid),
      journal: db.journal_entries.filter((x) => x.user_id === uid),
      habits: db.habit_entries.filter((x) => x.user_id === uid),
      assessments: db.assessments.filter((x) => x.user_id === uid),
      workouts: db.workout_logs.filter((x) => x.user_id === uid),
      reviews: db.reviews.filter((x) => x.user_id === uid),
      worksheets: db.worksheet_answers.filter((x) => x.user_id === uid),
      sessions: db.sessions.filter((x) => x.user_id === uid),
    };
  }
  const { data, error } = await sb.rpc("export_my_data");
  if (error) throw error;
  return data;
}

// ── Coach Admin APIs ────────────────────────────────────────────────────────
export async function getCoachRoster() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    return db.profiles
      .filter((p) => p.role === "client")
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((p) => {
        const cks = db.checkins.filter((c) => c.user_id === p.id).sort((a, b) => b.day.localeCompare(a.day));
        return {
          ...p,
          state: sandboxSubState(db, p.id),
          last_checkin: cks[0]?.day || null,
          lessons_done: db.lesson_progress.filter((l) => l.user_id === p.id && l.done).length,
        };
      });
  }
  const { data, error } = await sb.rpc("coach_roster");
  if (error) throw error;
  return data || [];
}

export async function getCoachDashboardCounts() {
  const sb = await getSupabase();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  if (!sb) {
    const db = loadSandboxDb();
    const roster = await getCoachRoster();
    const active = roster.filter((c) => ["active", "last_day"].includes(c.state.phase)).length;
    const grace = roster.filter((c) => c.state.phase === "grace").length;
    const revenueMonth = db.payments
      .filter((p) => p.status === "approved" && new Date(p.approved_at) >= monthStart)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const openRequests = db.coaching_requests.filter((r) => r.status === "open").length;
    const waitingSessions = db.sessions.filter((s) => s.status === "requested").length;
    return { active, grace, revenueMonth, openRequests, waitingSessions };
  }
  const [roster, payRes, reqRes, sesRes] = await Promise.all([
    getCoachRoster(),
    sb.from("payments").select("amount").eq("status", "approved").gte("approved_at", monthStart.toISOString()),
    sb.from("coaching_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
    sb.from("sessions").select("id", { count: "exact", head: true }).eq("status", "requested"),
  ]);
  return {
    active: roster.filter((c) => ["active", "last_day"].includes(c.state?.phase)).length,
    grace: roster.filter((c) => c.state?.phase === "grace").length,
    revenueMonth: (payRes.data || []).reduce((s, r) => s + Number(r.amount || 0), 0),
    openRequests: reqRes.count || 0,
    waitingSessions: sesRes.count || 0,
  };
}

export async function getCoachClientDetail(clientId) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const profile = db.profiles.find((p) => p.id === clientId);
    if (!profile) return null;
    const noteRow = db.client_notes.find((n) => n.user_id === clientId);
    const lessonsDoneRows = db.lesson_progress
      .filter((lp) => lp.user_id === clientId && lp.done)
      .map((lp) => {
        const l = db.lessons.find((x) => x.id === lp.lesson_id);
        return { ...lp, title_ar: l?.title_ar || lp.lesson_id, title_en: l?.title_en || lp.lesson_id, week: l?.week || 1 };
      });
    return {
      profile,
      notes: noteRow?.body || "",
      state: sandboxSubState(db, clientId),
      payments: db.payments.filter((x) => x.user_id === clientId).sort((a, b) => new Date(b.approved_at) - new Date(a.approved_at)),
      lessons_done: lessonsDoneRows.length,
      lessons_total: db.lessons.filter((l) => l.status === "published").length,
      lesson_progress: lessonsDoneRows,
      goals: db.goals.filter((g) => g.user_id === clientId),
      assessments: db.assessments
        .filter((a) => a.user_id === clientId && a.status === "complete")
        .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))
        .slice(0, 2),
      worksheets: db.worksheet_answers
        .filter((wa) => wa.user_id === clientId)
        .map((wa) => {
          const w = db.worksheets.find((x) => x.id === wa.worksheet_id);
          return { ...wa, title_ar: w?.title_ar || wa.worksheet_id, title_en: w?.title_en || wa.worksheet_id, week: w?.week || 1, fields: w?.fields || [] };
        }),
      sessions: db.sessions
        .filter((s) => s.user_id === clientId)
        .map((s) => ({
          ...s,
          private_note: db.session_notes.find((n) => n.session_id === s.id)?.body || "",
        }))
        .sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at)),
      checkins: db.checkins
        .filter((c) => c.user_id === clientId)
        .sort((a, b) => b.day.localeCompare(a.day))
        .slice(0, 30),
      last_checkin: db.checkins.filter((c) => c.user_id === clientId).sort((a, b) => b.day.localeCompare(a.day))[0]?.day || null,
      requests: db.coaching_requests.filter((r) => r.user_id === clientId).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
    };
  }
  const { data, error } = await sb.rpc("coach_client_detail", { p_client: clientId });
  if (error) throw error;
  return data;
}

export async function approvePlanRequest(clientId, method = "instapay", idempotencyKey = null) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const p = db.profiles.find((x) => x.id === clientId);
    if (!p) throw new Error("no such client");
    const plan = p.requested_plan || "plus";
    const { price, days } = getPlanDetails(plan, db.app_settings);
    const key = idempotencyKey || p.request_key || uuid();
    if (db.payments.some((pay) => pay.request_id === key)) {
      return { ...sandboxSubState(db, clientId), ok: true, duplicate: true };
    }
    const payId = uuid();
    const now = new Date();
    db.payments.unshift({
      id: payId, user_id: clientId, plan, amount: price, method: method || "manual", status: "approved",
      request_id: key, requested_at: p.requested_at, approved_at: now.toISOString(), approved_by: uid,
      cancelled_at: null, cancel_reason: null, note: null,
    });
    const active = db.subscriptions.find((s) => s.user_id === clientId && s.status === "active");
    let expiresAt;
    if (!active) {
      expiresAt = new Date(now.getTime() + days * 86400000).toISOString();
      db.subscriptions.unshift({
        id: uuid(), user_id: clientId, plan, status: "active",
        starts_at: now.toISOString(), expires_at: expiresAt, cancelled_at: null, cancel_reason: null,
        created_at: now.toISOString(), updated_at: now.toISOString(),
      });
    } else {
      const base = Math.max(new Date(active.expires_at).getTime(), now.getTime());
      expiresAt = new Date(base + days * 86400000).toISOString();
      active.plan = plan;
      active.expires_at = expiresAt;
      active.updated_at = now.toISOString();
    }
    p.requested_plan = null;
    p.requested_at = null;
    p.request_key = null;
    sandboxAudit(db, uid, "payment.approve", "payments", payId, { client: clientId, plan, amount: price, expires_at: expiresAt });
    saveSandboxDb(db);
    return { ...sandboxSubState(db, clientId), ok: true, duplicate: false, amount: price, plan };
  }
  const { data, error } = await sb.rpc("approve_plan_request", {
    p_client: clientId,
    p_method: method,
    p_idempotency: idempotencyKey,
  });
  if (error) throw error;
  return data;
}

export async function extendSubscription(clientId, days) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const now = new Date();
    const active = db.subscriptions.find((s) => s.user_id === clientId && s.status === "active");
    let expiresAt;
    if (!active) {
      const p = db.profiles.find((x) => x.id === clientId);
      expiresAt = new Date(now.getTime() + Number(days) * 86400000).toISOString();
      db.subscriptions.unshift({
        id: uuid(), user_id: clientId, plan: p?.requested_plan || "plus", status: "active",
        starts_at: now.toISOString(), expires_at: expiresAt, cancelled_at: null, cancel_reason: null,
        created_at: now.toISOString(), updated_at: now.toISOString(),
      });
    } else {
      const base = Math.max(new Date(active.expires_at).getTime(), now.getTime());
      expiresAt = new Date(base + Number(days) * 86400000).toISOString();
      active.expires_at = expiresAt;
      active.updated_at = now.toISOString();
    }
    sandboxAudit(db, uid, "subscription.extend", "subscriptions", clientId, { days: Number(days), expires_at: expiresAt });
    saveSandboxDb(db);
    return sandboxSubState(db, clientId);
  }
  const { data, error } = await sb.rpc("extend_subscription", { p_client: clientId, p_days: Number(days) });
  if (error) throw error;
  return data;
}

export async function cancelSubscription(clientId, reason) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const now = new Date().toISOString();
    db.subscriptions
      .filter((s) => s.user_id === clientId && s.status === "active")
      .forEach((s) => {
        s.status = "cancelled";
        s.cancelled_at = now;
        s.cancel_reason = reason || "cancelled by coach";
      });
    sandboxAudit(db, uid, "subscription.cancel", "subscriptions", clientId, { reason });
    saveSandboxDb(db);
    return sandboxSubState(db, clientId);
  }
  const { data, error } = await sb.rpc("cancel_subscription", { p_client: clientId, p_reason: reason || null });
  if (error) throw error;
  return data;
}

export async function refundPayment(paymentId, reason) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const pay = db.payments.find((p) => p.id === paymentId);
    if (!pay) throw new Error("no such payment");
    if (pay.status === "refunded") return { ok: true, duplicate: true };
    const now = new Date().toISOString();
    pay.status = "refunded";
    pay.cancelled_at = now;
    pay.cancel_reason = reason || "refunded by coach";
    db.subscriptions
      .filter((s) => s.user_id === pay.user_id && s.status === "active")
      .forEach((s) => {
        s.status = "cancelled";
        s.cancelled_at = now;
        s.cancel_reason = "payment refunded";
      });
    sandboxAudit(db, uid, "payment.refund", "payments", paymentId, { amount: pay.amount, reason });
    saveSandboxDb(db);
    return { ok: true, duplicate: false };
  }
  const { data, error } = await sb.rpc("refund_payment", { p_payment: paymentId, p_reason: reason || null });
  if (error) throw error;
  return data;
}

export async function setClientBlocked(clientId, blocked) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const p = db.profiles.find((x) => x.id === clientId);
    if (p) p.blocked = Boolean(blocked);
    sandboxAudit(db, uid, blocked ? "client.block" : "client.unblock", "profiles", clientId, {});
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.rpc("set_client_blocked", { p_client: clientId, p_blocked: Boolean(blocked) });
  if (error) throw error;
}

export async function setClientNotes(clientId, notes) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const row = db.client_notes.find((n) => n.user_id === clientId);
    if (row) {
      row.body = notes || "";
      row.updated_at = new Date().toISOString();
    } else {
      db.client_notes.push({ user_id: clientId, body: notes || "", updated_at: new Date().toISOString() });
    }
    sandboxAudit(db, uid, "client.notes", "client_notes", clientId, {});
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.rpc("set_client_notes", { p_client: clientId, p_notes: notes || "" });
  if (error) throw error;
}

export async function adminDeleteClient(clientId) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const target = db.profiles.find((p) => p.id === clientId);
    if (target?.role === "coach") throw new Error("cannot delete the coach");
    db.users = db.users.filter((u) => u.id !== clientId);
    db.profiles = db.profiles.filter((p) => p.id !== clientId);
    db.subscriptions = db.subscriptions.filter((s) => s.user_id !== clientId);
    db.payments = db.payments.filter((x) => x.user_id !== clientId);
    db.checkins = db.checkins.filter((x) => x.user_id !== clientId);
    db.lesson_progress = db.lesson_progress.filter((x) => x.user_id !== clientId);
    db.goals = db.goals.filter((x) => x.user_id !== clientId);
    db.journal_entries = db.journal_entries.filter((x) => x.user_id !== clientId);
    db.habit_entries = db.habit_entries.filter((x) => x.user_id !== clientId);
    db.assessments = db.assessments.filter((x) => x.user_id !== clientId);
    db.workout_logs = db.workout_logs.filter((x) => x.user_id !== clientId);
    db.reviews = db.reviews.filter((x) => x.user_id !== clientId);
    db.worksheet_answers = db.worksheet_answers.filter((x) => x.user_id !== clientId);
    db.sessions = db.sessions.filter((x) => x.user_id !== clientId);
    db.client_notes = db.client_notes.filter((x) => x.user_id !== clientId);
    db.coaching_requests = db.coaching_requests.filter((x) => x.user_id !== clientId);
    sandboxAudit(db, uid, "client.delete", "profiles", clientId, { code: target?.client_code });
    saveSandboxDb(db);
    return { ok: true };
  }
  const { data, error } = await sb.functions.invoke("admin-delete-user", { body: { user_id: clientId } });
  if (error) throw error;
  return data;
}

export async function getAllPayments() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    return db.payments
      .map((pay) => {
        const p = db.profiles.find((x) => x.id === pay.user_id);
        return { ...pay, client_name: p?.full_name || p?.email || "—", client_code: p?.client_code || "—" };
      })
      .sort((a, b) => new Date(b.approved_at) - new Date(a.approved_at));
  }
  const { data, error } = await sb
    .from("payments")
    .select("*, profiles!payments_user_id_fkey(full_name, email, client_code)")
    .order("approved_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []).map((r) => ({
    ...r,
    client_name: r.profiles?.full_name || r.profiles?.email || "—",
    client_code: r.profiles?.client_code || "—",
  }));
}

export async function findClientByCode(rawCode) {
  const target = normaliseClientCode(rawCode);
  if (!target) return null;
  const roster = await getCoachRoster();
  return roster.find((c) => normaliseClientCode(c.client_code) === target) || null;
}

// ── Coach Content Management ────────────────────────────────────────────────
export async function getAllLessonsForCoach() {
  const sb = await getSupabase();
  if (!sb) {
    return [...loadSandboxDb().lessons].sort((a, b) => a.sort - b.sort);
  }
  const { data, error } = await sb.from("lessons").select("*").order("sort", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveLesson(lesson) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const idx = db.lessons.findIndex((l) => l.id === lesson.id);
    const now = new Date().toISOString();
    const clean = { ...lesson, updated_at: now, created_at: lesson.created_at || now };
    if (idx >= 0) db.lessons[idx] = clean;
    else db.lessons.push(clean);
    sandboxAudit(db, uid, "content.lesson.save", "lessons", null, { id: lesson.id, status: lesson.status, rights: lesson.rights });
    saveSandboxDb(db);
    return clean;
  }
  const { data, error } = await sb.from("lessons").upsert(lesson).select().single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.lesson.save", p_target_table: "lessons", p_details: { id: lesson.id, status: lesson.status, rights: lesson.rights } });
  return data;
}

export async function deleteLesson(id) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    db.lessons = db.lessons.filter((l) => l.id !== id);
    sandboxAudit(db, uid, "content.lesson.delete", "lessons", null, { id });
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.from("lessons").delete().eq("id", id);
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.lesson.delete", p_target_table: "lessons", p_details: { id } });
}

export async function saveWorkout(workout) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const idx = db.workouts.findIndex((w) => w.id === workout.id);
    if (idx >= 0) db.workouts[idx] = { ...workout };
    else db.workouts.push({ ...workout });
    sandboxAudit(db, uid, "content.workout.save", "workouts", null, { id: workout.id, status: workout.status });
    saveSandboxDb(db);
    return workout;
  }
  const { data, error } = await sb.from("workouts").upsert(workout).select().single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.workout.save", p_target_table: "workouts", p_details: { id: workout.id } });
  return data;
}

export async function saveDimension(dim) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const idx = db.dimensions.findIndex((d) => d.id === dim.id);
    if (idx >= 0) db.dimensions[idx] = { ...dim };
    else db.dimensions.push({ ...dim });
    sandboxAudit(db, uid, "content.dimension.save", "dimensions", null, { id: dim.id });
    saveSandboxDb(db);
    return dim;
  }
  const { data, error } = await sb.from("dimensions").upsert(dim).select().single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.dimension.save", p_target_table: "dimensions", p_details: { id: dim.id } });
  return data;
}

export async function saveHabit(habit) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const idx = db.habits.findIndex((h) => h.id === habit.id);
    if (idx >= 0) db.habits[idx] = { ...habit };
    else db.habits.push({ ...habit });
    sandboxAudit(db, uid, "content.habit.save", "habits", null, { id: habit.id });
    saveSandboxDb(db);
    return habit;
  }
  const { data, error } = await sb.from("habits").upsert(habit).select().single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.habit.save", p_target_table: "habits", p_details: { id: habit.id } });
  return data;
}

export async function getAllQuestionsForCoach() {
  const sb = await getSupabase();
  if (!sb) return [...loadSandboxDb().assessment_questions].sort((a, b) => a.sort - b.sort);
  const { data, error } = await sb.from("assessment_questions").select("*").order("sort", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveQuestion(q) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const item = { ...q, id: q.id || uuid() };
    const idx = db.assessment_questions.findIndex((x) => x.id === item.id);
    if (idx >= 0) db.assessment_questions[idx] = item;
    else db.assessment_questions.push(item);
    sandboxAudit(db, uid, "content.question.save", "assessment_questions", null, { id: item.id, reverse: item.reverse });
    saveSandboxDb(db);
    return item;
  }
  const { data, error } = await sb.from("assessment_questions").upsert(q).select().single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.question.save", p_target_table: "assessment_questions", p_details: { id: data.id } });
  return data;
}

export async function saveWorksheetMeta(ws) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const idx = db.worksheets.findIndex((x) => x.id === ws.id);
    if (idx >= 0) db.worksheets[idx] = { ...db.worksheets[idx], ...ws, updated_at: new Date().toISOString() };
    sandboxAudit(db, uid, "content.worksheet.save", "worksheets", null, { id: ws.id, active: ws.active });
    saveSandboxDb(db);
    return db.worksheets[idx];
  }
  const { data, error } = await sb
    .from("worksheets")
    .update({ title_ar: ws.title_ar, title_en: ws.title_en, intro_ar: ws.intro_ar, intro_en: ws.intro_en, active: ws.active })
    .eq("id", ws.id)
    .select()
    .single();
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "content.worksheet.save", p_target_table: "worksheets", p_details: { id: ws.id, active: ws.active } });
  return data;
}

export async function getAllWorksheetAnswersForCoach() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    return db.worksheet_answers.map((wa) => {
      const p = db.profiles.find((x) => x.id === wa.user_id);
      return { ...wa, client_name: p?.full_name || p?.email || "—", client_code: p?.client_code || "—" };
    });
  }
  const { data, error } = await sb
    .from("worksheet_answers")
    .select("*, profiles!worksheet_answers_user_id_fkey(full_name, email, client_code)");
  if (error) throw error;
  return (data || []).map((r) => ({
    ...r,
    client_name: r.profiles?.full_name || r.profiles?.email || "—",
    client_code: r.profiles?.client_code || "—",
  }));
}

// ── Coach Availability & Sessions ───────────────────────────────────────────
export async function getCoachSlots() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    return db.session_slots
      .map((slot) => {
        const ses = db.sessions.find((s) => s.slot_id === slot.id && s.status !== "cancelled" && s.status !== "declined");
        const client = ses ? db.profiles.find((p) => p.id === ses.user_id) : null;
        return { ...slot, client_name: client?.full_name || client?.email || null };
      })
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  }
  const { data, error } = await sb
    .from("session_slots")
    .select("*, sessions(status, user_id, profiles!sessions_user_id_fkey(full_name, email))")
    .order("starts_at", { ascending: true });
  if (error) throw error;
  return (data || []).map((slot) => {
    const activeSes = (slot.sessions || []).find((s) => s.status !== "cancelled" && s.status !== "declined");
    return { ...slot, client_name: activeSes?.profiles?.full_name || activeSes?.profiles?.email || null };
  });
}

export async function createSessionSlots({ starts_at, minutes, mode, place, repeatWeeks = 1 }) {
  const rows = [];
  const base = new Date(starts_at);
  const count = Math.max(1, Math.min(24, Number(repeatWeeks || 1)));
  for (let i = 0; i < count; i++) {
    rows.push({
      starts_at: new Date(base.getTime() + i * 7 * 86400000).toISOString(),
      minutes: Number(minutes || 45),
      mode: mode || "online",
      place: place || "",
      status: "open",
    });
  }
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    let created = 0;
    for (const r of rows) {
      if (!db.session_slots.some((s) => new Date(s.starts_at).getTime() === new Date(r.starts_at).getTime())) {
        db.session_slots.push({ id: uuid(), ...r, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
        created++;
      }
    }
    sandboxAudit(db, uid, "availability.add", "session_slots", null, { created });
    saveSandboxDb(db);
    return { created };
  }
  const { error } = await sb.from("session_slots").upsert(rows, { onConflict: "starts_at", ignoreDuplicates: true });
  if (error) throw error;
  await sb.rpc("log_audit", { p_action: "availability.add", p_target_table: "session_slots", p_details: { count } });
  return { created: count };
}

export async function updateSlotStatus(slotId, status) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const s = db.session_slots.find((x) => x.id === slotId);
    if (s) s.status = status;
    sandboxAudit(db, uid, "availability.status", "session_slots", slotId, { status });
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.from("session_slots").update({ status }).eq("id", slotId);
  if (error) throw error;
}

export async function deleteSlot(slotId) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const s = db.session_slots.find((x) => x.id === slotId);
    if (s?.status === "booked") throw new Error("slot is booked");
    db.session_slots = db.session_slots.filter((x) => x.id !== slotId);
    sandboxAudit(db, uid, "availability.delete", "session_slots", slotId, {});
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.from("session_slots").delete().eq("id", slotId).neq("status", "booked");
  if (error) throw error;
}

export async function getCoachSessions() {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    return db.sessions
      .map((s) => {
        const p = db.profiles.find((x) => x.id === s.user_id);
        const slot = db.session_slots.find((x) => x.id === s.slot_id);
        const note = db.session_notes.find((x) => x.session_id === s.id);
        return {
          ...s,
          client_name: p?.full_name || p?.email || "—",
          client_code: p?.client_code || "—",
          mode: slot?.mode || "online",
          private_note: note?.body || "",
        };
      })
      .sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
  }
  const { data, error } = await sb
    .from("sessions")
    .select("*, profiles!sessions_user_id_fkey(full_name, email, client_code), session_slots(mode), session_notes(body)")
    .order("starts_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((s) => ({
    ...s,
    client_name: s.profiles?.full_name || s.profiles?.email || "—",
    client_code: s.profiles?.client_code || "—",
    mode: s.session_slots?.mode || "online",
    private_note: s.session_notes?.body || "",
  }));
}

export async function decideSession(sessionId, accept, reason = "") {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s) throw new Error("no such session");
    if (s.status !== "requested") return { ok: true, duplicate: true, status: s.status };
    s.status = accept ? "confirmed" : "declined";
    s.decided_at = new Date().toISOString();
    if (!accept && reason) s.coach_feedback = reason;
    if (!accept && s.slot_id) {
      const slot = db.session_slots.find((x) => x.id === s.slot_id);
      if (slot) slot.status = "open";
    }
    sandboxAudit(db, uid, accept ? "session.confirm" : "session.decline", "sessions", sessionId, { reason });
    saveSandboxDb(db);
    return { ok: true, duplicate: false, status: s.status };
  }
  const { data, error } = await sb.rpc("decide_session", {
    p_session: sessionId,
    p_accept: Boolean(accept),
    p_reason: reason || null,
  });
  if (error) throw error;
  return data;
}

export async function completeSession(sessionId, feedback, privateNote = "") {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const s = db.sessions.find((x) => x.id === sessionId);
    if (!s || (s.status !== "requested" && s.status !== "confirmed")) throw new Error("session is not open");
    s.status = "completed";
    s.completed_at = new Date().toISOString();
    s.coach_feedback = feedback || "";
    const existing = db.session_notes.find((n) => n.session_id === sessionId);
    if (existing) {
      existing.body = privateNote || "";
      existing.updated_at = new Date().toISOString();
    } else if (privateNote) {
      db.session_notes.push({ session_id: sessionId, body: privateNote, updated_at: new Date().toISOString() });
    }
    sandboxAudit(db, uid, "session.complete", "sessions", sessionId, {});
    saveSandboxDb(db);
    return { ok: true };
  }
  const { data, error } = await sb.rpc("complete_session", {
    p_session: sessionId,
    p_feedback: feedback || "",
    p_private: privateNote || null,
  });
  if (error) throw error;
  return data;
}

export async function updateCoachingRequestStatus(requestId, status) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const r = db.coaching_requests.find((x) => x.id === requestId);
    if (r) r.status = status;
    sandboxAudit(db, uid, "coaching_request.status", "coaching_requests", requestId, { status });
    saveSandboxDb(db);
    return;
  }
  const { error } = await sb.from("coaching_requests").update({ status }).eq("id", requestId);
  if (error) throw error;
}

// ── Reports, Notifications, Settings, Audit, Export ─────────────────────────
export async function getCoachReport(fromDate, toDate) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    const from = new Date(fromDate + "T00:00:00Z");
    const to = new Date(toDate + "T23:59:59Z");
    const clients = db.profiles.filter((p) => p.role === "client");
    const active_clients = clients.filter((p) =>
      ["active", "last_day", "grace"].includes(sandboxSubState(db, p.id).phase),
    ).length;
    const inRangePays = db.payments.filter(
      (p) => p.status === "approved" && new Date(p.approved_at) >= from && new Date(p.approved_at) <= to,
    );
    const revenue = inRangePays.reduce((s, p) => s + Number(p.amount || 0), 0);

    const byUser = {};
    db.payments.filter((p) => p.status === "approved").forEach((p) => {
      byUser[p.user_id] = (byUser[p.user_id] || 0) + 1;
    });
    const payers = Object.values(byUser);
    const renewal_rate = payers.length ? Math.round((100 * payers.filter((n) => n > 1).length) / payers.length) : 0;

    const lessonCounts = {};
    db.lesson_progress.filter((lp) => lp.done).forEach((lp) => {
      lessonCounts[lp.lesson_id] = (lessonCounts[lp.lesson_id] || 0) + 1;
    });
    const topLessonId = Object.entries(lessonCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const topLesson = db.lessons.find((l) => l.id === topLessonId);
    const learners = new Set(db.lesson_progress.map((lp) => lp.user_id)).size;
    const pubLessons = Math.max(1, db.lessons.filter((l) => l.status === "published").length);
    const doneTotal = db.lesson_progress.filter((lp) => lp.done).length;
    const completion_rate = learners ? Math.round((100 * doneTotal) / (learners * pubLessons)) : 0;

    return {
      active_clients,
      total_clients: clients.length,
      revenue,
      payments_count: inRangePays.length,
      renewal_rate,
      most_opened: topLesson?.title_en || null,
      most_opened_ar: topLesson?.title_ar || null,
      completion_rate,
    };
  }
  const { data, error } = await sb.rpc("coach_report", { p_from: fromDate, p_to: toDate });
  if (error) throw error;
  return data;
}

export async function getNotifications() {
  const sb = await getSupabase();
  if (!sb) {
    return [...loadSandboxDb().notifications].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  const { data, error } = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data || [];
}

export async function queueNotification({ title_ar, title_en, body_ar, body_en, user_id, url, scheduled_at }) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    const id = uuid();
    db.notifications.unshift({
      id, title_ar, title_en, body_ar, body_en,
      url: url || "/app",
      audience: user_id ? "one" : "all",
      user_id: user_id || null,
      scheduled_at: scheduled_at || new Date().toISOString(),
      sent_at: null,
      created_by: uid,
      created_at: new Date().toISOString(),
    });
    sandboxAudit(db, uid, "notification.queue", "notifications", id, { audience: user_id ? "one" : "all", at: scheduled_at });
    saveSandboxDb(db);
    return id;
  }
  const { data, error } = await sb.rpc("queue_notification", {
    p_title_ar: title_ar,
    p_title_en: title_en,
    p_body_ar: body_ar,
    p_body_en: body_en,
    p_user: user_id || null,
    p_url: url || "/app",
    p_send_at: scheduled_at || null,
  });
  if (error) throw error;
  return data;
}

export async function updateSettings(patch) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    Object.assign(db.app_settings, patch, { updated_at: new Date().toISOString() });
    sandboxAudit(db, uid, "settings.update", "app_settings", null, patch);
    saveSandboxDb(db);
    setCache("settings", db.app_settings);
    return db.app_settings;
  }
  const { data, error } = await sb.rpc("update_settings", { p: patch });
  if (error) throw error;
  setCache("settings", data);
  return data;
}

export async function getAuditLog() {
  const sb = await getSupabase();
  if (!sb) return [...loadSandboxDb().audit_log];
  const { data, error } = await sb.from("audit_log").select("*").order("created_at", { ascending: false }).limit(250);
  if (error) throw error;
  return data || [];
}

export async function exportAllData(format = "json") {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    const uid = getSandboxUserId();
    if (!sandboxIsCoach(db, uid)) throw new Error("coach only");
    sandboxAudit(db, uid, "export.backup", "audit_log", null, { format });
    saveSandboxDb(db);
    return {
      generated_at: new Date().toISOString(),
      profiles: db.profiles,
      subscriptions: db.subscriptions,
      payments: db.payments,
      checkins: db.checkins,
      progress: db.lesson_progress,
      goals: db.goals,
      journal: db.journal_entries,
      assessments: db.assessments,
      workouts: db.workout_logs,
      reviews: db.reviews,
      habit_entries: db.habit_entries,
      worksheets: db.worksheet_answers,
      sessions: db.sessions,
      session_notes: db.session_notes,
      client_notes: db.client_notes,
      coaching_requests: db.coaching_requests,
      notifications: db.notifications,
      settings: db.app_settings,
      audit: db.audit_log,
    };
  }
  const { data, error } = await sb.rpc("export_all_data");
  if (error) throw error;
  if (format !== "json") {
    await sb.rpc("log_audit", { p_action: "export.backup", p_target_table: "audit_log", p_details: { format } });
  }
  return data;
}

// ── Offline Queue Replay ────────────────────────────────────────────────────
export async function syncOfflineQueue() {
  return flushQueue(async (item) => {
    switch (item.op) {
      case "checkin":
        await saveCheckin(item.payload);
        break;
      case "habit_entry":
        await toggleHabitEntry(item.payload.habit_id, item.payload.day, item.payload.done);
        break;
      case "goal":
        await upsertGoal(item.payload);
        break;
      case "journal":
        await addJournalEntry(item.payload.body);
        break;
      case "review":
        await addReview(item.payload);
        break;
      case "lesson_progress":
        await setLessonDone(item.payload.lesson_id, item.payload.done);
        break;
      case "worksheet_answers":
        await saveWorksheetAnswers(item.payload.worksheet_id, item.payload.answers, item.payload.known_updated_at);
        break;
      case "assessment_draft":
        await saveAssessmentDraft(item.payload.answers);
        break;
      case "workout_log":
        await addWorkoutLog(item.payload);
        break;
      default:
        break;
    }
  });
}

// Sandbox auth helpers exported strictly for auth.js
export function _sandboxCreateUser(email, password, fullName) {
  const db = loadSandboxDb();
  const cleanEmail = email.trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error("User already registered");
  }
  const id = uuid();
  const isCoach = cleanEmail === db.app_settings.coach_email.toLowerCase();
  const now = new Date().toISOString();
  db.users.push({ id, email: cleanEmail, password });
  const profile = {
    id,
    email: cleanEmail,
    full_name: fullName || cleanEmail.split("@")[0],
    role: isCoach ? "coach" : "client",
    client_code: makeCode(db.profiles),
    requested_plan: null,
    requested_at: null,
    request_key: null,
    blocked: false,
    goal: null,
    focus: [],
    days_per_week: 3,
    preferred_time: "evening",
    locale: "ar",
    created_at: now,
    updated_at: now,
  };
  db.profiles.push(profile);
  saveSandboxDb(db);
  setSandboxUserId(id);
  return { user: { id, email: cleanEmail }, profile };
}

export function _sandboxSignIn(email, password) {
  const db = loadSandboxDb();
  const cleanEmail = email.trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) throw new Error("unknown email");
  if (user.password !== password) throw new Error("Invalid login credentials");
  setSandboxUserId(user.id);
  const profile = db.profiles.find((p) => p.id === user.id);
  return { user: { id: user.id, email: user.email }, profile };
}

export function _sandboxUpdatePassword(newPassword) {
  const db = loadSandboxDb();
  const uid = getSandboxUserId();
  const user = db.users.find((u) => u.id === uid);
  if (!user) throw new Error("not signed in");
  user.password = newPassword;
  saveSandboxDb(db);
}

export function _sandboxDeleteMyAccount() {
  const db = loadSandboxDb();
  const uid = getSandboxUserId();
  const p = db.profiles.find((x) => x.id === uid);
  if (p?.role === "coach") throw new Error("the coach account cannot be deleted");
  db.users = db.users.filter((u) => u.id !== uid);
  db.profiles = db.profiles.filter((x) => x.id !== uid);
  saveSandboxDb(db);
  setSandboxUserId(null);
}
