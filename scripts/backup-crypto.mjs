import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const MAGIC = Buffer.from("BHI1", "ascii");
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function parseKey(value) {
  const key = Buffer.from(String(value || ""), "base64");
  if (key.length !== KEY_BYTES) throw new Error("BACKUP_ENCRYPTION_KEY_B64 must decode to exactly 32 bytes");
  return key;
}

export function encryptBackup(plaintext, key, createdAt = new Date().toISOString()) {
  const input = Buffer.from(plaintext);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(input), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([MAGIC, iv, tag, encrypted]);
  const manifest = {
    format: "BHI1-AES-256-GCM",
    created_at: createdAt,
    plaintext_bytes: input.length,
    ciphertext_bytes: payload.length,
    plaintext_sha256: sha256(input),
    ciphertext_sha256: sha256(payload),
    key_version: "v1"
  };
  return { payload, manifest };
}

export function decryptBackup(payload, key, manifest) {
  const input = Buffer.from(payload);
  if (input.length < MAGIC.length + IV_BYTES + TAG_BYTES || !input.subarray(0, 4).equals(MAGIC)) {
    throw new Error("Invalid backup envelope");
  }
  if (
    manifest?.format !== "BHI1-AES-256-GCM" ||
    manifest?.key_version !== "v1" ||
    !Number.isSafeInteger(manifest?.plaintext_bytes) ||
    manifest.plaintext_bytes < 0 ||
    !Number.isSafeInteger(manifest?.ciphertext_bytes) ||
    manifest.ciphertext_bytes !== input.length ||
    typeof manifest?.created_at !== "string" ||
    !Number.isFinite(Date.parse(manifest.created_at)) ||
    !/^[a-f0-9]{64}$/.test(manifest?.plaintext_sha256 || "") ||
    !/^[a-f0-9]{64}$/.test(manifest?.ciphertext_sha256 || "") ||
    sha256(input) !== manifest.ciphertext_sha256
  ) {
    throw new Error("Backup manifest or ciphertext checksum mismatch");
  }
  const iv = input.subarray(4, 4 + IV_BYTES);
  const tag = input.subarray(4 + IV_BYTES, 4 + IV_BYTES + TAG_BYTES);
  const encrypted = input.subarray(4 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  if (sha256(plaintext) !== manifest.plaintext_sha256 || plaintext.length !== manifest.plaintext_bytes) {
    throw new Error("Decrypted backup integrity check failed");
  }
  return plaintext;
}

async function main() {
  const [mode, inputPath, outputPath, manifestPath] = process.argv.slice(2);
  if (!["encrypt", "decrypt"].includes(mode) || !inputPath || !outputPath) {
    throw new Error("Usage: node scripts/backup-crypto.mjs <encrypt|decrypt> <input> <output> [manifest]");
  }
  const key = parseKey(process.env.BACKUP_ENCRYPTION_KEY_B64);
  if (mode === "encrypt") {
    const result = encryptBackup(await readFile(inputPath), key);
    await writeFile(outputPath, result.payload, { mode: 0o600 });
    await writeFile(manifestPath || outputPath + ".manifest.json", JSON.stringify(result.manifest, null, 2), { mode: 0o600 });
  } else {
    const manifest = JSON.parse(await readFile(manifestPath || inputPath + ".manifest.json", "utf8"));
    const plaintext = decryptBackup(await readFile(inputPath), key, manifest);
    await writeFile(outputPath, plaintext, { mode: 0o600 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { process.stderr.write(error.message + "\n"); process.exitCode = 1; });
}
