const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("public/app.js", "utf8");
const serviceWorker = fs.readFileSync("public/sw.js", "utf8");
const workerSource = fs.readFileSync("src/index.js", "utf8");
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
assert.equal(ocr.extractOcrName("الاسم الكامل\nسامر احمد علي حسن\nتاريخ الميلاد"), "سامر احمد علي حسن");
assert.equal(ocr.extractOcrName("محافظة بابل\nحي السلام\nتاريخ الميلاد"), "");
assert.equal(ocr.extractOcrName("اسم الأم: زهراء احمد"), "");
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
assert.ok(serviceWorker.includes("OCR_CACHE_NAME"), "OCR assets must have a dedicated cache");
assert.ok(serviceWorker.includes("tessdata.projectnaptha.com"), "Arabic/English language data host must be allowlisted");
assert.ok(serviceWorker.includes("key !== OCR_CACHE_NAME"), "activation must preserve the OCR cache");
const swStart = serviceWorker.indexOf("const OCR_CACHE_NAME");
const swEnd = serviceWorker.indexOf("const SHELL", swStart);
assert.ok(swStart >= 0 && swEnd > swStart, "OCR cache allowlist must exist");
const swContext = {};
vm.runInNewContext(
  serviceWorker.slice(swStart, swEnd) + ";globalThis.__isOcrAsset = isOcrAsset;",
  swContext
);
assert.equal(swContext.__isOcrAsset(new URL("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js")), true);
assert.equal(swContext.__isOcrAsset(new URL("https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js")), true);
assert.equal(swContext.__isOcrAsset(new URL("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js")), false);
assert.equal(swContext.__isOcrAsset(new URL("https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core.wasm.js")), true);
assert.equal(swContext.__isOcrAsset(new URL("https://tessdata.projectnaptha.com/4.0.0/ara.traineddata.gz")), true);
assert.equal(swContext.__isOcrAsset(new URL("https://example.com/ara.traineddata.gz")), false);
assert.equal(swContext.__isOcrAsset(new URL("https://cdn.jsdelivr.net/npm/other-package/index.js")), false);


assert.ok(workerSource.includes("معاينة الباج قبل الطباعة"), "badge print page must identify itself as a preview");
assert.ok(workerSource.includes("الوجه الأمامي – \"+badgeSizeLabel+\""), "preview must label the selected badge front");
assert.ok(workerSource.includes("الوجه الخلفي – \"+badgeSizeLabel+\""), "preview must label the selected badge back");
assert.ok(workerSource.includes("preview-stage"), "front and back must be shown together before printing");

assert.ok(workerSource.includes('@page{size:"+badgeWidth+"mm "+badgeHeight+"mm;margin:0}'), "print page must use the selected physical dimensions");
assert.ok(workerSource.includes('.sheet{width:"+badgeWidth+"mm;height:"+badgeHeight+"mm'), "badge face must use the selected physical dimensions");
assert.ok(workerSource.includes("badgeSizeOptions={cr80:") && workerSource.includes("70x100"), "print sizes must come from the allowlisted presets");
assert.ok(workerSource.includes("markPrinted"), "printed status must require a separate explicit confirmation");
assert.ok(workerSource.includes("id='markPrinted' disabled"), "printed confirmation must be disabled until print dialog is opened");
assert.ok(workerSource.includes("document.getElementById('markPrinted').disabled=false"), "printed confirmation must be enabled only after the print dialog closes");
assert.ok(workerSource.includes("setTimeout(finish,15000)"), "print asset waiting must have a bounded timeout");
assert.ok(workerSource.includes("if(img.complete)finish()"), "print asset waiting must close the image-load race");
assert.ok(workerSource.includes("naturalWidth===0"), "print must reject failed image assets instead of hanging");
assert.ok(workerSource.includes("window.print()"), "preview must provide an explicit print action");
assert.ok(workerSource.includes(".replace(\"</script><div class=\'preview-intro\'>\",badgeDownloadScript+\"</script><div class=\'preview-intro\'>\");"), "print and download handlers must be injected at the actual preview markup boundary");
assert.ok(workerSource.includes("id=\'printBadge\'"), "print control must have a bound handler target");
assert.ok(workerSource.includes("id=\'downloadBadge\'"), "download control must have a bound handler target");
assert.ok(workerSource.includes('hasPermission(env,user,"requests.print")'), "badge preview must remain protected by print permission");
assert.ok(workerSource.includes('row.badge_condition!=="active"'), "preview must reject inactive, lost, or damaged badges");

process.stdout.write("OCR contract checks passed.\n");
