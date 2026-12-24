import { t, pick, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getNotifications, queueNotification, getCoachRoster } from "../../api.js";
import { el, ltr, statusBadge, toast, formatDateTime, offlineCard } from "../../ui.js";

export async function renderCoachNotifications() {
  let list = [];
  let clients = [];
  try {
    const [n, r] = await Promise.all([getNotifications(), getCoachRoster()]);
    list = n || [];
    clients = r || [];
  } catch {
    return offlineCard(() => render());
  }

  const lang = getLang();
  const titleAr = el("input", { class: "input", required: true });
  const titleEn = el("input", { class: "input", required: true });
  const bodyAr = el("textarea", { class: "textarea", rows: "2", required: true });
  const bodyEn = el("textarea", { class: "textarea", rows: "2", required: true });
  const urlInp = el("input", { class: "input", dir: "ltr", value: "/app" });
  const whenInp = el("input", { type: "datetime-local", class: "input" });

  const audienceSel = el(
    "select",
    { class: "select" },
    el("option", { value: "all" }, t("coach.notif.all")),
    el("option", { value: "one" }, t("coach.notif.one")),
  );
  const clientSel = el(
    "select",
    { class: "select", disabled: true },
    ...clients.map((c) => el("option", { value: c.id }, `${c.full_name || c.email} (${c.client_code})`)),
  );
  audienceSel.addEventListener("change", () => {
    clientSel.disabled = audienceSel.value !== "one";
  });

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("coach.notif.title"))),
    el(
      "form",
      {
        class: "card stack",
        onSubmit: async (e) => {
          e.preventDefault();
          try {
            await queueNotification({
              title_ar: titleAr.value.trim(),
              title_en: titleEn.value.trim(),
              body_ar: bodyAr.value.trim(),
              body_en: bodyEn.value.trim(),
              user_id: audienceSel.value === "one" ? clientSel.value : null,
              url: urlInp.value.trim() || "/app",
              scheduled_at: whenInp.value ? new Date(whenInp.value).toISOString() : null,
            });
            toast(t("common.saved"));
            render();
          } catch (err) {
            toast(err?.message || t("common.error"), "danger");
          }
        },
      },
      el(
        "div",
        { class: "grid-2" },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.titleAr")), titleAr),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.titleEn")), titleEn),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.bodyAr")), bodyAr),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.bodyEn")), bodyEn),
      ),
      el(
        "div",
        { class: "grid-4" },
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.audience")), audienceSel),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.col.name")), clientSel),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.url")), urlInp),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("coach.notif.when")), whenInp),
      ),
      el("div", { class: "row row--end" }, el("button", { type: "submit", class: "btn btn--primary" }, t("coach.notif.send"))),
    ),
    el(
      "section",
      { class: "card stack" },
      el("h2", null, t("coach.sess.history")),
      list.length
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
                  el("th", null, t("coach.content.titleAr")),
                  el("th", null, t("coach.notif.audience")),
                  el("th", null, t("coach.pay.col.date")),
                  el("th", null, t("coach.pay.col.status")),
                ),
              ),
              el(
                "tbody",
                null,
                ...list.map((n) =>
                  el(
                    "tr",
                    null,
                    el("td", null, el("strong", null, pick(n, "title")), el("div", { class: "xs muted" }, pick(n, "body"))),
                    el("td", null, n.audience === "all" ? t("coach.notif.all") : t("coach.notif.one")),
                    el("td", null, formatDateTime(n.scheduled_at, lang)),
                    el("td", null, statusBadge(n.sent_at ? t("coach.notif.sent") : t("coach.notif.queued"), n.sent_at ? "ok" : "warn")),
                  ),
                ),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("common.none")),
    ),
  );
}
