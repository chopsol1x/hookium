import { Connection, PublicKey, type AccountInfo, type VersionedTransactionResponse } from "@solana/web3.js";
import { HOOK_ID } from "./constants";
import { metasPda } from "./pda";
import { decodeSeal } from "./layout";

/**
 * Every account the Hookium program owns (seals, one extra-account list per mint) and every Hookium mint, found with
 * only the RPC methods free public endpoints allow from a browser (getSignaturesForAddress, getTransaction,
 * getMultipleAccounts). Free endpoints refuse getProgramAccounts and getTokenAccountsByOwner without a key.
 *
 * A snapshot (`/index.json`, written at each site build and every few minutes by the pages workflow from
 * scripts/snapshot.mjs) lists the addresses up to a signature; the browser reads the program's transactions since
 * that signature and adds any new accounts. Every account's DATA is then read live from chain, so counts, key numbers
 * and closed seals are always current; only the list of addresses to look at is seeded.
 */
type Snap = { lastSig: string | null; accounts: string[]; mints: string[] };
export type ProgramIndex = { owned: Map<string, AccountInfo<Buffer>>; mints: Set<string> };

const SKIP = new Set([
  HOOK_ID.toBase58(),
  "11111111111111111111111111111111",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111",
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
  "Sysvar1nstructions1111111111111111111111111",
]);
const MAX_NEW = 150;

async function loadSnap(): Promise<Snap> {
  try {
    const r = await fetch("/index.json", { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as Snap;
    return { lastSig: j.lastSig ?? null, accounts: j.accounts ?? [], mints: j.mints ?? [] };
  } catch {
    return { lastSig: null, accounts: [], mints: [] };
  }
}

const keysOf = (tx: VersionedTransactionResponse) => {
  const m = tx.transaction.message;
  const own = "staticAccountKeys" in m ? m.staticAccountKeys : (m as unknown as { accountKeys: PublicKey[] }).accountKeys;
  return [...own, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])].map((k) => k.toBase58());
};

export async function buildIndex(conn: Connection): Promise<ProgramIndex> {
  const snap = await loadSnap();
  // the program's transactions since the snapshot (newest first)
  const sigs = (await conn.getSignaturesForAddress(HOOK_ID, { limit: MAX_NEW, ...(snap.lastSig ? { until: snap.lastSig } : {}) }, "confirmed")).filter((s) => !s.err);
  const txKeys: string[][] = [];
  for (let i = 0; i < sigs.length; i += 8) {
    const got = await Promise.all(sigs.slice(i, i + 8).map((s) => conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null)));
    for (const tx of got) if (tx) txKeys.push(keysOf(tx));
  }
  const cand = new Set(snap.accounts);
  for (const ks of txKeys) for (const k of ks) if (!SKIP.has(k)) cand.add(k);
  const list = [...cand];
  const owned = new Map<string, AccountInfo<Buffer>>();
  for (let i = 0; i < list.length; i += 100) {
    const slice = list.slice(i, i + 100);
    const infos = await conn.getMultipleAccountsInfo(slice.map((a) => new PublicKey(a)), "confirmed");
    infos.forEach((inf, j) => inf && inf.owner.equals(HOOK_ID) && owned.set(slice[j], inf));
  }
  const mints = new Set(snap.mints);
  for (const [addr, inf] of owned) {
    const s = decodeSeal(addr, inf.data);
    if (s) mints.add(s.mint.toBase58());
  }
  // a new extra-account list: its mint is the key in the same transaction whose list address it is
  for (const ks of txKeys)
    for (const k of ks) {
      if (SKIP.has(k) || mints.has(k)) continue;
      try {
        if (owned.has(metasPda(new PublicKey(k)).toBase58())) mints.add(k);
      } catch {
        /* not a key */
      }
    }
  return { owned, mints };
}

// shared by the strip, explorer, vault and create pages: one build per 20 s
let cached: { at: number; conn: Connection; p: Promise<ProgramIndex> } | null = null;
export function programIndex(conn: Connection, force = false) {
  if (force || !cached || cached.conn !== conn || Date.now() - cached.at > 20_000) {
    const p = buildIndex(conn);
    cached = { at: Date.now(), conn, p };
    p.catch(() => (cached = null));
  }
  return cached.p;
}

/** Mints created in this browser (the Create page), so a brand-new token shows in the vault at once. */
export function rememberMint(mint: string) {
  try {
    const k = "hookium:mints";
    const set = new Set<string>(JSON.parse(localStorage.getItem(k) || "[]"));
    set.add(mint);
    localStorage.setItem(k, JSON.stringify([...set]));
  } catch {
    /* storage off */
  }
}
export function rememberedMints(): string[] {
  try {
    return JSON.parse(localStorage.getItem("hookium:mints") || "[]");
  } catch {
    return [];
  }
}
