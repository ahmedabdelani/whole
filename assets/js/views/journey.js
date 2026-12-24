import { t, pick } from "../i18n.js";
import { getLessonCatalog, getLessonProgress, getDimensions, getWorksheets } from "../api.js";
import { el, statusBadge, icon } from "../ui.js";

export async function renderJourney() {
  const [catRes, progRes, dimRes, wsRes] = await Promise.all([
    getLessonCatalog().catch(() => ({ data: [] })),
    getLessonProgress().catch(() => ({ data: [] })),
    getDimensions().catch(() => ({ data: [] })),
    getWorksheets().catch(() => ({ data: [] })),
  ]);

  const lessons = catRes.data || [];
  const doneSet = new Set((progRes.data || []).filter((p) => p.done).map((p) => p.lesson_id));
  const dimMap = Object.fromEntries((dimRes.data || []).map((d) => [d.id, d]));
  const wsByWeek = Object.fromEntries((wsRes.data || []).map((w) => [w.week, w]));

  const currentLesson = lessons.find((l) => !doneSet.has(l.id)) || lessons[lessons.length - 1];
  const currentWeek = currentLesson?.week || 1;

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("journey.title")), el("p", { class: "page-head__sub" }, t("journey.sub"))),
    ),
    el(
      "div",
      { class: "stack" },
      ...lessons.map((l) => {
        const done = doneSet.has(l.id);
        const isCurrent = l.week === currentWeek;
        const dim = dimMap[l.dimension_id];
        const ws = wsByWeek[l.week];
        return el(
          "article",
          { class: "card stack stack--sm" },
          el(
            "div",
            { class: "row row--between" },
            el(
              "div",
              { class: "meta" },
              el("strong", null, t("common.week", { n: l.week })),
              dim ? el("span", { class: "meta__sep" }) : null,
              dim ? el("span", null, pick(dim, "title")) : null,
            ),
            el(
              "div",
              { class: "row" },
              isCurrent ? statusBadge(t("journey.current"), "primary") : null,
              done
                ? statusBadge(t("journey.done"), "ok")
                : l.is_open
                  ? statusBadge(t("journey.open"), "neutral")
                  : statusBadge(t("journey.locked"), "warn"),
            ),
          ),
          el("h3", null, pick(l, "title")),
          el("p", { class: "small" }, pick(l, "summary")),
          el(
            "div",
            { class: "row" },
            el(
              "a",
              { href: l.is_open ? `/app/learn/${l.id}` : "/app/pay", class: "btn btn--secondary btn--sm" },
              l.is_open ? t("home.openLesson") : t("tier.upgrade"),
              icon("arrow", true),
            ),
            ws
              ? el(
                  "a",
                  { href: l.is_open ? `/app/worksheets/${ws.id}` : "/app/pay", class: "btn btn--ghost btn--sm" },
                  pick(ws, "title"),
                )
              : null,
          ),
        );
      }),
    ),
  );
}
