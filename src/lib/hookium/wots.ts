/**
 * Winternitz one-time signatures over SHA-256 (n = 32, w = 16, 67 chains),
 * byte for byte the scheme programs/hookium verifies on chain.
 * Pure functions; the Hookium key never leaves the browser.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import type { PublicKey } from "@solana/web3.js";
import { HOOK_ID, WOTS } from "./constants";

const te = new TextEncoder();
const DOM_PUB = te.encode("hookium:v1:pub");
const DOM_PK = te.encode("hookium:v1:pk");
const DOM_SK = te.encode("hookium:v1:sk");
const DOM_SEND = te.encode("hookium:v1:send");
const DOM_OPEN = te.encode("hookium:v1:open");

export function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
const h = (...parts: Uint8Array[]) => sha256(concat(...parts));
export const u32 = (v: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v, true);
  return b;
};
export const u64 = (v: bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, v, true);
  return b;
};

export function digits(msg: Uint8Array): number[] {
  const d: number[] = [];
  for (let i = 0; i < 32; i++) d.push(msg[i] >> 4, msg[i] & 15);
  let c = 0;
  for (let i = 0; i < WOTS.len1; i++) c += WOTS.w - 1 - d[i];
  d.push((c >> 8) & 15, (c >> 4) & 15, c & 15);
  return d;
}

/** A key is named by (token account, seal nonce, index); the nonce is fresh per seal. */
export type KeyId = { token: PublicKey; nonce: Uint8Array; index: number };

export const pubSeed = (k: KeyId) => h(DOM_PUB, k.token.toBytes(), k.nonce, u32(k.index));

function step(seed: Uint8Array, chain: number, j: number, x: Uint8Array) {
  return h(seed, new Uint8Array([chain, j]), x);
}

/** Secret chain start i of key `index` for a token account. */
function sk(seed: Uint8Array, k: KeyId, i: number) {
  return h(DOM_SK, seed, k.token.toBytes(), k.nonce, u32(k.index), new Uint8Array([i]));
}

/** Public key hash ("commitment") of one-time key `index`. */
export function commitment(seed: Uint8Array, k: KeyId) {
  const ps = pubSeed(k);
  const pks: Uint8Array[] = [];
  for (let i = 0; i < WOTS.len; i++) {
    let x = sk(seed, k, i);
    for (let j = 0; j < WOTS.w - 1; j++) x = step(ps, i, j, x);
    pks.push(x);
  }
  return h(DOM_PK, ...pks);
}

export function sign(seed: Uint8Array, k: KeyId, msg: Uint8Array) {
  const ps = pubSeed(k);
  const d = digits(msg);
  const out = new Uint8Array(WOTS.sigLen);
  for (let i = 0; i < WOTS.len; i++) {
    let x = sk(seed, k, i);
    for (let j = 0; j < d[i]; j++) x = step(ps, i, j, x);
    out.set(x, i * 32);
  }
  return out;
}

/** Same check the program runs: rebuild the commitment from a signature. */
export function verify(sig: Uint8Array, msg: Uint8Array, k: KeyId, commit: Uint8Array) {
  const ps = pubSeed(k);
  const d = digits(msg);
  const pks: Uint8Array[] = [];
  for (let i = 0; i < WOTS.len; i++) {
    let x = sig.slice(i * 32, i * 32 + 32);
    for (let j = d[i]; j < WOTS.w - 1; j++) x = step(ps, i, j, x);
    pks.push(x);
  }
  const got = h(DOM_PK, ...pks);
  return got.every((b, i) => b === commit[i]);
}

export function sendHash(token: PublicKey, mint: PublicKey, dest: PublicKey, amount: bigint, index: number, next: Uint8Array) {
  return h(DOM_SEND, HOOK_ID.toBytes(), token.toBytes(), mint.toBytes(), dest.toBytes(), u64(amount), u32(index), next);
}

export function openHash(token: PublicKey, mint: PublicKey, recipient: PublicKey, index: number) {
  return h(DOM_OPEN, HOOK_ID.toBytes(), token.toBytes(), mint.toBytes(), recipient.toBytes(), u32(index));
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export function fromHex(s: string) {
  const t = s.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(t)) throw new Error("A Hookium key is 64 hex characters");
  return Uint8Array.from(t.match(/../g)!.map((x) => parseInt(x, 16)));
}
