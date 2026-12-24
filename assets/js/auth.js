import { isSupabaseConfigured } from "./config.js";
import { clearUserCache } from "./store.js";
import {
  getSupabase,
  getProfile,
  ensureProfile,
  getSettings,
  getSubscriptionState,
  loadSandboxDb,
  getSandboxUserId,
  setSandboxUserId,
  _sandboxCreateUser,
  _sandboxSignIn,
  _sandboxUpdatePassword,
  _sandboxDeleteMyAccount,
} from "./api.js";

let state = {
  ready: false,
  user: null,
  profile: null,
  settings: null,
  subscription: null,
  isCoach: false,
  recoveryMode: false,
};

const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn(state));
}

export function getAuthState() {
  return state;
}

export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function hydrateSession(user) {
  let settings = null;
  try {
    const sRes = await getSettings();
    settings = sRes.data;
  } catch {
    settings = state.settings;
  }

  if (!user) {
    state = {
      ready: true,
      user: null,
      profile: null,
      settings,
      subscription: null,
      isCoach: false,
      recoveryMode: false,
    };
    emit();
    return state;
  }

  let profile = null;
  try {
    const pRes = await getProfile(user.id);
    profile = pRes.data;
    if (!profile) {
      await ensureProfile();
      const retry = await getProfile(user.id);
      profile = retry.data;
    }
  } catch (_) {
    /* offline with cached profile handled inside getProfile */
  }

  let subscription = null;
  try {
    const subRes = await getSubscriptionState(user.id);
    subscription = subRes.data;
  } catch (_) {
    subscription = { phase: "none", status: "none", days_left: 0, grace_left: 0, blocked: Boolean(profile?.blocked) };
  }

  const isCoach = Boolean(
    profile &&
      settings &&
      profile.role === "coach" &&
      String(profile.email || "").toLowerCase() === String(settings.coach_email || "").toLowerCase(),
  );

  state = {
    ready: true,
    user,
    profile,
    settings,
    subscription,
    isCoach,
    recoveryMode: state.recoveryMode,
  };
  emit();
  return state;
}

export async function refreshAuthState() {
  return hydrateSession(state.user);
}

function stripHashTokens() {
  if (window.location.hash && window.location.hash.includes("access_token")) {
    const clean = window.location.pathname + window.location.search;
    window.history.replaceState({}, "", clean);
  }
}

export async function initAuth() {
  const sb = await getSupabase();
  if (!sb) {
    const uid = getSandboxUserId();
    if (uid) {
      const db = loadSandboxDb();
      const u = db.users.find((x) => x.id === uid);
      await hydrateSession(u ? { id: u.id, email: u.email } : null);
    } else {
      await hydrateSession(null);
    }
    return state;
  }

  // Handle OAuth / recovery hash fragments on first load (trap #9)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  const hashType = hash.get("type");
  if (accessToken && refreshToken) {
    try {
      await sb.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (hashType === "recovery") state.recoveryMode = true;
    } catch (_) {
      /* handled in reset view */
    }
    stripHashTokens();
  }

  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      state.recoveryMode = true;
    }
    if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
      stripHashTokens();
      await hydrateSession(session?.user || null);
    } else if (event === "SIGNED_OUT") {
      clearUserCache();
      await hydrateSession(null);
    }
  });

  const { data } = await sb.auth.getSession();
  await hydrateSession(data?.session?.user || null);
  return state;
}

export async function signUp({ email, password, fullName }) {
  const sb = await getSupabase();
  if (!sb) {
    const { user } = _sandboxCreateUser(email, password, fullName);
    await hydrateSession(user);
    return state;
  }
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { full_name: fullName.trim() } },
  });
  if (error) throw error;
  await hydrateSession(data.user);
  return state;
}

export async function signIn({ email, password }) {
  const sb = await getSupabase();
  if (!sb) {
    const { user } = _sandboxSignIn(email, password);
    await hydrateSession(user);
    return state;
  }
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  await hydrateSession(data.user);
  return state;
}

export async function signInWithGoogle() {
  const sb = await getSupabase();
  if (!sb) {
    // Sandbox: simulate Google return with a real client profile
    const db = loadSandboxDb();
    const existing = db.users.find((u) => u.email === "google.client@example.com");
    if (existing) {
      setSandboxUserId(existing.id);
      await hydrateSession({ id: existing.id, email: existing.email });
    } else {
      const { user } = _sandboxCreateUser("google.client@example.com", "google-oauth", "مستخدم Google");
      await hydrateSession(user);
    }
    return state;
  }
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + "/app" },
  });
  if (error) throw error;
}

export async function requestPasswordReset(email) {
  const sb = await getSupabase();
  if (!sb) {
    const db = loadSandboxDb();
    if (!db.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      throw new Error("unknown email");
    }
    return { ok: true };
  }
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin + "/reset",
  });
  if (error) throw error;
  return { ok: true };
}

export async function consumeRecoveryLink() {
  const params = new URLSearchParams(window.location.search);
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");

  if (!isSupabaseConfigured()) {
    if (tokenHash || accessToken || state.recoveryMode) {
      state.recoveryMode = true;
      return { valid: true };
    }
    return { valid: false, none: true };
  }

  const sb = await getSupabase();
  if (tokenHash && type === "recovery") {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    window.history.replaceState({}, "", window.location.pathname);
    if (error) return { valid: false, expired: true };
    state.recoveryMode = true;
    return { valid: true };
  }
  if (accessToken && refreshToken) {
    const { error } = await sb.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    stripHashTokens();
    if (error) return { valid: false, expired: true };
    state.recoveryMode = true;
    return { valid: true };
  }
  if (state.recoveryMode) return { valid: true };
  return { valid: false, none: true };
}

export async function updatePassword(newPassword) {
  const sb = await getSupabase();
  if (!sb) {
    _sandboxUpdatePassword(newPassword);
    state.recoveryMode = false;
    return { ok: true };
  }
  const { error } = await sb.auth.updateUser({ password: newPassword });
  if (error) throw error;
  state.recoveryMode = false;
  return { ok: true };
}

export async function reauthenticateAndChangePassword(currentPassword, newPassword) {
  const email = state.user?.email;
  if (!email) throw new Error("not signed in");
  await signIn({ email, password: currentPassword });
  return updatePassword(newPassword);
}

export async function signOut() {
  clearUserCache();
  const sb = await getSupabase();
  if (!sb) {
    setSandboxUserId(null);
    await hydrateSession(null);
    return;
  }
  await sb.auth.signOut();
  await hydrateSession(null);
}

export async function signOutEverywhere() {
  clearUserCache();
  const sb = await getSupabase();
  if (!sb) {
    setSandboxUserId(null);
    await hydrateSession(null);
    return;
  }
  await sb.auth.signOut({ scope: "global" });
  await hydrateSession(null);
}

export async function deleteMyAccount() {
  if (state.isCoach) throw new Error("the coach account cannot be deleted");
  const sb = await getSupabase();
  if (!sb) {
    _sandboxDeleteMyAccount();
    clearUserCache();
    await hydrateSession(null);
    return;
  }
  const { error } = await sb.rpc("delete_my_account");
  if (error) throw error;
  await sb.auth.signOut();
  clearUserCache();
  await hydrateSession(null);
}
