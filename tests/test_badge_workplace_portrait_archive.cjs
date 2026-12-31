const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/index.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const migration = fs.readFileSync("migrations/0015_badge_workplace_and_portrait_update.sql", "utf8");

assert.match(migration, /ADD COLUMN workplace_org_unit_id TEXT REFERENCES org_units\(id\)/);
assert.match(migration, /ADD COLUMN purpose TEXT NOT NULL DEFAULT 'badge_request'/);
assert.match(source, /purpose==="portrait_update"/);
assert.match(source, /normalizePhone\(employee\.phone_number\)!==phone/,
  "portrait update must match the employee's registered phone number");
assert.match(source, /v\.purpose!=="badge_request"/,
  "new badge request tokens must not be reusable as portrait-update tokens");
assert.match(source, /path==="\/api\/employee\/portrait-update"/);
assert.match(source, /verified\.purpose!=="portrait_update"/);
assert.match(source, /UPDATE badge_requests SET portrait_key=\?/,
  "portrait update must update the active issued badge, not create a new badge request");
assert.match(source, /DELETE FROM verification_tokens|SET used_at=CURRENT_TIMESTAMP/,
  "portrait update verification must be single-use");
assert.match(source, /workplace_org_unit_id/);
assert.match(source, /active_workplace_required/);
assert.match(source, /COALESCE\(r\.workplace_org_unit_id,e\.org_unit_id\)/,
  "badge print must use the workplace selected for the badge request");
assert.match(source, /d\.id AS design_id FROM badge_requests[\s\S]*LEFT JOIN badge_designs d ON d\.id=r\.design_id AND d\.approved=1/,
  "archiving a design must not break historical badge preview or reprint");
assert.match(source, /\/archive\$\/i/);
assert.match(source, /\/activate\$\/i/);
assert.match(source, /employee_deactivation_reason_required/);
assert.match(source, /files_retained_for_historical_badges/);
assert.match(source, /employee_has_badge_history_archive_instead/);
assert.match(source, /employee_has_unit_history_archive_instead/);
assert.match(source, /system_admin_required_for_permanent_employee_delete/);
assert.match(source, /design_has_historical_badge_references_archive_only/);
assert.match(source, /design_must_be_archived_before_delete/);
assert.match(source, /hr_account_permanently_deleted/);
assert.match(source, /user_has_audit_or_grant_history_archive_only/);
assert.match(source, /user_must_be_disabled_before_delete/);
assert.match(html, /id="deleteManagedAccount"/);
assert.match(app, /deleteManagedAccount/);
assert.match(source, /used_count/);
assert.ok(source.includes('"replaced"].includes(data?.condition)'));

assert.match(html, /id="verificationPurpose"/);
assert.match(html, /id="verificationPhone"/);
assert.match(html, /id="requestWorkplace"/);
assert.match(app, /workplace_org_unit_id/);
assert.match(app, /portrait-update/);
assert.match(app, /أرشفة التصميم/);
assert.match(app, /سبب الإيقاف/);
assert.match(app, /حذف نهائي/);
assert.match(app, /data-delete-design/);

assert.match(source, /@page\{size:53\.98mm 85\.60mm;margin:0\}/,
  "physical card geometry must remain exact CR80");
assert.match(source, /padding:7\.5mm 2mm 1mm/);
assert.match(source, /overflow:hidden/);
assert.match(source, /width:18mm;height:19mm/);

assert.match(source, /function baghdadToday/,
  "all badge expiry decisions must use the Baghdad calendar date");
assert.doesNotMatch(source, /valid_until>=date/,
  "SQLite UTC date must not be used for Iraq badge expiry decisions");
assert.doesNotMatch(source, /toISOString\\(\\)\\.slice\\(0,10\\)/,
  "UTC ISO date must not be used for Iraq badge expiry decisions");

console.log("Badge workplace, portrait update, CR80 layout, and safe archive contract tests passed.");
