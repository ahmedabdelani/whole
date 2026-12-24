import { t, pick, getLang } from "../../i18n.js";
import { navigate, render } from "../../router.js";
import {
  getAllLessonsForCoach,
  saveLesson,
  deleteLesson,
  getWorkouts,
  saveWorkout,
  getDimensions,
  saveDimension,
  getHabits,
  saveHabit,
  getAllQuestionsForCoach,
  saveQuestion,
  getWorksheets,
  saveWorksheetMeta,
  getAllWorksheetAnswersForCoach,
  uploadMedia,
} from "../../api.js";
import { computeWorksheetProgress } from "../../store.js";
import { renderWorksheetFields } from "../worksheet.js";
import { el, ltr, statusBadge, toast, confirmDialog, formatDateTime, offlineCard } from "../../ui.js";

function statusTone(st) {
  return st === "published" ? "ok" : "neutral";
}

function rightsTone(r) {
  if (r === "permission_pending") return "danger";
  if (r === "owned" || r === "licensed") return "ok";
  return "warn";
}

export async function renderCoachContent() {
  let lessons = [];
  let workouts = [];
  let dims = [];
  let habits = [];
  let questions = [];
  try {
    const [l, wRes, dRes, hRes, q] = await Promise.all([
      getAllLessonsForCoach(),
      getWorkouts(true),
      getDimensions(),
      getHabits(true),
      getAllQuestionsForCoach(),
    ]);
    lessons = l || [];
    workouts = wRes.data || [];
    dims = dRes.data || [];
    habits = hRes.data || [];
    questions = q || [];
  } catch {
    return offlineCard(() => render());
  }

  let tab = "lessons";
  let editingWorkout = null;
  const host = el("div");
  const tabsHost = el("div", { class: "tabs" });

  async function swapLessons(idxA, idxB) {
    const a = lessons[idxA];
    const b = lessons[idxB];
    if (!a || !b) return;
    const tmp = a.sort;
    a.sort = b.sort;
    b.sort = tmp;
    await Promise.all([saveLesson(a), saveLesson(b)]);
    lessons.sort((x, y) => x.sort - y.sort);
    toast(t("common.saved"));
    drawTab();
  }

  function renderLessonsTab() {
    return el(
      "div",
      { class: "stack" },
      el(
        "div",
        { class: "row row--between" },
        el("h2", null, t("coach.content.lessons")),
        el("a", { href: "/coach/content/new", class: "btn btn--primary btn--sm" }, t("coach.content.addLesson")),
      ),
      el(
        "div",
        { class: "table-wrap" },
        el(
          "table",
          { class: "table" },
          el(
            "thead",
            null,
            el(
              "tr",
              null,
              el("th", null, t("coach.content.order")),
              el("th", null, t("coach.content.titleAr")),
              el("th", null, t("coach.content.week")),
              el("th", null, t("coach.content.dimension")),
              el("th", null, t("coach.content.type")),
              el("th", null, t("coach.content.status")),
              el("th", null, t("coach.content.rights")),
              el("th", null, t("coach.pay.col.actions")),
            ),
          ),
          el(
            "tbody",
            null,
            ...lessons.map((l, idx) =>
              el(
                "tr",
                null,
                el(
                  "td",
                  null,
                  el(
                    "div",
                    { class: "row" },
                    ltr(String(l.sort)),
                    el(
                      "button",
                      { type: "button", class: "btn btn--ghost btn--sm", disabled: idx === 0, onClick: () => swapLessons(idx, idx - 1) },
                      t("coach.content.moveUp"),
                    ),
                    el(
                      "button",
                      { type: "button", class: "btn btn--ghost btn--sm", disabled: idx === lessons.length - 1, onClick: () => swapLessons(idx, idx + 1) },
                      t("coach.content.moveDown"),
                    ),
                  ),
                ),
                el("td", null, el("strong", null, pick(l, "title")), el("div", { class: "xs muted" }, l.title_en)),
                el("td", null, ltr(String(l.week))),
                el("td", null, l.dimension_id),
                el("td", null, t(`learn.type.${l.type}`)),
                el("td", null, statusBadge(t(`coach.content.status.${l.status}`), statusTone(l.status))),
                el("td", null, statusBadge(t(`coach.content.rights.${l.rights}`), rightsTone(l.rights))),
                el(
                  "td",
                  null,
                  el(
                    "div",
                    { class: "row" },
                    el("a", { href: `/coach/content/${l.id}`, class: "btn btn--secondary btn--sm" }, t("common.edit")),
                    el(
                      "button",
                      {
                        type: "button",
                        class: "btn btn--danger btn--sm",
                        onClick: async () => {
                          const ok = await confirmDialog({ title: t("common.delete"), message: pick(l, "title"), danger: true });
                          if (!ok) return;
                          await deleteLesson(l.id);
                          lessons = lessons.filter((x) => x.id !== l.id);
                          toast(t("common.saved"));
                          drawTab();
                        },
                      },
                      t("common.delete"),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  function renderWorkoutsTab() {
    if (editingWorkout) {
      const w = structuredClone(editingWorkout);
      if (!Array.isArray(w.exercises)) w.exercises = [];
      const exHost = el("div", { class: "stack stack--sm" });

      const drawExercises = () => {
        exHost.replaceChildren(
          ...w.exercises.map((ex, idx) =>
            el(
              "div",
              { class: "card card--compact stack stack--sm" },
              el(
                "div",
                { class: "row row--between" },
                el("strong", { class: "small" }, `#${idx + 1}`),
                el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn--ghost btn--sm",
                    onClick: () => {
                      w.exercises.splice(idx, 1);
                      drawExercises();
                    },
                  },
                  t("common.delete"),
                ),
              ),
              el(
                "div",
                { class: "grid-2" },
                el("input", { class: "input", value: ex.name_ar || "", placeholder: t("coach.content.exNameAr"), onInput: (e) => (ex.name_ar = e.target.value) }),
                el("input", { class: "input", value: ex.name_en || "", placeholder: t("coach.content.exNameEn"), onInput: (e) => (ex.name_en = e.target.value) }),
              ),
              el(
                "div",
                { class: "grid-3" },
                el("input", { class: "input", value: ex.dose || "", placeholder: t("coach.content.exDose"), onInput: (e) => (ex.dose = e.target.value) }),
                el("input", { class: "input", value: ex.note_ar || "", placeholder: t("coach.content.exNoteAr"), onInput: (e) => (ex.note_ar = e.target.value) }),
                el("input", { class: "input", value: ex.note_en || "", placeholder: t("coach.content.exNoteEn"), onInput: (e) => (ex.note_en = e.target.value) }),
              ),
            ),
          ),
        );
      };
      drawExercises();

      return el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            if (!w.id) w.id = `workout-${Date.now()}`;
            await saveWorkout(w);
            workouts = (await getWorkouts(true)).data || [];
            editingWorkout = null;
            toast(t("common.saved"));
            drawTab();
          },
        },
        el(
          "div",
          { class: "row row--between" },
          el("h2", null, pick(w, "title") || t("common.add")),
          el("button", { type: "button", class: "btn btn--secondary btn--sm", onClick: () => { editingWorkout = null; drawTab(); } }, t("common.back")),
        ),
        el(
          "div",
          { class: "grid-2" },
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleAr")), el("input", { class: "input", value: w.title_ar || "", onInput: (e) => (w.title_ar = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleEn")), el("input", { class: "input", value: w.title_en || "", onInput: (e) => (w.title_en = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.summaryAr")), el("input", { class: "input", value: w.summary_ar || "", onInput: (e) => (w.summary_ar = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.summaryEn")), el("input", { class: "input", value: w.summary_en || "", onInput: (e) => (w.summary_en = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.levelAr")), el("input", { class: "input", value: w.level_ar || "", onInput: (e) => (w.level_ar = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.levelEn")), el("input", { class: "input", value: w.level_en || "", onInput: (e) => (w.level_en = e.target.value) })),
        ),
        el(
          "div",
          { class: "grid-3" },
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.minutes")), el("input", { type: "number", class: "input", value: String(w.minutes || 15), onInput: (e) => (w.minutes = Number(e.target.value)) })),
          el(
            "label",
            { class: "field" },
            el("span", { class: "field__label" }, t("coach.content.status")),
            el(
              "select",
              { class: "select", value: w.status || "published", onChange: (e) => (w.status = e.target.value) },
              el("option", { value: "published" }, t("coach.content.status.published")),
              el("option", { value: "draft" }, t("coach.content.status.draft")),
            ),
          ),
          el(
            "label",
            { class: "field" },
            el("span", { class: "field__label" }, t("coach.content.rights")),
            el(
              "select",
              { class: "select", value: w.rights || "owned", onChange: (e) => (w.rights = e.target.value) },
              el("option", { value: "owned" }, t("coach.content.rights.owned")),
              el("option", { value: "licensed" }, t("coach.content.rights.licensed")),
              el("option", { value: "permission_pending" }, t("coach.content.rights.permission_pending")),
              el("option", { value: "source_noted" }, t("coach.content.rights.source_noted")),
            ),
          ),
        ),
        el("h3", null, t("coach.content.exercises")),
        exHost,
        el(
          "div",
          { class: "row row--between" },
          el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary btn--sm",
              onClick: () => {
                w.exercises.push({ name_ar: "", name_en: "", dose: "", note_ar: "", note_en: "" });
                drawExercises();
              },
            },
            t("coach.content.addExercise"),
          ),
          el("button", { type: "submit", class: "btn btn--primary" }, t("common.save")),
        ),
      );
    }

    return el(
      "div",
      { class: "stack" },
      ...workouts.map((w) =>
        el(
          "div",
          { class: "card card--compact row row--between" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("strong", null, pick(w, "title")),
            el("span", { class: "xs muted" }, `${t("common.minutes", { n: w.minutes })} · ${(w.exercises || []).length}`),
          ),
          el(
            "div",
            { class: "row" },
            statusBadge(t(`coach.content.status.${w.status || "published"}`), statusTone(w.status || "published")),
            statusBadge(t(`coach.content.rights.${w.rights || "owned"}`), rightsTone(w.rights || "owned")),
            el("button", { type: "button", class: "btn btn--secondary btn--sm", onClick: () => { editingWorkout = w; drawTab(); } }, t("common.edit")),
          ),
        ),
      ),
    );
  }

  function renderDimensionsTab() {
    return el(
      "div",
      { class: "stack" },
      ...dims.map((d) => {
        const draft = { ...d };
        return el(
          "form",
          {
            class: "card card--compact stack stack--sm",
            onSubmit: async (e) => {
              e.preventDefault();
              await saveDimension(draft);
              toast(t("common.saved"));
            },
          },
          el("strong", { class: "small" }, ltr(d.id)),
          el(
            "div",
            { class: "grid-3" },
            el("input", { class: "input", value: draft.title_ar, "aria-label": t("coach.content.titleAr"), onInput: (e) => (draft.title_ar = e.target.value) }),
            el("input", { class: "input", value: draft.title_en, "aria-label": t("coach.content.titleEn"), onInput: (e) => (draft.title_en = e.target.value) }),
            el("input", { type: "number", class: "input", value: String(draft.sort), "aria-label": t("coach.content.order"), onInput: (e) => (draft.sort = Number(e.target.value)) }),
          ),
          el(
            "div",
            { class: "grid-2" },
            el("input", { class: "input", value: draft.blurb_ar, "aria-label": t("coach.content.blurbAr"), onInput: (e) => (draft.blurb_ar = e.target.value) }),
            el("input", { class: "input", value: draft.blurb_en, "aria-label": t("coach.content.blurbEn"), onInput: (e) => (draft.blurb_en = e.target.value) }),
          ),
          el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--secondary btn--sm" }, t("common.save"))),
        );
      }),
    );
  }

  function renderHabitsTab() {
    return el(
      "div",
      { class: "stack" },
      ...habits.map((h) => {
        const draft = { ...h };
        return el(
          "form",
          {
            class: "card card--compact stack stack--sm",
            onSubmit: async (e) => {
              e.preventDefault();
              await saveHabit(draft);
              toast(t("common.saved"));
            },
          },
          el(
            "div",
            { class: "grid-4" },
            el("input", { class: "input", value: draft.title_ar, "aria-label": t("coach.content.titleAr"), onInput: (e) => (draft.title_ar = e.target.value) }),
            el("input", { class: "input", value: draft.title_en, "aria-label": t("coach.content.titleEn"), onInput: (e) => (draft.title_en = e.target.value) }),
            el("input", { type: "number", class: "input", value: String(draft.sort), "aria-label": t("coach.content.order"), onInput: (e) => (draft.sort = Number(e.target.value)) }),
            el(
              "label",
              { class: "row small" },
              el("input", { type: "checkbox", checked: draft.active, onChange: (e) => (draft.active = e.target.checked) }),
              el("span", null, t("coach.content.active")),
            ),
          ),
          el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--secondary btn--sm" }, t("common.save"))),
        );
      }),
    );
  }

  function renderQuestionsTab() {
    const addAr = el("input", { class: "input", placeholder: t("coach.content.qTextAr") });
    const addEn = el("input", { class: "input", placeholder: t("coach.content.qTextEn") });
    const addDim = el(
      "select",
      { class: "select" },
      ...dims.map((d) => el("option", { value: d.id }, pick(d, "title"))),
    );
    const addRev = el("input", { type: "checkbox" });

    return el(
      "div",
      { class: "stack" },
      el(
        "form",
        {
          class: "card card--compact stack stack--sm",
          onSubmit: async (e) => {
            e.preventDefault();
            if (!addAr.value.trim() || !addEn.value.trim()) return;
            await saveQuestion({
              dimension_id: addDim.value,
              text_ar: addAr.value.trim(),
              text_en: addEn.value.trim(),
              reverse: addRev.checked,
              sort: questions.filter((x) => x.dimension_id === addDim.value).length + 1,
              active: true,
            });
            questions = await getAllQuestionsForCoach();
            toast(t("common.saved"));
            drawTab();
          },
        },
        el("h3", null, t("coach.content.addQuestion")),
        el("div", { class: "grid-3" }, addDim, addAr, addEn),
        el(
          "div",
          { class: "row row--between" },
          el("label", { class: "row small" }, addRev, el("span", null, t("coach.content.reverseLabel"))),
          el("button", { type: "submit", class: "btn btn--primary btn--sm" }, t("common.add")),
        ),
      ),
      ...dims.map((d) => {
        const qs = questions.filter((q) => q.dimension_id === d.id).sort((a, b) => a.sort - b.sort);
        return el(
          "section",
          { class: "card stack stack--sm" },
          el("h3", null, pick(d, "title")),
          ...qs.map((q) => {
            const draft = { ...q };
            return el(
              "form",
              {
                class: "stack stack--sm",
                style: "border-block-start:1px solid var(--line);padding-block-start:0.75rem",
                onSubmit: async (e) => {
                  e.preventDefault();
                  await saveQuestion(draft);
                  toast(t("common.saved"));
                },
              },
              el(
                "div",
                { class: "grid-2" },
                el("input", { class: "input", value: draft.text_ar, onInput: (e) => (draft.text_ar = e.target.value) }),
                el("input", { class: "input", value: draft.text_en, onInput: (e) => (draft.text_en = e.target.value) }),
              ),
              el(
                "div",
                { class: "row row--between" },
                el(
                  "div",
                  { class: "row" },
                  el(
                    "label",
                    { class: "row small" },
                    el("input", { type: "checkbox", checked: draft.reverse, onChange: (e) => (draft.reverse = e.target.checked) }),
                    el("span", null, t("coach.content.reverseLabel")),
                  ),
                  el(
                    "label",
                    { class: "row small" },
                    el("input", { type: "checkbox", checked: draft.active, onChange: (e) => (draft.active = e.target.checked) }),
                    el("span", null, t("coach.content.active")),
                  ),
                ),
                el("button", { type: "submit", class: "btn btn--secondary btn--sm" }, t("common.save")),
              ),
            );
          }),
        );
      }),
    );
  }

  function drawTab() {
    tabsHost.replaceChildren(
      ...["lessons", "workouts", "dimensions", "habits", "questions"].map((k) =>
        el(
          "button",
          {
            type: "button",
            class: "tab",
            "aria-selected": tab === k ? "true" : "false",
            onClick: () => {
              tab = k;
              editingWorkout = null;
              drawTab();
            },
          },
          t(`coach.content.${k}`),
        ),
      ),
      el("a", { href: "/coach/content/worksheets", class: "tab" }, t("coach.content.worksheets")),
    );

    if (tab === "lessons") host.replaceChildren(renderLessonsTab());
    else if (tab === "workouts") host.replaceChildren(renderWorkoutsTab());
    else if (tab === "dimensions") host.replaceChildren(renderDimensionsTab());
    else if (tab === "habits") host.replaceChildren(renderHabitsTab());
    else host.replaceChildren(renderQuestionsTab());
  }

  drawTab();

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.content.title"))),
    tabsHost,
    host,
  );
}

export async function renderCoachLessonEditor({ params }) {
  let lessons = [];
  let dims = [];
  try {
    const [l, dRes] = await Promise.all([getAllLessonsForCoach(), getDimensions()]);
    lessons = l || [];
    dims = dRes.data || [];
  } catch {
    return offlineCard(() => render());
  }

  const isNew = params.id === "new";
  const found = isNew ? null : lessons.find((x) => x.id === params.id);
  const draft = found
    ? { ...found }
    : {
        id: "",
        dimension_id: dims[0]?.id || "body",
        week: Math.min(8, lessons.length + 1),
        sort: lessons.length + 1,
        type: "reading",
        minutes: 6,
        title_ar: "",
        title_en: "",
        summary_ar: "",
        summary_en: "",
        body_ar: "",
        body_en: "",
        video_path: null,
        image_path: null,
        status: "draft",
        rights: "owned",
        rights_source: "",
      };

  const warnHost = el("div");
  const statusSelect = el(
    "select",
    {
      class: "select",
      value: draft.status,
      onChange: (e) => {
        draft.status = e.target.value;
        drawWarn();
      },
    },
    el("option", { value: "published" }, t("coach.content.status.published")),
    el("option", { value: "draft" }, t("coach.content.status.draft")),
  );

  function drawWarn() {
    warnHost.replaceChildren();
    if (draft.rights === "permission_pending") {
      warnHost.appendChild(
        el(
          "div",
          { class: "notice notice--danger stack stack--sm" },
          el("p", { class: "small" }, t("coach.content.rightsWarn")),
          draft.status === "published"
            ? el(
                "div",
                null,
                el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn--danger btn--sm",
                    onClick: async () => {
                      draft.status = "draft";
                      statusSelect.value = "draft";
                      if (!isNew && draft.id) {
                        await saveLesson(draft);
                        toast(t("common.saved"));
                      }
                      drawWarn();
                    },
                  },
                  t("coach.content.unpublishNow"),
                ),
              )
            : null,
        ),
      );
    }
  }
  drawWarn();

  const videoPathLabel = el("span", { class: "xs muted" }, ltr(draft.video_path || "—"));
  const imagePathLabel = el("span", { class: "xs muted" }, ltr(draft.image_path || "—"));

  return el(
    "form",
    {
      class: "stack stack--lg",
      onSubmit: async (e) => {
        e.preventDefault();
        if (!draft.id.trim()) {
          draft.id = (draft.title_en || `lesson-${Date.now()}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        }
        try {
          await saveLesson(draft);
          toast(t("common.saved"));
          navigate("/coach/content");
        } catch (err) {
          toast(err?.message || t("common.error"), "danger");
        }
      },
    },
    el("a", { href: "/coach/content", class: "small" }, t("common.back")),
    el("h1", null, isNew ? t("coach.content.newLesson") : t("coach.content.editLesson")),
    warnHost,
    el(
      "div",
      { class: "card stack" },
      el(
        "div",
        { class: "grid-3" },
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.slug")),
          el("input", { class: "input", dir: "ltr", value: draft.id, disabled: !isNew, onInput: (e) => (draft.id = e.target.value) }),
        ),
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.week")),
          el("input", { type: "number", class: "input", min: "1", max: "8", value: String(draft.week), onInput: (e) => (draft.week = Number(e.target.value)) }),
        ),
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.minutes")),
          el("input", { type: "number", class: "input", min: "1", value: String(draft.minutes), onInput: (e) => (draft.minutes = Number(e.target.value)) }),
        ),
      ),
      el(
        "div",
        { class: "grid-4" },
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.dimension")),
          el(
            "select",
            { class: "select", value: draft.dimension_id, onChange: (e) => (draft.dimension_id = e.target.value) },
            ...dims.map((d) => el("option", { value: d.id }, pick(d, "title"))),
          ),
        ),
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.type")),
          el(
            "select",
            { class: "select", value: draft.type, onChange: (e) => (draft.type = e.target.value) },
            el("option", { value: "reading" }, t("learn.type.reading")),
            el("option", { value: "video" }, t("learn.type.video")),
          ),
        ),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.status")), statusSelect),
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.rights")),
          el(
            "select",
            {
              class: "select",
              value: draft.rights,
              onChange: (e) => {
                draft.rights = e.target.value;
                drawWarn();
              },
            },
            el("option", { value: "owned" }, t("coach.content.rights.owned")),
            el("option", { value: "licensed" }, t("coach.content.rights.licensed")),
            el("option", { value: "permission_pending" }, t("coach.content.rights.permission_pending")),
            el("option", { value: "source_noted" }, t("coach.content.rights.source_noted")),
          ),
        ),
      ),
      el(
        "label",
        { class: "field" },
        el("span", { class: "field__label" }, t("coach.content.rightsSource")),
        el("input", { class: "input", value: draft.rights_source || "", onInput: (e) => (draft.rights_source = e.target.value) }),
      ),
      el(
        "div",
        { class: "grid-2" },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleAr")), el("input", { class: "input", value: draft.title_ar, required: true, onInput: (e) => (draft.title_ar = e.target.value) })),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleEn")), el("input", { class: "input", value: draft.title_en, required: true, onInput: (e) => (draft.title_en = e.target.value) })),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.summaryAr")), el("input", { class: "input", value: draft.summary_ar, onInput: (e) => (draft.summary_ar = e.target.value) })),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.summaryEn")), el("input", { class: "input", value: draft.summary_en, onInput: (e) => (draft.summary_en = e.target.value) })),
      ),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.bodyAr")), el("textarea", { class: "textarea", rows: "6", value: draft.body_ar, onInput: (e) => (draft.body_ar = e.target.value) })),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.bodyEn")), el("textarea", { class: "textarea", rows: "6", value: draft.body_en, onInput: (e) => (draft.body_en = e.target.value) })),
      el(
        "div",
        { class: "grid-2" },
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.video")),
          el("input", {
            type: "file",
            accept: "video/*",
            class: "input",
            onChange: async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const path = `${draft.id || "lesson"}/${Date.now()}-${file.name}`;
              try {
                await uploadMedia("lesson-videos", path, file);
                draft.video_path = path;
                videoPathLabel.textContent = path;
                toast(t("common.saved"));
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          }),
          videoPathLabel,
        ),
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, t("coach.content.image")),
          el("input", {
            type: "file",
            accept: "image/*",
            class: "input",
            onChange: async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const path = `${draft.id || "lesson"}/${Date.now()}-${file.name}`;
              try {
                await uploadMedia("lesson-images", path, file);
                draft.image_path = path;
                imagePathLabel.textContent = path;
                toast(t("common.saved"));
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          }),
          imagePathLabel,
        ),
      ),
      el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--primary" }, t("common.save"))),
    ),
  );
}

export async function renderCoachWorksheets() {
  let worksheets = [];
  let allAnswers = [];
  try {
    const [wRes, a] = await Promise.all([getWorksheets(true), getAllWorksheetAnswersForCoach()]);
    worksheets = wRes.data || [];
    allAnswers = a || [];
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  let selectedId = null;
  let subMode = "preview"; // preview | answers | edit
  const detailHost = el("div");

  function drawDetail() {
    detailHost.replaceChildren();
    const ws = worksheets.find((w) => w.id === selectedId);
    if (!ws) return;

    const wsAnswers = allAnswers.filter((a) => a.worksheet_id === ws.id);

    const header = el(
      "div",
      { class: "row row--between" },
      el("h2", null, `${t("common.week", { n: ws.week })} — ${pick(ws, "title")}`),
      el(
        "div",
        { class: "row" },
        el("button", { type: "button", class: subMode === "preview" ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm", onClick: () => { subMode = "preview"; drawDetail(); } }, t("coach.ws.preview")),
        el("button", { type: "button", class: subMode === "answers" ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm", onClick: () => { subMode = "answers"; drawDetail(); } }, t("coach.ws.answers")),
        el("button", { type: "button", class: subMode === "edit" ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm", onClick: () => { subMode = "edit"; drawDetail(); } }, t("common.edit")),
      ),
    );

    let body;
    if (subMode === "preview") {
      body = renderWorksheetFields({ fields: ws.fields, values: {}, readOnly: true });
    } else if (subMode === "answers") {
      body = wsAnswers.length
        ? el(
            "div",
            { class: "table-wrap" },
            el(
              "table",
              { class: "table" },
              el("thead", null, el("tr", null, el("th", null, t("coach.col.name")), el("th", null, t("coach.col.code")), el("th", null, t("coach.client.lastSaved")), el("th", null, t("coach.pay.col.status")))),
              el(
                "tbody",
                null,
                ...wsAnswers.map((a) => {
                  const pr = computeWorksheetProgress(ws, a.answers);
                  return el(
                    "tr",
                    null,
                    el("td", null, el("a", { href: `/coach/client/${a.user_id}` }, a.client_name)),
                    el("td", null, ltr(a.client_code)),
                    el("td", null, formatDateTime(a.updated_at, lang)),
                    el("td", null, statusBadge(pr.status === "complete" ? t("worksheets.complete") : t("worksheets.inProgress", { n: pr.pct }), pr.status === "complete" ? "ok" : "warn")),
                  );
                }),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("coach.ws.noAnswers"));
    } else {
      const draft = { ...ws };
      body = el(
        "form",
        {
          class: "stack",
          onSubmit: async (e) => {
            e.preventDefault();
            await saveWorksheetMeta(draft);
            Object.assign(ws, draft);
            toast(t("common.saved"));
            render();
          },
        },
        el(
          "div",
          { class: "grid-2" },
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleAr")), el("input", { class: "input", value: draft.title_ar, onInput: (e) => (draft.title_ar = e.target.value) })),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.content.titleEn")), el("input", { class: "input", value: draft.title_en, onInput: (e) => (draft.title_en = e.target.value) })),
        ),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.ws.introAr")), el("textarea", { class: "textarea", rows: "2", value: draft.intro_ar, onInput: (e) => (draft.intro_ar = e.target.value) })),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.ws.introEn")), el("textarea", { class: "textarea", rows: "2", value: draft.intro_en, onInput: (e) => (draft.intro_en = e.target.value) })),
        el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--primary" }, t("common.save"))),
      );
    }

    detailHost.appendChild(el("section", { class: "card stack" }, header, body));
  }

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.ws.title"))),
    el(
      "div",
      { class: "stack" },
      ...worksheets.map((ws) => {
        const wsAns = allAnswers.filter((a) => a.worksheet_id === ws.id);
        const started = wsAns.filter((a) => computeWorksheetProgress(ws, a.answers).status !== "not_started").length;
        const completed = wsAns.filter((a) => computeWorksheetProgress(ws, a.answers).status === "complete").length;
        return el(
          "div",
          { class: "card card--compact row row--between" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("span", { class: "xs muted" }, t("common.week", { n: ws.week })),
            el("strong", null, pick(ws, "title")),
            el("span", { class: "xs muted" }, `${t("coach.ws.started", { n: started })} · ${t("coach.ws.completed", { n: completed })}`),
          ),
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                type: "button",
                class: "btn btn--ghost btn--sm",
                onClick: async () => {
                  ws.active = !ws.active;
                  await saveWorksheetMeta(ws);
                  toast(t("common.saved"));
                  render();
                },
              },
              ws.active ? t("coach.content.active") : t("coach.content.inactive"),
            ),
            el(
              "button",
              {
                type: "button",
                class: "btn btn--secondary btn--sm",
                onClick: () => {
                  selectedId = ws.id;
                  subMode = "preview";
                  drawDetail();
                },
              },
              t("coach.ws.preview"),
            ),
            el(
              "button",
              {
                type: "button",
                class: "btn btn--primary btn--sm",
                onClick: () => {
                  selectedId = ws.id;
                  subMode = "answers";
                  drawDetail();
                },
              },
              t("coach.ws.answers"),
            ),
          ),
        );
      }),
    ),
    detailHost,
  );
}
