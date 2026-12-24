import { t, pick, getLang } from "../i18n.js";
import { navigate, render } from "../router.js";
import {
  getDimensions,
  getAssessmentData,
  saveAssessmentDraft,
  submitAssessment,
  getLessonProgress,
  getLessonCatalog,
  getWorkoutLogs,
  getCheckins,
} from "../api.js";
import { el, ltr, statusBadge, toast, formatDate, offlineCard } from "../ui.js";

export function renderAdviceText(advice, dimensions, bands) {
  if (!advice) return "";
  const dim = (dimensions || []).find((d) => d.id === advice.dimension);
  const band = (bands || []).find((b) => b.id === advice.band);
  if (!band) return "";
  const template = pick(band, "advice");
  return template.replaceAll("{dimension}", dim ? pick(dim, "title") : advice.dimension || "");
}

export function buildDimensionScoreBars(latest, previous, dimensions) {
  return el(
    "div",
    { class: "stack" },
    ...dimensions.map((d) => {
      const score = Number(latest?.scores?.[d.id] ?? 0);
      const prev = previous?.scores?.[d.id];
      let deltaNode = null;
      if (prev !== undefined && prev !== null) {
        const diff = score - Number(prev);
        const cls = diff > 0 ? "delta-up" : diff < 0 ? "delta-down" : "delta-flat";
        const arrow = diff > 0 ? "↑ +" : diff < 0 ? "↓ " : "→ ";
        deltaNode = el("span", { class: `${cls} small` }, ltr(`${arrow}${diff}%`));
      }
      return el(
        "div",
        { class: "dim-score" },
        el(
          "div",
          { class: "dim-score__head" },
          el("strong", null, pick(d, "title")),
          el("div", { class: "row" }, deltaNode, el("span", { class: "small" }, ltr(`${score}%`))),
        ),
        el("div", { class: "bar" }, el("div", { class: "bar__fill", style: `width:${score}%` })),
        prev !== undefined && prev !== null
          ? el("span", { class: "xs muted" }, t("assessment.previous", { n: prev }))
          : null,
      );
    }),
  );
}

function checkinStreak(checkins) {
  const days = new Set((checkins || []).map((c) => c.day));
  let n = 0;
  const d = new Date();
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export async function renderProgress() {
  let dims, assess, prog, catalog, workouts, checkins;
  try {
    const [d, a, p, cat, w, c] = await Promise.all([
      getDimensions(),
      getAssessmentData(),
      getLessonProgress().catch(() => ({ data: [] })),
      getLessonCatalog().catch(() => ({ data: [] })),
      getWorkoutLogs().catch(() => ({ data: [] })),
      getCheckins().catch(() => ({ data: [] })),
    ]);
    dims = d.data || [];
    assess = a.data || { completed: [], bands: [] };
    prog = p.data || [];
    catalog = cat.data || [];
    workouts = w.data || [];
    checkins = c.data || [];
  } catch {
    return offlineCard(() => render());
  }

  const latest = assess.completed?.[0] || null;
  const previous = assess.completed?.[1] || null;
  const lessonsDone = prog.filter((x) => x.done).length;
  const streak = checkinStreak(checkins);

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("progress.title")), el("p", { class: "page-head__sub" }, t("progress.sub"))),
      el(
        "a",
        { href: "/app/assessment", class: "btn btn--primary" },
        latest ? t("progress.retake") : t("progress.startAssessment"),
      ),
    ),

    el(
      "div",
      { class: "grid-3" },
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("progress.streak")), el("span", { class: "kpi__value" }, t("common.days", { n: streak }))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("progress.lessons")), el("span", { class: "kpi__value" }, ltr(`${lessonsDone} / ${catalog.length || 8}`))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("progress.workouts")), el("span", { class: "kpi__value" }, ltr(String(workouts.length)))),
    ),

    latest
      ? el(
          "section",
          { class: "card stack stack--lg" },
          el(
            "div",
            { class: "row row--between" },
            el(
              "div",
              { class: "stack stack--sm" },
              el("h2", null, t("assessment.resultTitle")),
              el("span", { class: "xs muted" }, formatDate(latest.completed_at, getLang())),
            ),
            el(
              "div",
              { class: "kpi" },
              el("span", { class: "kpi__label" }, t("progress.latestScore")),
              el("span", { class: "kpi__value" }, ltr(`${latest.total}%`)),
            ),
          ),
          el(
            "div",
            { class: "notice notice--ok" },
            el("strong", null, t("assessment.recommendation")),
            el("p", null, renderAdviceText(latest.advice, dims, assess.bands)),
          ),
          el("p", { class: "small muted" }, previous ? t("progress.compareNote") : t("progress.baselineNote")),
          buildDimensionScoreBars(latest, previous, dims),
        )
      : el(
          "div",
          { class: "empty-state" },
          el("h2", null, t("assessment.title")),
          el("p", { class: "small" }, t("progress.noAssessment")),
          el("a", { href: "/app/assessment", class: "btn btn--primary" }, t("progress.startAssessment")),
        ),
  );
}

export async function renderAssessment() {
  let dims, data;
  try {
    const [d, a] = await Promise.all([getDimensions(), getAssessmentData()]);
    dims = d.data || [];
    data = a.data || { questions: [], bands: [], draft: null, completed: [] };
  } catch {
    return offlineCard(() => render());
  }

  const dimOrder = Object.fromEntries(dims.map((d, i) => [d.id, i]));
  const questions = [...(data.questions || [])].sort(
    (a, b) => (dimOrder[a.dimension_id] ?? 99) - (dimOrder[b.dimension_id] ?? 99) || (a.sort ?? 0) - (b.sort ?? 0),
  );
  const dimMap = Object.fromEntries(dims.map((d) => [d.id, d]));

  const answers = { ...(data.draft?.answers || {}) };
  const hadDraft = Object.keys(answers).length > 0;
  let firstUnanswered = questions.findIndex((q) => !answers[q.id]);
  if (firstUnanswered < 0) firstUnanswered = 0;

  let submittedResult = null;
  let draftStatusText = "";
  let saveTimer = null;

  const root = el("div", { class: "stack stack--lg" });

  function scheduleDraftSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await saveAssessmentDraft(answers);
        draftStatusText = t("assessment.draftSaved");
        const badge = root.querySelector("[data-draft-status]");
        if (badge) badge.textContent = draftStatusText;
      } catch (_) {
        /* queued inside api */
      }
    }, 350);
  }

  function draw() {
    root.replaceChildren();
    if (submittedResult) {
      const prev = data.completed?.[0] || null;
      root.append(
        el("div", { class: "page-head" }, el("h1", null, t("assessment.resultTitle")), el("span", { class: "kpi__value" }, ltr(`${submittedResult.total}%`))),
        el(
          "div",
          { class: "notice notice--ok" },
          el("strong", null, t("assessment.recommendation")),
          el("p", null, renderAdviceText(submittedResult.advice, dims, data.bands)),
        ),
        el(
          "section",
          { class: "card stack" },
          el("p", { class: "small muted" }, prev ? t("progress.compareNote") : t("progress.baselineNote")),
          buildDimensionScoreBars(submittedResult, prev, dims),
        ),
        el(
          "div",
          { class: "row" },
          el("a", { href: "/app/progress", class: "btn btn--primary" }, t("assessment.viewProgress")),
          el("a", { href: "/app/learn", class: "btn btn--secondary" }, t("nav.learn")),
        ),
      );
      return;
    }

    const doneCount = questions.filter((q) => answers[q.id] >= 1 && answers[q.id] <= 5).length;
    const pct = questions.length ? Math.round((doneCount / questions.length) * 100) : 0;

    root.append(
      el(
        "div",
        { class: "page-head" },
        el("div", null, el("h1", null, t("assessment.title")), el("p", { class: "page-head__sub" }, t("assessment.sub"))),
        el("span", { class: "small muted", dataset: { draftStatus: "1" } }, draftStatusText),
      ),
      hadDraft ? el("div", { class: "notice" }, el("p", { class: "small" }, t("assessment.resumed"))) : null,
      el(
        "div",
        { class: "card card--compact stack stack--sm" },
        el(
          "div",
          { class: "row row--between small" },
          el("span", null, t("assessment.progress", { done: doneCount, total: questions.length })),
          el("span", { class: "muted" }, ltr(`${pct}%`)),
        ),
        el("div", { class: "bar" }, el("div", { class: "bar__fill", style: `width:${pct}%` })),
      ),
      el(
        "div",
        { class: "stack" },
        ...questions.map((q, idx) => {
          const val = Number(answers[q.id] || 0);
          const dim = dimMap[q.dimension_id];
          const card = el(
            "article",
            {
              class: "card card--compact stack stack--sm",
              id: `q-${idx + 1}`,
              dataset: { focusQuestion: idx === firstUnanswered ? "1" : "" },
            },
            el(
              "div",
              { class: "row row--between" },
              el("span", { class: "xs muted" }, `${idx + 1}. ${dim ? pick(dim, "title") : q.dimension_id}`),
              val ? statusBadge(String(val), "ok") : null,
            ),
            el("p", { style: "font-weight:600;color:var(--ink)" }, pick(q, "text")),
            el(
              "div",
              { class: "row row--between xs muted" },
              el("span", null, `1 — ${t("assessment.scale1")}`),
              el("span", null, `5 — ${t("assessment.scale5")}`),
            ),
            el(
              "div",
              { class: "scale" },
              ...[1, 2, 3, 4, 5].map((n) =>
                el(
                  "button",
                  {
                    type: "button",
                    class: "scale__btn",
                    "aria-label": `${idx + 1}: ${n}`,
                    "aria-pressed": val === n ? "true" : "false",
                    onClick: () => {
                      answers[q.id] = n;
                      scheduleDraftSave();
                      draw();
                    },
                  },
                  String(n),
                ),
              ),
            ),
          );
          return card;
        }),
      ),
      el(
        "div",
        { class: "row row--between" },
        el("a", { href: "/app/progress", class: "btn btn--secondary" }, t("common.back")),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--primary",
            onClick: async () => {
              const allAnswered = questions.every((q) => answers[q.id] >= 1 && answers[q.id] <= 5);
              if (!allAnswered) {
                toast(t("assessment.incomplete"), "danger");
                const missingIdx = questions.findIndex((q) => !answers[q.id]);
                document.getElementById(`q-${missingIdx + 1}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                return;
              }
              try {
                submittedResult = await submitAssessment(answers);
                toast(t("common.saved"));
                draw();
                window.scrollTo(0, 0);
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          },
          t("assessment.submit"),
        ),
      ),
    );
  }

  draw();
  if (hadDraft && firstUnanswered > 0) {
    setTimeout(() => {
      document.getElementById(`q-${firstUnanswered + 1}`)?.scrollIntoView({ block: "center" });
    }, 60);
  }
  return root;
}
