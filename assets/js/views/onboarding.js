import { t, pick } from "../i18n.js";
import { navigate } from "../router.js";
import { getDimensions, updateOwnProfile } from "../api.js";
import { refreshAuthState } from "../auth.js";
import { el, toast } from "../ui.js";

export async function renderOnboarding({ auth }) {
  const { data: dims } = await getDimensions().catch(() => ({ data: [] }));
  let step = 1;
  const draft = {
    goal: auth.profile?.goal || "",
    focus: Array.isArray(auth.profile?.focus) ? [...auth.profile.focus] : [],
    days_per_week: auth.profile?.days_per_week || 3,
    preferred_time: auth.profile?.preferred_time || "evening",
  };

  const container = el("div", { class: "auth-shell" });
  const card = el("div", { class: "card auth-card stack" });
  container.appendChild(el("main", { class: "auth-shell__main" }, card));

  function draw() {
    card.replaceChildren();
    card.appendChild(
      el(
        "div",
        { class: "row row--between" },
        el("span", { class: "small muted" }, t("onboarding.step", { n: step })),
        el("a", { href: "/app", class: "small" }, t("common.skip")),
      ),
    );
    card.appendChild(
      el(
        "div",
        { class: "step-dots" },
        el("div", { class: `step-dot ${step >= 1 ? "step-dot--active" : ""}` }),
        el("div", { class: `step-dot ${step >= 2 ? "step-dot--active" : ""}` }),
        el("div", { class: `step-dot ${step >= 3 ? "step-dot--active" : ""}` }),
      ),
    );

    if (step === 1) {
      const goalInput = el("textarea", {
        class: "textarea",
        rows: "3",
        placeholder: t("onboarding.s1.placeholder"),
        value: draft.goal,
      });
      goalInput.addEventListener("input", () => {
        draft.goal = goalInput.value;
      });
      card.append(
        el("h1", null, t("onboarding.s1.title")),
        el("label", { class: "field" }, el("span", { class: "sr-only" }, t("onboarding.s1.title")), goalInput),
        el(
          "div",
          { class: "row row--end" },
          el(
            "button",
            {
              type: "button",
              class: "btn btn--primary",
              onClick: () => {
                step = 2;
                draw();
              },
            },
            t("common.next"),
          ),
        ),
      );
    } else if (step === 2) {
      const grid = el(
        "div",
        { class: "filter-bar" },
        ...dims.map((d) => {
          const active = draft.focus.includes(d.id);
          return el(
            "button",
            {
              type: "button",
              class: "filter-btn",
              "aria-pressed": active ? "true" : "false",
              onClick: () => {
                if (draft.focus.includes(d.id)) draft.focus = draft.focus.filter((x) => x !== d.id);
                else draft.focus.push(d.id);
                draw();
              },
            },
            pick(d, "title"),
          );
        }),
      );
      card.append(
        el("h1", null, t("onboarding.s2.title")),
        el("p", { class: "small muted" }, t("onboarding.s2.help")),
        grid,
        el(
          "div",
          { class: "row row--between" },
          el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary",
              onClick: () => {
                step = 1;
                draw();
              },
            },
            t("common.back"),
          ),
          el(
            "button",
            {
              type: "button",
              class: "btn btn--primary",
              onClick: () => {
                step = 3;
                draw();
              },
            },
            t("common.next"),
          ),
        ),
      );
    } else {
      const daysScale = el(
        "div",
        { class: "scale" },
        ...[2, 3, 4, 5, 6].map((n) =>
          el(
            "button",
            {
              type: "button",
              class: "scale__btn",
              "aria-pressed": draft.days_per_week === n ? "true" : "false",
              onClick: () => {
                draft.days_per_week = n;
                draw();
              },
            },
            String(n),
          ),
        ),
      );

      const timeSelect = el(
        "select",
        { class: "select" },
        el("option", { value: "morning", selected: draft.preferred_time === "morning" }, t("onboarding.time.morning")),
        el("option", { value: "afternoon", selected: draft.preferred_time === "afternoon" }, t("onboarding.time.afternoon")),
        el("option", { value: "evening", selected: draft.preferred_time === "evening" }, t("onboarding.time.evening")),
      );
      timeSelect.addEventListener("change", () => {
        draft.preferred_time = timeSelect.value;
      });

      const saveBtn = el(
        "button",
        {
          type: "button",
          class: "btn btn--primary",
          onClick: async () => {
            saveBtn.disabled = true;
            try {
              await updateOwnProfile(draft);
              await refreshAuthState();
              toast(t("common.saved"));
              navigate("/app", { replace: true });
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
              saveBtn.disabled = false;
            }
          },
        },
        t("onboarding.finish"),
      );

      card.append(
        el("h1", null, t("onboarding.s3.title")),
        el("div", { class: "field" }, el("span", { class: "field__label" }, t("onboarding.daysPerWeek")), daysScale),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("onboarding.preferredTime")), timeSelect),
        el(
          "div",
          { class: "row row--between" },
          el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary",
              onClick: () => {
                step = 2;
                draw();
              },
            },
            t("common.back"),
          ),
          saveBtn,
        ),
      );
    }
  }

  draw();
  return container;
}
