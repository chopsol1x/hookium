"use client";
import type { Connection, Transaction } from "@solana/web3.js";
import type { WalletContextState } from "@solana/wallet-adapter-react";
import { confirmSig } from "./flows";
import { ERRORS } from "./constants";

/** Sign every transaction with one wallet prompt, then send them in order, each confirmed before the next. */
export async function signAndSend(conn: Connection, wallet: WalletContextState, txs: Transaction[], onStep?: (i: number, sig: string) => void) {
  if (!wallet.publicKey) throw new Error("Connect a wallet first");
  let signed: Transaction[];
  if (txs.length > 1 && wallet.signAllTransactions) signed = await wallet.signAllTransactions(txs);
  else if (wallet.signTransaction) {
    signed = [];
    for (const t of txs) signed.push(await wallet.signTransaction(t));
  } else throw new Error("This wallet cannot sign transactions");
  const sigs: string[] = [];
  for (let i = 0; i < signed.length; i++) {
    const sig = await conn.sendRawTransaction(signed[i].serialize(), { skipPreflight: false, maxRetries: 5 });
    await confirmSig(conn, sig);
    sigs.push(sig);
    onStep?.(i, sig);
  }
  return sigs;
}

/** Turns program errors into plain words. */
export function plainError(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  const hex = m.match(/custom program error: (0x[0-9a-f]+)/i)?.[1] ?? m.match(/"Custom":(\d+)/)?.[1];
  if (hex) {
    const code = hex.startsWith("0x") ? parseInt(hex, 16) : Number(hex);
    if (ERRORS[code]) return ERRORS[code];
  }
  if (/User rejected|rejected the request/i.test(m)) return "You declined in your wallet.";
  if (/insufficient|0x1\b/i.test(m)) return "Not enough SOL for fees and rent.";
  return m.length > 220 ? m.slice(0, 220) + "..." : m;
}
