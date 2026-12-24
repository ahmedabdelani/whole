import { t, pick, getLang } from "../i18n.js";
import { getWorkouts, getWorkoutLogs, addWorkoutLog } from "../api.js";
import { el, ltr, toast, formatDateTime, offlineCard } from "../ui.js";
import { render } from "../router.js";

function formatClock(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export async function renderTrain() {
  let workouts = [];
  let logs = [];
  try {
    const [wRes, lRes] = await Promise.all([getWorkouts(), getWorkoutLogs().catch(() => ({ data: [] }))]);
    workouts = wRes.data || [];
    logs = lRes.data || [];
  } catch {
    return offlineCard(() => render());
  }

  let selected = workouts[0] || null;
  let seconds = 0;
  let timerId = null;
  let effort = 3;

  const root = el("div", { class: "stack stack--lg" });
  const detailHost = el("div", { class: "stack" });

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function renderSelected() {
    stopTimer();
    seconds = 0;
    detailHost.replaceChildren();
    if (!selected) return;

    const clockEl = el("span", { class: "timer-box__clock" }, ltr(formatClock(0)));
    const minInput = el("input", { class: "input", type: "number", min: "1", max: "180", value: String(selected.minutes || 15) });
    const startBtn = el("button", { type: "button", class: "btn btn--primary btn--sm" }, t("train.start"));
    const resetBtn = el("button", { type: "button", class: "btn btn--secondary btn--sm" }, t("train.reset"));

    startBtn.addEventListener("click", () => {
      if (timerId) {
        stopTimer();
        startBtn.textContent = t("train.start");
      } else {
        timerId = setInterval(() => {
          seconds++;
          clockEl.replaceChildren(ltr(formatClock(seconds)));
          if (seconds >= 60) minInput.value = String(Math.max(1, Math.round(seconds / 60)));
        }, 1000);
        startBtn.textContent = t("train.pause");
      }
    });

    resetBtn.addEventListener("click", () => {
      stopTimer();
      seconds = 0;
      clockEl.replaceChildren(ltr(formatClock(0)));
      startBtn.textContent = t("train.start");
    });

    const effortScale = el("div", { class: "scale" });
    const drawEffort = () => {
      effortScale.replaceChildren(
        ...[1, 2, 3, 4, 5].map((n) =>
          el(
            "button",
            {
              type: "button",
              class: "scale__btn",
              "aria-pressed": effort === n ? "true" : "false",
              onClick: () => {
                effort = n;
                drawEffort();
              },
            },
            String(n),
          ),
        ),
      );
    };
    drawEffort();

    const saveBtn = el(
      "button",
      {
        type: "button",
        class: "btn btn--primary",
        onClick: async () => {
          saveBtn.disabled = true;
          stopTimer();
          try {
            const res = await addWorkoutLog({
              workout_id: selected.id,
              minutes: Number(minInput.value || selected.minutes || 15),
              effort,
            });
            toast(res.queued ? t("common.queued") : t("train.logged"));
            render();
          } catch (err) {
            toast(err?.message || t("common.error"), "danger");
            saveBtn.disabled = false;
          }
        },
      },
      t("train.saveLog"),
    );

    const exercises = Array.isArray(selected.exercises) ? selected.exercises : [];
    detailHost.append(
      el(
        "section",
        { class: "card stack" },
        el(
          "div",
          { class: "stack stack--sm" },
          el("h2", null, pick(selected, "title")),
          el(
            "div",
            { class: "meta" },
            el("span", null, pick(selected, "level")),
            el("span", { class: "meta__sep" }),
            el("span", null, t("common.minutes", { n: selected.minutes })),
          ),
          el("p", { class: "small" }, pick(selected, "summary")),
        ),
        el(
          "div",
          { class: "timer-box" },
          el("div", { class: "stack stack--sm" }, el("span", { class: "xs muted" }, t("train.timer")), clockEl),
          el("div", { class: "row" }, startBtn, resetBtn),
        ),
        el("h3", null, t("train.exercises")),
        el(
          "div",
          { class: "stack stack--sm" },
          ...exercises.map((ex, i) =>
            el(
              "div",
              { class: "card card--compact card--subtle stack stack--sm" },
              el(
                "div",
                { class: "row row--between" },
                el("strong", null, `${i + 1}. ${pick(ex, "name")}`),
                el("span", { class: "small muted" }, ltr(ex.dose || "")),
              ),
              pick(ex, "note") ? el("p", { class: "xs muted" }, pick(ex, "note")) : null,
            ),
          ),
        ),
        el("hr", { class: "divider" }),
        el("h3", null, t("train.logTitle")),
        el(
          "div",
          { class: "grid-2" },
          el("label", { class: "field" }, el("span", { class: "field__label" }, t("train.minutesLabel")), minInput),
          el("div", { class: "field" }, el("span", { class: "field__label" }, t("train.effortLabel")), effortScale),
        ),
        el("div", null, saveBtn),
      ),
    );
  }

  const picker = el(
    "div",
    { class: "grid-3" },
    ...workouts.map((w) => {
      const btn = el(
        "button",
        {
          type: "button",
          class: "card card--compact card--interactive stack stack--sm",
          "aria-pressed": selected?.id === w.id ? "true" : "false",
          onClick: () => {
            selected = w;
            picker.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
            btn.setAttribute("aria-pressed", "true");
            renderSelected();
          },
        },
        el("strong", null, pick(w, "title")),
        el("span", { class: "xs muted" }, `${pick(w, "level")} · ${t("common.minutes", { n: w.minutes })}`),
      );
      return btn;
    }),
  );

  renderSelected();

  const wMap = Object.fromEntries(workouts.map((w) => [w.id, w]));
  const logsCard = el(
    "section",
    { class: "card stack" },
    el("h2", null, t("train.recent")),
    logs.length
      ? el(
          "div",
          { class: "stack stack--sm" },
          ...logs.slice(0, 8).map((lg) =>
            el(
              "div",
              { class: "row row--between small" },
              el("strong", null, wMap[lg.workout_id] ? pick(wMap[lg.workout_id], "title") : lg.workout_id || "—"),
              el(
                "span",
                { class: "muted" },
                `${t("common.minutes", { n: lg.minutes })} · ${lg.effort}/5 · ${formatDateTime(lg.created_at, getLang())}`,
              ),
            ),
          ),
        )
      : el("p", { class: "small muted" }, t("train.noLogs")),
  );

  root.append(
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("train.title")), el("p", { class: "page-head__sub" }, t("train.sub"))),
    ),
    picker,
    detailHost,
    logsCard,
  );
  return root;
}
