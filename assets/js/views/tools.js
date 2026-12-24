import { t, pick, getLang } from "../i18n.js";
import {
  getCheckins,
  saveCheckin,
  getHabits,
  getHabitEntries,
  toggleHabitEntry,
  getGoals,
  upsertGoal,
  deleteGoal,
  getJournalEntries,
  addJournalEntry,
  getReviews,
  addReview,
} from "../api.js";
import { el, statusBadge, toast, formatDate, formatDateTime, offlineCard } from "../ui.js";
import { render } from "../router.js";

function habitStreak(entries, habitId) {
  const days = new Set(entries.filter((e) => e.habit_id === habitId && e.done).map((e) => e.day));
  let n = 0;
  const d = new Date();
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export async function renderTools() {
  let checkins, habits, habitEntries, goals, journal, reviews;
  try {
    const [c, h, he, g, j, r] = await Promise.all([
      getCheckins(),
      getHabits(),
      getHabitEntries(),
      getGoals(),
      getJournalEntries(),
      getReviews(),
    ]);
    checkins = c.data || [];
    habits = h.data || [];
    habitEntries = he.data || [];
    goals = g.data || [];
    journal = j.data || [];
    reviews = r.data || [];
  } catch {
    return offlineCard(() => render());
  }

  const tabs = ["checkin", "habits", "goals", "journal", "review"];
  const params = new URLSearchParams(window.location.search);
  let activeTab = tabs.includes(params.get("tab")) ? params.get("tab") : "checkin";
  const today = new Date().toISOString().slice(0, 10);

  const root = el("div", { class: "stack stack--lg" });
  const tabBar = el("div", { class: "tabs", role: "tablist" });
  const panel = el("div", { class: "stack" });

  function drawTabs() {
    tabBar.replaceChildren(
      ...tabs.map((id) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            class: "tab",
            "aria-selected": activeTab === id ? "true" : "false",
            onClick: () => {
              activeTab = id;
              drawTabs();
              drawPanel();
            },
          },
          t(`tools.tab.${id}`),
        ),
      ),
    );
  }

  function buildScale(label, value, onChange) {
    const wrap = el("div", { class: "scale" });
    const draw = (cur) => {
      wrap.replaceChildren(
        ...[1, 2, 3, 4, 5].map((n) =>
          el(
            "button",
            {
              type: "button",
              class: "scale__btn",
              "aria-pressed": cur === n ? "true" : "false",
              onClick: () => {
                onChange(n);
                draw(n);
              },
            },
            String(n),
          ),
        ),
      );
    };
    draw(value);
    return el("div", { class: "field" }, el("span", { class: "field__label" }, label), wrap);
  }

  function drawPanel() {
    panel.replaceChildren();

    if (activeTab === "checkin") {
      const existing = checkins.find((c) => c.day === today);
      let mood = existing?.mood || 3;
      let energy = existing?.energy || 3;
      const noteEl = el("textarea", {
        class: "textarea",
        rows: "3",
        placeholder: t("tools.notePlaceholder"),
        value: existing?.note || "",
      });

      const form = el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            try {
              const res = await saveCheckin({ day: today, mood, energy, note: noteEl.value.trim() });
              toast(res.queued ? t("common.queued") : t("tools.checkinSaved"));
              render();
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        el("h2", null, t("tools.tab.checkin")),
        buildScale(t("tools.mood"), mood, (v) => (mood = v)),
        buildScale(t("tools.energy"), energy, (v) => (energy = v)),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.note")), noteEl),
        el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("common.save"))),
      );

      const hist = el(
        "section",
        { class: "card stack" },
        el("h3", null, t("tools.recentCheckins")),
        checkins.length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...checkins.slice(0, 14).map((c) =>
                el(
                  "div",
                  { class: "card card--compact card--subtle stack stack--sm" },
                  el(
                    "div",
                    { class: "row row--between small" },
                    el("strong", null, formatDate(c.day, getLang())),
                    el("span", { class: "muted" }, `${t("tools.mood").split(" ")[0]} ${c.mood}/5 · ${t("tools.energy").split(" ")[0]} ${c.energy}/5`),
                  ),
                  c.note ? el("p", { class: "small" }, c.note) : null,
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      );
      panel.append(form, hist);
    } else if (activeTab === "habits") {
      panel.append(
        el(
          "div",
          { class: "stack" },
          ...habits.map((h) => {
            const doneToday = habitEntries.some((e) => e.habit_id === h.id && e.day === today && e.done);
            const streak = habitStreak(habitEntries, h.id);
            return el(
              "button",
              {
                type: "button",
                class: "card card--compact card--interactive row row--between",
                "aria-pressed": doneToday ? "true" : "false",
                onClick: async () => {
                  try {
                    const res = await toggleHabitEntry(h.id, today, !doneToday);
                    if (res.queued) toast(t("common.queued"));
                    render();
                  } catch (err) {
                    toast(err?.message || t("common.error"), "danger");
                  }
                },
              },
              el(
                "div",
                { class: "stack stack--sm" },
                el("strong", null, pick(h, "title")),
                el("span", { class: "xs muted" }, t("tools.habitStreak", { n: streak })),
              ),
              doneToday ? statusBadge(t("tools.habitDoneToday"), "ok") : statusBadge(t("tools.habitTap"), "neutral"),
            );
          }),
        ),
      );
    } else if (activeTab === "goals") {
      const labelInput = el("input", { class: "input", type: "text", required: true });
      const targetInput = el("input", { class: "input", type: "number", min: "1", max: "100", value: "3" });
      const addForm = el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            if (!labelInput.value.trim()) return;
            try {
              const res = await upsertGoal({ label: labelInput.value.trim(), target: Number(targetInput.value || 1), progress: 0, done: false });
              toast(res.queued ? t("common.queued") : t("common.saved"));
              render();
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        el(
          "div",
          { class: "grid-2" },
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.goalLabel")), labelInput),
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.goalTarget")), targetInput),
        ),
        el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("tools.goalAdd"))),
      );

      const list = goals.length
        ? el(
            "div",
            { class: "stack" },
            ...goals.map((g) => {
              const pct = Math.min(100, Math.round((g.progress / Math.max(1, g.target)) * 100));
              return el(
                "div",
                { class: "card card--compact stack stack--sm" },
                el(
                  "div",
                  { class: "row row--between" },
                  el("strong", null, g.label),
                  g.done ? statusBadge(t("common.done"), "ok") : el("span", { class: "small muted" }, `${g.progress} / ${g.target}`),
                ),
                el("div", { class: "bar" }, el("div", { class: "bar__fill", style: `width:${pct}%` })),
                el(
                  "div",
                  { class: "row" },
                  el(
                    "button",
                    {
                      type: "button",
                      class: "btn btn--secondary btn--sm",
                      onClick: async () => {
                        const nextProg = Math.min(g.target, g.progress + 1);
                        await upsertGoal({ ...g, progress: nextProg, done: nextProg >= g.target });
                        render();
                      },
                    },
                    "+1",
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      class: "btn btn--ghost btn--sm",
                      onClick: async () => {
                        await upsertGoal({ ...g, done: !g.done, progress: !g.done ? g.target : g.progress });
                        render();
                      },
                    },
                    g.done ? t("common.retry") : t("common.done"),
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      class: "btn btn--ghost btn--sm",
                      onClick: async () => {
                        await deleteGoal(g.id);
                        render();
                      },
                    },
                    t("common.delete"),
                  ),
                ),
              );
            }),
          )
        : el("div", { class: "card small muted" }, t("tools.goalEmpty"));

      panel.append(addForm, list);
    } else if (activeTab === "journal") {
      const bodyInput = el("textarea", { class: "textarea", rows: "4", required: true });
      const form = el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            if (!bodyInput.value.trim()) return;
            try {
              const res = await addJournalEntry(bodyInput.value.trim());
              toast(res.queued ? t("common.queued") : t("common.saved"));
              render();
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.journalPrompt")), bodyInput),
        el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("tools.journalSave"))),
      );

      const list = journal.length
        ? el(
            "div",
            { class: "stack" },
            ...journal.map((j) =>
              el(
                "article",
                { class: "card card--compact stack stack--sm" },
                el("span", { class: "xs muted" }, formatDateTime(j.created_at, getLang())),
                el("p", null, j.body),
              ),
            ),
          )
        : el("div", { class: "card small muted" }, t("tools.journalEmpty"));

      panel.append(form, list);
    } else if (activeTab === "review") {
      const weekSel = el(
        "select",
        { class: "select" },
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((w) => el("option", { value: String(w) }, t("common.week", { n: w }))),
      );
      const winsIn = el("textarea", { class: "textarea", rows: "2" });
      const dragsIn = el("textarea", { class: "textarea", rows: "2" });
      const nextIn = el("textarea", { class: "textarea", rows: "2" });

      const form = el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            try {
              const res = await addReview({
                week: Number(weekSel.value),
                wins: winsIn.value.trim(),
                drags: dragsIn.value.trim(),
                next: nextIn.value.trim(),
              });
              toast(res.queued ? t("common.queued") : t("tools.reviewSaved"));
              render();
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.reviewWeek")), weekSel),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.reviewWins")), winsIn),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.reviewDrags")), dragsIn),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("tools.reviewNext")), nextIn),
        el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("tools.reviewSave"))),
      );

      const list = el(
        "section",
        { class: "card stack" },
        el("h3", null, t("tools.reviewHistory")),
        reviews.length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...reviews.map((r) =>
                el(
                  "div",
                  { class: "card card--compact card--subtle stack stack--sm" },
                  el(
                    "div",
                    { class: "row row--between small" },
                    el("strong", null, t("common.week", { n: r.week })),
                    el("span", { class: "muted" }, formatDate(r.created_at, getLang())),
                  ),
                  r.wins ? el("p", { class: "small" }, `${t("tools.reviewWins")} ${r.wins}`) : null,
                  r.drags ? el("p", { class: "small" }, `${t("tools.reviewDrags")} ${r.drags}`) : null,
                  r.next ? el("p", { class: "small" }, `${t("tools.reviewNext")} ${r.next}`) : null,
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      );

      panel.append(form, list);
    }
  }

  drawTabs();
  drawPanel();

  root.append(el("div", { class: "page-head" }, el("h1", null, t("tools.title"))), tabBar, panel);
  return root;
}
