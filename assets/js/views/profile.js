import { t, toggleLang } from "../i18n.js";
import { navigate, render } from "../router.js";
import {
  updateOwnProfile,
  getMyPushPreference,
  exportMyData,
} from "../api.js";
import {
  refreshAuthState,
  updatePassword,
  signOut,
  deleteMyAccount,
} from "../auth.js";
import * as push from "../push.js";
import { getInstallPrompt, clearInstallPrompt } from "../main.js";
import { el, ltr, icon, statusBadge, toast, confirmDialog, copyText, downloadFile, getTheme, toggleTheme } from "../ui.js";

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
}

export async function renderProfile({ auth }) {
  const pushPref = await getMyPushPreference().catch(() => null);
  const perm = push.permission();
  const profile = auth.profile || {};

  // Name edit
  const nameIn = el("input", { class: "input", type: "text", value: profile.full_name || "" });
  const nameForm = el(
    "form",
    {
      class: "card stack",
      onSubmit: async (e) => {
        e.preventDefault();
        if (!nameIn.value.trim()) return;
        try {
          await updateOwnProfile({ full_name: nameIn.value.trim() });
          await refreshAuthState();
          toast(t("common.saved"));
          render();
        } catch (err) {
          toast(err?.message || t("common.error"), "danger");
        }
      },
    },
    el("h2", null, t("profile.account")),
    el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.name")), nameIn),
    el(
      "div",
      { class: "row row--between small" },
      el("span", { class: "muted" }, t("auth.email")),
      ltr(auth.user?.email || ""),
    ),
    el(
      "div",
      { class: "row row--between small" },
      el("span", { class: "muted" }, t("profile.code")),
      el(
        "div",
        { class: "row" },
        el("strong", null, ltr(profile.client_code || "—")),
        el("button", { type: "button", class: "btn btn--ghost btn--sm", onClick: () => copyText(profile.client_code || "") }, icon("copy"), t("common.copy")),
      ),
    ),
    el("div", null, el("button", { type: "submit", class: "btn btn--primary btn--sm" }, t("profile.saveName"))),
  );

  // Language & Theme
  const prefsCard = el(
    "section",
    { class: "card stack" },
    el("h2", null, t("profile.prefs")),
    el(
      "div",
      { class: "row" },
      el("button", { type: "button", class: "btn btn--secondary", onClick: () => toggleLang() }, icon("globe"), t("lang.switch")),
      el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary",
          onClick: () => {
            toggleTheme();
            render();
          },
        },
        icon(getTheme() === "dark" ? "sun" : "moon"),
        getTheme() === "dark" ? t("theme.light") : t("theme.dark"),
      ),
    ),
  );

  // Push reminders (distinguishes default vs denied vs granted vs unsupported)
  const timeIn = el("input", { class: "input", type: "time", value: String(pushPref?.nudge_time || "19:00").slice(0, 5) });
  const pushTone = perm === "granted" ? "ok" : perm === "denied" ? "danger" : "neutral";
  const pushCard = el(
    "section",
    { class: "card stack" },
    el("div", { class: "row row--between" }, el("h2", null, t("profile.reminders")), statusBadge(perm === "granted" ? t("common.yes") : perm === "denied" ? t("common.no") : "—", pushTone)),
    el("p", { class: "small muted" }, t("profile.remindersHelp")),
    el("p", { class: "small" }, t(`profile.push.state.${perm}`)),
    el(
      "div",
      { class: "row" },
      perm !== "granted"
        ? el(
            "button",
            {
              type: "button",
              class: "btn btn--primary btn--sm",
              onClick: () => {
                // Synchronous tap handler: calls Notification.requestPermission() BEFORE any await
                push.enable().then((res) => {
                  toast(t(`profile.push.test.${res.outcome === "granted" ? "sent" : res.outcome}`), res.ok ? "default" : "danger");
                  render();
                });
              },
            },
            icon("bell"),
            t("profile.push.enable"),
          )
        : el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary btn--sm",
              onClick: async () => {
                await push.disable();
                toast(t("common.saved"));
                render();
              },
            },
            t("profile.push.disable"),
          ),
      el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary btn--sm",
          onClick: async () => {
            const res = await push.test(t("app.name"), t("profile.remindersHelp"));
            toast(t(`profile.push.test.${res.outcome}`), res.ok ? "default" : "danger");
          },
        },
        t("profile.push.test"),
      ),
    ),
    el(
      "div",
      { class: "row" },
      el("label", { class: "field", style: "flex:1;min-width:160px" }, el("span", { class: "field__label" }, t("profile.push.time")), timeIn),
      el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary btn--sm",
          onClick: async () => {
            try {
              await push.setNudge(timeIn.value, true);
              toast(t("common.saved"));
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        t("profile.push.saveTime"),
      ),
    ),
  );

  // Install PWA card
  const promptEvt = getInstallPrompt();
  const installCard = el(
    "section",
    { class: "card stack stack--sm" },
    el("h2", null, t("profile.install")),
    promptEvt
      ? el(
          "button",
          {
            type: "button",
            class: "btn btn--secondary",
            onClick: async () => {
              await promptEvt.prompt();
              clearInstallPrompt();
              render();
            },
          },
          icon("download"),
          t("profile.installBtn"),
        )
      : el("p", { class: "small muted" }, isIos() ? t("profile.installIos") : t("profile.installDone")),
  );

  // Change password
  const newPwIn = el("input", { class: "input", type: "password", autocomplete: "new-password" });
  const pwCard = el(
    "form",
    {
      class: "card stack",
      onSubmit: async (e) => {
        e.preventDefault();
        if (newPwIn.value.length < 6) {
          toast(t("auth.err.passwordShort"), "danger");
          return;
        }
        try {
          await updatePassword(newPwIn.value);
          newPwIn.value = "";
          toast(t("auth.reset.updated"));
        } catch (err) {
          toast(err?.message || t("common.error"), "danger");
        }
      },
    },
    el("h2", null, t("profile.security")),
    el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.passwordNew")), newPwIn),
    el("div", null, el("button", { type: "submit", class: "btn btn--secondary btn--sm" }, t("profile.changePass"))),
  );

  // Data, Legal & Danger zone
  const dataCard = el(
    "section",
    { class: "card stack" },
    el("h2", null, t("profile.data")),
    el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary btn--sm",
          onClick: async () => {
            try {
              const payload = await exportMyData();
              const today = new Date().toISOString().slice(0, 10);
              downloadFile(`whole-my-data-${today}.json`, JSON.stringify(payload, null, 2));
              toast(t("common.saved"));
            } catch (err) {
              toast(err?.message || t("common.error"), "danger");
            }
          },
        },
        icon("download"),
        t("profile.export"),
      ),
      el(
        "button",
        {
          type: "button",
          class: "btn btn--secondary btn--sm",
          onClick: async () => {
            await signOut();
            navigate("/", { replace: true });
          },
        },
        t("auth.signout"),
      ),
    ),
    !auth.isCoach
      ? el(
          "div",
          null,
          el(
            "button",
            {
              type: "button",
              class: "btn btn--danger-outline btn--sm",
              onClick: async () => {
                const ok = await confirmDialog({
                  title: t("profile.delete"),
                  message: t("profile.deleteConfirm"),
                  confirmLabel: t("profile.delete"),
                  danger: true,
                });
                if (!ok) return;
                try {
                  await deleteMyAccount();
                  navigate("/", { replace: true });
                } catch (err) {
                  toast(err?.message || t("common.error"), "danger");
                }
              },
            },
            t("profile.delete"),
          ),
        )
      : el("p", { class: "xs muted" }, t("profile.coachCannotDelete")),
    el("hr", { class: "divider" }),
    el(
      "div",
      { class: "row" },
      el("a", { href: "/terms", class: "small" }, t("landing.footer.terms")),
      el("a", { href: "/privacy", class: "small" }, t("landing.footer.privacy")),
      el("a", { href: "/help", class: "small" }, t("landing.footer.help")),
    ),
  );

  return el(
    "div",
    { class: "stack stack--lg" },
    el("div", { class: "page-head" }, el("h1", null, t("profile.title"))),
    nameForm,
    prefsCard,
    pushCard,
    installCard,
    pwCard,
    dataCard,
  );
}
