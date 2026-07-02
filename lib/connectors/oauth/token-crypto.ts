/**
 * AES-256-GCM encryption for connector OAuth tokens at rest.
 * Key material comes from CONNECTOR_ENCRYPTION_KEY (32+ bytes, base64 or hex).
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const PREFIX = "enc:v1:";

function resolveKey(): Buffer {
  const raw = process.env.CONNECTOR_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("Missing CONNECTOR_ENCRYPTION_KEY");
  }

  const trimmed = raw.trim();
  if (/^[A-Fa-f0-9]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === 32) {
    return decoded;
  }

  return createHash("sha256").update(trimmed).digest();
}

export function isEncryptedToken(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function encryptConnectorToken(plaintext: string): string {
  if (!plaintext) return plaintext;

  const key = resolveKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  let ciphertext = cipher.update(plaintext, "utf8", "hex");
  ciphertext += cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");

  return `${PREFIX}${iv.toString("hex")}:${tag}:${ciphertext}`;
}

export function decryptConnectorToken(stored: string): string {
  if (!stored || !isEncryptedToken(stored)) {
    return stored;
  }

  const payload = stored.slice(PREFIX.length);
  const [ivHex, tagHex, ciphertext] = payload.split(":");
  if (!ivHex || !tagHex || !ciphertext) {
    throw new Error("Invalid encrypted connector token format");
  }

  const key = resolveKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  let plaintext = decipher.update(ciphertext, "hex", "utf8");
  plaintext += decipher.final("utf8");
  return plaintext;
}
