// Writes public/index.json: every account the Hookium program owns and every Hookium mint, up to the program's newest
// signature. Run at each site build (and every 10 minutes by the pages workflow). The browser reads the program's
// transactions since that signature and every account's data live (src/lib/hookium/chainIndex.ts), so this file only
// seeds WHERE to look; it is never shown as data. Runs server-side because free public RPCs refuse getProgramAccounts
// to browsers. Reuses the live site's previous snapshot for the mint of each extra-account list it already knows.
//   SNAP_RPC=<rpc> node scripts/snapshot.mjs
import { Connection, PublicKey } from "@solana/web3.js";
import { writeFileSync, mkdirSync } from "node:fs";
const RPC = process.env.SNAP_RPC || "https://api.mainnet-beta.solana.com";
const PREV = process.env.SNAP_PREV || "https://usehookium.xyz/index.json";
const HOOK = new PublicKey(process.env.NEXT_PUBLIC_HOOK_ID || "DoYz4houXSKYbPsFSZB3Nx8wCdrNVFsnfPyEm2G5Eytm");
const DISC = Buffer.from("hkmseal1");
const conn = new Connection(RPC, "confirmed");
const metasPda = (mint) => PublicKey.findProgramAddressSync([Buffer.from("extra-account-metas"), mint.toBuffer()], HOOK)[0];
const out = { at: new Date().toISOString(), lastSig: null, accounts: [], mints: [], metas: {} };
try {
  let prev = {};
  try { prev = (await (await fetch(PREV, { cache: "no-store" })).json()).metas ?? {}; } catch {}
  const top = await conn.getSignaturesForAddress(HOOK, { limit: 1 });
  const lastSig = top[0]?.signature ?? null;
  const all = await conn.getProgramAccounts(HOOK, { commitment: "confirmed" });
  const mints = new Set();
  for (const a of all) {
    const addr = a.pubkey.toBase58();
    out.accounts.push(addr);
    if (a.account.data.length >= 72 && a.account.data.subarray(0, 8).equals(DISC)) { mints.add(new PublicKey(a.account.data.subarray(40, 72)).toBase58()); continue; }
    if (prev[addr]) { out.metas[addr] = prev[addr]; mints.add(prev[addr]); continue; }
    // the mint of a new extra-account list: the key in its first transaction whose list address it is
    let before, oldest;
    for (let p = 0; p < 20; p++) {
      const page = await conn.getSignaturesForAddress(a.pubkey, { limit: 1000, before });
      if (!page.length) break;
      oldest = page[page.length - 1].signature;
      before = oldest;
      if (page.length < 1000) break;
    }
    if (!oldest) continue;
    const tx = await conn.getTransaction(oldest, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    const m = tx?.transaction.message;
    const keys = m ? (m.staticAccountKeys ?? m.accountKeys) : [];
    for (const k of keys) if (metasPda(k).equals(a.pubkey)) { out.metas[addr] = k.toBase58(); mints.add(k.toBase58()); }
  }
  out.lastSig = lastSig;
  out.mints = [...mints];
  console.log(`snapshot: ${out.accounts.length} accounts, ${out.mints.length} mints, up to ${lastSig}`);
} catch (e) {
  console.error("snapshot failed, the browser scans recent history instead:", e?.message ?? e);
  Object.assign(out, { lastSig: null, accounts: [], mints: [], metas: {} });
}
mkdirSync("public", { recursive: true });
writeFileSync("public/index.json", JSON.stringify(out));
