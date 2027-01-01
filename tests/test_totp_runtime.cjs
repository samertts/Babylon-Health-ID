const assert = require("node:assert/strict");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const fs = require("node:fs");
const source = fs.readFileSync("src/index.js", "utf8");
const start = source.indexOf("const MFA_BASE32_ALPHABET=");
const end = source.indexOf("async function session(req,env)", start);
assert.ok(start >= 0 && end > start, "MFA helpers must be present");
const helpers = source.slice(start, end);
const context = {
  crypto: webcrypto,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  safeEqual: (a, b) => a === b,
};
vm.runInNewContext(helpers + "\nglobalThis.__mfa={base32Encode,base32Decode,totpCode,verifyTotp};", context);
(async () => {
  const api = context.__mfa;
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  const decoded = Buffer.from(api.base32Decode(secret)).toString("ascii");
  const actual = await api.totpCode(secret, 59000);
  process.stdout.write("TOTP diagnostic decoded="+decoded+" code="+actual+"\\n");
  assert.equal(decoded, "12345678901234567890");
  assert.equal(actual, "287082", "RFC 6238 SHA-1 test vector must match");
  const valid = await api.verifyTotp(secret, "287082", 59000);
  const invalid = await api.verifyTotp(secret, "000000", 59000);
  process.stdout.write("TOTP verification valid="+valid+" invalid="+invalid+"\\n");
  assert.equal(valid, true);
  assert.equal(invalid, false);
  process.stdout.write("TOTP RFC 6238 vector and verification window checks passed.\n");
})().catch(error => { process.stderr.write(String(error)); process.exitCode = 1; });
