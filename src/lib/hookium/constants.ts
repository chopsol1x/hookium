import { PublicKey } from "@solana/web3.js";

export type Cluster = "devnet" | "mainnet" | "localnet";

export const CLUSTER: Cluster = (process.env.NEXT_PUBLIC_CLUSTER as Cluster) || "mainnet";

const DEFAULT_RPC: Record<Cluster, string> = {
  devnet: "https://api.devnet.solana.com",
  mainnet: "https://solana-rpc.publicnode.com",
  localnet: "http://127.0.0.1:9101",
};

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || DEFAULT_RPC[CLUSTER];

export const HOOK_ID = new PublicKey(process.env.NEXT_PUBLIC_HOOK_ID || "DoYz4houXSKYbPsFSZB3Nx8wCdrNVFsnfPyEm2G5Eytm");
export const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/** Winternitz parameters (must match programs/hookium). */
export const WOTS = { n: 32, w: 16, len1: 64, len2: 3, len: 67, sigLen: 2144 } as const;
/** Signature bytes staged per transaction, then the rest rides with the approval. */
export const CHUNKS = [
  [0, 960],
  [960, 1920],
] as const;
export const TAIL_OFFSET = 1920;

/** Seal account layout offsets (public format). */
export const SEAL = {
  len: 2384,
  token: 8,
  mint: 40,
  commit: 72,
  index: 104,
  bump: 108,
  active: 109,
  dest: 112,
  amount: 144,
  sealedSlot: 152,
  sends: 160,
  lastSlot: 168,
  sealedBy: 176,
  nonce: 208,
  sig: 240,
} as const;

/** Compute units requested for the approve + transfer transaction. */
export const APPROVE_CU = 400_000;

export const ERRORS: Record<number, string> = {
  0x484b0001: "Not called inside a transfer",
  0x484b0002: "Wrong mint",
  0x484b0003: "This mint does not use the Hookium hook",
  0x484b0004: "You are not the owner of this token account",
  0x484b0005: "Wrong seal account",
  0x484b0006: "Sealed: this transfer has no matching one-time approval",
  0x484b0007: "One-time signature does not match the sealed key",
  0x484b0008: "Bad instruction data",
  0x484b0009: "No approval to cancel",
};

function clusterParam() {
  return CLUSTER === "mainnet" ? "" : CLUSTER === "devnet" ? "?cluster=devnet" : "?cluster=custom&customUrl=" + encodeURIComponent(RPC_URL);
}
export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}${clusterParam()}`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}${clusterParam()}`;
