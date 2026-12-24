import { CONFIG } from "./config.js";
import { savePushSubscription, deletePushSubscription, setNudgePreference } from "./api.js";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function getTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Cairo";
  } catch {
    return "Africa/Cairo";
  }
}

export function supported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

// Distinguishes 'default' (never asked) from 'denied' (blocked) vs 'granted' vs 'unsupported'
export function permission() {
  if (!supported()) return "unsupported";
  return Notification.permission;
}

export async function currentSubscription() {
  if (!supported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

// CRITICAL (section 9.4 & trap #11): call Notification.requestPermission() synchronously inside tap handler BEFORE any await.
export function enable() {
  if (!supported()) {
    return Promise.resolve({ ok: false, outcome: "unsupported" });
  }
  const permPromise = Notification.requestPermission();
  return permPromise.then(async (perm) => {
    if (perm === "denied") return { ok: false, outcome: "denied" };
    if (perm !== "granted") return { ok: false, outcome: "default" };

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const vapid = CONFIG.push.vapidPublicKey;
      if (!vapid || vapid.includes("<VAPID_PUBLIC_KEY>")) {
        // Still allow local browser notifications & preference storage when VAPID key not configured yet
        await savePushSubscription(`local://${crypto.randomUUID()}`, "local", "local", getTimezone());
        return { ok: true, outcome: "granted", localOnly: true };
      }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      });
    }
    const json = sub.toJSON();
    await savePushSubscription(json.endpoint, json.keys?.p256dh || "", json.keys?.auth || "", getTimezone());
    return { ok: true, outcome: "granted" };
  });
}

export async function disable() {
  const sub = await currentSubscription();
  if (sub) {
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    await deletePushSubscription(endpoint);
  }
  await setNudgePreference(null, false, getTimezone());
  return { ok: true };
}

export async function setNudge(time, enabled) {
  await setNudgePreference(time, enabled, getTimezone());
  return { ok: true };
}

// Reports four distinct outcomes: sent | denied | default | unsupported
export async function test(title, body) {
  if (!supported()) return { ok: false, outcome: "unsupported" };
  const perm = Notification.permission;
  if (perm === "denied") return { ok: false, outcome: "denied" };
  if (perm !== "granted") return { ok: false, outcome: "default" };

  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, {
      body,
      icon: "/assets/icons/icon-192.png",
      badge: "/assets/icons/icon-192.png",
      tag: "whole-test",
      data: { url: "/app/profile" },
    });
    return { ok: true, outcome: "sent" };
  } catch {
    new Notification(title, { body, icon: "/assets/icons/icon-192.png" });
    return { ok: true, outcome: "sent" };
  }
}

export async function reconcile() {
  if (!supported() || Notification.permission !== "granted") return;
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    const json = sub.toJSON();
    await savePushSubscription(json.endpoint, json.keys?.p256dh || "", json.keys?.auth || "", getTimezone());
  } catch (_) {
    /* ignore offline reconcile error */
  }
}
