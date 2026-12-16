import { PublicKey } from "@solana/web3.js";
import { SEAL } from "./constants";

export type Seal = {
  address: string;
  token: PublicKey;
  mint: PublicKey;
  commit: Uint8Array;
  index: number;
  active: boolean;
  dest: PublicKey;
  amount: bigint;
  sealedSlot: bigint;
  sends: bigint;
  lastSlot: bigint;
  sealedBy: PublicKey;
  nonce: Uint8Array;
};

const DISC = new TextEncoder().encode("hkmseal1");

export function decodeSeal(address: string, d: Uint8Array): Seal | null {
  if (d.length < SEAL.len || !DISC.every((b, i) => d[i] === b)) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const key = (o: number) => new PublicKey(d.slice(o, o + 32));
  return {
    address,
    token: key(SEAL.token),
    mint: key(SEAL.mint),
    commit: d.slice(SEAL.commit, SEAL.commit + 32),
    index: v.getUint32(SEAL.index, true),
    active: d[SEAL.active] === 1,
    dest: key(SEAL.dest),
    amount: v.getBigUint64(SEAL.amount, true),
    sealedSlot: v.getBigUint64(SEAL.sealedSlot, true),
    sends: v.getBigUint64(SEAL.sends, true),
    lastSlot: v.getBigUint64(SEAL.lastSlot, true),
    sealedBy: key(SEAL.sealedBy),
    nonce: d.slice(SEAL.nonce, SEAL.nonce + 32),
  };
}
