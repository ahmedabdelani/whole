import { t, pick } from "../i18n.js";
import { getSettings, getDimensions } from "../api.js";
import { el, ltr, icon } from "../ui.js";
import { renderPublicHeader, renderPublicFooter } from "./shell.js";

export async function renderLanding({ auth }) {
  let settings = auth.settings;
  let dimensions = [];
  try {
    const [sRes, dRes] = await Promise.all([getSettings(), getDimensions()]);
    settings = sRes.data || settings;
    dimensions = dRes.data || [];
  } catch (_) {
    /* keep defaults */
  }
  const s = settings || { price_plus: 100, days_plus: 30, price_pro: 800, days_pro: 365, free_lessons: 2 };
  const primaryHref = auth.user ? (auth.isCoach ? "/coach" : "/app") : "/signup";
  const primaryText = auth.user ? t("landing.cta.openApp") : t("landing.cta.start");

  const weeksSummary = [
    { w: 1, ar: "القياس الصادق وأدلة الثقة", en: "Honest baseline & Confidence Evidence" },
    { w: 2, ar: "خريطة الـ ٨ أسابيع ومن الفكرة للفعل", en: "Eight-week map & Thought-to-Action" },
    { w: 3, ar: "النوم كرافعة أولى للطاقة", en: "Sleep as the first lever" },
    { w: 4, ar: "طعام يثبّت الطاقة وسلّم الخوف", en: "Steady nutrition & Fear Ladder" },
    { w: 5, ar: "دقيقتان للهدوء وعقد الأسبوع", en: "Two-minute reset & Weekly Contract" },
    { w: 6, ar: "دائرة الدعم وخطة الرجوع بعد التعثر", en: "Support circle & Setback Recovery Plan" },
    { w: 7, ar: "التمرين في أسبوع مزدحم", en: "Training on a week that fights back" },
    { w: 8, ar: "إعادة التقييم وخطة التسعين يومًا", en: "Retake assessment & 90-Day Growth Plan" },
  ];

  return el(
    "div",
    { class: "stack", style: "gap:0" },
    renderPublicHeader(auth),
    el(
      "main",
      null,
      // Hero
      el(
        "section",
        { class: "hero" },
        el(
          "div",
          { class: "container hero__grid" },
          el(
            "div",
            null,
            el("p", { class: "hero__kicker" }, t("landing.kicker")),
            el("h1", null, t("landing.heroTitle")),
            el("p", { class: "hero__lead" }, t("landing.heroLead")),
            el(
              "div",
              { class: "hero__actions" },
              el("a", { href: primaryHref, class: "btn btn--primary" }, primaryText, icon("arrow", true)),
              !auth.user ? el("a", { href: "/signin", class: "btn btn--secondary" }, t("landing.cta.signin")) : null,
            ),
          ),
          el(
            "div",
            { class: "hero__panel stack" },
            el("h2", null, t("landing.panelTitle")),
            el(
              "div",
              { class: "stack stack--md" },
              el("p", { class: "small" }, `01. ${t("landing.panel1")}`),
              el("p", { class: "small" }, `02. ${t("landing.panel2")}`),
              el("p", { class: "small" }, `03. ${t("landing.panel3")}`),
              el("p", { class: "small" }, `04. ${t("landing.panel4")}`),
            ),
          ),
        ),
      ),

      // Six Dimensions
      el(
        "section",
        { class: "section", id: "dimensions" },
        el(
          "div",
          { class: "container stack stack--lg" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("h2", null, t("landing.dimsTitle")),
            el("p", null, t("landing.dimsLead")),
          ),
          el(
            "div",
            { class: "grid-3" },
            ...dimensions.map((d, idx) =>
              el(
                "article",
                { class: "dim-card" },
                el("span", { class: "dim-card__index" }, ltr(`0${idx + 1}`)),
                el("h3", null, pick(d, "title")),
                el("p", { class: "small" }, pick(d, "blurb")),
              ),
            ),
          ),
        ),
      ),

      // 8-Week Programme
      el(
        "section",
        { class: "section", id: "programme" },
        el(
          "div",
          { class: "container stack stack--lg" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("h2", null, t("landing.progTitle")),
            el("p", null, t("landing.progLead")),
          ),
          el(
            "div",
            { class: "grid-2" },
            ...weeksSummary.map((item) =>
              el(
                "div",
                { class: "card card--compact row row--between" },
                el(
                  "div",
                  { class: "stack stack--sm" },
                  el("span", { class: "xs muted" }, t("common.week", { n: item.w })),
                  el("strong", null, pick({ text_ar: item.ar, text_en: item.en }, "text")),
                ),
                item.w <= s.free_lessons ? el("span", { class: "status-label status-label--ok" }, t("learn.freeTag")) : null,
              ),
            ),
          ),
        ),
      ),

      // Plans
      el(
        "section",
        { class: "section", id: "plans" },
        el(
          "div",
          { class: "container stack stack--lg" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("h2", null, t("landing.plansTitle")),
            el("p", null, t("landing.plansLead", { free: s.free_lessons })),
          ),
          el(
            "div",
            { class: "grid-2" },
            el(
              "div",
              { class: "card stack" },
              el("h3", null, t("pay.plan.plus")),
              el(
                "div",
                { class: "row" },
                el("strong", { style: "font-size:1.7rem" }, ltr(s.price_plus)),
                el("span", { class: "muted" }, `${t("common.egp", { n: "" }).trim()} / ${t("common.days", { n: s.days_plus })}`),
              ),
              el("p", { class: "small" }, t("pay.plan.plusDesc", { days: s.days_plus })),
              el("a", { href: primaryHref, class: "btn btn--primary" }, primaryText),
            ),
            el(
              "div",
              { class: "card stack" },
              el("h3", null, t("pay.plan.pro")),
              el(
                "div",
                { class: "row" },
                el("strong", { style: "font-size:1.7rem" }, ltr(s.price_pro)),
                el("span", { class: "muted" }, `${t("common.egp", { n: "" }).trim()} / ${t("common.days", { n: s.days_pro })}`),
              ),
              el("p", { class: "small" }, t("pay.plan.proDesc", { days: s.days_pro })),
              el("a", { href: primaryHref, class: "btn btn--secondary" }, primaryText),
            ),
          ),
        ),
      ),
    ),
    renderPublicFooter(),
  );
}
