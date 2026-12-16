import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TYPE_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createInitializeTransferHookInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getMintLen,
} from "@solana/spl-token";
import { createInitializeInstruction, pack, type TokenMetadata } from "@solana/spl-token-metadata";
import { APPROVE_CU, CHUNKS, HOOK_ID, TAIL_OFFSET, TOKEN_2022 } from "./constants";
import { hookApprove, hookCancel, hookInit, hookOpen, hookSeal, hookStage, hookTransfer } from "./ix";
import { ata } from "./pda";
import { commitment, openHash, sendHash, sign } from "./wots";

export type CreateInput = {
  name: string;
  symbol: string;
  uri: string;
  decimals: number;
  supply: bigint; // whole tokens
  revokeMint: boolean;
  /** Remove the hook authority so nobody can ever point the mint away from Hookium. */
  lockHook: boolean;
};

/** Packs instructions, in order, into as few legacy transactions as fit. */
function pack1232(ixs: TransactionInstruction[], payer: PublicKey, blockhash: string) {
  const out: Transaction[] = [];
  let cur = new Transaction({ feePayer: payer, recentBlockhash: blockhash });
  for (const ix of ixs) {
    const trial = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(...cur.instructions, ix);
    let size = Infinity;
    try {
      size = trial.serialize({ requireAllSignatures: false, verifySignatures: false }).length;
    } catch {
      /* too large */
    }
    if (size <= 1232) cur = trial;
    else {
      if (!cur.instructions.length) throw new Error("An instruction is too large for one transaction");
      out.push(cur);
      cur = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(ix);
    }
  }
  if (cur.instructions.length) out.push(cur);
  return out;
}

export async function buildCreateToken(conn: Connection, creator: PublicKey, input: CreateInput, mintKp = Keypair.generate()) {
  const mint = mintKp.publicKey;
  const metadata: TokenMetadata = { mint, name: input.name, symbol: input.symbol, uri: input.uri, updateAuthority: creator, additionalMetadata: [] };
  const mintLen = getMintLen([ExtensionType.TransferHook, ExtensionType.MetadataPointer]);
  const metaLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  const lamports = await conn.getMinimumBalanceForRentExemption(mintLen + metaLen);
  const raw = input.supply * 10n ** BigInt(input.decimals);
  const creatorAta = ata(creator, mint);
  const ixs: TransactionInstruction[] = [
    SystemProgram.createAccount({ fromPubkey: creator, newAccountPubkey: mint, space: mintLen, lamports, programId: TOKEN_2022 }),
    createInitializeTransferHookInstruction(mint, creator, HOOK_ID, TOKEN_2022),
    createInitializeMetadataPointerInstruction(mint, creator, mint, TOKEN_2022),
    createInitializeMintInstruction(mint, input.decimals, creator, null, TOKEN_2022),
    createInitializeInstruction({
      programId: TOKEN_2022,
      metadata: mint,
      updateAuthority: creator,
      mint,
      mintAuthority: creator,
      name: input.name,
      symbol: input.symbol,
      uri: input.uri,
    }),
    hookInit(creator, mint),
    createAssociatedTokenAccountIdempotentInstruction(creator, creatorAta, creator, mint, TOKEN_2022),
    createMintToInstruction(mint, creatorAta, creator, raw, [], TOKEN_2022),
  ];
  if (input.lockHook) ixs.push(createSetAuthorityInstruction(mint, creator, AuthorityType.TransferHookProgramId, null, [], TOKEN_2022));
  if (input.revokeMint) ixs.push(createSetAuthorityInstruction(mint, creator, AuthorityType.MintTokens, null, [], TOKEN_2022));
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const txs = pack1232(ixs, creator, blockhash);
  for (const tx of txs) {
    if (tx.instructions.some((i) => i.keys.some((k) => k.isSigner && k.pubkey.equals(mint)))) tx.partialSign(mintKp);
  }
  return { mint, txs, lastValidBlockHeight };
}

async function stamp(conn: Connection, payer: PublicKey, txs: Transaction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  for (const tx of txs) {
    tx.feePayer = payer;
    tx.recentBlockhash = blockhash;
  }
  return { txs, lastValidBlockHeight };
}

/** Init the extra account list for a mint that points at Hookium but has none yet. */
export async function buildInitMint(conn: Connection, payer: PublicKey, mint: PublicKey) {
  return stamp(conn, payer, [new Transaction().add(hookInit(payer, mint))]);
}

/** Seal with a fresh random nonce, so keys of an earlier seal are never reused. */
export async function buildSeal(conn: Connection, owner: PublicKey, token: PublicKey, mint: PublicKey, seed: Uint8Array, nonce = crypto.getRandomValues(new Uint8Array(32))) {
  const commit = commitment(seed, { token, nonce, index: 0 });
  return stamp(conn, owner, [new Transaction().add(hookSeal(owner, token, mint, commit, nonce))]);
}

/** A plain transfer (unsealed source). Creates the recipient's account if needed. */
export async function buildSend(conn: Connection, owner: PublicKey, token: PublicKey, mint: PublicKey, decimals: number, to: PublicKey, amount: bigint) {
  const dest = ata(to, mint);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(owner, dest, to, mint, TOKEN_2022),
    hookTransfer(token, mint, dest, owner, amount, decimals),
  );
  return stamp(conn, owner, [tx]);
}

/** What a one-time key signed. The app keeps it so a retry signs the SAME message. */
export type Intent = { kind: "send" | "open"; token: string; index: number; to: string; dest: string; amount: string };

/**
 * A sealed send: two transactions stage the one-time signature, the third
 * verifies it (approve) and makes the transfer in the same transaction.
 */
export async function buildSealedSend(
  conn: Connection,
  owner: PublicKey,
  token: PublicKey,
  mint: PublicKey,
  decimals: number,
  nonce: Uint8Array,
  index: number,
  seed: Uint8Array,
  to: PublicKey,
  amount: bigint,
) {
  const dest = ata(to, mint);
  const next = commitment(seed, { token, nonce, index: index + 1 });
  const sig = sign(seed, { token, nonce, index }, sendHash(token, mint, dest, amount, index, next));
  const txs = [
    ...CHUNKS.map(([a, b]) => new Transaction().add(hookStage(owner, token, a, sig.slice(a, b)))),
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: APPROVE_CU }),
      createAssociatedTokenAccountIdempotentInstruction(owner, dest, to, mint, TOKEN_2022),
      hookApprove(owner, token, dest, amount, next, TAIL_OFFSET, sig.slice(TAIL_OFFSET)),
      hookTransfer(token, mint, dest, owner, amount, decimals),
    ),
  ];
  const intent: Intent = { kind: "send", token: token.toBase58(), index, to: to.toBase58(), dest: dest.toBase58(), amount: amount.toString() };
  return { ...(await stamp(conn, owner, txs)), intent };
}

/** Unseal: the one-time signature names who gets the seal's rent back (the owner). */
export async function buildOpen(conn: Connection, owner: PublicKey, token: PublicKey, mint: PublicKey, nonce: Uint8Array, index: number, seed: Uint8Array) {
  const sig = sign(seed, { token, nonce, index }, openHash(token, mint, owner, index));
  const txs = [
    ...CHUNKS.map(([a, b]) => new Transaction().add(hookStage(owner, token, a, sig.slice(a, b)))),
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: APPROVE_CU }),
      hookOpen(owner, token, owner, TAIL_OFFSET, sig.slice(TAIL_OFFSET)),
    ),
  ];
  const intent: Intent = { kind: "open", token: token.toBase58(), index, to: owner.toBase58(), dest: owner.toBase58(), amount: "0" };
  return { ...(await stamp(conn, owner, txs)), intent };
}

export async function buildCancel(conn: Connection, owner: PublicKey, token: PublicKey) {
  return stamp(conn, owner, [new Transaction().add(hookCancel(owner, token))]);
}

/** Poll a signature until confirmed. */
export async function confirmSig(conn: Connection, sig: string, timeoutMs = 120_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const { value } = await conn.getSignatureStatuses([sig], { searchTransactionHistory: true });
    const st = value[0];
    if (st?.err) throw new Error("Transaction failed: " + JSON.stringify(st.err));
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error("Not confirmed yet. It may still land; check the explorer.");
}
