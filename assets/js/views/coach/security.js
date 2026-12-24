import { t, getLang } from "../../i18n.js";
import { navigate, render } from "../../router.js";
import { getAuditLog } from "../../api.js";
import { reauthenticateAndChangePassword, signOutEverywhere } from "../../auth.js";
import { el, ltr, toast, confirmDialog, formatDateTime, offlineCard } from "../../ui.js";

export async function renderCoachSecurity() {
  let rows = [];
  try {
    rows = await getAuditLog();
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  let actionFilter = "";
  let dateFilter = "";
  const tableHost = el("div");

  function drawTable() {
    const filtered = rows.filter((r) => {
      if (actionFilter && !String(r.action || "").toLowerCase().includes(actionFilter.toLowerCase())) return false;
      if (dateFilter && String(r.created_at || "").slice(0, 10) !== dateFilter) return false;
      return true;
    });

    if (!filtered.length) {
      tableHost.replaceChildren(el("p", { class: "small muted" }, t("common.none")));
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
              el("th", null, t("coach.security.col.time")),
              el("th", null, t("coach.security.col.actor")),
              el("th", null, t("coach.security.col.action")),
              el("th", null, t("coach.security.col.target")),
              el("th", null, t("coach.security.col.details")),
            ),
          ),
          el(
            "tbody",
            null,
            ...filtered.map((r) =>
              el(
                "tr",
                null,
                el("td", null, formatDateTime(r.created_at, lang)),
                el("td", null, ltr(r.actor_email || "—")),
                el("td", null, ltr(r.action || "—")),
                el("td", null, ltr(r.target_table ? `${r.target_table}${r.target_id ? `:${String(r.target_id).slice(0, 8)}` : ""}` : "—")),
                el("td", null, ltr(JSON.stringify(r.details || {}))),
              ),
            ),
          ),
        ),
      ),
    );
  }

  drawTable();

  const curPw = el("input", { type: "password", class: "input", autocomplete: "current-password", required: true });
  const newPw = el("input", { type: "password", class: "input", autocomplete: "new-password", minlength: "6", required: true });

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.security.title"))),

    // Change Password + Sign Out Everywhere
    el(
      "div",
      { class: "grid-2" },
      el(
        "form",
        {
          class: "card stack",
          onSubmit: async (e) => {
            e.preventDefault();
            if (newPw.value.length < 6) {
              toast(t("auth.err.passwordShort"), "danger");
              return;
            }
            try {
              await reauthenticateAndChangePassword(curPw.value, newPw.value);
              curPw.value = "";
              newPw.value = "";
              toast(t("auth.reset.updated"));
            } catch (err) {
              toast(err?.message || t("auth.err.wrongPassword"), "danger");
            }
          },
        },
        el("h2", null, t("profile.security")),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.passwordCurrent")), curPw),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.passwordNew")), newPw),
        el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("profile.changePass"))),
      ),
      el(
        "section",
        { class: "card stack" },
        el("h2", null, t("coach.security.signoutAll")),
        el(
          "div",
          null,
          el(
            "button",
            {
              type: "button",
              class: "btn btn--danger",
              onClick: async () => {
                const ok = await confirmDialog({
                  title: t("coach.security.signoutAll"),
                  message: t("coach.security.signoutAll"),
                  danger: true,
                });
                if (!ok) return;
                await signOutEverywhere();
                navigate("/");
              },
            },
            t("coach.security.signoutAll"),
          ),
        ),
      ),
    ),

    // Audit Log
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.security.auditTitle")),
      el(
        "div",
        { class: "grid-2" },
        el("input", {
          type: "search",
          class: "input",
          placeholder: t("coach.security.filterAction"),
          onInput: (e) => {
            actionFilter = e.target.value;
            drawTable();
          },
        }),
        el("input", {
          type: "date",
          class: "input",
          onChange: (e) => {
            dateFilter = e.target.value;
            drawTable();
          },
        }),
      ),
      tableHost,
    ),
  );
}
