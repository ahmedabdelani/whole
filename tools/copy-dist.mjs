import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// Keep 200.html identical to index.html for Surge SPA fallback
fs.copyFileSync(path.join(ROOT, "index.html"), path.join(ROOT, "200.html"));

for (const f of ["index.html", "200.html", "offline.html", "manifest.webmanifest", "sw.js"]) {
  fs.copyFileSync(path.join(ROOT, f), path.join(DIST, f));
}

fs.cpSync(path.join(ROOT, "assets"), path.join(DIST, "assets"), { recursive: true });
console.log("Static files copied to dist/ cleanly (no build step required).");
