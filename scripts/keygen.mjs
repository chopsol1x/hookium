// Generates Solana keypair files (64-byte JSON arrays) and prints ONLY the public keys.
// usage: node keygen.mjs <dir> name1 name2 ...
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(buf) {
  let n = BigInt("0x" + Buffer.from(buf).toString("hex"));
  let s = "";
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = "1" + s; else break; }
  return s;
}
const [dir, ...names] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
for (const name of names) {
  const file = join(dir, name + ".json");
  let pub;
  if (existsSync(file)) {
    pub = Buffer.from(JSON.parse(readFileSync(file, "utf8")).slice(32));
  } else {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const d = Buffer.from(privateKey.export({ format: "jwk" }).d, "base64url");
    pub = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url");
    writeFileSync(file, JSON.stringify([...d, ...pub]), { mode: 0o600 });
  }
  console.log(name, b58(pub));
}
