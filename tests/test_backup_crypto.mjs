import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { encryptBackup, decryptBackup } from "../scripts/backup-crypto.mjs";

const key = randomBytes(32);
const plaintext = Buffer.from("Al-Hashimiyah Health Sector ID preview backup test — synthetic data only", "utf8");
const encrypted = encryptBackup(plaintext, key, "2026-12-31T00:00:00.000Z");
assert.notDeepEqual(encrypted.payload, plaintext);
assert.equal(encrypted.manifest.format, "BHI1-AES-256-GCM");
assert.deepEqual(decryptBackup(encrypted.payload, key, encrypted.manifest), plaintext);
assert.throws(() => decryptBackup(encrypted.payload, randomBytes(32), encrypted.manifest));
const tampered = Buffer.from(encrypted.payload);
tampered[tampered.length - 1] ^= 1;
assert.throws(() => decryptBackup(tampered, key, encrypted.manifest));

for (const mutate of [
  manifest => ({ ...manifest, key_version: "v2" }),
  manifest => ({ ...manifest, ciphertext_bytes: manifest.ciphertext_bytes + 1 }),
  manifest => ({ ...manifest, plaintext_bytes: -1 }),
  manifest => ({ ...manifest, created_at: "not-a-date" }),
  manifest => ({ ...manifest, plaintext_sha256: "invalid" }),
  manifest => ({ ...manifest, ciphertext_sha256: "0".repeat(64) }),
]) {
  assert.throws(() => decryptBackup(encrypted.payload, key, mutate(encrypted.manifest)));
}
process.stdout.write("AES-256-GCM backup encryption, integrity, manifest validation and wrong-key rejection passed.\n");
