import { t } from "../i18n.js";
import { navigate } from "../router.js";
import {
  signUp,
  signIn,
  signInWithGoogle,
  requestPasswordReset,
  consumeRecoveryLink,
  updatePassword,
  signOut,
} from "../auth.js";
import { el, toast } from "../ui.js";
import { renderPublicHeader, renderPublicFooter } from "./shell.js";

function mapAuthError(err) {
  const msg = String(err?.message || "").toLowerCase();
  if (msg.includes("invalid login") || msg.includes("invalid credentials") || msg.includes("wrong")) {
    return t("auth.err.wrongPassword");
  }
  if (msg.includes("unknown email") || msg.includes("user not found")) {
    return t("auth.err.unknownEmail");
  }
  if (msg.includes("already registered") || msg.includes("already exists")) {
    return t("auth.err.exists");
  }
  if (msg.includes("not allowed") || msg.includes("blocked")) {
    return t("auth.err.notAllowed");
  }
  if (msg.includes("fetch") || msg.includes("network") || msg.includes("offline")) {
    return t("auth.err.network");
  }
  return err?.message || t("common.error");
}

function passwordScore(pw) {
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[0-9]/.test(pw) && /[a-zA-Z\u0600-\u06FF]/.test(pw)) score++;
  if (/[^a-zA-Z0-9\u0600-\u06FF]/.test(pw)) score++;
  return Math.max(1, Math.min(4, score));
}

export async function renderAuth({ auth, mode }) {
  // Signed-in users visiting /signin or /signup get a "you are signed in" card
  if (auth.user && (mode === "signin" || mode === "signup")) {
    const dest = auth.isCoach ? "/coach" : "/app";
    return el(
      "div",
      { class: "auth-shell" },
      renderPublicHeader(auth),
      el(
        "main",
        { class: "auth-shell__main" },
        el(
          "div",
          { class: "card auth-card stack" },
          el("h1", null, t("auth.alreadyInTitle")),
          el("p", null, t("auth.alreadyInBody", { email: auth.user.email || "" })),
          el("a", { href: dest, class: "btn btn--primary btn--block" }, t("landing.cta.openApp")),
          el(
            "button",
            {
              type: "button",
              class: "btn btn--secondary btn--block",
              onClick: async () => {
                await signOut();
                navigate(`/${mode}`, { replace: true });
              },
            },
            t("auth.signout"),
          ),
        ),
      ),
      renderPublicFooter(),
    );
  }

  // Password recovery route
  if (mode === "reset") {
    const rec = await consumeRecoveryLink();
    const errBox = el("div", { class: "field__error", role: "alert" });

    if (rec.expired) {
      return el(
        "div",
        { class: "auth-shell" },
        renderPublicHeader(auth),
        el(
          "main",
          { class: "auth-shell__main" },
          el(
            "div",
            { class: "card auth-card stack" },
            el("h1", null, t("auth.reset.title")),
            el("div", { class: "notice notice--danger" }, el("p", null, t("auth.reset.expired"))),
            el("a", { href: "/reset", class: "btn btn--primary btn--block" }, t("auth.reset.backToForm")),
          ),
        ),
        renderPublicFooter(),
      );
    }

    if (rec.valid) {
      const pwInput = el("input", { class: "input", type: "password", autocomplete: "new-password", required: true });
      const form = el(
        "form",
        {
          class: "stack",
          noValidate: true,
          onSubmit: async (e) => {
            e.preventDefault();
            errBox.textContent = "";
            if (pwInput.value.length < 6) {
              errBox.textContent = t("auth.err.passwordShort");
              return;
            }
            try {
              await updatePassword(pwInput.value);
              toast(t("auth.reset.updated"));
              navigate("/signin", { replace: true });
            } catch (err) {
              errBox.textContent = mapAuthError(err);
            }
          },
        },
        el("h1", null, t("auth.reset.newTitle")),
        el("p", { class: "small" }, t("auth.reset.newSub")),
        el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.passwordNew")), pwInput),
        errBox,
        el("button", { type: "submit", class: "btn btn--primary btn--block" }, t("auth.submitNewPass")),
      );

      return el(
        "div",
        { class: "auth-shell" },
        renderPublicHeader(auth),
        el("main", { class: "auth-shell__main" }, el("div", { class: "card auth-card" }, form)),
        renderPublicFooter(),
      );
    }

    // Request reset link form
    const emailInput = el("input", { class: "input", type: "email", autocomplete: "email", required: true });
    const statusBox = el("div", { class: "stack stack--sm" });
    const form = el(
      "form",
      {
        class: "stack",
        noValidate: true,
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.textContent = "";
          statusBox.replaceChildren();
          if (!emailInput.value.includes("@")) {
            errBox.textContent = t("auth.err.emailRequired");
            return;
          }
          try {
            await requestPasswordReset(emailInput.value);
            statusBox.appendChild(el("div", { class: "notice notice--ok" }, el("p", { class: "small" }, t("auth.reset.sent"))));
          } catch (err) {
            errBox.textContent = mapAuthError(err);
          }
        },
      },
      el("h1", null, t("auth.reset.title")),
      el("p", { class: "small" }, t("auth.reset.sub")),
      el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.email")), emailInput),
      errBox,
      statusBox,
      el("button", { type: "submit", class: "btn btn--primary btn--block" }, t("auth.submitReset")),
      el("a", { href: "/signin", class: "small" }, t("auth.toSignin")),
    );

    return el(
      "div",
      { class: "auth-shell" },
      renderPublicHeader(auth),
      el("main", { class: "auth-shell__main" }, el("div", { class: "card auth-card" }, form)),
      renderPublicFooter(),
    );
  }

  // Sign in / Sign up
  const isSignup = mode === "signup";
  const nameInput = el("input", { class: "input", type: "text", autocomplete: "name", required: isSignup });
  const emailInput = el("input", { class: "input", type: "email", autocomplete: "email", required: true });
  const pwInput = el("input", {
    class: "input",
    type: "password",
    autocomplete: isSignup ? "new-password" : "current-password",
    required: true,
  });
  const errBox = el("div", { class: "field__error", role: "alert" });
  const submitBtn = el(
    "button",
    { type: "submit", class: "btn btn--primary btn--block" },
    isSignup ? t("auth.submitSignup") : t("auth.submitSignin"),
  );

  // Password strength meter (signup)
  const meterFill = el("div", { class: "pw-meter__fill", style: "width:0%" });
  const meterText = el("span", { class: "xs muted" });
  if (isSignup) {
    pwInput.addEventListener("input", () => {
      if (!pwInput.value) {
        meterFill.style.width = "0%";
        meterText.textContent = "";
        return;
      }
      const lvl = passwordScore(pwInput.value);
      meterFill.dataset.level = String(lvl);
      meterFill.style.width = `${lvl * 25}%`;
      meterText.textContent = t(`auth.pwStrength.${lvl}`);
    });
  }

  const form = el(
    "form",
    {
      class: "stack",
      noValidate: true,
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.textContent = "";
        const email = emailInput.value.trim();
        const password = pwInput.value;
        if (isSignup && !nameInput.value.trim()) {
          errBox.textContent = t("auth.err.nameRequired");
          nameInput.focus();
          return;
        }
        if (!email || !email.includes("@")) {
          errBox.textContent = t("auth.err.emailRequired");
          emailInput.focus();
          return;
        }
        if (password.length < 6) {
          errBox.textContent = t("auth.err.passwordShort");
          pwInput.focus();
          return;
        }
        submitBtn.disabled = true;
        try {
          if (isSignup) {
            const st = await signUp({ email, password, fullName: nameInput.value.trim() });
            navigate(st.isCoach ? "/coach" : "/onboarding", { replace: true });
          } else {
            const st = await signIn({ email, password });
            navigate(st.isCoach ? "/coach" : "/app", { replace: true });
          }
        } catch (err) {
          errBox.textContent = mapAuthError(err);
        } finally {
          submitBtn.disabled = false;
        }
      },
    },
    el("h1", null, isSignup ? t("auth.signup.title") : t("auth.signin.title")),
    el("p", { class: "small" }, isSignup ? t("auth.signup.sub") : t("auth.signin.sub")),
    isSignup
      ? el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.name")), nameInput)
      : null,
    el("label", { class: "field" }, el("span", { class: "field__label" }, t("auth.email")), emailInput),
    el(
      "label",
      { class: "field" },
      el("span", { class: "field__label" }, t("auth.password")),
      pwInput,
      isSignup ? el("div", { class: "pw-meter" }, meterFill) : null,
      isSignup ? meterText : null,
    ),
    errBox,
    submitBtn,
    el(
      "button",
      {
        type: "button",
        class: "btn btn--secondary btn--block",
        onClick: async () => {
          errBox.textContent = "";
          try {
            const st = await signInWithGoogle();
            if (st?.user) navigate(st.isCoach ? "/coach" : "/app", { replace: true });
          } catch (err) {
            errBox.textContent = mapAuthError(err);
          }
        },
      },
      t("auth.google"),
    ),
    el(
      "div",
      { class: "row row--between" },
      el("a", { href: isSignup ? "/signin" : "/signup", class: "small" }, isSignup ? t("auth.toSignin") : t("auth.toSignup")),
      !isSignup ? el("a", { href: "/reset", class: "small muted" }, t("auth.forgot")) : null,
    ),
  );

  return el(
    "div",
    { class: "auth-shell" },
    renderPublicHeader(auth),
    el("main", { class: "auth-shell__main" }, el("div", { class: "card auth-card" }, form)),
    renderPublicFooter(),
  );
}
