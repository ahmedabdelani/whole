import { t, getLang } from "../i18n.js";
import { getOpenSessionSlots, getMySessions, bookSession, cancelSession } from "../api.js";
import { hasPaidAccessFromState } from "../store.js";
import { el, statusBadge, toast, confirmDialog, formatDateTime, offlineCard } from "../ui.js";
import { render } from "../router.js";

function sessionTone(status) {
  if (status === "confirmed" || status === "completed") return "ok";
  if (status === "requested") return "warn";
  if (status === "declined" || status === "cancelled") return "danger";
  return "neutral";
}

export async function renderSessionsPanel({ auth }) {
  let slots, sessions;
  try {
    const [sl, se] = await Promise.all([getOpenSessionSlots(), getMySessions()]);
    slots = sl.data || [];
    sessions = se.data || [];
  } catch {
    return offlineCard(() => render());
  }

  const paid = hasPaidAccessFromState(auth.subscription);

  const slotsSection = el(
    "section",
    { class: "stack" },
    el("h2", null, t("sessions.openSlots")),
    !paid
      ? el(
          "div",
          { class: "notice notice--warn row row--between" },
          el("p", { class: "small" }, t("sessions.lockedNotice")),
          el("a", { href: "/app/pay", class: "btn btn--primary btn--sm" }, t("tier.upgrade")),
        )
      : null,
    slots.length
      ? el(
          "div",
          { class: "stack" },
          ...slots.map((slot) => {
            const noteIn = el("input", {
              class: "input",
              type: "text",
              placeholder: t("sessions.notePlaceholder"),
              disabled: !paid,
            });
            const bookBtn = el(
              "button",
              {
                type: "button",
                class: "btn btn--primary btn--sm",
                disabled: !paid,
                onClick: async () => {
                  bookBtn.disabled = true;
                  try {
                    await bookSession(slot.id, noteIn.value.trim());
                    toast(t("sessions.booked"));
                    render();
                  } catch (err) {
                    toast(err?.message || t("common.error"), "danger");
                    bookBtn.disabled = false;
                  }
                },
              },
              t("sessions.book"),
            );
            return el(
              "div",
              { class: "card card--compact stack stack--sm" },
              el(
                "div",
                { class: "row row--between" },
                el("strong", null, formatDateTime(slot.starts_at, getLang())),
                el(
                  "span",
                  { class: "small muted" },
                  `${t("common.minutes", { n: slot.minutes })} · ${t(`sessions.mode.${slot.mode}`)}`,
                ),
              ),
              slot.place ? el("p", { class: "xs muted" }, slot.place) : null,
              paid
                ? el("div", { class: "row" }, el("div", { style: "flex:1;min-width:180px" }, noteIn), bookBtn)
                : null,
            );
          }),
        )
      : el("div", { class: "card small muted" }, t("sessions.noSlots")),
  );

  const mySection = el(
    "section",
    { class: "stack" },
    el("h2", null, t("sessions.mySessions")),
    sessions.length
      ? el(
          "div",
          { class: "stack" },
          ...sessions.map((s) => {
            const canCancel =
              (s.status === "requested" || s.status === "confirmed") &&
              new Date(s.starts_at).getTime() > Date.now();
            return el(
              "article",
              { class: "card card--compact stack stack--sm" },
              el(
                "div",
                { class: "row row--between" },
                el("strong", null, formatDateTime(s.starts_at, getLang())),
                statusBadge(t(`sessions.status.${s.status}`), sessionTone(s.status)),
              ),
              el(
                "div",
                { class: "meta" },
                el("span", null, t("common.minutes", { n: s.minutes })),
                el("span", { class: "meta__sep" }),
                el("span", null, t(`sessions.mode.${s.mode || "online"}`)),
              ),
              s.client_note ? el("p", { class: "small" }, s.client_note) : null,
              s.coach_feedback
                ? el(
                    "div",
                    { class: "notice notice--ok" },
                    el("strong", { class: "small" }, t("sessions.feedback")),
                    el("p", { class: "small" }, s.coach_feedback),
                  )
                : null,
              canCancel
                ? el(
                    "div",
                    null,
                    el(
                      "button",
                      {
                        type: "button",
                        class: "btn btn--danger-outline btn--sm",
                        onClick: async () => {
                          const ok = await confirmDialog({
                            title: t("sessions.cancel"),
                            message: formatDateTime(s.starts_at, getLang()),
                            danger: true,
                          });
                          if (!ok) return;
                          try {
                            await cancelSession(s.id);
                            toast(t("sessions.cancelledOk"));
                            render();
                          } catch (err) {
                            toast(err?.message || t("common.error"), "danger");
                          }
                        },
                      },
                      t("sessions.cancel"),
                    ),
                  )
                : null,
            );
          }),
        )
      : el("div", { class: "card small muted" }, t("sessions.empty")),
  );

  return el("div", { class: "stack stack--lg" }, slotsSection, mySection);
}
