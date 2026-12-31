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


assert.match(app, /navIcons=\{/,
  "admin and HR sections must receive consistent semantic navigation icons");
assert.match(app, /function filteredEmployeeRows\(\)\{return window\.employeeCache\|\|\[\];\}/,
  "directory rendering must be limited to the current server-returned page");
assert.match(app, /URLSearchParams\(\{limit:/,
  "directory search and filters must be sent to the server");
assert.match(app, /status:\$\("#employeeStatusFilter"\)\.value/,
  "active status filter must be applied by the API");
assert.match(app, /unit_id:\$\("#employeeUnitFilter"\)\.value/,
  "organizational unit filter must be applied by the API");
assert.match(app, /employeeTotal|employeeActive|employeeInactive/,
  "employee directory must show server-calculated staff summary metrics");
assert.match(app, /Babylon-Employee-Directory-Page-/,
  "employee directory must export filtered work data as CSV");
assert.match(app, /text\[0\]==="\\\\t"\|\|text\[0\]==="\\\\r"/,
  "CSV export must neutralize tab and carriage-return formula prefixes");
assert.match(app, /const csv="\\\\uFEFF"/,
  "CSV export must include a real UTF-8 BOM escape");
assert.match(app, /join\("\\\\r\\\\n"\)/,
  "CSV export must use CRLF line endings");
assert.match(app, /win\.opener=null/,
  "employee print window must sever its opener before writing staff data");
assert.match(app, /printEmployeeDirectory/,
  "employee directory must support printing filtered results");
assert.match(app, /without the national ID|دون الرقم الوطني/,
  "employee export must explicitly exclude national ID and phone data");
assert.match(html, /id="employeeStatusFilter"/,
  "employee status filter must be present in the interface");
assert.match(html, /id="employeeUnitFilter"/,
  "employee organizational filter must be present in the interface");
assert.match(html, /id="exportEmployeeCsv"/,
  "CSV export control must be present in the interface");
assert.match(app, /employeeNextPage/,
  "employee directory must expose forward pagination");
assert.match(app, /employeePrevPage/,
  "employee directory must expose backward pagination");
assert.match(app, /employeePageSize/,
  "employee directory must allow bounded page sizes");
assert.match(html, /السجل يستخدم صفحات من الخادم/,
  "employee directory must explain server-side pagination and page-scoped export");
assert.match(html, /id="printEmployeeDirectory"/,
  "print control must be present in the interface");
assert.match(html, /\.employee-metrics\{grid-template-columns:repeat\(2/,
  "employee summary metrics must adapt to narrow screens");

console.log("PWA resilience and admin navigation contract tests passed.");
