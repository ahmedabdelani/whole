import { t, pick } from "../i18n.js";
import { getLessonCatalog, getLessonProgress, getDimensions } from "../api.js";
import { isFree } from "../store.js";
import { el, statusBadge, icon, offlineCard } from "../ui.js";
import { render } from "../router.js";

export async function renderLearn({ auth }) {
  let lessons = [];
  let doneSet = new Set();
  let dimMap = {};
  try {
    const [catRes, progRes, dimRes] = await Promise.all([
      getLessonCatalog(),
      getLessonProgress().catch(() => ({ data: [] })),
      getDimensions().catch(() => ({ data: [] })),
    ]);
    lessons = catRes.data || [];
    doneSet = new Set((progRes.data || []).filter((p) => p.done).map((p) => p.lesson_id));
    dimMap = Object.fromEntries((dimRes.data || []).map((d) => [d.id, d]));
  } catch {
    return offlineCard(() => render());
  }

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("learn.title")), el("p", { class: "page-head__sub" }, t("learn.sub"))),
    ),
    el(
      "div",
      { class: "stack" },
      ...lessons.map((l) => {
        const done = doneSet.has(l.id);
        const free = isFree(l, auth.settings);
        const dim = dimMap[l.dimension_id];
        const href = l.is_open ? `/app/learn/${l.id}` : "/app/pay";

        return el(
          "a",
          { href, class: "card card--interactive stack stack--sm" },
          el(
            "div",
            { class: "row row--between" },
            el(
              "div",
              { class: "meta" },
              el("span", null, t("common.week", { n: l.week })),
              dim ? el("span", { class: "meta__sep" }) : null,
              dim ? el("span", null, pick(dim, "title")) : null,
              el("span", { class: "meta__sep" }),
              el("span", null, t(`learn.type.${l.type}`)),
              el("span", { class: "meta__sep" }),
              el("span", null, t("common.minutes", { n: l.minutes })),
            ),
            el(
              "div",
              { class: "row" },
              done ? statusBadge(t("learn.doneTag"), "ok") : null,
              !l.is_open
                ? statusBadge(t("learn.lockedTag"), "warn")
                : free
                  ? statusBadge(t("learn.freeTag"), "primary")
                  : null,
            ),
          ),
          el(
            "div",
            { class: "row row--between" },
            el("h3", null, pick(l, "title")),
            l.is_open ? icon("arrow", true) : icon("lock"),
          ),
          el("p", { class: "small" }, pick(l, "summary")),
        );
      }),
    ),
  );
}
