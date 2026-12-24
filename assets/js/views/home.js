import { t, pick } from "../i18n.js";
import { getCheckins, getLessonCatalog, getLessonProgress, getMyPushPreference } from "../api.js";
import { el, ltr, icon, statusBadge } from "../ui.js";

function computeStreak(checkins) {
  if (!checkins?.length) return 0;
  const days = new Set(checkins.map((c) => c.day));
  let streak = 0;
  const d = new Date();
  // Count from today (or yesterday if not checked in today yet)
  if (!days.has(d.toISOString().slice(0, 10))) {
    d.setDate(d.getDate() - 1);
  }
  while (days.has(d.toISOString().slice(0, 10))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export async function renderHome({ auth }) {
  const [ckRes, catRes, progRes, pushPref] = await Promise.all([
    getCheckins().catch(() => ({ data: [] })),
    getLessonCatalog().catch(() => ({ data: [] })),
    getLessonProgress().catch(() => ({ data: [] })),
    getMyPushPreference().catch(() => null),
  ]);

  const checkins = ckRes.data || [];
  const lessons = catRes.data || [];
  const doneSet = new Set((progRes.data || []).filter((p) => p.done).map((p) => p.lesson_id));
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayCheckin = checkins.find((c) => c.day === todayStr);
  const streak = computeStreak(checkins);
  const nextLesson = lessons.find((l) => !doneSet.has(l.id)) || null;
  const nudgeOn = Boolean(pushPref?.nudge_enabled);

  const name = auth.profile?.full_name?.trim();
  const greeting = name ? t("home.greeting", { name }) : t("home.greetingDefault");

  const modules = [
    { href: "/app/journey", title: t("home.mod.journey"), sub: t("home.mod.journeySub") },
    { href: "/app/assessment", title: t("home.mod.assessment"), sub: t("home.mod.assessmentSub") },
    { href: "/app/worksheets", title: t("home.mod.worksheets"), sub: t("home.mod.worksheetsSub") },
    { href: "/app/coaching", title: t("home.mod.coaching"), sub: t("home.mod.coachingSub") },
    { href: "/app/pay", title: t("home.mod.pay"), sub: t("home.mod.paySub") },
  ];

  return el(
    "div",
    { class: "stack stack--lg" },
    el(
      "div",
      { class: "page-head" },
      el("div", null, el("h1", null, greeting), auth.profile?.goal ? el("p", { class: "page-head__sub" }, auth.profile.goal) : null),
      el(
        "div",
        { class: "kpi", style: "min-width:128px" },
        el("span", { class: "kpi__label" }, t("home.streak")),
        el("span", { class: "kpi__value" }, t("common.days", { n: streak })),
      ),
    ),

    // Today's check-in + Next lesson
    el(
      "div",
      { class: "grid-2" },
      el(
        "section",
        { class: "card stack" },
        el(
          "div",
          { class: "row row--between" },
          el("h2", null, t("tools.tab.checkin")),
          todayCheckin ? statusBadge(t("common.done"), "ok") : statusBadge(t("home.checkin.action"), "warn"),
        ),
        el(
          "p",
          { class: "small" },
          todayCheckin
            ? t("home.checkin.done", { mood: todayCheckin.mood, energy: todayCheckin.energy })
            : t("home.checkin.pending"),
        ),
        el(
          "a",
          { href: "/app/tools", class: "btn btn--primary" },
          todayCheckin ? t("home.checkin.edit") : t("home.checkin.action"),
        ),
      ),

      el(
        "section",
        { class: "card stack" },
        el("h2", null, t("home.nextLesson")),
        nextLesson
          ? el(
              "div",
              { class: "stack stack--sm" },
              el(
                "div",
                { class: "meta" },
                el("span", null, t("common.week", { n: nextLesson.week })),
                el("span", { class: "meta__sep" }),
                el("span", null, t("common.minutes", { n: nextLesson.minutes })),
                !nextLesson.is_open ? statusBadge(t("learn.lockedTag"), "warn") : null,
              ),
              el("strong", null, pick(nextLesson, "title")),
              el("p", { class: "small" }, pick(nextLesson, "summary")),
              el(
                "a",
                {
                  href: nextLesson.is_open ? `/app/learn/${nextLesson.id}` : "/app/pay",
                  class: "btn btn--secondary",
                },
                nextLesson.is_open ? t("home.openLesson") : t("tier.upgrade"),
                icon("arrow", true),
              ),
            )
          : el("p", { class: "small" }, t("home.allLessonsDone")),
      ),
    ),

    // Reminder card when nudge is off
    !nudgeOn
      ? el(
          "section",
          { class: "notice notice--warn row row--between" },
          el(
            "div",
            { class: "stack stack--sm" },
            el("strong", null, t("home.nudge.title")),
            el("p", { class: "small" }, t("home.nudge.body")),
          ),
          el("a", { href: "/app/profile", class: "btn btn--secondary btn--sm" }, icon("bell"), t("home.nudge.action")),
        )
      : null,

    // Module grid
    el(
      "section",
      { class: "stack" },
      el("h2", null, t("home.modules")),
      el(
        "div",
        { class: "grid-2" },
        ...modules.map((m) =>
          el(
            "a",
            { href: m.href, class: "card card--compact card--interactive row row--between" },
            el("div", { class: "stack stack--sm" }, el("strong", null, m.title), el("span", { class: "small muted" }, m.sub)),
            icon("arrow", true),
          ),
        ),
      ),
    ),
  );
}
