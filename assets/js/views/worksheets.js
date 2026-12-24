import { t, pick } from "../i18n.js";
import { getWorksheets, getMyWorksheetAnswers, getLessonCatalog } from "../api.js";
import { hasPaidAccessFromState, isWorksheetOpen, computeWorksheetProgress } from "../store.js";
import { el, statusBadge, icon, offlineCard } from "../ui.js";
import { render } from "../router.js";

export async function renderWorksheets({ auth }) {
  let worksheets, answers, catalog;
  try {
    const [w, a, c] = await Promise.all([
      getWorksheets(),
      getMyWorksheetAnswers().catch(() => ({ data: [] })),
      getLessonCatalog().catch(() => ({ data: [] })),
    ]);
    worksheets = w.data || [];
    answers = a.data || [];
    catalog = c.data || [];
  } catch {
    return offlineCard(() => render());
  }

  const paid = hasPaidAccessFromState(auth.subscription);
  const ansMap = Object.fromEntries(answers.map((a) => [a.worksheet_id, a.answers]));

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("worksheets.title")), el("p", { class: "page-head__sub" }, t("worksheets.sub"))),
    ),
    el(
      "div",
      { class: "stack" },
      ...worksheets.map((ws) => {
        const open = isWorksheetOpen(ws, catalog, auth.settings, paid);
        const prog = computeWorksheetProgress(ws, ansMap[ws.id]);
        const badge = !open
          ? statusBadge(t("worksheets.locked"), "warn")
          : prog.status === "complete"
            ? statusBadge(t("worksheets.complete"), "ok")
            : prog.status === "in_progress"
              ? statusBadge(t("worksheets.inProgress", { n: prog.pct }), "primary")
              : statusBadge(t("worksheets.notStarted"), "neutral");

        return el(
          "a",
          { href: open ? `/app/worksheets/${ws.id}` : "/app/pay", class: "card card--interactive stack stack--sm" },
          el(
            "div",
            { class: "row row--between" },
            el("span", { class: "xs muted" }, t("common.week", { n: ws.week })),
            badge,
          ),
          el("div", { class: "row row--between" }, el("h3", null, pick(ws, "title")), open ? icon("arrow", true) : icon("lock")),
          el("p", { class: "small" }, pick(ws, "intro")),
        );
      }),
    ),
  );
}
