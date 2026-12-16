// End-to-end rehearsal of Hookium against a local chain (surfpool on :9101).
// Every flow goes through the same SDK the site uses.
// usage: NEXT_PUBLIC_CLUSTER=localnet npx tsx scripts/e2e.ts
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import {
  AuthorityType,
  createApproveCheckedInstruction,
  createSetAuthorityInstruction,
  getAccount,
  getMint,
  getTransferHook,
} from "@solana/spl-token";
import { APPROVE_CU, RPC_URL, TOKEN_2022 } from "../src/lib/hookium/constants";
import { buildCancel, buildCreateToken, buildOpen, buildSeal, buildSealedSend, buildSend } from "../src/lib/hookium/flows";
import { hookApprove, hookStage, hookTransfer } from "../src/lib/hookium/ix";
import { ata, sealPda } from "../src/lib/hookium/pda";
import { loadHoldings, loadSeal, loadStats } from "../src/lib/hookium/read";
import { commitment, sendHash, sign, verify } from "../src/lib/hookium/wots";
import { ComputeBudgetProgram } from "@solana/web3.js";

const conn = new Connection(RPC_URL, "confirmed");
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
  if (!ok) failures++;
}
async function fund(kp: Keypair, sol: number) {
  const sig = await conn.requestAirdrop(kp.publicKey, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, "confirmed");
}
async function send(tx: Transaction, signers: Keypair[]) {
  if (!tx.recentBlockhash) tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
  if (!tx.feePayer) tx.feePayer = signers[0].publicKey;
  tx.partialSign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await conn.confirmTransaction(sig, "confirmed");
  const res = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (res?.meta?.err) throw new Error("tx failed " + JSON.stringify(res.meta.err));
  return { sig, cu: res?.meta?.computeUnitsConsumed ?? 0, size: tx.serialize().length };
}
async function sendAll(txs: Transaction[], signers: Keypair[]) {
  const out = [];
  for (const tx of txs) out.push(await send(tx, signers));
  return out;
}
async function expectFail(name: string, fn: () => Promise<unknown>, want?: string) {
  try {
    await fn();
    check(name, false, "should have failed");
  } catch (e) {
    const m = String((e as Error).message);
    const ok = !want || m.includes(want);
    check(name, ok, (ok ? "" : "unexpected: ") + (m.match(/custom program error: 0x[0-9a-f]+/)?.[0] ?? m.slice(0, 120).replace(/\s+/g, " ")));
  }
}
const bal = async (owner: PublicKey, mint: PublicKey) => {
  try {
    return (await getAccount(conn, ata(owner, mint), "confirmed", TOKEN_2022)).amount;
  } catch {
    return 0n;
  }
};
const SEALED = "0x484b0006";
const BADSIG = "0x484b0007";

async function main() {
  console.log("rpc", RPC_URL);
  const creator = Keypair.generate();
  const alice = Keypair.generate();
  const bob = Keypair.generate();
  const thief = Keypair.generate();
  for (const k of [creator, alice, bob, thief]) await fund(k, 10);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const D = 6;
  const U = 10n ** BigInt(D);

  // 1. create a Hookium token, hook authority removed
  const c = await buildCreateToken(conn, creator.publicKey, { name: "Hookium Test", symbol: "HKT", uri: "", decimals: D, supply: 1_000_000n, revokeMint: true, lockHook: true });
  await sendAll(c.txs, [creator]);
  const mint = c.mint;
  const mi = await getMint(conn, mint, "confirmed", TOKEN_2022);
  check("create: hook points at Hookium, authority removed", !!getTransferHook(mi) && getTransferHook(mi)!.authority.equals(PublicKey.default), getTransferHook(mi)?.programId.toBase58());
  check("create: supply minted, mint authority revoked", (await bal(creator.publicKey, mint)) === 1_000_000n * U && mi.mintAuthority === null);

  // 2. unsealed transfers work as normal
  let r = await buildSend(conn, creator.publicKey, ata(creator.publicKey, mint), mint, D, alice.publicKey, 5_000n * U);
  await sendAll(r.txs, [creator]);
  check("plain send to alice", (await bal(alice.publicKey, mint)) === 5_000n * U);

  // 3. alice seals
  const aTok = ata(alice.publicKey, mint);
  r = await buildSeal(conn, alice.publicKey, aTok, mint, seed);
  await sendAll(r.txs, [alice]);
  let seal = await loadSeal(conn, aTok);
  check("seal stored with key 0", !!seal && seal.index === 0 && !seal.active);
  check("seal commitment = key 0", !!seal && commitment(seed, { token: aTok, nonce: seal.nonce, index: 0 }).every((b, i) => b === seal!.commit[i]));

  // 4. the wallet key alone can no longer move tokens
  await expectFail("sealed: owner's plain transfer refused", async () => {
    const t = await buildSend(conn, alice.publicKey, aTok, mint, D, thief.publicKey, 1n * U);
    await sendAll(t.txs, [alice]);
  }, SEALED);
  await send(new Transaction().add(createApproveCheckedInstruction(aTok, mint, thief.publicKey, alice.publicKey, 100n * U, D, [], TOKEN_2022)), [alice]);
  await expectFail("sealed: delegate transfer refused", async () => {
    const tTok = ata(thief.publicKey, mint);
    const t = await buildSend(conn, thief.publicKey, ata(thief.publicKey, mint), mint, D, thief.publicKey, 1n * U);
    t.txs[0].instructions[1] = hookTransfer(aTok, mint, tTok, thief.publicKey, 1n * U, D);
    await sendAll(t.txs, [thief]);
  }, SEALED);

  // 5. sealed send alice -> bob with a one-time signature
  const before = await conn.getBalance(alice.publicKey);
  const s1 = await buildSealedSend(conn, alice.publicKey, aTok, mint, D, seal!.nonce, seal!.index, seed, bob.publicKey, 1_234n * U);
  const res = await sendAll(s1.txs, [alice]);
  check("sealed send: bob received 1,234", (await bal(bob.publicKey, mint)) === 1_234n * U);
  seal = await loadSeal(conn, aTok);
  check("sealed send: key rotated to 1, approval used up, 1 send", !!seal && seal.index === 1 && !seal.active && seal.sends === 1n);
  console.log(`      tx sizes ${res.map((x) => x.size).join(", ")} bytes; approve+transfer ${res[2].cu} CU (limit ${APPROVE_CU}); fees ${(before - (await conn.getBalance(alice.publicKey))) / 1e9} SOL`);

  // 6. a signature from the wrong Hookium key is refused
  const wrong = crypto.getRandomValues(new Uint8Array(32));
  await expectFail("wrong Hookium key refused", async () => {
    const t = await buildSealedSend(conn, alice.publicKey, aTok, mint, D, seal!.nonce, seal!.index, wrong, thief.publicKey, 1n * U);
    await sendAll(t.txs, [alice]);
  }, BADSIG);

  // 7. replaying the old (used) signature is refused: key 0 is gone
  await expectFail("replay of key 0 refused", async () => {
    const t = await buildSealedSend(conn, alice.publicKey, aTok, mint, D, seal!.nonce, 0, seed, bob.publicKey, 1_234n * U);
    await sendAll(t.txs, [alice]);
  }, BADSIG);

  // 8. an approval only moves the exact amount to the exact destination
  {
    const idx = seal!.index;
    const bTok = ata(bob.publicKey, mint);
    const next = commitment(seed, { token: aTok, nonce: seal!.nonce, index: idx + 1 });
    const sig = sign(seed, { token: aTok, nonce: seal!.nonce, index: idx }, sendHash(aTok, mint, bTok, 50n * U, idx, next));
    check("off-chain verify matches", verify(sig, sendHash(aTok, mint, bTok, 50n * U, idx, next), { token: aTok, nonce: seal!.nonce, index: idx }, seal!.commit));
    await send(new Transaction().add(hookStage(alice.publicKey, aTok, 0, sig.slice(0, 960))), [alice]);
    await send(new Transaction().add(hookStage(alice.publicKey, aTok, 960, sig.slice(960, 1920))), [alice]);
    await send(new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: APPROVE_CU }), hookApprove(alice.publicKey, aTok, bTok, 50n * U, next, 1920, sig.slice(1920))), [alice]);
    seal = await loadSeal(conn, aTok);
    check("approval stored (50 to bob)", !!seal && seal.active && seal.amount === 50n * U && seal.dest.equals(bTok));
    await expectFail("approved amount only: 60 refused", () => send(new Transaction().add(hookTransfer(aTok, mint, bTok, alice.publicKey, 60n * U, D)), [alice]), SEALED);
    const tTok = ata(thief.publicKey, mint);
    await expectFail("approved destination only: thief refused", async () => {
      const t = await buildSend(conn, alice.publicKey, aTok, mint, D, thief.publicKey, 50n * U);
      await sendAll(t.txs, [alice]);
    }, SEALED);
    void tTok;
    await sendAll((await buildCancel(conn, alice.publicKey, aTok)).txs, [alice]);
    seal = await loadSeal(conn, aTok);
    check("cancel clears the approval", !!seal && !seal.active && seal.index === idx + 1);
    await expectFail("after cancel: transfer refused", () => send(new Transaction().add(hookTransfer(aTok, mint, bTok, alice.publicKey, 50n * U, D)), [alice]), SEALED);
  }

  // 9. reads used by the site
  const hold = await loadHoldings(conn, alice.publicKey);
  check("holdings: alice's sealed account listed", hold.length === 1 && !!hold[0].seal && hold[0].symbol === "HKT" && hold[0].metasReady);
  const st = await loadStats(conn);
  check("stats: program deployed, seal counted", st.deployed && st.seals.length >= 1 && st.mints >= 1, `seals ${st.seals.length}, mints ${st.mints}, sends ${st.sends}`);

  // 10. unseal with a one-time signature, rent back, transfers plain again
  const lamBefore = await conn.getBalance(alice.publicKey);
  const o = await buildOpen(conn, alice.publicKey, aTok, mint, seal!.nonce, seal!.index, seed);
  await sendAll(o.txs, [alice]);
  check("unseal: seal closed", (await conn.getAccountInfo(sealPda(aTok))) === null);
  check("unseal: rent returned", (await conn.getBalance(alice.publicKey)) > lamBefore);
  r = await buildSend(conn, alice.publicKey, aTok, mint, D, bob.publicKey, 1n * U);
  await sendAll(r.txs, [alice]);
  check("after unseal: plain transfer works", (await bal(bob.publicKey, mint)) === 1_235n * U);

  // 11. re-seal uses a fresh nonce; a thief who takes over the account owner is still blocked
  await sendAll((await buildSeal(conn, alice.publicKey, aTok, mint, seed)).txs, [alice]);
  const seal2 = await loadSeal(conn, aTok);
  check("re-seal: new nonce, key 0 differs from the first seal", !!seal2 && !seal2.nonce.every((b, i) => b === seal!.nonce[i]));
  // Token-2022 ATAs carry ImmutableOwner, so a thief cannot re-own the account; with alice's
  // wallet key (the quantum attack) the thief still has no Hookium key.
  await expectFail("ATA owner cannot be changed (ImmutableOwner)", () =>
    send(new Transaction().add(createSetAuthorityInstruction(aTok, alice.publicKey, AuthorityType.AccountOwner, thief.publicKey, [], TOKEN_2022)), [alice]),
  );
  await expectFail("stolen wallet key: transfer to thief refused", async () => {
    const t = await buildSend(conn, alice.publicKey, aTok, mint, D, thief.publicKey, 1n * U);
    await sendAll(t.txs, [alice]);
  }, SEALED);
  await expectFail("stolen wallet key: unseal without the Hookium key refused", async () => {
    const t = await buildOpen(conn, alice.publicKey, aTok, mint, seal2!.nonce, seal2!.index, wrong);
    await sendAll(t.txs, [alice]);
  }, BADSIG);

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
