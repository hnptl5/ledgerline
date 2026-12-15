/*
 * Broker credentials at rest: AES-256-GCM with LEDGERLINE_ENC_KEY (32 bytes,
 * base64, env only). Decrypt only inside sync code, never in page data.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const KEY_VERSION = 1;

export interface Sealed {
  keyVersion: number;
  iv: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
}

function key(raw = process.env.LEDGERLINE_ENC_KEY): Buffer {
  if (!raw) throw new Error("LEDGERLINE_ENC_KEY is not set.");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("LEDGERLINE_ENC_KEY must be 32 bytes, base64.");
  return k;
}

/** `aad` binds the secret to its account, so a row copied to another account won't decrypt. */
export function seal(plaintext: string, aad: string, rawKey?: string): Sealed {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(rawKey), iv);
  c.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return { keyVersion: KEY_VERSION, iv, ciphertext, tag: c.getAuthTag() };
}

export function open(s: Sealed, aad: string, rawKey?: string): string {
  const d = createDecipheriv("aes-256-gcm", key(rawKey), s.iv);
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(s.tag);
  return Buffer.concat([d.update(s.ciphertext), d.final()]).toString("utf8");
}
