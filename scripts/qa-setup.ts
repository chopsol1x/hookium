// Prepares a funded QA wallet on the LOCAL chain and prints the values the injected qa-wallet.js needs.
// usage: NEXT_PUBLIC_CLUSTER=localnet npx tsx scripts/qa-setup.ts
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { writeFileSync } from "node:fs";
import { RPC_URL } from "../src/lib/hookium/constants";

const conn = new Connection(RPC_URL, "confirmed");
async function main() {
const kp = Keypair.generate();
const sig = await conn.requestAirdrop(kp.publicKey, 20 * LAMPORTS_PER_SOL);
await conn.confirmTransaction(sig, "confirmed");
const out = { seed: Array.from(kp.secretKey.slice(0, 32)), pub: Array.from(kp.publicKey.toBytes()), address: kp.publicKey.toBase58() };
writeFileSync(process.env.OUT ?? "qa-wallet.json", JSON.stringify(out));
console.log(out.address);
}
main();
