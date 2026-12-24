import { CONFIG } from "../config.js";
import { t, toggleLang, getLang } from "../i18n.js";
import { render, navigate } from "../router.js";
import { signOut } from "../auth.js";
import { el, ltr, icon, getTheme, toggleTheme, formatDate } from "../ui.js";

function brandLink(href) {
  return el(
    "a",
    { href, class: "brand-mark" },
    el("img", { src: "/assets/icons/favicon.svg", alt: "", width: "26", height: "26" }),
    el("span", { dir: "ltr" }, CONFIG.brand.name),
  );
}

function langAndThemeButtons() {
  const isDark = getTheme() === "dark";
  return [
    el(
      "button",
      {
        type: "button",
        class: "btn btn--ghost btn--sm",
        "aria-label": t("lang.aria"),
        onClick: () => toggleLang(),
      },
      t("lang.switch"),
    ),
    el(
      "button",
      {
        type: "button",
        class: "btn btn--ghost btn--icon",
        "aria-label": t("theme.toggle"),
        title: isDark ? t("theme.light") : t("theme.dark"),
        onClick: () => {
          toggleTheme();
          render();
        },
      },
      icon(isDark ? "sun" : "moon"),
    ),
  ];
}

export function renderPublicHeader(auth) {
  const ctaHref = auth?.user ? (auth.isCoach ? "/coach" : "/app") : "/signup";
  const ctaText = auth?.user ? t("landing.cta.openApp") : t("landing.cta.start");
  return el(
    "header",
    { class: "public-header" },
    el(
      "div",
      { class: "public-header__inner" },
      brandLink("/"),
      el(
        "nav",
        { class: "public-nav", "aria-label": t("app.name") },
        el("a", { href: "/#dimensions" }, t("landing.nav.dimensions")),
        el("a", { href: "/#programme" }, t("landing.nav.programme")),
        el("a", { href: "/#plans" }, t("landing.nav.plans")),
        !auth?.user ? el("a", { href: "/signin" }, t("landing.nav.signin")) : null,
      ),
      el(
        "div",
        { class: "app-topbar__actions" },
        ...langAndThemeButtons(),
        el("a", { href: ctaHref, class: "btn btn--primary btn--sm public-header__cta" }, ctaText),
      ),
    ),
  );
}

export function renderPublicFooter() {
  return el(
    "footer",
    { class: "public-footer" },
    el(
      "div",
      { class: "container public-footer__inner" },
      el(
        "div",
        { class: "stack stack--sm" },
        el("strong", { dir: "ltr" }, CONFIG.brand.name),
        el("span", { class: "xs muted" }, `${new Date().getFullYear()} · ${t("landing.footer.copy")}`),
      ),
      el(
        "nav",
        { class: "row", "aria-label": t("profile.links") },
        el("a", { href: "/terms", class: "small" }, t("landing.footer.terms")),
        el("a", { href: "/privacy", class: "small" }, t("landing.footer.privacy")),
        el("a", { href: "/help", class: "small" }, t("landing.footer.help")),
      ),
    ),
  );
}

function buildTierStrip(auth) {
  const sub = auth.subscription || { phase: "none" };
  const settings = auth.settings || { free_lessons: 2 };
  const planName = sub.plan === "pro" ? t("pay.plan.pro") : t("pay.plan.plus");
  const expText = formatDate(sub.expires_at, getLang());
  let text = t("tier.free", { n: settings.free_lessons ?? 2 });
  let tone = "";
  let showUpgrade = true;

  if (sub.phase === "active") {
    text = t("tier.paid", { plan: planName, date: expText });
    showUpgrade = false;
  } else if (sub.phase === "last_day") {
    text = t("tier.lastDay", { plan: planName, date: expText });
    tone = "tier-strip--warn";
  } else if (sub.phase === "grace") {
    text = t("tier.grace", { days: sub.grace_left });
    tone = "tier-strip--warn";
  } else if (sub.phase === "expired") {
    text = t("tier.expired");
    tone = "tier-strip--warn";
  } else if (sub.phase === "cancelled") {
    text = t("tier.cancelled");
    tone = "tier-strip--danger";
  }

  return el(
    "div",
    { class: `tier-strip ${tone}`.trim() },
    el(
      "div",
      { class: "tier-strip__inner" },
      el("span", null, text),
      showUpgrade
        ? el("a", { href: "/app/pay", class: "small", style: "font-weight:600" }, t("tier.upgrade"))
        : el("a", { href: "/app/pay", class: "small muted" }, t("home.mod.pay")),
    ),
  );
}

export function wrapClientShell(content, { path, auth }) {
  const initials = (auth.profile?.full_name || auth.user?.email || "W").trim().slice(0, 1).toUpperCase();
  const navItems = [
    { href: "/app", label: t("nav.home"), ic: "home", match: (p) => p === "/app" },
    { href: "/app/learn", label: t("nav.learn"), ic: "book", match: (p) => p.startsWith("/app/learn") },
    { href: "/app/train", label: t("nav.train"), ic: "dumbbell", match: (p) => p.startsWith("/app/train") },
    { href: "/app/tools", label: t("nav.tools"), ic: "tools", match: (p) => p.startsWith("/app/tools") },
    {
      href: "/app/progress",
      label: t("nav.progress"),
      ic: "chart",
      match: (p) => p.startsWith("/app/progress") || p.startsWith("/app/assessment"),
    },
  ];

  return el(
    "div",
    { class: "app-shell" },
    el(
      "header",
      { class: "app-topbar" },
      el(
        "div",
        { class: "app-topbar__inner" },
        brandLink("/app"),
        el(
          "div",
          { class: "app-topbar__actions" },
          ...langAndThemeButtons(),
          el(
            "a",
            {
              href: "/app/profile",
              class: "avatar-btn",
              "aria-label": t("nav.profile"),
              title: t("nav.profile"),
            },
            initials,
          ),
        ),
      ),
    ),
    buildTierStrip(auth),
    el(
      "div",
      { class: "app-body" },
      el(
        "nav",
        { class: "app-nav", "aria-label": t("app.name") },
        ...navItems.map((item) =>
          el(
            "a",
            {
              href: item.href,
              class: "app-nav__item",
              "aria-current": item.match(path) ? "page" : null,
            },
            icon(item.ic),
            el("span", null, item.label),
          ),
        ),
      ),
      el("main", { class: "app-main" }, content),
    ),
  );
}

export function wrapCoachShell(content, { path, auth }) {
  const initials = (auth.profile?.full_name || "C").trim().slice(0, 1).toUpperCase();
  const navItems = [
    { href: "/coach", label: t("coach.nav.dashboard"), match: (p) => p === "/coach" || p.startsWith("/coach/client/") },
    { href: "/coach/payments", label: t("coach.nav.payments"), match: (p) => p === "/coach/payments" },
    { href: "/coach/sessions", label: t("coach.nav.sessions"), match: (p) => p === "/coach/sessions" },
    { href: "/coach/availability", label: t("coach.nav.availability"), match: (p) => p === "/coach/availability" },
    {
      href: "/coach/content",
      label: t("coach.nav.content"),
      match: (p) => p === "/coach/content" || (p.startsWith("/coach/content/") && p !== "/coach/content/worksheets"),
    },
    { href: "/coach/content/worksheets", label: t("coach.nav.worksheets"), match: (p) => p === "/coach/content/worksheets" },
    { href: "/coach/reports", label: t("coach.nav.reports"), match: (p) => p === "/coach/reports" },
    { href: "/coach/notifications", label: t("coach.nav.notifications"), match: (p) => p === "/coach/notifications" },
    { href: "/coach/settings", label: t("coach.nav.settings"), match: (p) => p === "/coach/settings" },
    { href: "/coach/security", label: t("coach.nav.security"), match: (p) => p === "/coach/security" },
    { href: "/coach/export", label: t("coach.nav.export"), match: (p) => p === "/coach/export" },
  ];

  return el(
    "div",
    { class: "coach-shell" },
    el(
      "header",
      { class: "app-topbar" },
      el(
        "div",
        { class: "app-topbar__inner" },
        el(
          "div",
          { class: "row" },
          brandLink("/coach"),
          el("span", { class: "small muted" }, t("coach.title")),
        ),
        el(
          "div",
          { class: "app-topbar__actions" },
          ...langAndThemeButtons(),
          el(
            "a",
            {
              href: "/app/profile",
              class: "avatar-btn",
              "aria-label": t("nav.profile"),
              title: t("nav.profile"),
            },
            initials,
          ),
        ),
      ),
    ),
    el(
      "div",
      { class: "coach-body" },
      el(
        "nav",
        { class: "coach-nav", "aria-label": t("coach.title") },
        ...navItems.map((item) =>
          el(
            "a",
            {
              href: item.href,
              class: "coach-nav__item",
              "aria-current": item.match(path) ? "page" : null,
            },
            item.label,
          ),
        ),
      ),
      el("main", { class: "coach-main" }, content),
    ),
  );
}

export function renderBlockedScreen(settings) {
  const wa = (settings?.whatsapp_number || "201055686742").replace(/\D/g, "");
  return el(
    "div",
    { class: "auth-shell" },
    el(
      "main",
      { class: "auth-shell__main" },
      el(
        "div",
        { class: "card auth-card stack" },
        el("h1", null, t("auth.blocked.title")),
        el("p", null, t("auth.blocked.body")),
        el(
          "a",
          {
            href: `https://wa.me/${wa}`,
            target: "_blank",
            rel: "noopener noreferrer",
            "data-external": "true",
            class: "btn btn--primary btn--block",
          },
          t("auth.blocked.contact"),
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary btn--block",
            onClick: async () => {
              await signOut();
              navigate("/");
            },
          },
          t("auth.signout"),
        ),
      ),
    ),
  );
}

export function renderNotFound() {
  return el(
    "div",
    { class: "auth-shell" },
    el(
      "main",
      { class: "auth-shell__main" },
      el(
        "div",
        { class: "card auth-card stack" },
        el("div", { class: "small muted" }, ltr("404")),
        el("h1", null, t("common.notFoundTitle")),
        el("p", null, t("common.notFoundBody")),
        el("a", { href: "/", class: "btn btn--primary" }, t("common.goHome")),
      ),
    ),
  );
}
