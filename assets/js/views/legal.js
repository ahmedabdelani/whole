import { getLang, t } from "../i18n.js";
import { getSettings } from "../api.js";
import { el, ltr } from "../ui.js";
import { renderPublicHeader, renderPublicFooter } from "./shell.js";

export async function renderLegal({ auth, page }) {
  const { data } = await getSettings().catch(() => ({ data: auth.settings }));
  const s = data || {
    price_plus: 100, price_pro: 800, days_plus: 30, days_pro: 365, grace_days: 2,
    free_lessons: 2, whatsapp_number: "201055686742",
  };
  const lang = getLang();
  const waNum = String(s.whatsapp_number || "201055686742").replace(/\D/g, "");
  const waHref = `https://wa.me/${waNum}`;

  const sections =
    page === "terms"
      ? lang === "ar"
        ? [
            {
              h: "١. طبيعة الخدمة",
              p: "WHOLE تطبيق تدريبي وتوجيهي لمدة ٨ أسابيع يغطي ستة أبعاد: الجسم، الغذاء، النوم، العقل، العلاقات، والهدف. يشمل دروسًا، أوراق عمل، تمارين، أدوات يومية، وحجز جلسات مباشرة مع المدرب.",
            },
            {
              h: "٢. الباقات والدفع اليدوي",
              p: `النظام المجاني (لايت) يفتح أول ${s.free_lessons} دروس وأوراق عملها. الباقات المدفوعة هي: بلس (${s.price_plus} جنيه لمدة ${s.days_plus} يومًا) وبرو (${s.price_pro} جنيه لمدة ${s.days_pro} يومًا). لا يوجد بوابة دفع ولا تُجمع بيانات بطاقات؛ يتم التحويل يدويًا عبر InstaPay أو المحفظة الإلكترونية، ثم يفعّل المدرب الاشتراك باستخدام كود العميل الدائم.`,
            },
            {
              h: "٣. انتهاء الاشتراك وفترة السماح",
              p: `ينتهي الوصول المدفوع بانتهاء المدة المدفوعة مضافًا إليها ${s.grace_days} يوم سماح طبيعي. بعد ذلك يعود الحساب تلقائيًا إلى نظام لايت مع الاحتفاظ بكامل بيانات العميل. في حالة الإلغاء أو الاسترداد من قِبل المدرب يتوقف الوصول المدفوع فورًا دون فترة سماح.`,
            },
            {
              h: "٤. الإلغاء والاسترداد",
              p: "يحق للمدرب إلغاء الاشتراك أو تسجيل استرداد وفق تقديره وفي حالات مخالفة الاستخدام، مع الاحتفاظ بسجل المدفوعات كاملًا لأغراض التدقيق.",
            },
            {
              h: "٥. إخلاء مسؤولية طبي وتعليمي",
              p: "جميع الدروس والتمارين وأوراق العمل مواد تعليمية وتدريبية عامة وليست استشارة طبية أو علاجًا نفسيًا أو تشخيصًا. استشر طبيبك قبل بدء أي نشاط بدني إذا كانت لديك حالة صحية.",
            },
            {
              h: "٦. الحساب الشخصي",
              p: `الحساب شخصي ولا يجوز مشاركته مع آخرين. لأي استفسار تواصل مع المدرب على WhatsApp عبر الرقم ${s.whatsapp_number}.`,
            },
          ]
        : [
            {
              h: "1. What the service is",
              p: "WHOLE is an eight-week coaching and habit programme across six dimensions: body, nutrition, sleep, mind, connection and purpose. It includes lessons, worksheets, workouts, daily tools and direct coaching sessions.",
            },
            {
              h: "2. Plans and manual payment",
              p: `The free Light tier unlocks the first ${s.free_lessons} lessons and their worksheets. Paid plans are Plus (${s.price_plus} EGP for ${s.days_plus} days) and Pro (${s.price_pro} EGP for ${s.days_pro} days). There is no payment gateway and no card data is collected: payment is a manual transfer via InstaPay or mobile wallet activated by the coach using your permanent client code.`,
            },
            {
              h: "3. Expiry and grace period",
              p: `Paid access continues through your paid period plus ${s.grace_days} courtesy grace day(s). Once grace ends, your account returns to Light while keeping all of your saved data. If a subscription is cancelled or refunded by the coach, paid access ends immediately with no grace period.`,
            },
            {
              h: "4. Cancellations and refunds",
              p: "The coach may cancel or refund a subscription at his discretion. Payment history rows are never deleted; cancelled and refunded payments remain recorded with their status.",
            },
            {
              h: "5. Educational, not medical advice",
              p: "All lessons, workouts and worksheets are educational coaching materials and do not constitute medical, nutritional or clinical psychological advice. Consult a qualified doctor before starting new exercise if you have a health condition.",
            },
            {
              h: "6. Personal account",
              p: `Your account and permanent code are personal and non-transferable. For questions, message the coach on WhatsApp at ${s.whatsapp_number}.`,
            },
          ]
      : // Help page
        lang === "ar"
        ? [
            {
              h: "كيف أثبّت التطبيق على الهاتف؟",
              p: "على Android (Chrome): افتح صفحة الملف الشخصي واضغط زر «تثبيت WHOLE» أو اختر «تثبيت التطبيق» من قائمة المتصفح. على iPhone (Safari, iOS 16.4+): اضغط زر المشاركة أسفل الشاشة ثم «إضافة إلى الشاشة الرئيسية» وافتح التطبيق من الأيقونة.",
              link: "/app/profile",
              linkLabel: "افتح الملف الشخصي",
            },
            {
              h: "كيف أستعيد كلمة المرور؟",
              p: "من شاشة الدخول اضغط «نسيت كلمة المرور؟» وأدخل بريدك. افتح الرابط الواصل إلى بريدك (راجع البريد غير المرغوب فيه أيضًا) لتعيين كلمة مرور جديدة مباشرة.",
              link: "/reset",
              linkLabel: "صفحة استعادة كلمة المرور",
            },
            {
              h: "كيف أشترك وماذا يحدث بعد التحويل؟",
              p: `اختر باقة بلس (${s.price_plus} جنيه / ${s.days_plus} يومًا) أو برو (${s.price_pro} جنيه / ${s.days_pro} يومًا) من صفحة الاشتراك، حوّل عبر InstaPay أو المحفظة، ثم اضغط زر WhatsApp الجاهز بكودك الدائم. يراجع المدرب التحويل ويفعّل باقتك فتفتح جميع الدروس والجلسات فورًا.`,
              link: "/app/pay",
              linkLabel: "افتح صفحة الاشتراك",
            },
            {
              h: "كيف أحجز جلسة مع المدرب؟",
              p: "من صفحة المتابعة والجلسات افتح تبويب «الجلسات»، اختر موعدًا متاحًا وأضف ملاحظة إن رغبت. سيتلقى المدرب الطلب ويؤكده، وبعد الجلسة ستجد ملاحظاته داخل الصفحة نفسها.",
              link: "/app/coaching?tab=sessions",
              linkLabel: "افتح صفحة الجلسات",
            },
            {
              h: "كيف أفعّل التذكيرات اليومية؟",
              p: "ادخل إلى الملف الشخصي واضغط «تشغيل التذكيرات» ثم اسمح بالإشعارات واختر الساعة المناسبة لك. على iPhone يجب فتح التطبيق من الشاشة الرئيسية أولًا.",
              link: "/app/profile",
              linkLabel: "إعدادات التذكيرات",
            },
            {
              h: "كيف أتواصل مع المدرب مباشرة؟",
              p: `يمكنك مراسلة المدرب على WhatsApp في أي وقت على الرقم ${s.whatsapp_number}.`,
              externalHref: waHref,
              linkLabel: "فتح WhatsApp",
            },
          ]
        : [
            {
              h: "How do I install WHOLE on my phone?",
              p: "On Android (Chrome): open Profile and tap Install WHOLE, or choose Install app from the browser menu. On iPhone (Safari, iOS 16.4+): tap Share, choose Add to Home Screen, and open WHOLE from the Home Screen icon.",
              link: "/app/profile",
              linkLabel: "Open Profile",
            },
            {
              h: "How do I reset my password?",
              p: "On the Sign in screen tap Forgot password? and enter your email. Open the recovery link in your inbox (check spam if needed) to set a new password right away.",
              link: "/reset",
              linkLabel: "Open Password Reset",
            },
            {
              h: "How do I pay and what happens next?",
              p: `Pick Plus (${s.price_plus} EGP / ${s.days_plus} days) or Pro (${s.price_pro} EGP / ${s.days_pro} days) on the Plan & Payment screen, transfer via InstaPay or mobile wallet, then tap the prefilled WhatsApp button with your permanent code. Your coach approves the request and your access unlocks on the next load.`,
              link: "/app/pay",
              linkLabel: "Open Plan & Payment",
            },
            {
              h: "How do I book a coaching session?",
              p: "Open Coaching & Sessions, switch to the Sessions tab, pick an open slot and add an optional note. Your coach confirms the slot, and after completion you can read their feedback there.",
              link: "/app/coaching?tab=sessions",
              linkLabel: "Open Sessions",
            },
            {
              h: "How do I turn on daily reminders?",
              p: "Go to Profile, tap Turn on reminders, allow notifications in the prompt, choose your preferred time, and use Send a test to confirm. On iPhone, install to Home Screen first.",
              link: "/app/profile",
              linkLabel: "Open Reminder Settings",
            },
            {
              h: "How do I reach the coach?",
              p: `Message your coach directly on WhatsApp at ${s.whatsapp_number}.`,
              externalHref: waHref,
              linkLabel: "Open WhatsApp",
            },
          ];

  return el(
    "div",
    { class: "stack", style: "gap:0" },
    renderPublicHeader(auth),
    el(
      "main",
      { class: "container--narrow legal-article" },
      el("h1", null, page === "terms" ? t("legal.termsTitle") : t("legal.helpTitle")),
      el(
        "div",
        { class: "card stack stack--lg" },
        ...sections.map((sec) =>
          el(
            "section",
            { class: "legal-section" },
            el("h2", null, sec.h),
            el("p", null, sec.p),
            sec.link ? el("a", { href: sec.link, class: "small", style: "font-weight:600" }, sec.linkLabel) : null,
            sec.externalHref
              ? el(
                  "a",
                  { href: sec.externalHref, target: "_blank", rel: "noopener noreferrer", "data-external": "true", class: "small", style: "font-weight:600" },
                  sec.linkLabel,
                  " · ",
                  ltr(s.whatsapp_number),
                )
              : null,
          ),
        ),
      ),
    ),
    renderPublicFooter(),
  );
}
