import { applyLangToDocument, getLang, onLangChange, t } from "./i18n.js";
import { startRouter, matchRoute, navigate, render } from "./router.js";
import { initAuth, getAuthState, onAuthChange } from "./auth.js";
import { syncOfflineQueue, getLessonCatalog, getWorksheets } from "./api.js";
import { hasPaidAccessFromState, isWorksheetOpen } from "./store.js";
import { reconcile as reconcilePush } from "./push.js";
import { el, toast } from "./ui.js";

// Client & public views
import { renderLanding } from "./views/landing.js";
import { renderAuth } from "./views/auth.js";
import { renderOnboarding } from "./views/onboarding.js";
import { renderHome } from "./views/home.js";
import { renderJourney } from "./views/journey.js";
import { renderLearn } from "./views/learn.js";
import { renderLesson } from "./views/lesson.js";
import { renderTrain } from "./views/train.js";
import { renderTools } from "./views/tools.js";
import { renderProgress } from "./views/progress.js";
import { renderAssessment } from "./views/progress.js";
import { renderWorksheets } from "./views/worksheets.js";
import { renderWorksheet } from "./views/worksheet.js";
import { renderCoaching } from "./views/coaching.js";
import { renderPay } from "./views/pay.js";
import { renderProfile } from "./views/profile.js";
import { renderLegal } from "./views/legal.js";
import { renderPrivacy } from "./views/privacy.js";
import { wrapClientShell, wrapCoachShell, renderBlockedScreen, renderNotFound } from "./views/shell.js";

// Coach views
import { renderCoachDashboard } from "./views/coach/dashboard.js";
import { renderCoachClient } from "./views/coach/client.js";
import { renderCoachPayments } from "./views/coach/payments.js";
import { renderCoachContent, renderCoachLessonEditor, renderCoachWorksheets } from "./views/coach/content.js";
import { renderCoachReports } from "./views/coach/reports.js";
import { renderCoachNotifications } from "./views/coach/notifications.js";
import { renderCoachSettings } from "./views/coach/settings.js";
import { renderCoachSecurity } from "./views/coach/security.js";
import { renderCoachAvailability } from "./views/coach/availability.js";
import { renderCoachSessions } from "./views/coach/sessions.js";
import { renderCoachExport } from "./views/coach/export.js";

// Global PWA install prompt holder (used by profile view)
let deferredInstallPrompt = null;
export function getInstallPrompt() {
  return deferredInstallPrompt;
}
export function clearInstallPrompt() {
  deferredInstallPrompt = null;
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

// Single route table in exact order (static routes before parameterised routes!)
const ROUTES = [
  { path: "/", guard: "public", view: renderLanding },
  { path: "/signup", guard: "guest", view: (ctx) => renderAuth({ ...ctx, mode: "signup" }) },
  { path: "/signin", guard: "guest", view: (ctx) => renderAuth({ ...ctx, mode: "signin" }) },
  { path: "/reset", guard: "public", view: (ctx) => renderAuth({ ...ctx, mode: "reset" }) },
  { path: "/onboarding", guard: "client", shell: "none", view: renderOnboarding },
  { path: "/app", guard: "client", shell: "client", view: renderHome },
  { path: "/app/journey", guard: "client", shell: "client", view: renderJourney },
  { path: "/app/learn", guard: "client", shell: "client", view: renderLearn },
  { path: "/app/learn/:id", guard: "lesson", shell: "client", view: renderLesson },
  { path: "/app/train", guard: "client", shell: "client", view: renderTrain },
  { path: "/app/tools", guard: "client", shell: "client", view: renderTools },
  { path: "/app/progress", guard: "client", shell: "client", view: renderProgress },
  { path: "/app/assessment", guard: "client", shell: "client", view: renderAssessment },
  { path: "/app/worksheets", guard: "client", shell: "client", view: renderWorksheets },
  { path: "/app/worksheets/:id", guard: "worksheet", shell: "client", view: renderWorksheet },
  { path: "/app/coaching", guard: "client", shell: "client", view: renderCoaching },
  { path: "/app/pay", guard: "client", shell: "client", view: renderPay },
  { path: "/app/profile", guard: "signedin", shell: "auto", view: renderProfile },
  { path: "/terms", guard: "public", view: (ctx) => renderLegal({ ...ctx, page: "terms" }) },
  { path: "/privacy", guard: "public", view: renderPrivacy },
  { path: "/help", guard: "public", view: (ctx) => renderLegal({ ...ctx, page: "help" }) },
  { path: "/coach", guard: "coach", shell: "coach", view: renderCoachDashboard },
  { path: "/coach/client/:id", guard: "coach", shell: "coach", view: renderCoachClient },
  { path: "/coach/payments", guard: "coach", shell: "coach", view: renderCoachPayments },
  { path: "/coach/availability", guard: "coach", shell: "coach", view: renderCoachAvailability },
  { path: "/coach/sessions", guard: "coach", shell: "coach", view: renderCoachSessions },
  { path: "/coach/content", guard: "coach", shell: "coach", view: renderCoachContent },
  { path: "/coach/content/worksheets", guard: "coach", shell: "coach", view: renderCoachWorksheets },
  { path: "/coach/content/:id", guard: "coach", shell: "coach", view: renderCoachLessonEditor },
  { path: "/coach/reports", guard: "coach", shell: "coach", view: renderCoachReports },
  { path: "/coach/notifications", guard: "coach", shell: "coach", view: renderCoachNotifications },
  { path: "/coach/settings", guard: "coach", shell: "coach", view: renderCoachSettings },
  { path: "/coach/security", guard: "coach", shell: "coach", view: renderCoachSecurity },
  { path: "/coach/export", guard: "coach", shell: "coach", view: renderCoachExport },
];

async function resolve(path) {
  const auth = getAuthState();
  const matched = matchRoute(ROUTES, path);
  if (!matched) return renderNotFound();

  const { route, params } = matched;

  // Guard checks
  if (route.guard !== "public" && route.guard !== "guest") {
    if (!auth.user) {
      navigate("/signin", { replace: true });
      return null;
    }
  }

  // Coach hitting a client route (except /app/profile) -> /coach
  if ((route.guard === "client" || route.guard === "lesson" || route.guard === "worksheet") && auth.isCoach) {
    navigate("/coach", { replace: true });
    return null;
  }

  // Client hitting /coach* -> /app
  if (route.guard === "coach" && !auth.isCoach) {
    navigate("/app", { replace: true });
    return null;
  }

  // Blocked client gets a dedicated blocking screen
  if (auth.user && !auth.isCoach && auth.profile?.blocked && route.guard !== "public") {
    return renderBlockedScreen(auth.settings);
  }

  // Lesson open guard
  if (route.guard === "lesson") {
    try {
      const cat = await getLessonCatalog();
      const item = (cat.data || []).find((l) => l.id === params.id);
      if (item && !item.is_open) {
        navigate("/app/pay", { replace: true });
        return null;
      }
    } catch (_) {
      /* let lesson view handle offline cache check */
    }
  }

  // Worksheet open guard
  if (route.guard === "worksheet") {
    try {
      const [wsRes, catRes] = await Promise.all([getWorksheets(), getLessonCatalog()]);
      const ws = (wsRes.data || []).find((w) => w.id === params.id);
      const paid = hasPaidAccessFromState(auth.subscription);
      if (ws && !isWorksheetOpen(ws, catRes.data || [], auth.settings, paid)) {
        navigate("/app/pay", { replace: true });
        return null;
      }
    } catch (_) {
      /* offline fallback handled inside worksheet view */
    }
  }

  const ctx = { path, params, auth };
  let content;
  try {
    content = await route.view(ctx);
  } catch (err) {
    content = el(
      "div",
      { class: "empty-state" },
      el("h3", null, t("common.error")),
      el("p", { class: "small" }, String(err?.message || "")),
      el("button", { type: "button", class: "btn btn--primary", onClick: () => render() }, t("common.retry")),
    );
  }

  if (route.shell === "client" || (route.shell === "auto" && !auth.isCoach)) {
    return wrapClientShell(content, { path, auth });
  }
  if (route.shell === "coach" || (route.shell === "auto" && auth.isCoach)) {
    return wrapCoachShell(content, { path, auth });
  }
  return content;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then((reg) => {
      reg.update().catch(() => {});
    })
    .catch(() => {});
}

async function boot() {
  applyLangToDocument(getLang());
  const root = document.getElementById("root");
  root.replaceChildren(
    el("div", { class: "auth-shell__main" }, el("p", { class: "muted" }, t("common.loading"))),
  );

  await initAuth();

  onLangChange(() => {
    render();
  });

  onAuthChange(() => {
    // Re-render active view when auth state changes externally
    if (getAuthState().ready) {
      reconcilePush().catch(() => {});
    }
  });

  window.addEventListener("online", async () => {
    try {
      const n = await syncOfflineQueue();
      if (n > 0) toast(t("common.synced"));
    } catch (_) {
      /* retry later */
    }
  });

  if (navigator.onLine) {
    syncOfflineQueue().catch(() => {});
  }

  registerServiceWorker();
  startRouter({ root, resolve });
}

boot();
