import { t, getLang } from "../i18n.js";
import { getCoachingRequests, addCoachingRequest } from "../api.js";
import { el, statusBadge, toast, formatDateTime, offlineCard } from "../ui.js";
import { render } from "../router.js";
import { renderSessionsPanel } from "./sessions.js";

export async function renderCoaching({ auth }) {
  const params = new URLSearchParams(window.location.search);
  let activeTab = params.get("tab") === "sessions" ? "sessions" : "requests";

  const root = el("div", { class: "stack stack--lg" });
  const tabBar = el("div", { class: "tabs", role: "tablist" });
  const panel = el("div", { class: "stack" });

  function drawTabs() {
    tabBar.replaceChildren(
      el(
        "button",
        {
          type: "button",
          role: "tab",
          class: "tab",
          "aria-selected": activeTab === "requests" ? "true" : "false",
          onClick: () => {
            activeTab = "requests";
            drawTabs();
            drawPanel();
          },
        },
        t("coaching.tab.requests"),
      ),
      el(
        "button",
        {
          type: "button",
          role: "tab",
          class: "tab",
          "aria-selected": activeTab === "sessions" ? "true" : "false",
          onClick: () => {
            activeTab = "sessions";
            drawTabs();
            drawPanel();
          },
        },
        t("coaching.tab.sessions"),
      ),
    );
  }

  async function drawPanel() {
    panel.replaceChildren(el("p", { class: "small muted" }, t("common.loading")));
    if (activeTab === "sessions") {
      const node = await renderSessionsPanel({ auth });
      panel.replaceChildren(node);
      return;
    }

    let requests = [];
    try {
      const res = await getCoachingRequests();
      requests = res.data || [];
    } catch {
      panel.replaceChildren(offlineCard(() => drawPanel()));
      return;
    }

    const topicIn = el("input", { class: "input", type: "text", required: true });
    const timeIn = el("input", { class: "input", type: "datetime-local" });
    const noteIn = el("textarea", { class: "textarea", rows: "3" });

    const form = el(
      "form",
      {
        class: "card stack",
        onSubmit: async (e) => {
          e.preventDefault();
          if (!topicIn.value.trim()) return;
          try {
            await addCoachingRequest({
              topic: topicIn.value.trim(),
              preferred_at: timeIn.value ? new Date(timeIn.value).toISOString() : null,
              note: noteIn.value.trim(),
            });
            toast(t("coaching.reqSent"));
            drawPanel();
          } catch (err) {
            toast(err?.message || t("common.error"), "danger");
          }
        },
      },
      el("h2", null, t("coaching.coachCard")),
      el("p", { class: "small muted" }, t("coaching.coachBio")),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coaching.reqTopic")), topicIn),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coaching.reqTime")), timeIn),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("coaching.reqNote")), noteIn),
      el("div", null, el("button", { type: "submit", class: "btn btn--primary" }, t("coaching.reqSubmit"))),
    );

    const list = el(
      "section",
      { class: "card stack" },
      el("h3", null, t("coaching.reqList")),
      requests.length
        ? el(
            "div",
            { class: "stack stack--sm" },
            ...requests.map((r) =>
              el(
                "div",
                { class: "card card--compact card--subtle stack stack--sm" },
                el(
                  "div",
                  { class: "row row--between" },
                  el("strong", null, r.topic),
                  statusBadge(t(`coaching.reqStatus.${r.status}`), r.status === "accepted" || r.status === "done" ? "ok" : r.status === "declined" ? "danger" : "warn"),
                ),
                r.note ? el("p", { class: "small" }, r.note) : null,
                el("span", { class: "xs muted" }, formatDateTime(r.created_at, getLang())),
              ),
            ),
          )
        : el("p", { class: "small muted" }, t("coaching.reqEmpty")),
    );

    panel.replaceChildren(form, list);
  }

  drawTabs();
  await drawPanel();

  root.append(
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, t("coaching.title")), el("p", { class: "page-head__sub" }, t("coaching.sub"))),
    ),
    tabBar,
    panel,
  );
  return root;
}
