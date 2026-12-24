import { t, getLang } from "../i18n.js";
import { getSettings, getSubscriptionState, requestPlan } from "../api.js";
import { refreshAuthState } from "../auth.js";
import { getPlanDetails, buildPaymentMessage } from "../store.js";
import { el, ltr, icon, statusBadge, toast, copyText, formatDate } from "../ui.js";
import { render } from "../router.js";

function phaseTone(phase) {
  if (phase === "active") return "ok";
  if (phase === "last_day" || phase === "grace") return "warn";
  if (phase === "cancelled" || phase === "expired") return "danger";
  return "neutral";
}

export async function renderPay({ auth }) {
  const [sRes, subRes] = await Promise.all([
    getSettings().catch(() => ({ data: auth.settings })),
    getSubscriptionState().catch(() => ({ data: auth.subscription })),
  ]);

  const settings = sRes.data || auth.settings || {
    price_plus: 100, price_pro: 800, days_plus: 30, days_pro: 365, free_lessons: 2,
    pay_instapay: "01055686742", pay_wallet: "01055686742", pay_name: "WHOLE Coaching", whatsapp_number: "201055686742",
  };
  const sub = subRes.data || auth.subscription || { phase: "none" };
  const profile = auth.profile || {};
  const lang = getLang();

  const planName = sub.plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus");
  const stateVars = {
    plan: planName,
    date: formatDate(sub.expires_at, lang),
    days: sub.phase === "grace" ? sub.grace_left : sub.days_left,
    free: settings.free_lessons,
  };
  const stateMsg = t(`pay.state.${sub.phase || "none"}`, stateVars);

  const selectedPlan = profile.requested_plan || sub.plan || "plus";
  const selectedDetails = getPlanDetails(selectedPlan, settings);
  const waMsg = buildPaymentMessage({
    name: profile.full_name || auth.user?.email || "",
    code: profile.client_code || "",
    plan: selectedPlan,
    amount: selectedDetails.price,
    lang,
    settings,
  });
  const waPhone = String(settings.whatsapp_number || "201055686742").replace(/\D/g, "");
  const waHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`;

  async function choosePlan(planKey) {
    try {
      await requestPlan(planKey);
      await refreshAuthState();
      toast(t("pay.requested"));
      render();
    } catch (err) {
      toast(err?.message || t("common.error"), "danger");
    }
  }

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("pay.title")), el("p", { class: "page-head__sub" }, t("pay.sub"))),
    ),

    // Current money state banner
    el(
      "section",
      { class: `notice ${sub.phase === "active" ? "notice--ok" : sub.phase === "cancelled" ? "notice--danger" : sub.phase === "grace" || sub.phase === "last_day" ? "notice--warn" : ""}` },
      el("div", { class: "row row--between" }, statusBadge(t(`pay.badge.${sub.phase || "none"}`), phaseTone(sub.phase))),
      el("p", null, stateMsg),
    ),

    // Pending request banner
    profile.requested_plan
      ? el(
          "section",
          { class: "notice notice--warn" },
          el("strong", null, t("pay.waitingTitle")),
          el(
            "p",
            { class: "small" },
            t("pay.waitingBody", {
              plan: profile.requested_plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus"),
              amount: getPlanDetails(profile.requested_plan, settings).price,
            }),
          ),
        )
      : null,

    // Client permanent code
    el(
      "section",
      { class: "card stack stack--sm" },
      el("h2", null, t("pay.yourCode")),
      el("p", { class: "small muted" }, t("pay.codeHelp")),
      el(
        "div",
        { class: "row" },
        el("span", { class: "code-pill" }, ltr(profile.client_code || "—")),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary btn--sm",
            onClick: () => copyText(profile.client_code || ""),
          },
          icon("copy"),
          t("common.copy"),
        ),
      ),
    ),

    // Plan cards
    el(
      "div",
      { class: "grid-2" },
      el(
        "article",
        { class: "card stack" },
        el("h3", null, t("pay.plan.plus")),
        el(
          "div",
          { class: "row" },
          el("strong", { style: "font-size:1.75rem" }, ltr(settings.price_plus)),
          el("span", { class: "muted" }, `${t("common.egp", { n: "" }).trim()} / ${t("common.days", { n: settings.days_plus })}`),
        ),
        el("p", { class: "small" }, t("pay.plan.plusDesc", { days: settings.days_plus })),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--primary btn--block",
            onClick: () => choosePlan("plus"),
          },
          t("pay.choose"),
        ),
      ),
      el(
        "article",
        { class: "card stack" },
        el("h3", null, t("pay.plan.pro")),
        el(
          "div",
          { class: "row" },
          el("strong", { style: "font-size:1.75rem" }, ltr(settings.price_pro)),
          el("span", { class: "muted" }, `${t("common.egp", { n: "" }).trim()} / ${t("common.days", { n: settings.days_pro })}`),
        ),
        el("p", { class: "small" }, t("pay.plan.proDesc", { days: settings.days_pro })),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary btn--block",
            onClick: () => choosePlan("pro"),
          },
          t("pay.choose"),
        ),
      ),
    ),

    // Transfer details (hide empty handles)
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("pay.transferTitle")),
      settings.pay_name
        ? el("div", { class: "row row--between small" }, el("span", { class: "muted" }, t("pay.accountName")), el("strong", null, settings.pay_name))
        : null,
      settings.pay_instapay
        ? el(
            "div",
            { class: "row row--between small" },
            el("span", { class: "muted" }, t("pay.instapay")),
            el(
              "div",
              { class: "row" },
              el("strong", null, ltr(settings.pay_instapay)),
              el("button", { type: "button", class: "btn btn--ghost btn--sm", onClick: () => copyText(settings.pay_instapay) }, t("common.copy")),
            ),
          )
        : null,
      settings.pay_wallet
        ? el(
            "div",
            { class: "row row--between small" },
            el("span", { class: "muted" }, t("pay.wallet")),
            el(
              "div",
              { class: "row" },
              el("strong", null, ltr(settings.pay_wallet)),
              el("button", { type: "button", class: "btn btn--ghost btn--sm", onClick: () => copyText(settings.pay_wallet) }, t("common.copy")),
            ),
          )
        : null,
      el(
        "a",
        {
          href: waHref,
          target: "_blank",
          rel: "noopener noreferrer",
          "data-external": "true",
          class: "btn btn--accent btn--block",
        },
        t("pay.whatsappBtn"),
      ),
    ),
  );
}
