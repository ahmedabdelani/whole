import { t } from "../../i18n.js";
import { render } from "../../router.js";
import { getSettings, updateSettings } from "../../api.js";
import { refreshAuthState } from "../../auth.js";
import { el, ltr, toast, offlineCard } from "../../ui.js";

export async function renderCoachSettings() {
  let settings = null;
  try {
    settings = (await getSettings()).data;
  } catch {
    return offlineCard(() => render());
  }

  const draft = { ...settings };

  function numField(labelKey, prop, min = 0) {
    return el(
      "label",
      { class: "field" },
      el("span", { class: "field__label" }, t(labelKey)),
      el("input", {
        type: "number",
        class: "input",
        min: String(min),
        value: String(draft[prop] ?? ""),
        onInput: (e) => (draft[prop] = Number(e.target.value)),
      }),
    );
  }

  function textField(labelKey, prop, dir = null) {
    return el(
      "label",
      { class: "field" },
      el("span", { class: "field__label" }, t(labelKey)),
      el("input", {
        type: "text",
        class: "input",
        dir,
        value: draft[prop] || "",
        onInput: (e) => (draft[prop] = e.target.value),
      }),
    );
  }

  return el(
    "form",
    {
      class: "stack stack--lg",
      onSubmit: async (e) => {
        e.preventDefault();
        try {
          await updateSettings({
            price_plus: draft.price_plus,
            price_pro: draft.price_pro,
            days_plus: draft.days_plus,
            days_pro: draft.days_pro,
            grace_days: draft.grace_days,
            free_lessons: draft.free_lessons,
            pay_instapay: draft.pay_instapay,
            pay_wallet: draft.pay_wallet,
            pay_name: draft.pay_name,
            whatsapp_number: draft.whatsapp_number,
            whatsapp_message_ar: draft.whatsapp_message_ar,
            whatsapp_message_en: draft.whatsapp_message_en,
          });
          await refreshAuthState();
          toast(t("common.saved"));
        } catch (err) {
          toast(err?.message || t("common.error"), "danger");
        }
      },
    },
    el("div", { class: "page-head" }, el("h1", null, t("coach.settings.title"))),
    el(
      "section",
      { class: "card stack" },
      el(
        "div",
        { class: "grid-3" },
        numField("coach.settings.pricePlus", "price_plus", 1),
        numField("coach.settings.pricePro", "price_pro", 1),
        numField("coach.settings.daysPlus", "days_plus", 1),
        numField("coach.settings.daysPro", "days_pro", 1),
        numField("coach.settings.graceDays", "grace_days", 0),
        numField("coach.settings.freeLessons", "free_lessons", 0),
      ),
      el(
        "div",
        { class: "grid-2" },
        textField("coach.settings.instapay", "pay_instapay", "ltr"),
        textField("coach.settings.wallet", "pay_wallet", "ltr"),
        textField("coach.settings.payName", "pay_name"),
        textField("coach.settings.whatsapp", "whatsapp_number", "ltr"),
      ),
      el(
        "label",
        { class: "field" },
        el("span", { class: "field__label" }, t("coach.settings.waAr")),
        el("textarea", {
          class: "textarea",
          rows: "2",
          value: draft.whatsapp_message_ar || "",
          onInput: (e) => (draft.whatsapp_message_ar = e.target.value),
        }),
      ),
      el(
        "label",
        { class: "field" },
        el("span", { class: "field__label" }, t("coach.settings.waEn")),
        el("textarea", {
          class: "textarea",
          rows: "2",
          dir: "ltr",
          value: draft.whatsapp_message_en || "",
          onInput: (e) => (draft.whatsapp_message_en = e.target.value),
        }),
      ),
      el(
        "div",
        { class: "notice" },
        el("strong", { class: "small" }, `${t("coach.settings.coachEmail")}: `, ltr(draft.coach_email || "")),
        el("p", { class: "xs muted" }, t("coach.settings.coachEmailNote")),
      ),
      el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--primary" }, t("common.save"))),
    ),
  );
}
