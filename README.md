# WHOLE — Train Your Body. Coach Your Mind. Improve Every Day.

Bilingual (Arabic RTL default / English LTR) personal coaching PWA for a single coach (`aahmd.bdalghny.135246@gmail.com`) and his clients.

- **Production URL**: `https://wholeself.surge.sh`
- **Supabase Project Ref**: `<PROJECT_REF>` (set in `assets/js/config.js`)
- **Current Service Worker Cache Name**: `whole-v3` (in `sw.js`)

---

## Architecture

- **Zero-build static front end**: plain `index.html`, `200.html` (Surge SPA fallback), `offline.html`, `manifest.webmanifest`, `sw.js`, modular CSS (`assets/css/`), and ES modules (`assets/js/`).
- **Single backend**: Supabase (Postgres + RLS, Auth, Storage, 2 Edge Functions, `pg_cron` + `pg_net`).
- **Two roles only**: Client and the single Coach account.
- **Local preview mode**: When `assets/js/config.js` still contains `<PROJECT_REF>`, the app runs an in-browser localStorage mirror of all 9 migrations so every screen can be inspected immediately. As soon as your real `url`, `anonKey`, and `vapidPublicKey` are entered in `assets/js/config.js`, 100% of calls go directly to Supabase.
  - Sandbox demo accounts (only active while `<PROJECT_REF>` is unconfigured):
    - Coach: `aahmd.bdalghny.135246@gmail.com` / `coach-password-123`
    - Client (pending Plus request, code `WHOLE-VXV`): `omar@example.com` / `client-password-123`
    - Client (in grace period, code `WHOLE-SLM`): `salma@example.com` / `client-password-123`

---

## Commands

```bash
# Run locally on port 3000
npm run dev

# Run pure unit tests (node:test)
npm test

# Run XSS, secret, syntax, i18n parity, 200.html, and SW cache-bump checks
npm run check

# Update .build-stamp.json after bumping CACHE in sw.js
node tools/check.mjs --update-stamp

# Prepare static output in dist/ (runs checks and copies static files)
npm run build

# Deploy to Surge
cp index.html 200.html
surge dist wholeself.surge.sh
```

---

## Supabase Setup

### 1. Run SQL migrations in exact numeric order

Run the files under `supabase/migrations/` in Supabase SQL Editor (or via `supabase db push`) from `0001` through `0009`:

1. `0001_core.sql` — `app_settings`, `profiles`, `audit_log`, permanent `WHOLE-XXX` code generator & immutability trigger, `is_coach()`, `handle_new_user()`, `ensure_profile()`.
2. `0002_content.sql` — `dimensions`, `lessons`, `workouts`, `habits`, `assessment_questions`, `assessment_bands` + complete bilingual seed data.
3. `0003_client_data.sql` — `checkins`, `lesson_progress`, `goals`, `journal_entries`, `habit_entries`, `assessments` (with single-draft constraint & server-side reverse scoring), `workout_logs`, `reviews`, `coaching_requests`.
4. `0004_money.sql` — `subscriptions`, `payments`, `has_paid_access()`, `lessons_read` RLS, `list_lesson_catalog()`, `subscription_state()`, `request_plan()`, idempotent `approve_plan_request()`, `cancel_subscription()`, `extend_subscription()`, `refund_payment()`, `expire_subscriptions()`, `delete_my_account()`.
5. `0005_admin.sql` — `client_notes`, `notifications`, `queue_notification()`, `set_client_blocked()`, `set_client_notes()`, `update_settings()`, `coach_client_detail()`, `coach_roster()`, `coach_report()`, `export_my_data()`, `export_all_data()`.
6. `0006_storage.sql` — private `lesson-videos` and public `lesson-images` storage buckets and coach-write/paid-read policies.
7. `0007_push.sql` — `push_subscriptions`, `save_push_subscription()`, `delete_push_subscription()`, `set_nudge()`, plus `pg_cron` + `pg_net` schedules (replace `<PROJECT_REF>` and `<PUSH_SECRET>` before executing the vault lines).
8. `0008_worksheets.sql` — `worksheets`, `worksheet_answers`, `worksheet_is_open()`, `save_worksheet_answers()`, plus the 6 seeded bilingual worksheets.
9. `0009_sessions.sql` — `session_slots`, `sessions`, `session_notes` (coach-only), `book_session()`, `decide_session()`, `complete_session()`, `cancel_session()`.

### 2. Auth settings in Supabase Dashboard

- **Email provider**: turn **Confirm email OFF** so new signups land signed in immediately.
- **Google OAuth**: configure Google Cloud OAuth Client ID & Secret in Supabase Auth → Providers → Google, and add `https://wholeself.surge.sh/app` and `https://wholeself.surge.sh/reset` to Redirect URLs.
- **Claiming the coach account**: sign up (or sign in with Google) using `aahmd.bdalghny.135246@gmail.com`. `handle_new_user()` automatically assigns `role = 'coach'`. To move the coach role to another email later, update `app_settings.coach_email` and `profiles.role` directly via SQL.

### 3. Deploy Edge Functions & Push Secrets

Generate a VAPID key pair once (never put the private key under `assets/`):

```bash
npx web-push generate-vapid-keys
```

Put the **public** key into `assets/js/config.js` (`vapidPublicKey`). Store the private secrets in Supabase Edge Function secrets:

```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="<PUBLIC_KEY>" \
  VAPID_PRIVATE_KEY="<PRIVATE_KEY>" \
  VAPID_SUBJECT="mailto:aahmd.bdalghny.135246@gmail.com" \
  PUSH_SECRET="<LONG_RANDOM_SECRET>"

supabase functions deploy send-push --no-verify-jwt
supabase functions deploy admin-delete-user
```

Also store the exact same `<PUSH_SECRET>` and `https://<PROJECT_REF>.supabase.co` in Supabase Vault as shown at the bottom of `0007_push.sql`.

---

## Editing Worksheet `fields` JSON

Each row in `public.worksheets` has a `fields` JSONB array. Every entry supports:

- `key` (unique string key inside `answers`)
- `type`: `"text"` | `"textarea"` | `"scale"` | `"date"` | `"rows"`
- `label_ar`, `label_en` (required), `help_ar`, `help_en` (optional)
- `rows` (optional, for `textarea`), `min` / `max` (for `scale` or minimum row count on `rows`)
- `columns` (for `type: "rows"` — an array of child field descriptors with `key`, `type`, `label_ar`, `label_en`, and optional `min`/`max`/`rows`)

The generic renderer in `assets/js/views/worksheet.js` (`renderWorksheetFields`) automatically handles both client editing and coach read-only preview from this JSON without code changes.

---

## Starter Content & Resolved Ambiguities

- **Starter content**: All 8 lessons and 6 bodyweight workouts are complete, original bilingual coaching pieces ready for the coach to edit or replace in `/coach/content`. Replace lesson videos via the lesson editor upload control (`lesson-videos` bucket).
- **Resolved spec ambiguities**:
  1. `0005_admin.sql` (`coach_client_detail`): fixed `where published` to `where status = 'published'` to match the `lessons.status` column defined in `0002_content.sql`.
  2. `0004_money.sql` (`list_lesson_catalog`): added a security-definer catalog RPC returning lesson metadata (id, week, sort, titles, summary, minutes, type, `is_open`) without `body_ar`/`body_en`/`video_path`, so `/app/learn` can show locked lesson cards while `lessons` table RLS strictly blocks reading locked lesson text.
  3. `0008_worksheets.sql` (`save_worksheet_answers`): added optional `p_known_updated_at` parameter to guard against overwriting newer server data when replaying stale offline writes.

---

## Not Done Yet (Requires Your External Accounts & Devices)

- **Supabase project provisioning**: Supply your real Supabase `url`, `anonKey`, and `vapidPublicKey` in `assets/js/config.js`, run migrations `0001`–`0009`, set Vault + Edge Function secrets, and deploy `send-push` & `admin-delete-user`.
- **Google OAuth live test**: Configure Google OAuth credentials in Google Cloud & Supabase Dashboard and verify redirect back to `https://wholeself.surge.sh/app`.
- **Live Push & Cron verification**: Verify `pg_cron` triggering `send-push` on a real Android Chrome device and an iOS 16.4+ Safari Home Screen installation.
- **Surge deployment**: Run `npm run build && surge dist wholeself.surge.sh` with your Surge account.
