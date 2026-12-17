"use client";
import { Connection, PublicKey, Transaction, TransactionInstruction, type ParsedInstruction, type PartiallyDecodedInstruction } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { brand } from "@/lib/brand";
import { CLUSTER } from "./constants";

/**
 * The $HOOKIUM contract address, set from the admin page without a server: the admin wallet signs a memo
 * "hookium:ca:<address>" (or "hookium:ca:none" to clear it) and every visitor's browser reads the newest one from chain.
 * Only a memo in a transaction the admin wallet SIGNED counts (checked on the parsed transaction, not on the RPC's memo
 * summary), and only an address that is a real SPL Token or Token-2022 mint is shown. Falls back to the build-time
 * NEXT_PUBLIC_CA when the admin has never set one.
 */
export const MEMO_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const MEMO_IDS = new Set([MEMO_ID.toBase58(), "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"]);
export const CA_PREFIX = "hookium:ca:";
const TOKEN_PROGRAMS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);

export function parseAddr(s: string): PublicKey | null {
  try {
    return new PublicKey(s.trim());
  } catch {
    return null;
  }
}
export const ADMIN: PublicKey | null = parseAddr(process.env.NEXT_PUBLIC_ADMIN || "");

/** True when `pk` is a token mint (SPL Token or Token-2022), not a wallet or a token account. */
export async function isMint(conn: Connection, pk: PublicKey) {
  const a = await conn.getAccountInfo(pk, "confirmed");
  if (!a || !TOKEN_PROGRAMS.has(a.owner.toBase58())) return false;
  return a.data.length === 82 || (a.data.length > 165 && a.data[165] === 1);
}

export type CaState = { ca: string | null; source: "admin" | "build" | "none"; sig?: string };

/** The newest CA memo the admin wallet signed in `sig`, "none" for a clear, undefined when it is not one. */
async function signedMemo(conn: Connection, admin: PublicKey, sig: string): Promise<string | undefined> {
  const tx = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx || tx.meta?.err) return;
  const signer = tx.transaction.message.accountKeys.find((k) => k.pubkey.equals(admin))?.signer;
  if (!signer) return;
  let found: string | undefined;
  for (const ix of tx.transaction.message.instructions as (ParsedInstruction | PartiallyDecodedInstruction)[]) {
    if (!MEMO_IDS.has(ix.programId.toBase58()) || !("parsed" in ix) || typeof ix.parsed !== "string") continue;
    if (!ix.parsed.startsWith(CA_PREFIX)) continue;
    const v = ix.parsed.slice(CA_PREFIX.length).trim();
    if (v === "none" || parseAddr(v)) found = v;
  }
  return found;
}

export async function readCA(conn: Connection): Promise<CaState> {
  if (ADMIN) {
    const sigs = await conn.getSignaturesForAddress(ADMIN, { limit: 1000 }, "confirmed");
    for (const [i, s] of sigs.entries()) {
      if (s.err) continue;
      // mainnet RPCs summarise memos on each signature; a local test validator may not, so there the newest 20 are read in full
      if (s.memo ? !s.memo.includes(CA_PREFIX) : !(CLUSTER === "localnet" && i < 20)) continue;
      const v = await signedMemo(conn, ADMIN, s.signature);
      if (v === undefined) continue;
      if (v === "none") return { ca: null, source: "admin", sig: s.signature };
      if (await isMint(conn, new PublicKey(v))) return { ca: v, source: "admin", sig: s.signature };
    }
  }
  return brand.ca ? { ca: brand.ca, source: "build" } : { ca: null, source: "none" };
}

/** The memo transaction the admin page asks the wallet to sign. */
export async function buildCaMemo(conn: Connection, admin: PublicKey, value: string) {
  const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO_ID, keys: [{ pubkey: admin, isSigner: true, isWritable: false }], data: Buffer.from(CA_PREFIX + value, "utf8") }));
  tx.feePayer = admin;
  tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
  return tx;
}

// one read per visit, shared by every place the CA shows
let cache: Promise<CaState> | null = null;
const fallback = (): CaState => (brand.ca ? { ca: brand.ca, source: "build" } : { ca: null, source: "none" });
export function useCA() {
  const { connection } = useConnection();
  const [st, setSt] = useState<CaState | null>(null);
  const load = useCallback(
    (force = false) => {
      if (force || !cache) cache = readCA(connection).catch(fallback);
      cache.then(setSt);
    },
    [connection],
  );
  useEffect(() => load(), [load]);
  return { st, reload: () => load(true) };
}
