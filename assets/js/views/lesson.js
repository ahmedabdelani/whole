import { CONFIG } from "../config.js";
import { t, pick } from "../i18n.js";
import { navigate, render } from "../router.js";
import { getLesson, getLessonCatalog, getLessonProgress, setLessonDone, getSignedMediaUrl } from "../api.js";
import { el, statusBadge, icon, toast, offlineCard } from "../ui.js";

export async function renderLesson({ params }) {
  let lesson = null;
  let catalog = [];
  let doneSet = new Set();

  try {
    const [lRes, catRes, progRes] = await Promise.all([
      getLesson(params.id),
      getLessonCatalog().catch(() => ({ data: [] })),
      getLessonProgress().catch(() => ({ data: [] })),
    ]);
    lesson = lRes.data;
    catalog = catRes.data || [];
    doneSet = new Set((progRes.data || []).filter((p) => p.done).map((p) => p.lesson_id));
  } catch {
    return offlineCard(() => render());
  }

  if (!lesson) {
    navigate("/app/pay", { replace: true });
    return el("div");
  }

  const isDone = doneSet.has(lesson.id);
  const idx = catalog.findIndex((c) => c.id === lesson.id);
  const nextItem = idx >= 0 ? catalog[idx + 1] : null;
  const paragraphs = String(pick(lesson, "body") || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const mediaBox = el("div", { class: "stack" });

  // Optional cover image
  if (lesson.image_path) {
    getSignedMediaUrl(CONFIG.storage.bucketImages, lesson.image_path)
      .then((url) => {
        if (url) {
          mediaBox.prepend(
            el("img", { src: url, alt: pick(lesson, "title"), class: "lesson-cover", referrerPolicy: "no-referrer" }),
          );
        }
      })
      .catch(() => {});
  }

  // Optional video with signed URL & rights check
  if (lesson.type === "video") {
    if (lesson.rights === "permission_pending") {
      mediaBox.appendChild(
        el("div", { class: "notice notice--warn" }, el("p", { class: "small" }, t("lesson.rightsWarn"))),
      );
    } else if (lesson.video_path) {
      const vidSlot = el("div", { class: "card card--subtle small muted" }, t("lesson.videoLoading"));
      mediaBox.appendChild(vidSlot);
      getSignedMediaUrl(CONFIG.storage.bucketVideos, lesson.video_path)
        .then((url) => {
          if (url) {
            vidSlot.replaceWith(el("video", { class: "lesson-video", controls: true, preload: "metadata", src: url }));
          } else {
            vidSlot.textContent = t("lesson.videoUnavailable");
          }
        })
        .catch(() => {
          vidSlot.textContent = t("lesson.videoUnavailable");
        });
    }
  }

  const doneBtn = el(
    "button",
    {
      type: "button",
      class: isDone ? "btn btn--secondary" : "btn btn--primary",
      onClick: async () => {
        doneBtn.disabled = true;
        try {
          const res = await setLessonDone(lesson.id, !isDone);
          toast(res.queued ? t("common.queued") : t("common.saved"));
          render();
        } catch (err) {
          toast(err?.message || t("common.error"), "danger");
          doneBtn.disabled = false;
        }
      },
    },
    icon("check"),
    isDone ? t("lesson.markedDone") : t("lesson.markDone"),
  );

  return el(
    "article",
    { class: "stack stack--lg" },
    el("a", { href: "/app/learn", class: "small" }, t("lesson.backToLearn")),
    el(
      "div",
      { class: "stack stack--sm" },
      el(
        "div",
        { class: "meta" },
        el("span", null, t("common.week", { n: lesson.week })),
        el("span", { class: "meta__sep" }),
        el("span", null, t(`learn.type.${lesson.type}`)),
        el("span", { class: "meta__sep" }),
        el("span", null, t("common.minutes", { n: lesson.minutes })),
        isDone ? statusBadge(t("lesson.markedDone"), "ok") : null,
      ),
      el("h1", null, pick(lesson, "title")),
      el("p", null, pick(lesson, "summary")),
    ),
    mediaBox.childNodes.length ? mediaBox : null,
    el("div", { class: "card prose" }, ...paragraphs.map((p) => el("p", null, p))),
    el(
      "div",
      { class: "row row--between" },
      doneBtn,
      nextItem
        ? el(
            "a",
            { href: nextItem.is_open ? `/app/learn/${nextItem.id}` : "/app/pay", class: "btn btn--secondary" },
            t("lesson.next"),
            icon("arrow", true),
          )
        : null,
    ),
  );
}
