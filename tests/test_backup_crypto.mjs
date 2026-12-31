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
process.stdout.write("AES-256-GCM backup encryption, integrity and wrong-key rejection passed.\n");
