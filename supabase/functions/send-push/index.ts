// supabase/functions/send-push/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT")!,
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

async function deliver(sub: Sub, payload: unknown): Promise<boolean> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 3600 },
    );
    return true;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await admin.from("push_subscriptions").delete().eq("id", sub.id);
    }
    console.error("push failed", sub.id, status, String(err));
    return false;
  }
}

function localClock(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

Deno.serve(async (req) => {
  const expected = Deno.env.get("PUSH_SECRET")!;
  if ((req.headers.get("authorization") ?? "") !== `Bearer ${expected}`) {
    return new Response("forbidden", { status: 401 });
  }

  const now = new Date();
  const result = { notifications: 0, nudges: 0, failed: 0 };

  // 1) coach notifications that are due
  const { data: queued } = await admin
    .from("notifications")
    .select("*")
    .is("sent_at", null)
    .lte("scheduled_at", now.toISOString());

  for (const n of queued ?? []) {
    const query =
      n.audience === "one"
        ? admin.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", n.user_id)
        : admin.from("push_subscriptions").select("id,endpoint,p256dh,auth");
    const { data: subs } = await query;
    for (const s of subs ?? []) {
      const ok = await deliver(s, {
        id: n.id,
        title: { ar: n.title_ar, en: n.title_en },
        body: { ar: n.body_ar, en: n.body_en },
        url: n.url,
        tag: `whole-${n.id}`,
      });
      if (ok) result.notifications++;
      else result.failed++;
    }
    await admin.from("notifications").update({ sent_at: new Date().toISOString() }).eq("id", n.id);
  }

  // 2) daily nudges whose local time has just arrived
  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("*")
    .eq("nudge_enabled", true);

  for (const s of subs ?? []) {
    const local = localClock(now, s.timezone || "Africa/Cairo");
    const target = minutesOf(String(s.nudge_time));
    const diff = (local.minutes - target + 1440) % 1440;
    if (diff >= 5 || s.last_sent_on === local.date) continue;

    const ok = await deliver(s, {
      title: { ar: "WHOLE · تنبيه يومي", en: "WHOLE · daily nudge" },
      body: { ar: "وقت تسجيلك. دقيقتان فقط.", en: "Time for your check-in. Two minutes, that is all." },
      url: "/app/tools",
      tag: "whole-daily",
    });
    if (ok) {
      result.nudges++;
      await admin.from("push_subscriptions").update({ last_sent_on: local.date }).eq("id", s.id);
    } else {
      result.failed++;
    }
  }

  return new Response(JSON.stringify({ ok: true, ...result }), {
    headers: { "content-type": "application/json" },
  });
});
