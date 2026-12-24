import { getLang, t } from "../i18n.js";
import { getSettings } from "../api.js";
import { el, ltr } from "../ui.js";
import { renderPublicHeader, renderPublicFooter } from "./shell.js";

export async function renderPrivacy({ auth }) {
  const { data } = await getSettings().catch(() => ({ data: auth.settings }));
  const s = data || { whatsapp_number: "201055686742", coach_email: "aahmd.bdalghny.135246@gmail.com" };
  const lang = getLang();
  const waNum = String(s.whatsapp_number || "201055686742").replace(/\D/g, "");

  const sections =
    lang === "ar"
      ? [
          {
            h: "١. ما البيانات التي يحفظها التطبيق؟",
            p: "يحفظ تطبيق WHOLE البيانات التي تدخلها لتشغيل برنامجك التدريبي: بيانات الحساب (الاسم، البريد الإلكتروني، الكود الدائم، وتفضيلات الإعداد الأولي)، التسجيلات اليومية للمزاج والطاقة، العادات والأهداف واليوميات والمراجعات الأسبوعية، إجابات أوراق العمل الست، نتائج التقييمات، حجوزات الجلسات وملاحظاتك عليها، وسجل المدفوعات والاشتراكات.",
          },
          {
            h: "٢. من يستطيع رؤية بياناتك؟",
            p: "أنت وحدك ترى بياناتك داخل التطبيق، والمدرب المسؤول عن قائمتك يستطيع قراءتها لغرض التدريب والمتابعة فقط. لا يراها أي عميل آخر ولا تُباع ولا تُشارك مع أطراف إعلانية. تُخزّن البيانات في قاعدة بيانات Supabase المحمية بسياسات أمان على مستوى الصف (RLS).",
          },
          {
            h: "٣. الدفع وبطاقات البنوك",
            p: "لا يجمع التطبيق ولا يحفظ أي بيانات بطاقات ائتمان أو حسابات بنكية على الإطلاق. يتم الدفع بتحويل يدوي خارجي (InstaPay أو المحفظة الإلكترونية) ويسجّل المدرب حالة الدفع وتاريخه في التطبيق.",
          },
          {
            h: "٤. حماية فيديوهات الدروس والتمارين",
            p: "تُحفظ ملفات الفيديو في مساحة تخزين خاصة غير عامة. عند التشغيل يُنشئ الخادم رابطًا موقعًا مؤقتًا ينتهي تلقائيًا بعد مدة محددة، بحيث لا يمكن تداوله كرابط عام دائم.",
          },
          {
            h: "٥. تصدير بياناتك وحذف حسابك",
            p: "يمكنك في أي وقت تنزيل نسخة كاملة من جميع بياناتك بصيغة JSON من صفحة الملف الشخصي. كما يمكنك حذف حسابك نهائيًا من نفس الصفحة؛ يزيل الحذف حساب المصادقة وملفك الشخصي وجميع تسجيلاتك ويومياتك وأوراق عملك وتقييماتك وجلساتك، بينما قد تبقى سجلات التدقيق المجهّلة الخاصة بإدارة النظام والنسخ الاحتياطية السابقة التي حفظها المدرب خارج التطبيق.",
          },
          {
            h: "٦. التواصل بخصوص الخصوصية",
            p: `لأي سؤال حول الخصوصية أو طلب مراجعة بياناتك، يمكنك مراسلتنا على البريد ${s.coach_email} أو عبر WhatsApp على الرقم ${s.whatsapp_number}.`,
          },
        ]
      : [
          {
            h: "1. What the app stores",
            p: "WHOLE stores the information you enter to run your coaching programme: account details (name, email, permanent client code and onboarding preferences), daily mood and energy check-ins, habits, goals, journal entries, weekly reviews, structured worksheet answers, assessment results, session bookings and notes, and manual payment/subscription records.",
          },
          {
            h: "2. Who can see your data",
            p: "Only you and your coach (for clients on his roster) can see your coaching data—nobody else. Data is never sold or shared with advertisers. All records live in Supabase Postgres protected by Row-Level Security (RLS) policies.",
          },
          {
            h: "3. No card data collected",
            p: "WHOLE never collects, processes or stores credit card numbers or banking credentials. Payment is an external manual transfer (InstaPay or mobile wallet) recorded by your coach.",
          },
          {
            h: "4. Expiring signed media links",
            p: "Lesson videos are stored in a private bucket. When you watch a lesson, the server issues a time-limited signed URL that expires automatically so links cannot be circulated publicly.",
          },
          {
            h: "5. Exporting and deleting your data",
            p: "You can export a complete JSON copy of your own data at any time from your Profile screen. You can also delete your account directly from Profile: deletion removes your authentication account, profile, check-ins, journals, worksheet answers, assessments, workout logs and sessions. System audit entries without active account access and prior offline backups downloaded by the coach outside the platform are not retroactively altered.",
          },
          {
            h: "6. Privacy contact",
            p: `For any privacy question or data request, email ${s.coach_email} or message WhatsApp ${s.whatsapp_number}.`,
          },
        ];

  return el(
    "div",
    { class: "stack", style: "gap:0" },
    renderPublicHeader(auth),
    el(
      "main",
      { class: "container--narrow legal-article" },
      el("h1", null, t("legal.privacyTitle")),
      el(
        "div",
        { class: "card stack stack--lg" },
        ...sections.map((sec) =>
          el("section", { class: "legal-section" }, el("h2", null, sec.h), el("p", null, sec.p)),
        ),
        el(
          "div",
          { class: "row" },
          el("a", { href: `mailto:${s.coach_email}`, class: "btn btn--secondary btn--sm" }, ltr(s.coach_email)),
          el(
            "a",
            { href: `https://wa.me/${waNum}`, target: "_blank", rel: "noopener noreferrer", "data-external": "true", class: "btn btn--primary btn--sm" },
            "WhatsApp · ",
            ltr(s.whatsapp_number),
          ),
        ),
      ),
    ),
    renderPublicFooter(),
  );
}
