import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getCoachReport, getAllPayments } from "../../api.js";
import { el, ltr, offlineCard } from "../../ui.js";

function sixMonthBuckets(payments, lang) {
  const now = new Date();
  const buckets = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", { month: "short" }).format(d);
    buckets.push({ key, label, amount: 0 });
  }
  for (const p of payments || []) {
    if (p.status !== "approved" || !p.approved_at) continue;
    const ym = String(p.approved_at).slice(0, 7);
    const b = buckets.find((x) => x.key === ym);
    if (b) b.amount += Number(p.amount || 0);
  }
  return buckets;
}

export async function renderCoachReports() {
  const now = new Date();
  let fromDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  let toDate = now.toISOString().slice(0, 10);
  const lang = getLang();

  let report = null;
  let payments = [];
  try {
    const [r, p] = await Promise.all([getCoachReport(fromDate, toDate), getAllPayments()]);
    report = r;
    payments = p || [];
  } catch {
    return offlineCard(() => render());
  }

  const kpiHost = el("div", { class: "grid-3" });

  function drawKpis() {
    const mostTitle =
      lang === "ar" ? report?.most_opened_ar || report?.most_opened || "—" : report?.most_opened || report?.most_opened_ar || "—";
    const cards = [
      { label: t("coach.reports.kpi.active"), value: ltr(String(report?.active_clients ?? 0)), def: t("coach.reports.def.active") },
      { label: t("coach.reports.kpi.revenue"), value: t("common.egp", { n: report?.revenue ?? 0 }), def: t("coach.reports.def.revenue") },
      { label: t("coach.reports.kpi.renewal"), value: ltr(`${report?.renewal_rate ?? 0}%`), def: t("coach.reports.def.renewal") },
      { label: t("coach.reports.kpi.mostOpened"), value: mostTitle, def: t("coach.reports.def.mostOpened") },
      { label: t("coach.reports.kpi.completion"), value: ltr(`${report?.completion_rate ?? 0}%`), def: t("coach.reports.def.completion") },
    ];
    kpiHost.replaceChildren(
      ...cards.map((c) =>
        el(
          "div",
          { class: "kpi" },
          el("span", { class: "kpi__label" }, c.label),
          el("span", { class: "kpi__value" }, c.value),
          el("span", { class: "xs muted" }, c.def),
        ),
      ),
    );
  }

  drawKpis();

  const fromInp = el("input", { type: "date", class: "input", value: fromDate });
  const toInp = el("input", { type: "date", class: "input", value: toDate });

  const buckets = sixMonthBuckets(payments, lang);
  const maxVal = Math.max(1, ...buckets.map((b) => b.amount));

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.reports.title"))),
    el(
      "form",
      {
        class: "card card--compact row",
        style: "align-items:flex-end",
        onSubmit: async (e) => {
          e.preventDefault();
          fromDate = fromInp.value;
          toDate = toInp.value;
          report = await getCoachReport(fromDate, toDate);
          drawKpis();
        },
      },
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.reports.from")), fromInp),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.reports.to")), toInp),
      el("button", { type: "submit", class: "btn btn--primary" }, t("coach.reports.apply")),
    ),
    kpiHost,
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.reports.revChart")),
      el(
        "div",
        { class: "rev-chart" },
        ...buckets.map((b) => {
          const h = Math.max(6, Math.round((b.amount / maxVal) * 100));
          return el(
            "div",
            { class: "rev-chart__col" },
            el("span", { class: "rev-chart__val" }, ltr(String(b.amount))),
            el("div", { class: "rev-chart__bar-wrap" }, el("div", { class: "rev-chart__bar", style: `height:${h}%` })),
            el("span", { class: "rev-chart__label" }, b.label),
          );
        }),
      ),
    ),
  );
}
