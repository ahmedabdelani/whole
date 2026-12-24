import { getLang, t } from "./i18n.js";

const THEME_KEY = "whole.theme";

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class" || k === "className") {
        node.className = v;
      } else if (k === "dataset" && typeof v === "object") {
        for (const [dk, dv] of Object.entries(v)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === "value" && ("value" in node)) {
        node.value = String(v);
      } else if (k === "checked" && ("checked" in node)) {
        node.checked = Boolean(v);
      } else if (v === true) {
        node.setAttribute(k, "");
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  const appendChild = (child) => {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(appendChild);
    } else if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  };
  children.forEach(appendChild);
  return node;
}

export function ltr(text, extraClass = "") {
  return el("span", { dir: "ltr", class: `ltr ${extraClass}`.trim() }, String(text ?? ""));
}

export function statusBadge(label, tone = "neutral") {
  const cls = tone === "neutral" ? "status-label" : `status-label status-label--${tone}`;
  return el("span", { class: cls }, label);
}

export function getTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function setTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (_) {
    /* ignore */
  }
}

export function toggleTheme() {
  setTheme(getTheme() === "dark" ? "light" : "dark");
}

let toastRegion = null;
function ensureToastRegion() {
  if (!toastRegion || !document.body.contains(toastRegion)) {
    toastRegion = el("div", { class: "toast-region", role: "status", "aria-live": "polite" });
    document.body.appendChild(toastRegion);
  }
  return toastRegion;
}

export function toast(message, kind = "default") {
  const region = ensureToastRegion();
  const box = el(
    "div",
    { class: kind === "danger" ? "toast toast--danger" : "toast" },
    el("span", null, message),
  );
  region.appendChild(box);
  setTimeout(() => {
    box.remove();
  }, 3600);
}

export function confirmDialog({
  title,
  message,
  confirmLabel = t("common.confirm"),
  cancelLabel = t("common.cancel"),
  danger = false,
  requireInput = false,
  inputLabel = "",
  inputMatch = null,
  textarea = false,
}) {
  return new Promise((resolve) => {
    let inputEl = null;
    const errorEl = el("div", { class: "field__error" });
    const confirmBtn = el(
      "button",
      { type: "button", class: `btn ${danger ? "btn--danger" : "btn--primary"}` },
      confirmLabel,
    );
    const cancelBtn = el("button", { type: "button", class: "btn btn--secondary" }, cancelLabel);

    const bodyChildren = [
      el("h3", null, title),
      message ? el("p", { class: "small" }, message) : null,
    ];

    if (requireInput || textarea) {
      inputEl = textarea
        ? el("textarea", { class: "textarea", rows: "3" })
        : el("input", { class: "input", type: "text", autocomplete: "off" });
      bodyChildren.push(
        el(
          "label",
          { class: "field" },
          el("span", { class: "field__label" }, inputLabel),
          inputEl,
          errorEl,
        ),
      );
    }

    bodyChildren.push(el("div", { class: "dialog__actions" }, cancelBtn, confirmBtn));
    const dialog = el("dialog", { class: "dialog" }, el("div", { class: "dialog__body" }, bodyChildren));
    document.body.appendChild(dialog);

    const finish = (val) => {
      dialog.close();
      dialog.remove();
      resolve(val);
    };

    cancelBtn.addEventListener("click", () => finish(null));
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(null);
    });

    confirmBtn.addEventListener("click", () => {
      if (inputEl) {
        const val = inputEl.value.trim();
        if (requireInput && !val) {
          errorEl.textContent = inputLabel || t("common.error");
          inputEl.focus();
          return;
        }
        if (inputMatch && val.toUpperCase() !== String(inputMatch).toUpperCase()) {
          errorEl.textContent = `${inputLabel}: ${inputMatch}`;
          inputEl.focus();
          return;
        }
        finish({ ok: true, value: val });
      } else {
        finish({ ok: true, value: "" });
      }
    });

    dialog.showModal();
    if (inputEl) inputEl.focus();
  });
}

export async function copyText(text, successMsg = t("common.copied")) {
  try {
    await navigator.clipboard.writeText(String(text));
    toast(successMsg);
    return true;
  } catch {
    const area = el("textarea", { value: String(text), class: "sr-only" });
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    toast(successMsg);
    return true;
  }
}

export function downloadFile(filename, content, mime = "application/json;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename, class: "sr-only" });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

export function formatDate(iso, lang = getLang()) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(d);
  } catch {
    return String(iso).slice(0, 10);
  }
}

export function formatDateTime(iso, lang = getLang()) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return String(iso);
  }
}

export function icon(name, directional = false) {
  const paths = {
    home: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z",
    book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22zM4 5.5v15",
    dumbbell: "M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12",
    check: "M5 13l4 4L19 7",
    tools: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.2 2.2-3-3z",
    chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
    arrow: "M5 12h14M13 6l6 6-6 6",
    lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z",
    sun: "M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
    globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
    copy: "M9 9h10v10H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
    calendar: "M4 6h16v14H4zM8 3v4M16 3v4M4 10h16",
    bell: "M18 15V10a6 6 0 1 0-12 0v5l-2 2h16zM10 20a2 2 0 0 0 4 0",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    download: "M12 4v11M7 11l5 5 5-5M4 20h16",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", directional ? "icon icon--directional" : "icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", paths[name] || paths.check);
  svg.appendChild(path);
  return svg;
}

export function offlineCard(onRetry) {
  return el(
    "div",
    { class: "empty-state" },
    el("h3", null, t("common.offlineTitle")),
    el("p", { class: "small" }, t("common.offlineBody")),
    el("button", { type: "button", class: "btn btn--primary", onClick: onRetry }, t("common.retry")),
  );
}
