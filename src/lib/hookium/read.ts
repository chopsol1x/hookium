import { Connection, PublicKey, type VersionedTransactionResponse } from "@solana/web3.js";
import { getTokenMetadata, getTransferHook, unpackAccount, unpackMint } from "@solana/spl-token";
import { HOOK_ID, SEAL, TOKEN_2022 } from "./constants";
import { decodeSeal, type Seal } from "./layout";
import { ata, metasPda, sealPda } from "./pda";
import { programIndex, rememberedMints } from "./chainIndex";

export async function programDeployed(conn: Connection) {
  const info = await conn.getAccountInfo(HOOK_ID, "confirmed");
  return !!info?.executable;
}

export async function loadSeal(conn: Connection, token: PublicKey): Promise<Seal | null> {
  const addr = sealPda(token);
  const info = await conn.getAccountInfo(addr, "confirmed");
  if (!info || !info.owner.equals(HOOK_ID)) return null;
  return decodeSeal(addr.toBase58(), info.data);
}

export type Holding = {
  token: PublicKey;
  mint: PublicKey;
  amount: bigint;
  decimals: number;
  symbol: string;
  name: string;
  metasReady: boolean;
  seal: Seal | null;
};

/** Token-2022 accounts of `owner`: every one when the RPC allows getTokenAccountsByOwner (a keyed RPC, a local
 *  chain); otherwise (free public endpoints refuse it) the owner's associated account of every Hookium mint. */
async function ownerAccounts(conn: Connection, owner: PublicKey) {
  try {
    const res = await conn.getTokenAccountsByOwner(owner, { programId: TOKEN_2022 }, "confirmed");
    return res.value.map((a) => unpackAccount(a.pubkey, a.account, TOKEN_2022));
  } catch {
    const idx = await programIndex(conn);
    const mints = [...new Set([...idx.mints, ...rememberedMints()])].map((m) => new PublicKey(m));
    const out = [];
    for (let i = 0; i < mints.length; i += 100) {
      const addrs = mints.slice(i, i + 100).map((m) => ata(owner, m));
      const infos = await conn.getMultipleAccountsInfo(addrs, "confirmed");
      for (let j = 0; j < addrs.length; j++) {
        const inf = infos[j];
        if (inf && inf.owner.equals(TOKEN_2022)) out.push(unpackAccount(addrs[j], inf, TOKEN_2022));
      }
    }
    return out;
  }
}

/** Every Token-2022 account of `owner` whose mint points its transfer hook at Hookium. */
export async function loadHoldings(conn: Connection, owner: PublicKey): Promise<Holding[]> {
  const accts = await ownerAccounts(conn, owner);
  const mints = [...new Set(accts.map((a) => a.mint.toBase58()))].map((m) => new PublicKey(m));
  const out: Holding[] = [];
  for (let i = 0; i < mints.length; i += 50) {
    const slice = mints.slice(i, i + 50);
    const infos = await conn.getMultipleAccountsInfo(slice, "confirmed");
    const metaInfos = await conn.getMultipleAccountsInfo(slice.map(metasPda), "confirmed");
    for (let j = 0; j < slice.length; j++) {
      const info = infos[j];
      if (!info) continue;
      const mint = unpackMint(slice[j], info, TOKEN_2022);
      const hook = getTransferHook(mint);
      if (!hook || !hook.programId.equals(HOOK_ID)) continue;
      let symbol = "";
      let name = "";
      try {
        const md = await getTokenMetadata(conn, slice[j], "confirmed", TOKEN_2022);
        symbol = md?.symbol ?? "";
        name = md?.name ?? "";
      } catch {
        /* no metadata */
      }
      for (const a of accts.filter((x) => x.mint.equals(slice[j]))) {
        out.push({
          token: a.address,
          mint: slice[j],
          amount: a.amount,
          decimals: mint.decimals,
          symbol,
          name,
          metasReady: !!metaInfos[j],
          seal: await loadSeal(conn, a.address),
        });
      }
    }
  }
  return out;
}

export type Stats = { deployed: boolean; seals: Seal[]; mints: number; sends: bigint; tokens: number };

/** Everything the program owns: seals, and one extra-account list per Hookium mint. */
export async function loadStats(conn: Connection): Promise<Stats> {
  const deployed = await programDeployed(conn);
  if (!deployed) return { deployed, seals: [], mints: 0, sends: 0n, tokens: 0 };
  // getProgramAccounts where the RPC allows it; free public endpoints refuse it, then the keyless index (chainIndex.ts)
  let all: { pubkey: PublicKey; account: { data: Buffer } }[];
  try {
    all = [...(await conn.getProgramAccounts(HOOK_ID, { commitment: "confirmed", dataSlice: { offset: 0, length: SEAL.sig } }))];
  } catch {
    const idx = await programIndex(conn);
    all = [...idx.owned].map(([a, inf]) => ({ pubkey: new PublicKey(a), account: { data: inf.data.subarray(0, SEAL.sig) } }));
  }
  const seals: Seal[] = [];
  let mints = 0;
  for (const a of all) {
    const padded = new Uint8Array(SEAL.len);
    padded.set(a.account.data.subarray(0, SEAL.sig));
    const s = a.account.data.length >= SEAL.sig ? decodeSeal(a.pubkey.toBase58(), padded) : null;
    if (s) seals.push(s);
    else mints++;
  }
  const sends = seals.reduce((n, s) => n + s.sends, 0n);
  return { deployed, seals, mints, sends, tokens: new Set(seals.map((s) => s.mint.toBase58())).size };
}

export type HookEvent = {
  sig: string;
  slot: number;
  time: number | null;
  ok: boolean;
  kinds: string[];
  args: string[][];
  cu: number | null;
};

const LOG = /^Program log: hookium:(\w+)(?: (.*))?$/;

export function parseEvent(tx: VersionedTransactionResponse): HookEvent {
  const ev: HookEvent = {
    sig: tx.transaction.signatures[0],
    slot: tx.slot,
    time: tx.blockTime ?? null,
    ok: !tx.meta?.err,
    kinds: [],
    args: [],
    cu: tx.meta?.computeUnitsConsumed ?? null,
  };
  for (const line of tx.meta?.logMessages ?? []) {
    const m = LOG.exec(line);
    if (!m) continue;
    ev.kinds.push(m[1]);
    ev.args.push((m[2] ?? "").split(" "));
  }
  return ev;
}

export async function loadFeed(conn: Connection, limit = 25): Promise<HookEvent[]> {
  const sigs = await conn.getSignaturesForAddress(HOOK_ID, { limit }, "confirmed");
  const out: HookEvent[] = [];
  for (const s of sigs) {
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (tx) out.push(parseEvent(tx));
  }
  return out;
}
