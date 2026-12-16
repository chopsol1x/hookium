"use client";
/**
 * The Hookium key: one random 32-byte secret made in this browser. It is never sent anywhere.
 * Every one-time key of every sealed account is derived from it (src/lib/hookium/wots.ts).
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { fromHex, toHex, type KeyId } from "./wots";
import type { Intent } from "./flows";

const K = "hookium:key";

export function loadKey(): Uint8Array | null {
  try {
    const v = localStorage.getItem(K);
    return v ? fromHex(v) : null;
  } catch {
    return null;
  }
}
export function saveKey(seed: Uint8Array) {
  localStorage.setItem(K, toHex(seed));
}
export function clearKey() {
  localStorage.removeItem(K);
}
export function newKey() {
  return crypto.getRandomValues(new Uint8Array(32));
}
/** Short public fingerprint so a holder can tell keys apart (not secret). */
export const fingerprint = (seed: Uint8Array) => toHex(sha256(seed)).slice(0, 12).toUpperCase().replace(/(.{4})/g, "$1 ").trim();

export function downloadKey(seed: Uint8Array) {
  const text = `Hookium key (keep it secret, keep a copy offline)\n\n${toHex(seed)}\n\nFingerprint: ${fingerprint(seed)}\nWithout this key, tokens in sealed accounts cannot move.\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = "hookium-key.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** One-time keys must sign ONE message. We keep what each key signed, so a retry signs the same thing. */
const ik = (token: string) => `hookium:intent:${token}`;
export function loadIntent(token: string): Intent | null {
  try {
    const v = localStorage.getItem(ik(token));
    return v ? (JSON.parse(v) as Intent) : null;
  } catch {
    return null;
  }
}
export function saveIntent(i: Intent) {
  localStorage.setItem(ik(i.token), JSON.stringify(i));
}
export function clearIntent(token: string) {
  localStorage.removeItem(ik(token));
}
export type { KeyId };
