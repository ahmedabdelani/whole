import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getCoachSlots, createSessionSlots, updateSlotStatus, deleteSlot } from "../../api.js";
import { el, ltr, statusBadge, toast, confirmDialog, formatDateTime, offlineCard } from "../../ui.js";

export async function renderCoachAvailability() {
  let slots = [];
  try {
    slots = await getCoachSlots();
  } catch {
    return offlineCard(() => render());
  }

  let showPast = false;
  const lang = getLang();
  const listHost = el("div", { class: "stack" });

  function drawSlots() {
    const now = Date.now();
    const visible = slots.filter((s) => showPast || new Date(s.starts_at).getTime() >= now - 3600000);
    if (!visible.length) {
      listHost.replaceChildren(el("div", { class: "empty-state" }, el("p", { class: "small" }, t("common.none"))));
      return;
    }

    listHost.replaceChildren(
      ...visible.map((s) => {
        const tone = s.status === "open" ? "ok" : s.status === "booked" ? "warn" : "neutral";
        return el(
          "div",
          { class: "card card--compact row row--between" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("strong", null, formatDateTime(s.starts_at, lang)),
            el(
              "span",
              { class: "xs muted" },
              `${t("common.minutes", { n: s.minutes })} · ${t(`sessions.mode.${s.mode}`)}${s.place ? ` · ${s.place}` : ""}`,
            ),
            s.client_name ? el("span", { class: "small" }, s.client_name) : null,
          ),
          el(
            "div",
            { class: "row" },
            statusBadge(t(`coach.avail.status.${s.status}`), tone),
            s.status !== "booked"
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn--secondary btn--sm",
                    onClick: async () => {
                      const next = s.status === "blocked" ? "open" : "blocked";
                      await updateSlotStatus(s.id, next);
                      toast(t("common.saved"));
                      slots = await getCoachSlots();
                      drawSlots();
                    },
                  },
                  s.status === "blocked" ? t("coach.avail.unblock") : t("coach.avail.block"),
                )
              : null,
            s.status !== "booked"
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn--danger btn--sm",
                    onClick: async () => {
                      const ok = await confirmDialog({ title: t("common.delete"), message: formatDateTime(s.starts_at, lang), danger: true });
                      if (!ok) return;
                      await deleteSlot(s.id);
                      toast(t("common.saved"));
                      slots = await getCoachSlots();
                      drawSlots();
                    },
                  },
                  t("common.delete"),
                )
              : null,
          ),
        );
      }),
    );
  }

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const dateInp = el("input", { type: "date", class: "input", value: tomorrow, required: true });
  const timeInp = el("input", { type: "time", class: "input", value: "18:00", required: true });
  const minInp = el("input", { type: "number", class: "input", value: "45", min: "15", max: "180" });
  const modeSel = el(
    "select",
    { class: "select" },
    el("option", { value: "online" }, t("sessions.mode.online")),
    el("option", { value: "phone" }, t("sessions.mode.phone")),
    el("option", { value: "in_person" }, t("sessions.mode.in_person")),
  );
  const placeInp = el("input", { type: "text", class: "input", placeholder: "Google Meet" });
  const repeatInp = el("input", { type: "number", class: "input", value: "1", min: "1", max: "12" });

  drawSlots();

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("h1", null, t("coach.nav.availability")),
      el(
        "label",
        { class: "row small" },
        el("input", {
          type: "checkbox",
          checked: showPast,
          onChange: (e) => {
            showPast = e.target.checked;
            drawSlots();
          },
        }),
        el("span", null, t("coach.avail.showPast")),
      ),
    ),
    el(
      "form",
      {
        class: "card stack",
        onSubmit: async (e) => {
          e.preventDefault();
          const iso = new Date(`${dateInp.value}T${timeInp.value}:00`).toISOString();
          try {
            await createSessionSlots({
              starts_at: iso,
              minutes: Number(minInp.value || 45),
              mode: modeSel.value,
              place: placeInp.value.trim(),
              repeatWeeks: Number(repeatInp.value || 1),
            });
            toast(t("common.saved"));
            slots = await getCoachSlots();
            drawSlots();
          } catch (err) {
            toast(err?.message || t("common.error"), "danger");
          }
        },
      },
      el("h2", null, t("coach.avail.add")),
      el(
        "div",
        { class: "grid-3" },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.date")), dateInp),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.time")), timeInp),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.minutes")), minInp),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.mode")), modeSel),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.place")), placeInp),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.avail.repeat")), repeatInp),
      ),
      el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--primary" }, t("coach.avail.add"))),
    ),
    listHost,
  );
}
