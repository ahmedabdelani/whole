import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { exportAllData, getAuditLog } from "../../api.js";
import { toCsv } from "../../store.js";
import { el, toast, downloadFile, formatDateTime, offlineCard } from "../../ui.js";

export async function renderCoachExport() {
  let audit = [];
  try {
    audit = await getAuditLog();
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  const lastBackupRow = audit.find((a) => a.action === "export.backup") || null;
  const lastBackupText = lastBackupRow ? formatDateTime(lastBackupRow.created_at, lang) : t("coach.export.never");
  const stamp = () => new Date().toISOString().slice(0, 10);

  async function downloadJson() {
    try {
      const data = await exportAllData("json");
      downloadFile(`whole-backup-${stamp()}.json`, JSON.stringify(data, null, 2));
      toast(t("common.saved"));
      render();
    } catch (err) {
      toast(err?.message || t("common.error"), "danger");
    }
  }

  async function downloadTableCsv(tableKey, filenameKey) {
    try {
      const data = await exportAllData(`csv:${filenameKey}`);
      const rows = Array.isArray(data[tableKey]) ? data[tableKey] : [];
      const csv = toCsv(rows);
      downloadFile(`whole-${filenameKey}-${stamp()}.csv`, csv, "text/csv;charset=utf-8");
      toast(t("common.saved"));
      render();
    } catch (err) {
      toast(err?.message || t("common.error"), "danger");
    }
  }

  const csvTables = [
    { key: "profiles", file: "clients", label: t("coach.export.table.clients") },
    { key: "subscriptions", file: "subscriptions", label: t("coach.export.table.subscriptions") },
    { key: "payments", file: "payments", label: t("coach.export.table.payments") },
    { key: "worksheets", file: "worksheets", label: t("coach.export.table.worksheets") },
    { key: "sessions", file: "sessions", label: t("coach.export.table.sessions") },
    { key: "client_notes", file: "coaching-notes", label: t("coach.export.table.notes") },
    { key: "audit", file: "audit", label: t("coach.export.table.audit") },
  ];

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.export.title"))),
    el(
      "div",
      { class: "notice notice--warn stack stack--sm" },
      el("p", null, t("coach.export.warning")),
      el("span", { class: "small muted" }, `${t("coach.export.lastBackup")}: ${lastBackupText}`),
    ),
    el(
      "section",
      { class: "card stack" },
      el("div", null, el("button", { type: "button", class: "btn btn--primary", onClick: downloadJson }, t("coach.export.jsonBtn"))),
    ),
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.export.csvTitle")),
      el(
        "div",
        { class: "row" },
        ...csvTables.map((tb) =>
          el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary",
              onClick: () => downloadTableCsv(tb.key, tb.file),
            },
            tb.label,
          ),
        ),
      ),
    ),
  );
}
