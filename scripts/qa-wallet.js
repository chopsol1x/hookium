// Injected test wallet (Wallet Standard) that really signs with a LOCAL test key via WebCrypto Ed25519.
// Only for QA against the local chain. __QA_SEED__ / __QA_PUB__ are replaced before injection.
(() => {
  const SEED = new Uint8Array(__QA_SEED__);
  const PUB = new Uint8Array(__QA_PUB__);
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const b58 = (buf) => {
    let n = 0n;
    for (const b of buf) n = n * 256n + BigInt(b);
    let s = "";
    while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
    for (const b of buf) { if (b === 0) s = "1" + s; else break; }
    return s;
  };
  const address = b58(PUB);
  const pkcs8 = new Uint8Array([0x30,0x2e,0x02,0x01,0x00,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x04,0x22,0x04,0x20, ...SEED]);
  const keyP = crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
  const len = (b, o) => { let l = 0, s = 0; for (;;) { const e = b[o + s]; l |= (e & 0x7f) << (s * 7); s++; if (!(e & 0x80)) break; } return [l, s]; };
  async function signTx(bytes) {
    const tx = new Uint8Array(bytes);
    const [n, s] = len(tx, 0);
    const msgStart = s + n * 64;
    const msg = tx.slice(msgStart);
    let o = msg[0] & 0x80 ? 1 : 0;
    o += 3;
    const [nk, ks] = len(msg, o);
    o += ks;
    let idx = -1;
    for (let i = 0; i < nk; i++) {
      const k = msg.slice(o + 32 * i, o + 32 * i + 32);
      if (k.every((x, j) => x === PUB[j])) { idx = i; break; }
    }
    if (idx < 0 || idx >= n) throw new Error("QA wallet is not a signer of this transaction");
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", await keyP, msg));
    tx.set(sig, s + idx * 64);
    window.__qaSigned = (window.__qaSigned || 0) + 1;
    return tx;
  }
  const account = { address, publicKey: PUB, chains: ["solana:mainnet", "solana:devnet", "solana:localnet"], features: ["solana:signTransaction"], label: "QA" };
  let accounts = [];
  const listeners = {};
  const wallet = {
    version: "1.0.0",
    name: "QA Test Wallet",
    icon: "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#fff"/></svg>'),
    chains: ["solana:mainnet", "solana:devnet", "solana:localnet"],
    get accounts() { return accounts; },
    features: {
      "standard:connect": { version: "1.0.0", connect: async () => { accounts = [account]; (listeners.change || []).forEach((f) => f({ accounts })); return { accounts }; } },
      "standard:disconnect": { version: "1.0.0", disconnect: async () => { accounts = []; (listeners.change || []).forEach((f) => f({ accounts })); } },
      "standard:events": { version: "1.0.0", on: (ev, f) => { (listeners[ev] ||= []).push(f); return () => { listeners[ev] = listeners[ev].filter((x) => x !== f); }; } },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0],
        signTransaction: async (...inputs) => Promise.all(inputs.map(async (i) => ({ signedTransaction: await signTx(i.transaction) }))),
      },
    },
  };
  const register = ({ register }) => register(wallet);
  window.addEventListener("wallet-standard:app-ready", (e) => register(e.detail));
  try { window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register })); } catch {}
})();
