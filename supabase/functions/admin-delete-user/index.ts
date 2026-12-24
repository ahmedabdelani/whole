// supabase/functions/admin-delete-user/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

Deno.serve(async (req) => {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who.user) return new Response("unauthorized", { status: 401 });

  const { data: me } = await admin.from("profiles").select("role").eq("id", who.user.id).single();
  if (me?.role !== "coach") return new Response("coach only", { status: 403 });

  const { user_id } = await req.json();
  if (!user_id) return new Response("user_id required", { status: 400 });

  const { data: target } = await admin.from("profiles").select("role").eq("id", user_id).single();
  if (target?.role === "coach") return new Response("cannot delete the coach", { status: 400 });

  const { error } = await admin.auth.admin.deleteUser(user_id);
  if (error) return new Response(error.message, { status: 500 });
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json" },
  });
});
