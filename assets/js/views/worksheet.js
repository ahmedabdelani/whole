import { t, pick } from "../i18n.js";
import { navigate, render } from "../router.js";
import { getWorksheets, getMyWorksheetAnswers, saveWorksheetAnswers } from "../api.js";
import { el, statusBadge, toast, offlineCard } from "../ui.js";

// Generic field renderer reused by both the client worksheet view and the coach preview
export function renderWorksheetFields({ fields, values, readOnly = false, onChange = () => {}, onBlur = () => {} }) {
  const container = el("div", { class: "stack stack--lg" });

  function renderFieldControl(f, currentVal, updateVal) {
    const label = pick(f, "label") || f.key;
    const help = pick(f, "help");

    if (f.type === "textarea") {
      const ta = el("textarea", {
        class: "textarea",
        rows: String(f.rows || 3),
        value: currentVal ?? "",
        disabled: readOnly,
      });
      ta.addEventListener("input", () => updateVal(ta.value));
      ta.addEventListener("blur", () => onBlur());
      return el(
        "label",
        { class: "field" },
        el("span", { class: "field__label" }, label),
        help ? el("span", { class: "field__help" }, help) : null,
        ta,
      );
    }

    if (f.type === "date") {
      const inp = el("input", { class: "input", type: "date", value: currentVal ?? "", disabled: readOnly });
      inp.addEventListener("change", () => {
        updateVal(inp.value);
        onBlur();
      });
      return el(
        "label",
        { class: "field" },
        el("span", { class: "field__label" }, label),
        help ? el("span", { class: "field__help" }, help) : null,
        inp,
      );
    }

    if (f.type === "scale") {
      const min = Number(f.min ?? 1);
      const max = Number(f.max ?? 5);
      const wrap = el("div", { class: "scale" });
      const drawScale = (cur) => {
        wrap.replaceChildren();
        for (let n = min; n <= max; n++) {
          wrap.appendChild(
            el(
              "button",
              {
                type: "button",
                class: "scale__btn",
                disabled: readOnly,
                "aria-pressed": Number(cur) === n ? "true" : "false",
                onClick: () => {
                  updateVal(n);
                  drawScale(n);
                  onBlur();
                },
              },
              String(n),
            ),
          );
        }
      };
      drawScale(currentVal);
      return el(
        "div",
        { class: "field" },
        el("span", { class: "field__label" }, label),
        help ? el("span", { class: "field__help" }, help) : null,
        wrap,
      );
    }

    if (f.type === "rows") {
      const minRows = Math.max(1, Number(f.min || 1));
      const rows = Array.isArray(currentVal) ? currentVal.map((r) => ({ ...r })) : [];
      while (rows.length < minRows) rows.push({});

      const rowsHost = el("div", { class: "stack" });

      const redrawRows = () => {
        rowsHost.replaceChildren();
        rows.forEach((rowObj, rIdx) => {
          const card = el(
            "div",
            { class: "ws-row-card" },
            el(
              "div",
              { class: "row row--between" },
              el("strong", { class: "small" }, `#${rIdx + 1}`),
              !readOnly && rows.length > minRows
                ? el(
                    "button",
                    {
                      type: "button",
                      class: "btn btn--ghost btn--sm",
                      onClick: () => {
                        rows.splice(rIdx, 1);
                        updateVal(rows);
                        redrawRows();
                        onBlur();
                      },
                    },
                    t("worksheet.removeRow"),
                  )
                : null,
            ),
            ...(f.columns || []).map((col) =>
              renderFieldControl(col, rowObj[col.key] ?? "", (val) => {
                rows[rIdx] = { ...rows[rIdx], [col.key]: val };
                updateVal(rows);
              }),
            ),
          );
          rowsHost.appendChild(card);
        });
      };

      redrawRows();
      return el(
        "section",
        { class: "stack stack--sm" },
        el("h3", null, label),
        help ? el("p", { class: "field__help" }, help) : null,
        rowsHost,
        !readOnly
          ? el(
              "div",
              null,
              el(
                "button",
                {
                  type: "button",
                  class: "btn btn--secondary btn--sm",
                  onClick: () => {
                    rows.push({});
                    updateVal(rows);
                    redrawRows();
                  },
                },
                t("worksheet.addRow"),
              ),
            )
          : null,
      );
    }

    // Default: text
    const inp = el("input", { class: "input", type: "text", value: currentVal ?? "", disabled: readOnly });
    inp.addEventListener("input", () => updateVal(inp.value));
    inp.addEventListener("blur", () => onBlur());
    return el(
      "label",
      { class: "field" },
      el("span", { class: "field__label" }, label),
      help ? el("span", { class: "field__help" }, help) : null,
      inp,
    );
  }

  for (const field of fields || []) {
    container.appendChild(
      renderFieldControl(field, values[field.key], (val) => {
        values[field.key] = val;
        onChange(values);
      }),
    );
  }

  return container;
}

export async function renderWorksheet({ params }) {
  let ws = null;
  let storedRow = null;
  try {
    const [wRes, aRes] = await Promise.all([getWorksheets(), getMyWorksheetAnswers().catch(() => ({ data: [] }))]);
    ws = (wRes.data || []).find((x) => x.id === params.id) || null;
    storedRow = (aRes.data || []).find((x) => x.worksheet_id === params.id) || null;
  } catch {
    return offlineCard(() => render());
  }

  if (!ws) {
    navigate("/app/worksheets", { replace: true });
    return el("div");
  }

  const values = structuredClone(storedRow?.answers || {});
  let knownUpdatedAt = storedRow?.updated_at || null;
  let debounceTimer = null;
  const statusEl = statusBadge(t("worksheet.autosave"), "neutral");

  async function persistNow() {
    clearTimeout(debounceTimer);
    statusEl.textContent = t("common.saving");
    statusEl.className = "status-label status-label--warn";
    try {
      const res = await saveWorksheetAnswers(ws.id, values, knownUpdatedAt);
      if (res?.updated_at) knownUpdatedAt = res.updated_at;
      statusEl.textContent = res.queued ? t("common.queued") : t("worksheet.savedAt");
      statusEl.className = res.queued ? "status-label status-label--warn" : "status-label status-label--ok";
    } catch (err) {
      statusEl.textContent = t("common.error");
      statusEl.className = "status-label status-label--danger";
      toast(err?.message || t("common.error"), "danger");
    }
  }

  function scheduleSave() {
    clearTimeout(debounceTimer);
    statusEl.textContent = t("common.saving");
    statusEl.className = "status-label status-label--warn";
    debounceTimer = setTimeout(persistNow, 800);
  }

  const formNode = renderWorksheetFields({
    fields: ws.fields,
    values,
    onChange: () => scheduleSave(),
    onBlur: () => persistNow(),
  });

  return el(
    "article",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "row row--between" },
      el("a", { href: "/app/worksheets", class: "small" }, t("worksheet.back")),
      statusEl,
    ),
    el(
      "div",
      { class: "stack stack--sm" },
      el("span", { class: "xs muted" }, t("common.week", { n: ws.week })),
      el("h1", null, pick(ws, "title")),
      el("p", null, pick(ws, "intro")),
    ),
    el("div", { class: "card stack" }, formNode),
    el(
      "div",
      { class: "row row--end" },
      el("button", { type: "button", class: "btn btn--primary", onClick: () => persistNow() }, t("common.save")),
    ),
  );
}
