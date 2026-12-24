import test from "node:test";
import assert from "node:assert/strict";
import {
  getPlanDetails,
  computeSubscriptionState,
  hasPaidAccessFromState,
  isFree,
  canOpen,
  isWorksheetOpen,
  normaliseClientCode,
  formatClientCode,
  buildPaymentMessage,
  scoreAssessment,
  computeWorksheetProgress,
  toCsv,
} from "../../assets/js/store.js";
import { DICT } from "../../assets/js/i18n.js";

const SETTINGS = {
  price_plus: 100,
  price_pro: 800,
  days_plus: 30,
  days_pro: 365,
  grace_days: 2,
  free_lessons: 2,
  whatsapp_message_ar: "أنا {name} ({code}) حوّلت {amount} لباقة {plan}",
  whatsapp_message_en: "I am {name} ({code}) transferred {amount} for {plan}",
};

test("plan days and prices read from settings", () => {
  assert.deepEqual(getPlanDetails("plus", SETTINGS), { plan: "plus", price: 100, days: 30 });
  assert.deepEqual(getPlanDetails("pro", SETTINGS), { plan: "pro", price: 800, days: 365 });
});

test("subscription phase calculation covers active, last_day, grace, expired, cancelled, none", () => {
  const now = new Date("2026-06-10T12:00:00Z");

  const noneState = computeSubscriptionState(null, SETTINGS, now);
  assert.equal(noneState.phase, "none");
  assert.equal(hasPaidAccessFromState(noneState), false);

  const activeSub = { plan: "plus", status: "active", expires_at: "2026-06-20T12:00:00Z" };
  const activeState = computeSubscriptionState(activeSub, SETTINGS, now);
  assert.equal(activeState.phase, "active");
  assert.equal(activeState.days_left, 10);
  assert.equal(hasPaidAccessFromState(activeState), true);

  const lastDaySub = { plan: "plus", status: "active", expires_at: "2026-06-11T00:00:00Z" };
  const lastDayState = computeSubscriptionState(lastDaySub, SETTINGS, now);
  assert.equal(lastDayState.phase, "last_day");
  assert.equal(hasPaidAccessFromState(lastDayState), true);

  const graceSub = { plan: "plus", status: "active", expires_at: "2026-06-09T12:00:00Z" };
  const graceState = computeSubscriptionState(graceSub, SETTINGS, now);
  assert.equal(graceState.phase, "grace");
  assert.equal(graceState.grace_left, 1);
  assert.equal(hasPaidAccessFromState(graceState), true);

  const expiredSub = { plan: "plus", status: "active", expires_at: "2026-06-05T12:00:00Z" };
  const expiredState = computeSubscriptionState(expiredSub, SETTINGS, now);
  assert.equal(expiredState.phase, "expired");
  assert.equal(hasPaidAccessFromState(expiredState), false);

  const cancelledSub = { plan: "plus", status: "cancelled", expires_at: "2026-06-20T12:00:00Z" };
  const cancelledState = computeSubscriptionState(cancelledSub, SETTINGS, now);
  assert.equal(cancelledState.phase, "cancelled");
  assert.equal(hasPaidAccessFromState(cancelledState), false);

  const blockedActive = computeSubscriptionState(activeSub, SETTINGS, now, true);
  assert.equal(hasPaidAccessFromState(blockedActive), false);
});

test("free lesson boundary and worksheet lock rules", () => {
  const l1 = { id: "l1", week: 1, sort: 1, status: "published" };
  const l2 = { id: "l2", week: 2, sort: 2, status: "published" };
  const l3 = { id: "l3", week: 3, sort: 3, status: "published" };
  const lessons = [l1, l2, l3];

  assert.equal(isFree(l1, SETTINGS), true);
  assert.equal(isFree(l2, SETTINGS), true);
  assert.equal(isFree(l3, SETTINGS), false);

  assert.equal(canOpen(l2, SETTINGS, false), true);
  assert.equal(canOpen(l3, SETTINGS, false), false);
  assert.equal(canOpen(l3, SETTINGS, true), true);

  assert.equal(isWorksheetOpen({ week: 1 }, lessons, SETTINGS, false), true);
  assert.equal(isWorksheetOpen({ week: 2 }, lessons, SETTINGS, false), true);
  assert.equal(isWorksheetOpen({ week: 4 }, lessons, SETTINGS, false), false);
  assert.equal(isWorksheetOpen({ week: 4 }, lessons, SETTINGS, true), true);
});

test("client code normalisation handles lowercase, spaces, and missing dashes", () => {
  assert.equal(normaliseClientCode("wholevxv"), "WHOLEVXV");
  assert.equal(normaliseClientCode("WHOLE-VXV"), "WHOLEVXV");
  assert.equal(normaliseClientCode("  whole - vxv  "), "WHOLEVXV");
  assert.equal(formatClientCode("wholevxv"), "WHOLE-VXV");
  assert.equal(formatClientCode("WHOLE-VXV"), "WHOLE-VXV");
});

test("payment WhatsApp message builder populates placeholders in Arabic and English", () => {
  const ar = buildPaymentMessage({ name: "عمر", code: "WHOLE-VXV", plan: "plus", amount: 100, lang: "ar", settings: SETTINGS });
  assert.equal(ar, "أنا عمر (WHOLE-VXV) حوّلت 100 لباقة بلس (Plus)");

  const en = buildPaymentMessage({ name: "Omar", code: "WHOLE-VXV", plan: "pro", amount: 800, lang: "en", settings: SETTINGS });
  assert.equal(en, "I am Omar (WHOLE-VXV) transferred 800 for Pro");
});

test("assessment reverse scoring calculates 0-100 scores and identifies weakest dimension and band", () => {
  const dims = [
    { id: "body", sort: 1 },
    { id: "sleep", sort: 2 },
  ];
  const questions = [
    { id: "b1", dimension_id: "body", reverse: false, active: true },
    { id: "b2", dimension_id: "body", reverse: true, active: true },
    { id: "s1", dimension_id: "sleep", reverse: false, active: true },
    { id: "s2", dimension_id: "sleep", reverse: true, active: true },
  ];
  const bands = [
    { id: "critical", min_score: 0, max_score: 39, sort: 1 },
    { id: "low", min_score: 40, max_score: 59, sort: 2 },
    { id: "steady", min_score: 60, max_score: 74, sort: 3 },
    { id: "strong", min_score: 75, max_score: 100, sort: 4 },
  ];

  // Matches 0003_client_data.sql: round(100 * sum / (5 * count))
  // Body: b1=5, b2=1 reversed -> 6-1=5 => sum=10 => 100*10/10 = 100
  // Sleep: s1=2, s2=5 reversed -> 6-5=1 => sum=3 => 100*3/10 = 30
  const res = scoreAssessment(questions, dims, bands, { b1: 5, b2: 1, s1: 2, s2: 5 });
  assert.equal(res.scores.body, 100);
  assert.equal(res.scores.sleep, 30);
  assert.equal(res.total, 65);
  assert.equal(res.advice.dimension, "sleep");
  assert.equal(res.advice.band, "critical");
});

test("worksheet completion progress calculates not_started, in_progress, and complete", () => {
  const ws = {
    fields: [
      { key: "goal", type: "text" },
      { key: "rungs", type: "rows", min: 2, columns: [{ key: "s", type: "text" }] },
    ],
  };
  assert.equal(computeWorksheetProgress(ws, {}).status, "not_started");
  assert.equal(computeWorksheetProgress(ws, { goal: "Speak up" }).status, "in_progress");
  assert.equal(
    computeWorksheetProgress(ws, { goal: "Speak up", rungs: [{ s: "One" }, { s: "Two" }] }).status,
    "complete",
  );
});

test("RFC 4180 CSV builder quotes commas, double-quotes, and newlines cleanly with UTF-8 BOM", () => {
  const csv = toCsv([
    { name: 'Omar, "Coach"', note: "line1\nline2", amount: 100 },
  ]);
  assert.equal(csv, '\uFEFFname,note,amount\r\n"Omar, ""Coach""","line1\nline2",100');
});

test("i18n Arabic and English dictionaries have identical keys", () => {
  const ar = Object.keys(DICT.ar).sort();
  const en = Object.keys(DICT.en).sort();
  assert.deepEqual(ar, en);
});
