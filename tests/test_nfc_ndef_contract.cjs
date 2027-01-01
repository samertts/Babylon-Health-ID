const fs = require("node:fs");
const assert = require("node:assert/strict");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.ok(html.includes('id="startNfcRead"'));
assert.ok(html.includes('id="nfcStatus"'));
assert.ok(app.includes('new NDEFReader()'));
assert.ok(app.includes('nfcReader.scan({signal:nfcAbortController.signal})'));
assert.ok(app.includes('record.recordType==="text"'));
assert.ok(app.includes('لا ينفذ أوامر الشريحة الوطنية'));
assert.ok(app.includes('لم يتم إثبات هوية حامل البطاقة'));
assert.ok(!app.includes('NfcAdapter.transceive'));
process.stdout.write("NFC NDEF-only capability and non-verification guard checks passed.\n");
