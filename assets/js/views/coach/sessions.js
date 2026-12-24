import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getCoachSessions, decideSession, completeSession, cancelSession } from "../../api.js";
import { el, ltr, statusBadge, toast, confirmDialog, formatDateTime, offlineCard } from "../../ui.js";

function sessionTone(st) {
  if (st === "confirmed" || st === "completed") return "ok";
  if (st === "requested") return "warn";
  return "danger";
}

export async function renderCoachSessions() {
  let sessions = [];
  try {
    sessions = await getCoachSessions();
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  const waiting = sessions.filter((s) => s.status === "requested");
  const upcoming = sessions.filter((s) => s.status === "confirmed");
  const history = sessions.filter((s) => ["completed", "declined", "cancelled"].includes(s.status));

  async function openCompleteModal(s) {
    const fb = await confirmDialog({
      title: t("coach.sess.complete"),
      message: `${s.client_name} · ${formatDateTime(s.starts_at, lang)}`,
      textarea: true,
      requireInput: false,
      inputLabel: t("coach.sess.feedbackLabel"),
    });
    if (!fb) return;
    const priv = await confirmDialog({
      title: t("coach.sess.privateLabel"),
      message: s.client_name,
      textarea: true,
      requireInput: false,
      inputLabel: t("coach.sess.privateLabel"),
    });
    if (!priv) return;
    try {
      await completeSession(s.id, fb.value, priv.value);
      toast(t("common.saved"));
      render();
    } catch (err) {
      toast(err?.message || t("common.error"), "danger");
    }
  }

  function renderCard(s, mode) {
    return el(
      "article",
      { class: "card card--compact stack stack--sm" },
      el(
        "div",
        { class: "row row--between" },
        el(
          "div",
          null,
          el("a", { href: `/coach/client/${s.user_id}`, style: "font-weight:700" }, s.client_name),
          el("span", { class: "xs muted" }, " · ", ltr(s.client_code || "")),
        ),
        statusBadge(t(`sessions.status.${s.status}`), sessionTone(s.status)),
      ),
      el("div", { class: "small" }, `${formatDateTime(s.starts_at, lang)} · ${t("common.minutes", { n: s.minutes })} · ${t(`sessions.mode.${s.mode || "online"}`)}`),
      s.client_note ? el("p", { class: "small muted" }, s.client_note) : null,
      s.coach_feedback ? el("p", { class: "small" }, `${t("coach.sess.feedbackLabel")}: ${s.coach_feedback}`) : null,
      s.private_note ? el("p", { class: "xs muted" }, `${t("coach.sess.privateLabel")}: ${s.private_note}`) : null,
      mode === "waiting"
        ? el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                type: "button",
                class: "btn btn--primary btn--sm",
                onClick: async () => {
                  await decideSession(s.id, true, "");
                  toast(t("common.saved"));
                  render();
                },
              },
              t("coach.sess.confirm"),
            ),
            el(
              "button",
              {
                type: "button",
                class: "btn btn--danger btn--sm",
                onClick: async () => {
                  const res = await confirmDialog({
                    title: t("coach.sess.decline"),
                    message: s.client_name,
                    danger: true,
                    requireInput: true,
                    inputLabel: t("coach.sess.declineReason"),
                  });
                  if (!res) return;
                  await decideSession(s.id, false, res.value);
                  toast(t("common.saved"));
                  render();
                },
              },
              t("coach.sess.decline"),
            ),
          )
        : mode === "upcoming"
          ? el(
              "div",
              { class: "row" },
              el("button", { type: "button", class: "btn btn--primary btn--sm", onClick: () => openCompleteModal(s) }, t("coach.sess.complete")),
              el(
                "button",
                {
                  type: "button",
                  class: "btn btn--danger btn--sm",
                  onClick: async () => {
                    const ok = await confirmDialog({ title: t("sessions.cancel"), message: s.client_name, danger: true });
                    if (!ok) return;
                    await cancelSession(s.id);
                    toast(t("sessions.cancelledOk"));
                    render();
                  },
                },
                t("sessions.cancel"),
              ),
            )
          : null,
    );
  }

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.nav.sessions"))),
    el(
      "section",
      { class: "stack" },
      el("h2", null, t("coach.sess.waiting")),
      waiting.length ? waiting.map((s) => renderCard(s, "waiting")) : el("p", { class: "small muted" }, t("common.none")),
    ),
    el(
      "section",
      { class: "stack" },
      el("h2", null, t("coach.sess.upcoming")),
      upcoming.length ? upcoming.map((s) => renderCard(s, "upcoming")) : el("p", { class: "small muted" }, t("common.none")),
    ),
    el(
      "section",
      { class: "stack" },
      el("h2", null, t("coach.sess.history")),
      history.length ? history.map((s) => renderCard(s, "history")) : el("p", { class: "small muted" }, t("common.none")),
    ),
  );
}
