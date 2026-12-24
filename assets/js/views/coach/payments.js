import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getAllPayments, findClientByCode, approvePlanRequest, refundPayment } from "../../api.js";
import { toCsv, formatClientCode } from "../../store.js";
import { el, ltr, statusBadge, toast, confirmDialog, downloadFile, formatDate, formatDateTime, offlineCard } from "../../ui.js";

export async function renderCoachPayments() {
  let payments = [];
  try {
    payments = await getAllPayments();
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  let foundClient = null;
  let searched = false;
  let cardIdempotencyKey = null;

  let planFilter = "all";
  let statusFilter = "all";
  let fromDate = "";
  let toDate = "";

  const resultHost = el("div");
  const tableHost = el("div");

  function drawLookupResult() {
    resultHost.replaceChildren();
    if (!searched) return;
    if (!foundClient) {
      resultHost.appendChild(el("div", { class: "notice notice--warn" }, el("p", { class: "small" }, t("coach.pay.notFound"))));
      return;
    }

    const c = foundClient;
    const methodSel = el(
      "select",
      { class: "select", "aria-label": t("coach.pay.method") },
      el("option", { value: "instapay" }, t("coach.pay.method.instapay")),
      el("option", { value: "wallet" }, t("coach.pay.method.wallet")),
      el("option", { value: "manual" }, t("coach.pay.method.manual")),
    );

    const approveBtn = el(
      "button",
      {
        type: "button",
        class: "btn btn--primary",
        onClick: async () => {
          try {
            const res = await approvePlanRequest(c.id, methodSel.value, cardIdempotencyKey);
            if (res?.duplicate) {
              toast(t("coach.pay.duplicate"));
            } else {
              toast(t("coach.pay.approvedOk"));
              payments = await getAllPayments();
              foundClient = await findClientByCode(c.client_code);
              drawTable();
              drawLookupResult();
            }
          } catch (err) {
            toast(err?.message || t("common.error"), "danger");
          }
        },
      },
      c.requested_plan ? `${t("coach.pay.approve")} (${c.requested_plan})` : t("coach.pay.activatePlus"),
    );

    resultHost.appendChild(
      el(
        "div",
        { class: "card stack" },
        el(
          "div",
          { class: "row row--between" },
          el(
            "div",
            null,
            el("a", { href: `/coach/client/${c.id}`, style: "font-weight:700" }, c.full_name || c.email),
            el("div", { class: "xs muted" }, ltr(`${c.client_code} · ${c.email || ""}`)),
          ),
          statusBadge(t(`pay.badge.${c.state?.phase || "none"}`), c.state?.phase === "active" ? "ok" : "warn"),
        ),
        el(
          "p",
          { class: "small" },
          c.requested_plan
            ? t("coach.pay.requested", { plan: c.requested_plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus") })
            : t("coach.pay.noPending"),
        ),
        el("div", { class: "row" }, methodSel, approveBtn),
      ),
    );
  }

  function filteredPayments() {
    return payments.filter((p) => {
      if (planFilter !== "all" && p.plan !== planFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      const d = String(p.approved_at || "").slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }

  function drawTable() {
    const rows = filteredPayments();
    if (!rows.length) {
      tableHost.replaceChildren(el("div", { class: "empty-state" }, el("p", { class: "small" }, t("common.none"))));
      return;
    }

    tableHost.replaceChildren(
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
              el("th", null, t("coach.pay.col.date")),
              el("th", null, t("coach.col.name")),
              el("th", null, t("coach.col.code")),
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
            ...rows.map((pay) =>
              el(
                "tr",
                null,
                el("td", null, formatDateTime(pay.approved_at, lang)),
                el("td", null, el("a", { href: `/coach/client/${pay.user_id}` }, pay.client_name)),
                el("td", null, ltr(pay.client_code || "—")),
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
                              message: `${pay.client_code} — ${t("common.egp", { n: pay.amount })}`,
                              danger: true,
                              requireInput: true,
                              inputLabel: t("coach.pay.refundReason"),
                            });
                            if (!res) return;
                            try {
                              await refundPayment(pay.id, res.value);
                              toast(t("coach.pay.refundedOk"));
                              payments = await getAllPayments();
                              drawTable();
                            } catch (err) {
                              toast(err?.message || t("common.error"), "danger");
                            }
                          },
                        },
                        t("coach.pay.refund"),
                      )
                    : pay.cancel_reason || "—",
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  const codeInput = el("input", {
    type: "text",
    class: "input",
    dir: "ltr",
    placeholder: "WHOLE-VXV",
  });

  const searchForm = el(
    "form",
    {
      class: "card stack",
      onSubmit: async (e) => {
        e.preventDefault();
        searched = true;
        foundClient = await findClientByCode(codeInput.value);
        // Generate ONE idempotency key per rendered card so double-click sends the same UUID
        cardIdempotencyKey = foundClient?.request_key || crypto.randomUUID();
        if (foundClient) codeInput.value = formatClientCode(foundClient.client_code);
        drawLookupResult();
      },
    },
    el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.pay.searchLabel")), codeInput),
    el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("common.search"))),
  );

  drawTable();

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.nav.payments"))),
    searchForm,
    resultHost,
    el(
      "section",
      { class: "card stack" },
      el(
        "div",
        { class: "row row--between" },
        el("h2", null, t("coach.pay.historyTitle")),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary btn--sm",
            onClick: () => {
              const csv = toCsv(filteredPayments(), [
                "id",
                "approved_at",
                "client_name",
                "client_code",
                "plan",
                "amount",
                "method",
                "status",
                "cancel_reason",
              ]);
              downloadFile(`whole-payments-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
            },
          },
          t("coach.pay.exportCsv"),
        ),
      ),
      el(
        "div",
        { class: "grid-4" },
        el("input", {
          type: "date",
          class: "input",
          "aria-label": t("coach.reports.from"),
          onChange: (e) => {
            fromDate = e.target.value;
            drawTable();
          },
        }),
        el("input", {
          type: "date",
          class: "input",
          "aria-label": t("coach.reports.to"),
          onChange: (e) => {
            toDate = e.target.value;
            drawTable();
          },
        }),
        el(
          "select",
          {
            class: "select",
            "aria-label": t("coach.col.plan"),
            onChange: (e) => {
              planFilter = e.target.value;
              drawTable();
            },
          },
          el("option", { value: "all" }, t("common.all")),
          el("option", { value: "plus" }, t("pay.plan.plus")),
          el("option", { value: "pro" }, t("pay.plan.pro")),
        ),
        el(
          "select",
          {
            class: "select",
            "aria-label": t("coach.pay.col.status"),
            onChange: (e) => {
              statusFilter = e.target.value;
              drawTable();
            },
          },
          el("option", { value: "all" }, t("common.all")),
          el("option", { value: "approved" }, t("coach.pay.status.approved")),
          el("option", { value: "refunded" }, t("coach.pay.status.refunded")),
          el("option", { value: "cancelled" }, t("coach.pay.status.cancelled")),
        ),
      ),
      tableHost,
    ),
  );
}
