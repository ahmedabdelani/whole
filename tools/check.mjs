import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const STAMP_PATH = path.join(ROOT, ".build-stamp.json");
const UPDATE_STAMP = process.argv.includes("--update-stamp");

const errors = [];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p).replaceAll("\\", "/");
}

// ── 1. Scan JS files for unsafe HTML template interpolation & syntax errors ─
const jsFiles = walk(path.join(ROOT, "assets", "js")).filter((f) => f.endsWith(".js"));
for (const file of jsFiles) {
  const src = fs.readFileSync(file, "utf8");

  // Disallow raw innerHTML / outerHTML / insertAdjacentHTML assignments
  if (/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\s*\(/.test(src)) {
    errors.push(`[XSS] Raw HTML injection API found in ${rel(file)}`);
  }

  // Flag template literals that look like HTML markup with unescaped ${...}
  const tplMatches = src.matchAll(/`([\s\S]*?)`/g);
  for (const m of tplMatches) {
    const body = m[1];
    if (/<[a-zA-Z][^>]*>/.test(body) && /\$\{/.test(body)) {
      const exprs = [...body.matchAll(/\$\{([^}]+)\}/g)].map((x) => x[1].trim());
      const unsafe = exprs.filter((e) => !/^esc\(|^ltr\(/.test(e));
      if (unsafe.length) {
        errors.push(`[XSS] Unescaped HTML template interpolation in ${rel(file)}: ${unsafe.join(", ")}`);
      }
    }
  }

  // Syntax check via node --check
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    errors.push(`[SYNTAX] ${rel(file)}: ${err.stderr?.toString() || err.message}`);
  }
}

// Also syntax check sw.js
try {
  execFileSync(process.execPath, ["--check", path.join(ROOT, "sw.js")], { stdio: "pipe" });
} catch (err) {
  errors.push(`[SYNTAX] sw.js: ${err.stderr?.toString() || err.message}`);
}

// ── 2. No secrets anywhere under assets/ ────────────────────────────────────
const assetFiles = walk(path.join(ROOT, "assets"));
const secretPatterns = [
  { name: "service_role", re: /service_role/i },
  { name: "VAPID_PRIVATE_KEY", re: /VAPID_PRIVATE_KEY/ },
  { name: "PUSH_SECRET", re: /PUSH_SECRET/ },
  { name: "private key block", re: /BEGIN [A-Z ]*PRIVATE KEY/ },
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{12,}/ },
];

for (const file of assetFiles) {
  if (!/\.(js|css|json|html|svg|txt|webmanifest)$/i.test(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  for (const pat of secretPatterns) {
    if (pat.re.test(text)) {
      errors.push(`[SECRET] Forbidden pattern "${pat.name}" found in ${rel(file)}`);
    }
  }
}

// ── 3. Service Worker CACHE bump verification ───────────────────────────────
const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const cacheMatch = swSrc.match(/const\s+CACHE\s*=\s*["']([^"']+)["']/);
if (!cacheMatch) {
  errors.push("[SW] Could not find `const CACHE = \"...\"` in sw.js");
}
const currentCache = cacheMatch?.[1] || "";

const hash = crypto.createHash("sha256");
const trackedFiles = [
  path.join(ROOT, "index.html"),
  path.join(ROOT, "offline.html"),
  path.join(ROOT, "manifest.webmanifest"),
  ...assetFiles,
]
  .filter((f) => fs.existsSync(f))
  .sort();

for (const f of trackedFiles) {
  hash.update(rel(f));
  hash.update(fs.readFileSync(f));
}
const currentHash = hash.digest("hex");

if (UPDATE_STAMP) {
  fs.writeFileSync(STAMP_PATH, JSON.stringify({ cache: currentCache, hash: currentHash }, null, 2) + "\n");
} else if (fs.existsSync(STAMP_PATH)) {
  const stamp = JSON.parse(fs.readFileSync(STAMP_PATH, "utf8"));
  if (stamp.hash !== currentHash && stamp.cache === currentCache) {
    errors.push(
      `[SW] Source files changed since last build stamp, but CACHE in sw.js is still "${currentCache}". Bump CACHE in sw.js before deploying.`,
    );
  }
} else {
  fs.writeFileSync(STAMP_PATH, JSON.stringify({ cache: currentCache, hash: currentHash }, null, 2) + "\n");
}

// ── 4. Verify index.html and 200.html stay identical ────────────────────────
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const spa200 = fs.existsSync(path.join(ROOT, "200.html")) ? fs.readFileSync(path.join(ROOT, "200.html"), "utf8") : "";
if (indexHtml !== spa200) {
  errors.push("[SPA] 200.html does not match index.html. Copy index.html to 200.html.");
}

// ── 5. Verify i18n Arabic & English key parity ──────────────────────────────
const { DICT } = await import(path.join(ROOT, "assets", "js", "i18n.js"));
const arKeys = new Set(Object.keys(DICT.ar));
const enKeys = new Set(Object.keys(DICT.en));
for (const k of arKeys) {
  if (!enKeys.has(k)) errors.push(`[I18N] Missing English key: ${k}`);
}
for (const k of enKeys) {
  if (!arKeys.has(k)) errors.push(`[I18N] Missing Arabic key: ${k}`);
}

if (errors.length) {
  console.error("WHOLE check failed:\n" + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}

console.log(`WHOLE check passed (${jsFiles.length} JS modules, CACHE=${currentCache}, ${arKeys.size} i18n keys).`);
