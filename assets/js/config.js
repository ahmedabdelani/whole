export const CONFIG = {
  brand: {
    name: "WHOLE",
    line: {
      en: "Train Your Body. Coach Your Mind. Improve Every Day.",
      ar: "درّب جسمك. درّب عقلك. تطوّر كل يوم.",
    },
  },
  supabase: {
    url: "https://<PROJECT_REF>.supabase.co",
    anonKey: "<ANON_KEY>",
  },
  push: {
    vapidPublicKey: "<VAPID_PUBLIC_KEY>",
  },
  storage: {
    provider: "supabase",
    bucketVideos: "lesson-videos",
    bucketImages: "lesson-images",
    signedUrlSeconds: 3600,
  },
};

export function isSupabaseConfigured() {
  return (
    Boolean(CONFIG.supabase.url) &&
    !CONFIG.supabase.url.includes("<PROJECT_REF>") &&
    Boolean(CONFIG.supabase.anonKey) &&
    !CONFIG.supabase.anonKey.includes("<ANON_KEY>")
  );
}
