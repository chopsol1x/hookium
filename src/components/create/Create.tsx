"use client";
import { useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PageHead } from "@/components/shell/PageHead";
import { Gate } from "@/components/shell/Gate";
import { buildCreateToken } from "@/lib/hookium/flows";
import { plainError, signAndSend } from "@/lib/hookium/run";
import { explorerAddr } from "@/lib/hookium/constants";
import { useStats } from "@/lib/hookium/useStats";
import { rememberMint } from "@/lib/hookium/chainIndex";

export function Create() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const { stats } = useStats(60_000);
  const [f, setF] = useState({ name: "", symbol: "", uri: "", decimals: "6", supply: "1000000000", lockHook: true, revokeMint: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mint, setMint] = useState("");
  const set = (k: string, v: string | boolean) => setF((o) => ({ ...o, [k]: v }));

  const go = async () => {
    setErr("");
    setMint("");
    try {
      if (!f.name.trim() || f.name.length > 32) throw new Error("Name: 1 to 32 characters");
      if (!/^[A-Za-z0-9]{1,10}$/.test(f.symbol)) throw new Error("Symbol: 1 to 10 letters or digits");
      const decimals = Number(f.decimals);
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 9) throw new Error("Decimals: 0 to 9");
      if (!/^\d{1,15}$/.test(f.supply) || BigInt(f.supply) === 0n) throw new Error("Supply: a whole number");
      if (f.uri && !/^https:\/\//.test(f.uri)) throw new Error("Metadata URI must start with https://");
      setBusy(true);
      const b = await buildCreateToken(connection, wallet.publicKey!, {
        name: f.name.trim(),
        symbol: f.symbol.toUpperCase(),
        uri: f.uri.trim(),
        decimals,
        supply: BigInt(f.supply),
        lockHook: f.lockHook,
        revokeMint: f.revokeMint,
      });
      await signAndSend(connection, wallet, b.txs);
      setMint(b.mint.toBase58());
      rememberMint(b.mint.toBase58());
    } catch (e) {
      setErr(plainError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="wrap page">
      <PageHead eyebrow="Create a token" title="A token with the lock built in." lede="A Token-2022 mint whose transfer hook is Hookium, with name, symbol and supply. Every holder can seal their account from the vault." />
      <div style={{ display: "grid", gap: 16, maxWidth: 760 }}>
        <Gate />
        <div className="hk-panel" style={{ padding: 22, display: "grid", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <label className="field"><span className="label">Name</span><input className="input" value={f.name} maxLength={32} onChange={(e) => set("name", e.target.value)} placeholder="My Token" /></label>
            <label className="field"><span className="label">Symbol</span><input className="input" value={f.symbol} maxLength={10} onChange={(e) => set("symbol", e.target.value)} placeholder="MYT" /></label>
            <label className="field"><span className="label">Supply (whole tokens)</span><input className="input" value={f.supply} onChange={(e) => set("supply", e.target.value.replace(/\D/g, ""))} /></label>
            <label className="field"><span className="label">Decimals</span><input className="input" value={f.decimals} onChange={(e) => set("decimals", e.target.value.replace(/\D/g, ""))} /></label>
          </div>
          <label className="field"><span className="label">Metadata URI (optional, https JSON with your image)</span><input className="input" value={f.uri} onChange={(e) => set("uri", e.target.value)} placeholder="https://..." /></label>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <input type="checkbox" checked={f.lockHook} onChange={(e) => set("lockHook", e.target.checked)} style={{ marginTop: 4, accentColor: "var(--amber)" }} />
            <span className="small"><b style={{ color: "var(--ink)" }}>Lock the hook forever.</b> Removes the hook authority, so nobody, you included, can point this mint away from Hookium and switch holders&apos; seals off.</span>
          </label>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <input type="checkbox" checked={f.revokeMint} onChange={(e) => set("revokeMint", e.target.checked)} style={{ marginTop: 4, accentColor: "var(--amber)" }} />
            <span className="small"><b style={{ color: "var(--ink)" }}>Fixed supply.</b> Removes the mint authority after minting the supply to you.</span>
          </label>
          {wallet.publicKey ? (
            <button className="btn btn-amber" disabled={busy || stats?.deployed === false} onClick={go}>{busy ? "Creating" : "Create token"}</button>
          ) : (
            <button className="btn btn-amber" onClick={() => setVisible(true)}>Connect</button>
          )}
          {err && <p className="err">{err}</p>}
          {mint && (
            <div className="note ok">
              Created. Mint <a className="link" href={explorerAddr(mint)} target="_blank" rel="noreferrer">{mint}</a>. <Link className="link" href="/vault">Seal your account in the vault</Link>.
            </div>
          )}
          <p className="fine">Costs only Solana rent and network fees, paid by your wallet. Hookium takes no fee.</p>
        </div>
      </div>
    </section>
  );
}
