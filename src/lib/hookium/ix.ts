import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { HOOK_ID, TOKEN_2022 } from "./constants";
import { metasPda, sealPda } from "./pda";
import { concat, u64 } from "./wots";

const te = new TextEncoder();
const tag = (t: string) => te.encode(t);
const w = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
const r = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: false });
const s = (pubkey: PublicKey, isWritable: boolean) => ({ pubkey, isSigner: true, isWritable });
const u16 = (v: number) => new Uint8Array([v & 255, v >> 8]);
const ix = (keys: TransactionInstruction["keys"], data: Uint8Array) =>
  new TransactionInstruction({ programId: HOOK_ID, keys, data: Buffer.from(data) });

/** Extra account metas for a mint (anyone may pay). */
export const hookInit = (payer: PublicKey, mint: PublicKey) =>
  ix([s(payer, true), r(mint), w(metasPda(mint)), r(SystemProgram.programId)], tag("hkm_init"));

export const hookSeal = (owner: PublicKey, token: PublicKey, mint: PublicKey, commit: Uint8Array, nonce: Uint8Array) =>
  ix([s(owner, true), r(token), r(mint), w(sealPda(token)), r(SystemProgram.programId)], concat(tag("hkm_seal"), commit, nonce));

export const hookStage = (owner: PublicKey, token: PublicKey, offset: number, bytes: Uint8Array) =>
  ix([s(owner, false), r(token), w(sealPda(token))], concat(tag("hkm_stag"), u16(offset), bytes));

export const hookApprove = (
  owner: PublicKey,
  token: PublicKey,
  dest: PublicKey,
  amount: bigint,
  next: Uint8Array,
  offset: number,
  tail: Uint8Array,
) => ix([s(owner, false), r(token), w(sealPda(token))], concat(tag("hkm_appr"), dest.toBytes(), u64(amount), next, u16(offset), tail));

export const hookCancel = (owner: PublicKey, token: PublicKey) => ix([s(owner, false), r(token), w(sealPda(token))], tag("hkm_cncl"));

export const hookOpen = (owner: PublicKey, token: PublicKey, recipient: PublicKey, offset: number, tail: Uint8Array) =>
  ix([s(owner, true), r(token), w(sealPda(token)), w(recipient)], concat(tag("hkm_open"), u16(offset), tail));

/** TransferChecked on a Hookium mint, with the hook's extra accounts. */
export function hookTransfer(source: PublicKey, mint: PublicKey, dest: PublicKey, owner: PublicKey, amount: bigint, decimals: number) {
  const raw = new Uint8Array(10);
  raw[0] = 12;
  new DataView(raw.buffer).setBigUint64(1, amount, true);
  raw[9] = decimals;
  return new TransactionInstruction({
    programId: TOKEN_2022,
    keys: [w(source), r(mint), w(dest), s(owner, false), w(sealPda(source)), r(HOOK_ID), r(metasPda(mint))],
    data: Buffer.from(raw),
  });
}
