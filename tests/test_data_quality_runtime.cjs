const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("public/app.js", "utf8");
const start = source.indexOf("function normalizeDigits(value)");
const end = source.indexOf("function readExcelField", start);
assert.ok(start >= 0 && end > start, "data-quality helper block must exist");

const sandbox = {};
vm.runInNewContext(
  source.slice(start, end) +
    "\nglobalThis.quality = { normalizeDigits, normalizeEmployeeNumberKey, normalizeImportPhone, normalizeImportName, inspectEmployeeImportRows };",
  sandbox
);
const q = sandbox.quality;

assert.equal(q.normalizeDigits("٠٧٨١٢٣٤٥٦٧٨"), "07812345678");
assert.equal(q.normalizeDigits("۰۷۸۱۲۳۴۵۶۷۸"), "07812345678");
assert.equal(q.normalizeImportPhone("078 123 45678"), "+9647812345678");
assert.equal(q.normalizeImportPhone("009647812345678"), "+9647812345678");
assert.equal(q.normalizeImportPhone("+964 (781) 234-5678"), "+9647812345678");
assert.equal(q.normalizeEmployeeNumberKey(" AB ١٢٣ "), "ab123");
assert.equal(q.normalizeImportName("أحمد علي"), q.normalizeImportName("احمد-علي"));

const rows = q.inspectEmployeeImportRows([
  { line: 2, employee_number: "AB ١٢٣", full_name: "أحمد علي", national_id: "١٢٣٤٥٦٧٨٩٠", phone_number: "07812345678", org_unit_path: "قطاع / مركز" },
  { line: 3, employee_number: "ab123", full_name: "احمد-علي", national_id: "1234567890", phone_number: "009647812345678", org_unit_path: "قطاع / مركز" },
]);
assert.equal(rows[0].valid, true);
assert.equal(rows[0].employee_number, "AB123");
assert.equal(rows[0].phone_number, "+9647812345678");
assert.match(rows[1].error, /رقم وظيفي مكرر/);
assert.match(rows[1].error, /رقم وطني مكرر/);
assert.match(rows[1].warning, /اسم مشابه مكرر/);
assert.match(rows[1].warning, /رقم الهاتف مستخدم/);

const invalid = q.inspectEmployeeImportRows([
  { line: 2, employee_number: "1", full_name: "Ali", national_id: "123", phone_number: "123", org_unit_path: "" },
])[0];
assert.equal(invalid.valid, false);
assert.match(invalid.error, /رقم الهاتف العراقي مطلوب/);
assert.match(invalid.warning, /لم يُحدد مسار تنظيمي/);

console.log("Employee data-quality preflight runtime tests passed.");
