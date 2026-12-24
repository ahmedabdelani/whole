import { t, pick, getLang } from "../../i18n.js";
import { navigate, render } from "../../router.js";
import {
  getCoachClientDetail,
  getDimensions,
  getAssessmentData,
  approvePlanRequest,
  extendSubscription,
  cancelSubscription,
  refundPayment,
  setClientBlocked,
  setClientNotes,
  adminDeleteClient,
  updateCoachingRequestStatus,
} from "../../api.js";
import { renderWorksheetFields } from "../worksheet.js";
import { renderAdviceText, buildDimensionScoreBars } from "../progress.js";
import {
  el,
  ltr,
  statusBadge,
  toast,
  confirmDialog,
  copyText,
  formatDate,
  formatDateTime,
  offlineCard,
} from "../../ui.js";

function phaseBadge(phase) {
  const map = {
    active: ["pay.badge.active", "ok"],
    last_day: ["pay.badge.last_day", "warn"],
    grace: ["pay.badge.grace", "warn"],
    expired: ["pay.badge.expired", "danger"],
    cancelled: ["pay.badge.cancelled", "danger"],
    none: ["pay.badge.none", "neutral"],
  };
  const [key, tone] = map[phase] || map.none;
  return statusBadge(t(key), tone);
}

export async function renderCoachClient({ params }) {
  let detail = null;
  let dims = [];
  let bands = [];
  try {
    const [d, dimRes, aRes] = await Promise.all([
      getCoachClientDetail(params.id),
      getDimensions(),
      getAssessmentData().catch(() => ({ data: { bands: [] } })),
    ]);
    detail = d;
    dims = dimRes.data || [];
    bands = aRes.data?.bands || [];
  } catch {
    return offlineCard(() => render());
  }

  if (!detail || !detail.profile) {
    navigate("/coach", { replace: true });
    return el("div");
  }

  const p = detail.profile;
  const st = detail.state || { phase: "none", days_left: 0 };
  const lang = getLang();
  const planName = st.plan === "pro" ? t("pay.plan.pro") : st.plan === "plus" ? t("pay.plan.plus") : t("pay.badge.none");

  const notesArea = el("textarea", {
    class: "textarea",
    rows: "4",
    value: detail.notes || "",
  });

  const customDaysInput = el("input", {
    type: "number",
    class: "input",
    min: "1",
    max: "365",
    value: "14",
    style: "max-inline-size:6.5rem",
    "aria-label": t("coach.client.extendCustom"),
  });

  const handleExtend = async (days) => {
    const n = Number(days);
    if (!Number.isFinite(n) || n < 1) return;
    const ok = await confirmDialog({
      title: t("coach.client.extend"),
      message: `${p.full_name || p.email} (+${t("common.days", { n })})`,
    });
    if (!ok) return;
    try {
      await extendSubscription(p.id, n);
      toast(t("common.saved"));
      render();
    } catch (err) {
      toast(err?.message || t("common.error"), "danger");
    }
  };

  // Assessments side by side
  const latestA = (detail.assessments || [])[0] || null;
  const prevA = (detail.assessments || [])[1] || null;

  return el(
    "div",
    { class: "stack stack--lg" },
    el("a", { href: "/coach", class: "small" }, t("common.back")),

    // Client Header
    el(
      "section",
      { class: "card stack" },
      el(
        "div",
        { class: "row row--between" },
        el(
          "div",
          { class: "stack stack--sm" },
          el("h1", null, p.full_name || p.email),
          el("span", { class: "small muted" }, ltr(p.email || "")),
        ),
        el(
          "div",
          { class: "row" },
          phaseBadge(st.phase),
          p.blocked ? statusBadge(t("coach.client.blockedBadge"), "danger") : null,
        ),
      ),
      el(
        "div",
        { class: "grid-4" },
        el(
          "div",
          { class: "stack stack--sm" },
          el("span", { class: "xs muted" }, t("coach.col.code")),
          el(
            "div",
            { class: "row" },
            el("strong", null, ltr(p.client_code || "—")),
            el(
              "button",
              { type: "button", class: "btn btn--ghost btn--sm", onClick: () => copyText(p.client_code || "") },
              t("common.copy"),
            ),
          ),
        ),
        el(
          "div",
          { class: "stack stack--sm" },
          el("span", { class: "xs muted" }, t("coach.client.joined")),
          el("strong", null, formatDate(p.created_at, lang)),
        ),
        el(
          "div",
          { class: "stack stack--sm" },
          el("span", { class: "xs muted" }, t("coach.col.plan")),
          el("strong", null, planName),
          st.expires_at ? el("span", { class: "xs muted" }, formatDate(st.expires_at, lang)) : null,
        ),
        el(
          "div",
          { class: "stack stack--sm" },
          el("span", { class: "xs muted" }, t("coach.client.daysLeft")),
          el("strong", null, ltr(String(st.days_left ?? 0))),
        ),
      ),
    ),

    // Actions Card
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.pay.col.actions")),
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            type: "button",
            class: "btn btn--primary",
            disabled: !p.requested_plan,
            title: p.requested_plan ? "" : t("coach.client.noRequest"),
            onClick: async () => {
              const ok = await confirmDialog({
                title: t("coach.client.activate"),
                message: `${p.full_name || p.email} — ${p.requested_plan}`,
              });
              if (!ok) return;
              try {
                const res = await approvePlanRequest(p.id, "instapay", p.request_key || crypto.randomUUID());
                toast(res?.duplicate ? t("coach.pay.duplicate") : t("coach.pay.approvedOk"));
                render();
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          },
          p.requested_plan
            ? `${t("coach.client.activate")} (${p.requested_plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus")})`
            : t("coach.client.noRequest"),
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary",
            onClick: async () => {
              const res = await confirmDialog({
                title: t("coach.client.cancelSub"),
                message: p.full_name || p.email,
                danger: true,
                requireInput: true,
                inputLabel: t("coach.client.cancelReason"),
              });
              if (!res) return;
              try {
                await cancelSubscription(p.id, res.value);
                toast(t("common.saved"));
                render();
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          },
          t("coach.client.cancelSub"),
        ),
        el(
          "button",
          {
            type: "button",
            class: p.blocked ? "btn btn--secondary" : "btn btn--danger",
            onClick: async () => {
              const ok = await confirmDialog({
                title: p.blocked ? t("coach.client.unblock") : t("coach.client.block"),
                message: p.full_name || p.email,
                danger: !p.blocked,
              });
              if (!ok) return;
              try {
                await setClientBlocked(p.id, !p.blocked);
                toast(t("common.saved"));
                render();
              } catch (err) {
                toast(err?.message || t("common.error"), "danger");
              }
            },
          },
          p.blocked ? t("coach.client.unblock") : t("coach.client.block"),
        ),
      ),

      // Extend row
      el(
        "div",
        { class: "row" },
        el("span", { class: "small muted" }, t("coach.client.extend")),
        ...[7, 30, 90].map((d) =>
          el(
            "button",
            { type: "button", class: "btn btn--secondary btn--sm", onClick: () => handleExtend(d) },
            ltr(`+${d}d`),
          ),
        ),
        customDaysInput,
        el(
          "button",
          { type: "button", class: "btn btn--secondary btn--sm", onClick: () => handleExtend(customDaysInput.value) },
          t("common.confirm"),
        ),
      ),

      // Private coach notes
      el(
        "div",
        { class: "stack stack--sm" },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.client.notes")), notesArea),
        el(
          "div",
          { class: "row row--between" },
          el(
            "button",
            {
              type: "button",
              class: "btn btn--primary btn--sm",
              onClick: async () => {
                try {
                  await setClientNotes(p.id, notesArea.value);
                  toast(t("common.saved"));
                } catch (err) {
                  toast(err?.message || t("common.error"), "danger");
                }
              },
            },
            t("coach.client.saveNotes"),
          ),
          el(
            "button",
            {
              type: "button",
              class: "btn btn--danger btn--sm",
              onClick: async () => {
                const res = await confirmDialog({
                  title: t("coach.client.delete"),
                  message: `${t("coach.client.deletePrompt")}: ${p.client_code}`,
                  danger: true,
                  requireInput: true,
                  inputLabel: t("coach.col.code"),
                  inputMatch: p.client_code,
                });
                if (!res) return;
                try {
                  await adminDeleteClient(p.id);
                  toast(t("coach.client.deletedOk"));
                  navigate("/coach", { replace: true });
                } catch (err) {
                  toast(err?.message || t("common.error"), "danger");
                }
              },
            },
            t("coach.client.delete"),
          ),
        ),
      ),
    ),

    // Check-ins + Completed Lessons
    el(
      "div",
      { class: "grid-2" },
      el(
        "section",
        { class: "card stack" },
        el("h2", null, t("coach.client.checkins")),
        (detail.checkins || []).length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...(detail.checkins || []).map((c) =>
                el(
                  "div",
                  { class: "row row--between", style: "border-block-end:1px solid var(--line);padding-block:0.4rem" },
                  el("div", null, el("strong", { class: "small" }, formatDate(c.day, lang)), c.note ? el("p", { class: "xs muted" }, c.note) : null),
                  el("span", { class: "small" }, ltr(`M ${c.mood}/5 · E ${c.energy}/5`)),
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      ),
      el(
        "section",
        { class: "card stack" },
        el(
          "div",
          { class: "row row--between" },
          el("h2", null, t("coach.client.lessons")),
          el("span", { class: "small muted" }, ltr(`${detail.lessons_done ?? 0} / ${detail.lessons_total ?? 8}`)),
        ),
        (detail.lesson_progress || []).length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...(detail.lesson_progress || []).map((lp) =>
                el(
                  "div",
                  { class: "row row--between", style: "border-block-end:1px solid var(--line);padding-block:0.4rem" },
                  el("span", { class: "small" }, pick(lp, "title") || lp.lesson_id),
                  el("span", { class: "xs muted" }, formatDate(lp.completed_at, lang)),
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      ),
    ),

    // Goals
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.client.goals")),
      (detail.goals || []).length
        ? el(
            "div",
            { class: "stack stack--sm" },
            ...(detail.goals || []).map((g) =>
              el(
                "div",
                { class: "row row--between" },
                el("span", null, g.label),
                el("span", { class: "small" }, ltr(`${g.current ?? 0} / ${g.target ?? 1}`)),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("common.none")),
    ),

    // Last 2 assessments side by side
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.client.assessments")),
      latestA
        ? el(
            "div",
            { class: "stack" },
            el(
              "div",
              { class: "notice notice--ok" },
              el("strong", null, `${t("assessment.recommendation")} (${formatDate(latestA.completed_at, lang)} · ${latestA.total}%)`),
              el("p", null, renderAdviceText(latestA.advice, dims, bands)),
            ),
            buildDimensionScoreBars(latestA, prevA, dims),
          )
        : el("p", { class: "small muted" }, t("common.none")),
    ),

    // Worksheets (collapsed, read-only)
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.client.worksheets")),
      (detail.worksheets || []).length
        ? el(
            "div",
            { class: "stack stack--sm" },
            ...(detail.worksheets || []).map((wa) =>
              el(
                "details",
                { class: "card card--compact" },
                el(
                  "summary",
                  { style: "cursor:pointer;font-weight:600" },
                  `${t("common.week", { n: wa.week || 1 })} — ${pick(wa, "title") || wa.worksheet_id} (${t("coach.client.lastSaved")}: ${formatDateTime(wa.updated_at, lang)})`,
                ),
                el(
                  "div",
                  { style: "margin-block-start:1rem" },
                  renderWorksheetFields({ fields: wa.fields || [], values: wa.answers || {}, readOnly: true }),
                ),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("common.none")),
    ),

    // Sessions & Requests
    el(
      "div",
      { class: "grid-2" },
      el(
        "section",
        { class: "card stack" },
        el("h2", null, t("coach.client.sessions")),
        (detail.sessions || []).length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...(detail.sessions || []).map((s) =>
                el(
                  "div",
                  { class: "card card--compact stack stack--sm" },
                  el("div", { class: "row row--between" }, el("strong", { class: "small" }, formatDateTime(s.starts_at, lang)), statusBadge(t(`sessions.status.${s.status}`), s.status === "confirmed" || s.status === "completed" ? "ok" : "neutral")),
                  s.client_note ? el("p", { class: "xs" }, s.client_note) : null,
                  s.coach_feedback ? el("p", { class: "xs" }, `${t("coach.sess.feedbackLabel")}: ${s.coach_feedback}`) : null,
                  s.private_note ? el("p", { class: "xs muted" }, `${t("coach.sess.privateLabel")}: ${s.private_note}`) : null,
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      ),
      el(
        "section",
        { class: "card stack" },
        el("h2", null, t("coach.client.requests")),
        (detail.requests || []).length
          ? el(
              "div",
              { class: "stack stack--sm" },
              ...(detail.requests || []).map((r) =>
                el(
                  "div",
                  { class: "card card--compact stack stack--sm" },
                  el("div", { class: "row row--between" }, el("strong", { class: "small" }, r.topic), statusBadge(t(`coaching.reqStatus.${r.status}`), r.status === "open" ? "warn" : "ok")),
                  r.note ? el("p", { class: "xs" }, r.note) : null,
                  r.status === "open" || r.status === "accepted"
                    ? el(
                        "div",
                        { class: "row" },
                        ...["accepted", "done", "declined"].map((nextSt) =>
                          el(
                            "button",
                            {
                              type: "button",
                              class: "btn btn--secondary btn--sm",
                              onClick: async () => {
                                await updateCoachingRequestStatus(r.id, nextSt);
                                toast(t("common.saved"));
                                render();
                              },
                            },
                            t(`coaching.reqStatus.${nextSt}`),
                          ),
                        ),
                      )
                    : null,
                ),
              ),
            )
          : el("p", { class: "small muted" }, t("common.none")),
      ),
    ),

    // Payment history with per-row refund
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.client.payments")),
      (detail.payments || []).length
        ? el(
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
                  el("th", null, t("coach.pay.col.date")),
                  el("th", null, t("coach.col.plan")),
                  el("th", null, t("coach.pay.col.amount")),
                  el("th", null, t("coach.pay.col.method")),
                  el("th", null, t("coach.pay.col.status")),
                  el("th", null, t("coach.pay.col.actions")),
                ),
              ),
              el(
                "tbody",
                null,
                ...(detail.payments || []).map((pay) =>
                  el(
                    "tr",
                    null,
                    el("td", null, formatDateTime(pay.approved_at, lang)),
                    el("td", null, pay.plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus")),
                    el("td", null, t("common.egp", { n: pay.amount })),
                    el("td", null, pay.method),
                    el("td", null, statusBadge(t(`coach.pay.status.${pay.status}`), pay.status === "approved" ? "ok" : "danger")),
                    el(
                      "td",
                      null,
                      pay.status === "approved"
                        ? el(
                            "button",
                            {
                              type: "button",
                              class: "btn btn--danger btn--sm",
                              onClick: async () => {
                                const res = await confirmDialog({
                                  title: t("coach.pay.refund"),
                                  message: `${t("common.egp", { n: pay.amount })} — ${p.client_code}`,
                                  danger: true,
                                  requireInput: true,
                                  inputLabel: t("coach.pay.refundReason"),
                                });
                                if (!res) return;
                                try {
                                  await refundPayment(pay.id, res.value);
                                  toast(t("coach.pay.refundedOk"));
                                  render();
                                } catch (err) {
                                  toast(err?.message || t("common.error"), "danger");
                                }
                              },
                            },
                            t("coach.pay.refund"),
                          )
                        : "—",
                    ),
                  ),
                ),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("common.none")),
    ),
  );
}
