// Device cache, offline write queue, and pure domain logic (tested by tools/tests/units.test.mjs)

const CACHE_PREFIX = "whole.cache.";
const QUEUE_KEY = "whole.queue";

function storage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function setCache(key, value) {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data: value }));
  } catch (_) {
    /* quota full */
  }
}

export function getCache(key) {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw).data;
  } catch {
    return null;
  }
}

export function clearUserCache() {
  const s = storage();
  if (!s) return;
  const toDelete = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && k.startsWith(CACHE_PREFIX)) toDelete.push(k);
  }
  toDelete.forEach((k) => s.removeItem(k));
}

export function getQueue() {
  const s = storage();
  if (!s) return [];
  try {
    const raw = s.getItem(QUEUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveQueue(list) {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(QUEUE_KEY, JSON.stringify(list));
  } catch (_) {
    /* ignore */
  }
}

// Idempotent per natural key: queuing the same key updates its payload instead of duplicating.
export function enqueueWrite(key, op, payload) {
  const list = getQueue().filter((item) => item.key !== key);
  list.push({ key, op, payload, queued_at: new Date().toISOString() });
  saveQueue(list);
}

export async function flushQueue(executor) {
  const list = getQueue();
  if (!list.length) return 0;
  const remaining = [];
  let synced = 0;
  for (const item of list) {
    try {
      await executor(item);
      synced++;
    } catch {
      remaining.push(item);
    }
  }
  saveQueue(remaining);
  return synced;
}

// ── Pure domain logic ───────────────────────────────────────────────────────

export function getPlanDetails(plan, settings) {
  const s = settings || {};
  if (plan === "pro") {
    return { plan: "pro", price: Number(s.price_pro ?? 800), days: Number(s.days_pro ?? 365) };
  }
  return { plan: "plus", price: Number(s.price_plus ?? 100), days: Number(s.days_plus ?? 30) };
}

export function computeSubscriptionState(sub, settings, nowInput = new Date(), blocked = false) {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const graceDays = Number(settings?.grace_days ?? 2);

  if (!sub) {
    return {
      plan: null,
      status: "none",
      phase: "none",
      starts_at: null,
      expires_at: null,
      days_left: 0,
      grace_left: 0,
      cancelled_at: null,
      blocked: Boolean(blocked),
    };
  }

  const exp = new Date(sub.expires_at);
  const graceEnd = new Date(exp.getTime() + graceDays * 86400000);
  let phase = "expired";
  let daysLeft = 0;
  let graceLeft = 0;

  if (sub.status === "cancelled") {
    phase = "cancelled";
  } else if (now.getTime() < exp.getTime()) {
    const diffMs = exp.getTime() - now.getTime();
    phase = diffMs <= 86400000 ? "last_day" : "active";
    daysLeft = Math.ceil(diffMs / 86400000);
  } else if (now.getTime() < graceEnd.getTime()) {
    const diffMs = graceEnd.getTime() - now.getTime();
    phase = "grace";
    graceLeft = Math.ceil(diffMs / 86400000);
  } else {
    phase = "expired";
  }

  return {
    plan: sub.plan,
    status: sub.status,
    phase,
    starts_at: sub.starts_at,
    expires_at: sub.expires_at,
    days_left: Math.max(daysLeft, 0),
    grace_left: Math.max(graceLeft, 0),
    cancelled_at: sub.cancelled_at || null,
    blocked: Boolean(blocked),
  };
}

export function hasPaidAccessFromState(state) {
  if (!state || state.blocked) return false;
  return state.phase === "active" || state.phase === "last_day" || state.phase === "grace";
}

// Free access rule (section 8)
export const isFree = (lesson, settings) =>
  Number(lesson?.sort ?? 999) <= Number(settings?.free_lessons ?? 2);

export const canOpen = (lesson, settings, paid) =>
  Boolean(paid) || isFree(lesson, settings);

export function isWorksheetOpen(worksheet, lessons, settings, paid) {
  if (paid) return true;
  if (!worksheet) return false;
  return (lessons || []).some(
    (l) => l.status === "published" && l.week === worksheet.week && isFree(l, settings),
  );
}

// Client code normalisation & formatting (e.g. "wholevxv" -> "WHOLEVXV" / "WHOLE-VXV")
export function normaliseClientCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function formatClientCode(raw) {
  const clean = normaliseClientCode(raw);
  if (clean.startsWith("WHOLE") && clean.length === 8) {
    return `WHOLE-${clean.slice(5)}`;
  }
  if (clean.length === 3) {
    return `WHOLE-${clean}`;
  }
  return String(raw || "").trim().toUpperCase();
}

// Payment WhatsApp message builder
export function buildPaymentMessage({ name, code, plan, amount, lang = "ar", settings = {} }) {
  const defaultAr =
    "مرحبًا كوتش، أنا {name} (كودي {code}). حوّلت مبلغ {amount} جنيه لاشتراك باقة {plan} في WHOLE.";
  const defaultEn =
    "Hello Coach, I am {name} (code {code}). I transferred {amount} EGP for the {plan} plan on WHOLE.";
  const template =
    lang === "en"
      ? settings.whatsapp_message_en || defaultEn
      : settings.whatsapp_message_ar || defaultAr;
  const planLabel = plan === "pro" ? (lang === "en" ? "Pro" : "برو (Pro)") : lang === "en" ? "Plus" : "بلس (Plus)";
  return template
    .replaceAll("{name}", name || "")
    .replaceAll("{code}", formatClientCode(code))
    .replaceAll("{plan}", planLabel)
    .replaceAll("{amount}", String(amount ?? ""));
}

// Assessment scoring (exact mirror of submit_assessment in 0003_client_data.sql)
export function scoreAssessment(questions, dimensions, bands, answers) {
  const activeQuestions = (questions || []).filter((q) => q.active !== false);
  const scores = {};
  let sum = 0;
  let dims = 0;
  let minScore = 101;
  let minDim = null;

  const sortedDims = [...(dimensions || [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  for (const dim of sortedDims) {
    const dimQs = activeQuestions.filter((q) => q.dimension_id === dim.id);
    if (!dimQs.length) continue;

    let dimSum = 0;
    for (const q of dimQs) {
      const raw = Number(answers?.[q.id]);
      if (!Number.isFinite(raw) || raw < 1 || raw > 5) {
        throw new Error("assessment incomplete");
      }
      const scored = q.reverse ? 6 - raw : raw;
      dimSum += scored;
    }

    const pct = Math.round((100 * dimSum) / (5 * dimQs.length));
    scores[dim.id] = pct;
    sum += pct;
    dims += 1;
    if (pct < minScore) {
      minScore = pct;
      minDim = dim.id;
    }
  }

  if (dims === 0) throw new Error("no assessment questions");
  const total = Math.round(sum / dims);
  const sortedBands = [...(bands || [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const band = sortedBands.find((b) => minScore >= b.min_score && minScore <= b.max_score) || sortedBands[0];

  return {
    scores,
    total,
    advice: { dimension: minDim, band: band?.id || "steady", score: minScore },
  };
}

export function computeWorksheetProgress(worksheet, answers) {
  const fields = worksheet?.fields || [];
  if (!fields.length) return { pct: 0, status: "not_started" };
  let totalSlots = 0;
  let filledSlots = 0;
  const data = answers || {};

  for (const f of fields) {
    if (f.type === "rows") {
      const minRows = Math.max(Number(f.min || 1), 1);
      totalSlots += minRows;
      const rows = Array.isArray(data[f.key]) ? data[f.key] : [];
      const filled = rows.filter((r) =>
        r && Object.values(r).some((v) => v !== "" && v !== null && v !== undefined),
      ).length;
      filledSlots += Math.min(filled, minRows);
    } else {
      totalSlots += 1;
      const v = data[f.key];
      if (v !== "" && v !== null && v !== undefined) filledSlots += 1;
    }
  }

  const pct = totalSlots ? Math.round((filledSlots / totalSlots) * 100) : 0;
  const status = pct === 0 ? "not_started" : pct >= 100 ? "complete" : "in_progress";
  return { pct, status };
}

// RFC 4180 CSV builder
export function toCsv(rows, columns = null) {
  const list = Array.isArray(rows) ? rows : [];
  const cols =
    columns ||
    Array.from(
      list.reduce((set, row) => {
        if (row && typeof row === "object") Object.keys(row).forEach((k) => set.add(k));
        return set;
      }, new Set()),
    );
  const quote = (val) => {
    const str =
      val === null || val === undefined
        ? ""
        : typeof val === "object"
          ? JSON.stringify(val)
          : String(val);
    if (/[",\r\n]/.test(str)) return `"${str.replaceAll('"', '""')}"`;
    return str;
  };
  const header = cols.map(quote).join(",");
  const lines = list.map((row) => cols.map((c) => quote(row?.[c])).join(","));
  return "\uFEFF" + [header, ...lines].join("\r\n");
}
