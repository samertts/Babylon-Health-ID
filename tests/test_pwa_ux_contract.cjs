const assert = require("node:assert/strict");
const fs = require("node:fs");

const sw = fs.readFileSync("public/sw.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(sw, /babylon-health-id-shell-v5/, "updated shell must use a new cache version for safe upgrades");
assert.match(sw, /\.catch\(\(\) => cached \|\| Response\.error\(\)\)/,
  "shell cache refresh must gracefully fall back when network refresh fails");
assert.match(sw, /try\s*\{\s*const cache = await caches\.open\(CACHE_NAME\);\s*await cache\.put\(request, response\.clone\(\)\);\s*\}\s*catch\s*\{\}/,
  "a cache storage failure must not discard a successful network response");
assert.match(sw, /if \(url\.pathname\.startsWith\("\/api\/"\)\) return;/,
  "API responses must never enter the service-worker cache");
assert.match(sw, /key !== OCR_CACHE_NAME/,
  "activation must preserve the dedicated OCR cache");
assert.match(app, /dashboard-nav-search/,
  "administrative navigation must provide an in-page section search");
assert.match(app, /dashboard-breadcrumb/,
  "administrative navigation must provide a current-location breadcrumb");
assert.match(app, /searchStatus\.textContent=query\?/,
  "navigation search must announce matching and empty results");
assert.match(html, /\.dashboard-nav-search:focus|\.dashboard-nav-search\{/,
  "navigation search must have a responsive visible style");
assert.match(html, /@media\(max-width:640px\)\{\.dashboard-nav-tools\{grid-template-columns:1fr\}/,
  "navigation tools must stack on small screens");

console.log("PWA resilience and admin navigation contract tests passed.");
