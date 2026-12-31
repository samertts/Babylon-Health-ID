const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("public/app.js", "utf8");
const start = source.indexOf("function normalizeOcrDigits(");
const end = source.indexOf("function prepareOcrImage(", start);
assert.ok(start >= 0 && end > start, "OCR helper functions must exist");
const context = {};
vm.runInNewContext(
  source.slice(start, end) +
    "\nglobalThis.__ocr = { normalizeOcrDigits, extractOcrName, extractOcrNumberCandidates };",
  context
);

const ocr = context.__ocr;
assert.equal(ocr.normalizeOcrDigits("١٢٣٤٥٦٧٨٩٠"), "1234567890");
assert.equal(ocr.normalizeOcrDigits("۱۲۳۴۵۶۷۸۹۰"), "1234567890");
assert.equal(ocr.extractOcrName("وزارة الداخلية\nسامر احمد علي حسن\nتاريخ الميلاد"), "سامر احمد علي حسن");
assert.deepEqual(
  Array.from(ocr.extractOcrNumberCandidates("الرقم الوطني: 123456789012")),
  ["123456789012"]
);
assert.deepEqual(
  Array.from(ocr.extractOcrNumberCandidates("رقم 12345678 ورقم 87654321")),
  ["12345678", "87654321"]
);
assert.ok(source.includes("prepareOcrImage(cropIdCardRegion(canvas))"), "manual OCR must crop the card guide area");
assert.ok(source.includes("prepareOcrImage(cropIdCardRegion(frame))"), "live OCR must crop the card guide area");
assert.ok(source.includes("liveOcrCandidateHits>=2"), "automatic number detection must be stable across two reads");
assert.ok(!source.includes("text.split(/\\\\r?\\\\n/)"), "Arabic OCR line splitting must use actual newline regexes");

process.stdout.write("OCR contract checks passed.\n");
