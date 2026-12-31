const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("src/index.js", "utf8");
const start = source.indexOf("function concatImageParts(");
const end = source.indexOf("async function putPrivateFile(", start);
assert.ok(start >= 0 && end > start, "server-side image sanitizers must exist");
const context = {};
vm.runInNewContext(
  source.slice(start, end) + "\nglobalThis.__stripImageMetadata = stripImageMetadata; globalThis.__readLE = readImageU32LE;",
  context
);
const strip = context.__stripImageMetadata;

function pngChunk(type, payload) {
  const data = Buffer.from(payload);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  return Buffer.concat([header, Buffer.from(type), data, Buffer.alloc(4)]);
}
function webpChunk(type, payload) {
  const data = Buffer.from(payload);
  const header = Buffer.alloc(8);
  header.write(type, 0, 4, "ascii");
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.from("Exif\0\0", "binary"),
  Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x11, 0x22]),
  Buffer.from([0xff, 0xda, 0x00, 0x02, 0x33, 0x44, 0xff, 0xd9])
]);
const cleanJpeg = Buffer.from(strip("image/jpeg", new Uint8Array(jpeg)));
assert.ok(cleanJpeg, "valid JPEG must be accepted");
assert.equal(cleanJpeg.includes(Buffer.from("Exif")), false, "JPEG EXIF must be removed");
assert.ok(cleanJpeg.includes(Buffer.from([0xff, 0xe0])), "non-private JPEG segments must remain");
assert.deepEqual([...cleanJpeg.slice(-2)], [0xff, 0xd9], "JPEG end marker must remain");

const png = Buffer.concat([
  Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
  pngChunk("tEXt", "GPS=private"),
  pngChunk("IDAT", [1,2,3]),
  pngChunk("IEND", [])
]);
const cleanPng = Buffer.from(strip("image/png", new Uint8Array(png)));
assert.ok(cleanPng, "valid PNG must be accepted");
assert.equal(cleanPng.includes(Buffer.from("GPS=private")), false, "PNG text metadata must be removed");
assert.ok(cleanPng.includes(Buffer.from("IDAT")), "PNG image data must remain");
assert.ok(cleanPng.includes(Buffer.from("IEND")), "PNG end chunk must remain");

const webp = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
  webpChunk("EXIF", "gps!"),
  webpChunk("VP8 ", [1,2,3,4])
]);
webp.writeUInt32LE(webp.length - 8, 4);
const cleanWebp = Buffer.from(strip("image/webp", new Uint8Array(webp)));
assert.ok(cleanWebp, "valid WebP must be accepted");
assert.equal(cleanWebp.includes(Buffer.from("gps!")), false, "WebP EXIF must be removed");
assert.ok(cleanWebp.includes(Buffer.from("VP8 ")), "WebP image chunk must remain");
assert.equal(context.__readLE(new Uint8Array(cleanWebp), 4), cleanWebp.length - 8, "RIFF size must be recalculated");

assert.equal(strip("image/gif", new Uint8Array([1,2,3])), null, "unsupported formats must be rejected");
assert.equal(strip("image/jpeg", new Uint8Array([0xff,0xd8,0x00])), null, "malformed JPEG must be rejected");

assert.match(source, /putPrivateFile\(env,key,sanitizedPhoto\)/);
assert.match(source, /putPrivateFile\(env,key,sanitizedLogo\)/);
assert.match(source, /putPrivateFile\(env,frontKey,sanitizedFront\)/);
assert.match(source, /putPrivateFile\(env,backKey,sanitizedBack\)/);

process.stdout.write("Server-side JPEG, PNG and WebP metadata sanitization checks passed.\n");
