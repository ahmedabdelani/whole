import { t, getLang } from "../../i18n.js";
import { render } from "../../router.js";
import { getCoachRoster, getCoachDashboardCounts } from "../../api.js";
import { el, ltr, statusBadge, formatDate, offlineCard } from "../../ui.js";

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

export async function renderCoachDashboard() {
  let roster = [];
  let counts = { active: 0, grace: 0, revenueMonth: 0, openRequests: 0, waitingSessions: 0 };
  try {
    const [r, c] = await Promise.all([getCoachRoster(), getCoachDashboardCounts()]);
    roster = r || [];
    counts = c || counts;
  } catch {
    return offlineCard(() => render());
  }

  let query = "";
  let filter = "all";
  let sortBy = "newest";

  const root = el("div", { class: "stack stack--lg" });
  const listHost = el("div");

  function getFiltered() {
    const q = query.trim().toLowerCase();
    const compactQ = q.replace(/[^a-z0-9]/g, "");
    let list = roster.filter((c) => {
      const phase = c.state?.phase || "none";
      if (filter === "active" && !["active", "last_day"].includes(phase)) return false;
      if (filter === "grace" && phase !== "grace") return false;
      if (filter === "expired" && !["expired", "cancelled"].includes(phase)) return false;
      if (filter === "free" && phase !== "none") return false;
      if (filter === "blocked" && !c.blocked) return false;
      if (!q) return true;
      const hay = `${c.full_name || ""} ${c.email || ""} ${c.client_code || ""}`.toLowerCase();
      const compactCode = String(c.client_code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      return hay.includes(q) || (compactQ && compactCode.includes(compactQ));
    });

    list = [...list].sort((a, b) => {
      if (sortBy === "name") return String(a.full_name || a.email || "").localeCompare(String(b.full_name || b.email || ""));
      if (sortBy === "expiry") {
        const ax = a.state?.expires_at ? new Date(a.state.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
        const bx = b.state?.expires_at ? new Date(b.state.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
        return ax - bx;
      }
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
    return list;
  }

  function drawTable() {
    const rows = getFiltered();
    if (!rows.length) {
      listHost.replaceChildren(el("div", { class: "empty-state" }, el("p", { class: "small" }, t("common.none"))));
      return;
    }

    listHost.replaceChildren(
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
              el("th", null, t("coach.col.name")),
              el("th", null, t("coach.col.code")),
              el("th", null, t("coach.col.plan")),
              el("th", null, t("coach.col.phase")),
              el("th", null, t("coach.col.expiry")),
              el("th", null, t("coach.col.lastCheckin")),
              el("th", null, t("coach.col.lessons")),
            ),
          ),
          el(
            "tbody",
            null,
            ...rows.map((c) => {
              const planLabel =
                c.state?.plan === "pro"
                  ? t("pay.plan.pro")
                  : c.state?.plan === "plus"
                    ? t("pay.plan.plus")
                    : t("pay.badge.none");
              return el(
                "tr",
                null,
                el(
                  "td",
                  null,
                  el(
                    "a",
                    { href: `/coach/client/${c.id}`, style: "font-weight:600" },
                    c.full_name || c.email,
                  ),
                  el("div", { class: "xs muted" }, ltr(c.email || "")),
                  c.blocked ? statusBadge(t("coach.client.blockedBadge"), "danger") : null,
                ),
                el("td", null, ltr(c.client_code || "—")),
                el(
                  "td",
                  null,
                  planLabel,
                  c.requested_plan
                    ? el(
                        "div",
                        { class: "xs" },
                        statusBadge(
                          t("coach.pay.requested", {
                            plan: c.requested_plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus"),
                          }),
                          "warn",
                        ),
                      )
                    : null,
                ),
                el("td", null, phaseBadge(c.state?.phase)),
                el("td", null, c.state?.expires_at ? formatDate(c.state.expires_at, getLang()) : "—"),
                el("td", null, c.last_checkin ? formatDate(c.last_checkin, getLang()) : "—"),
                el("td", null, ltr(String(c.lessons_done ?? 0))),
              );
            }),
          ),
        ),
      ),
    );
  }

  const filterKeys = ["all", "active", "grace", "expired", "free", "blocked"];
  const filterWrap = el("div", { class: "row" });
  const drawFilters = () => {
    filterWrap.replaceChildren(
      ...filterKeys.map((fk) =>
        el(
          "button",
          {
            type: "button",
            class: filter === fk ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm",
            onClick: () => {
              filter = fk;
              drawFilters();
              drawTable();
            },
          },
          t(`coach.filter.${fk}`),
        ),
      ),
    );
  };
  drawFilters();

  const searchInput = el("input", {
    type: "search",
    class: "input",
    placeholder: t("coach.searchClients"),
    onInput: (e) => {
      query = e.target.value;
      drawTable();
    },
  });

  const sortSelect = el(
    "select",
    {
      class: "select",
      "aria-label": t("coach.sort.newest"),
      onChange: (e) => {
        sortBy = e.target.value;
        drawTable();
      },
    },
    el("option", { value: "newest" }, t("coach.sort.newest")),
    el("option", { value: "expiry" }, t("coach.sort.expiry")),
    el("option", { value: "name" }, t("coach.sort.name")),
  );

  drawTable();

  root.append(
    el("div", { class: "page-head" }, el("h1", null, t("coach.nav.dashboard"))),
    el(
      "div",
      { class: "grid-5" },
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("coach.kpi.active")), el("span", { class: "kpi__value" }, ltr(String(counts.active)))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("coach.kpi.grace")), el("span", { class: "kpi__value" }, ltr(String(counts.grace)))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("coach.kpi.monthRev")), el("span", { class: "kpi__value" }, t("common.egp", { n: counts.revenueMonth }))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("coach.kpi.openReq")), el("span", { class: "kpi__value" }, ltr(String(counts.openRequests)))),
      el("div", { class: "kpi" }, el("span", { class: "kpi__label" }, t("coach.kpi.waitSessions")), el("span", { class: "kpi__value" }, ltr(String(counts.waitingSessions)))),
    ),
    el(
      "div",
      { class: "card card--compact stack" },
      el("div", { class: "grid-2" }, searchInput, sortSelect),
      filterWrap,
    ),
    listHost,
  );

  return root;
}
