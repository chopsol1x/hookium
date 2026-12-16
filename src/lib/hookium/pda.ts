import { PublicKey } from "@solana/web3.js";
import { ATA_PROGRAM, HOOK_ID, TOKEN_2022 } from "./constants";

const enc = (s: string) => new TextEncoder().encode(s);
const pda = (seeds: Uint8Array[], program: PublicKey) => PublicKey.findProgramAddressSync(seeds, program)[0];

export const metasPda = (mint: PublicKey) => pda([enc("extra-account-metas"), mint.toBytes()], HOOK_ID);
/** Seal of a token ACCOUNT (not a wallet). */
export const sealPda = (tokenAccount: PublicKey) => pda([enc("seal"), tokenAccount.toBytes()], HOOK_ID);

/** Token-2022 associated token account. */
export function ata(owner: PublicKey, mint: PublicKey) {
  return pda([owner.toBytes(), TOKEN_2022.toBytes(), mint.toBytes()], ATA_PROGRAM);
}
