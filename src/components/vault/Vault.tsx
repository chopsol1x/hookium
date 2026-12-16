"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PageHead } from "@/components/shell/PageHead";
import { Gate } from "@/components/shell/Gate";
import { loadHoldings, type Holding } from "@/lib/hookium/read";
import { buildCancel, buildInitMint, buildOpen, buildSeal, buildSealedSend, buildSend } from "@/lib/hookium/flows";
import { commitment, fromHex, toHex } from "@/lib/hookium/wots";
import { clearIntent, downloadKey, fingerprint, loadIntent, loadKey, newKey, saveIntent, saveKey } from "@/lib/hookium/key";
import { plainError, signAndSend } from "@/lib/hookium/run";
import { explorerAddr, explorerTx } from "@/lib/hookium/constants";
import { useStats } from "@/lib/hookium/useStats";
import { fmtUnits, parseUnits, shortAddr } from "@/lib/format";
import { ata } from "@/lib/hookium/pda";

type Msg = { kind: "ok" | "err" | "info"; text: string; sig?: string } | null;

function KeyPanel({ seed, setSeed }: { seed: Uint8Array | null; setSeed: (s: Uint8Array | null) => void }) {
  const [imp, setImp] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  if (seed)
    return (
      <div className="hk-panel" style={{ padding: 20, display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div className="kv">
            <span className="k">Hookium key in this browser</span>
            <span className="v lime">{fingerprint(seed)}</span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-ghost btn-sm" onClick={() => (downloadKey(seed), setSaved(true))}>{saved ? "Downloaded" : "Download backup"}</button>
            <button
              className="btn btn-text btn-sm"
              onClick={() => {
                if (confirm("Remove the Hookium key from this browser? Sealed tokens cannot move without it. Make sure you have the backup.")) {
                  localStorage.removeItem("hookium:key");
                  setSeed(null);
                }
              }}
            >
              Remove from browser
            </button>
          </div>
        </div>
        <p className="fine">The key never leaves this browser. Every one-time key of every account you seal comes from it. Keep the backup offline: without it, sealed tokens cannot move.</p>
      </div>
    );
  return (
    <div className="hk-panel" style={{ padding: 20, display: "grid", gap: 16 }}>
      <div style={{ display: "grid", gap: 6 }}>
        <h2 className="h3">Your Hookium key</h2>
        <p className="small">A random 32-byte secret made here, separate from your wallet. It is not derived from a wallet signature on purpose: whoever breaks a wallet key could recreate anything derived from it.</p>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          className="btn btn-amber"
          onClick={() => {
            const k = newKey();
            saveKey(k);
            downloadKey(k);
            setSeed(k);
          }}
        >
          Make a new key
        </button>
      </div>
      <div className="field">
        <span className="label">Or restore from your backup</span>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input className="input" style={{ flex: "1 1 320px" }} placeholder="64 hex characters" value={imp} onChange={(e) => setImp(e.target.value)} />
          <button
            className="btn btn-ghost"
            onClick={() => {
              try {
                const k = fromHex(imp);
                saveKey(k);
                setSeed(k);
                setErr("");
              } catch (e) {
                setErr(String((e as Error).message));
              }
            }}
          >
            Restore
          </button>
        </div>
        {err && <span className="err">{err}</span>}
      </div>
    </div>
  );
}

function Row({ h, seed, busy, run }: { h: Holding; seed: Uint8Array | null; busy: boolean; run: (label: string, f: () => Promise<void>) => void }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [to, setTo] = useState("");
  const [amt, setAmt] = useState("");
  const [open, setOpen] = useState(false);
  const seal = h.seal;
  const token = h.token.toBase58();
  const keyOk = useMemo(() => (seal && seed ? toHex(commitment(seed, { token: h.token, nonce: seal.nonce, index: seal.index })) === toHex(seal.commit) : false), [seal, seed, h.token]);
  const intent = loadIntent(token);
  const pending = seal && intent && intent.index === seal.index ? intent : null;

  const send = () =>
    run("Send", async () => {
      const owner = wallet.publicKey!;
      let dest: PublicKey;
      try {
        dest = new PublicKey(to.trim());
      } catch {
        throw new Error("That is not a Solana address");
      }
      const amount = parseUnits(amt, h.decimals);
      if (amount <= 0n || amount > h.amount) throw new Error("Amount is more than this account holds");
      if (!seal) {
        await signAndSend(connection, wallet, (await buildSend(connection, owner, h.token, h.mint, h.decimals, dest, amount)).txs);
        setAmt("");
        return;
      }
      if (!seed || !keyOk) throw new Error("This browser's Hookium key does not match this seal");
      const destAta = ata(dest, h.mint).toBase58();
      if (pending && (pending.dest !== destAta || pending.amount !== amount.toString()))
        throw new Error(`Key #${seal.index} already signed a send of ${fmtUnits(BigInt(pending.amount), h.decimals)} to ${shortAddr(pending.dest)}. Finish that one (Resume) so the key signs only one message.`);
      const b = await buildSealedSend(connection, owner, h.token, h.mint, h.decimals, seal.nonce, seal.index, seed, dest, amount);
      saveIntent(b.intent);
      await signAndSend(connection, wallet, b.txs);
      clearIntent(token);
      setAmt("");
    });

  const resume = () =>
    run("Resume", async () => {
      if (!pending || !seal || !seed) return;
      if (pending.kind === "open") {
        const b = await buildOpen(connection, wallet.publicKey!, h.token, h.mint, seal.nonce, seal.index, seed);
        await signAndSend(connection, wallet, b.txs);
      } else {
        const b = await buildSealedSend(connection, wallet.publicKey!, h.token, h.mint, h.decimals, seal.nonce, seal.index, seed, new PublicKey(pending.to), BigInt(pending.amount));
        await signAndSend(connection, wallet, b.txs);
      }
      clearIntent(token);
    });

  return (
    <div style={{ borderBottom: "1px solid var(--line-2)" }}>
      <div className="hk-row" style={{ borderBottom: 0 }}>
        <div className="kv">
          <span className="k">{h.name || "Hookium token"}</span>
          <span className="v">
            {h.symbol ? "$" + h.symbol : shortAddr(h.mint.toBase58())}{" "}
            <a className="link muted" href={explorerAddr(token)} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>{shortAddr(token)}</a>
          </span>
        </div>
        <div className="kv">
          <span className="k">Balance</span>
          <span className="v">{fmtUnits(h.amount, h.decimals)}</span>
        </div>
        <div className="kv">
          <span className="k">Status</span>
          <span className="v" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {seal ? <span className="tag sealed">Sealed · key #{seal.index}</span> : <span className="tag">Open</span>}
            {seal?.active && <span className="tag">Approval waiting</span>}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {!h.metasReady && (
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run("Set up mint", async () => void (await signAndSend(connection, wallet, (await buildInitMint(connection, wallet.publicKey!, h.mint)).txs)))}>
              Set up mint
            </button>
          )}
          {!seal && h.metasReady && (
            <button
              className="btn btn-amber btn-sm"
              disabled={busy || !seed}
              title={seed ? "" : "Make or restore a Hookium key first"}
              onClick={() => run("Seal", async () => void (await signAndSend(connection, wallet, (await buildSeal(connection, wallet.publicKey!, h.token, h.mint, seed!)).txs)))}
            >
              Seal
            </button>
          )}
          {pending && (
            <button className="btn btn-amber btn-sm" disabled={busy} onClick={resume}>Resume {pending.kind === "open" ? "unseal" : "send"}</button>
          )}
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Send"}</button>
          {seal?.active && (
            <button className="btn btn-text btn-sm" disabled={busy} onClick={() => run("Cancel approval", async () => void (await signAndSend(connection, wallet, (await buildCancel(connection, wallet.publicKey!, h.token)).txs)))}>
              Cancel approval
            </button>
          )}
          {seal && (
            <button
              className="btn btn-text btn-sm"
              disabled={busy || !keyOk || !!(pending && pending.kind !== "open")}
              onClick={() =>
                run("Unseal", async () => {
                  const b = await buildOpen(connection, wallet.publicKey!, h.token, h.mint, seal.nonce, seal.index, seed!);
                  saveIntent(b.intent);
                  await signAndSend(connection, wallet, b.txs);
                  clearIntent(token);
                })
              }
            >
              Unseal
            </button>
          )}
        </div>
      </div>
      {seal && seed && !keyOk && <p className="err" style={{ padding: "0 20px 16px" }}>The Hookium key in this browser is not the one that sealed this account. Restore the right backup to move these tokens.</p>}
      {open && (
        <div style={{ padding: "0 20px 20px", display: "grid", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) auto", gap: 10 }}>
            <input className="input" placeholder="Recipient wallet address" value={to} onChange={(e) => setTo(e.target.value)} />
            <input className="input" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" />
            <button className="btn btn-amber" disabled={busy || !to || !amt} onClick={send}>{seal ? "Sign and send" : "Send"}</button>
          </div>
          <p className="fine">
            {seal
              ? `Sealed: your wallet signs 3 transactions at once. Key #${seal.index} signs this exact amount and recipient, then the seal moves to key #${seal.index + 1}.`
              : "Open account: a plain Token-2022 transfer. Seal it to require a one-time key."}
          </p>
        </div>
      )}
    </div>
  );
}

export function Vault() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const { stats } = useStats(60_000);
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [list, setList] = useState<Holding[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => setSeed(loadKey()), []);

  const refresh = useCallback(async () => {
    if (!wallet.publicKey) return setList(null);
    try {
      setList(await loadHoldings(connection, wallet.publicKey));
    } catch (e) {
      setMsg({ kind: "err", text: "Could not read your token accounts: " + plainError(e) });
    }
  }, [connection, wallet.publicKey]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = (label: string, f: () => Promise<void>) => {
    setBusy(true);
    setMsg({ kind: "info", text: label + ": check your wallet." });
    f()
      .then(() => setMsg({ kind: "ok", text: label + ": done." }))
      .catch((e) => setMsg({ kind: "err", text: plainError(e) }))
      .finally(() => (setBusy(false), refresh()));
  };

  const live = stats?.deployed !== false;
  return (
    <section className="wrap page">
      <PageHead
        eyebrow="Vault"
        title={<>Seal what you hold.</>}
        lede="Your Hookium token accounts, their seals, and sealed sends. Everything is signed in your wallet and read from chain."
      />
      <div style={{ display: "grid", gap: 16, maxWidth: 1000 }}>
        <Gate />
        <KeyPanel seed={seed} setSeed={setSeed} />
        {!wallet.publicKey ? (
          <div className="hk-panel" style={{ padding: 24, display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
            <p className="body">Connect a wallet to see its Hookium token accounts.</p>
            <button className="btn btn-amber" onClick={() => setVisible(true)}>Connect</button>
          </div>
        ) : (
          <div className="hk-panel">
            <div className="feed-head">
              <span>Hookium token accounts</span>
              <button className="r" onClick={refresh}>Refresh</button>
            </div>
            {list === null ? (
              <div className="feed-empty"><p className="small">Reading your accounts...</p></div>
            ) : list.length === 0 ? (
              <div className="feed-empty">
                <p className="body">No tokens that use the Hookium hook in this wallet yet.</p>
                <p className="small">Hold a Hookium token, or make one on the Create page.</p>
              </div>
            ) : (
              <fieldset disabled={!live} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
                {list.map((h) => <Row key={h.token.toBase58()} h={h} seed={seed} busy={busy} run={run} />)}
              </fieldset>
            )}
          </div>
        )}
        {msg && (
          <div className={`note ${msg.kind === "ok" ? "ok" : msg.kind === "err" ? "warn" : ""}`}>
            {msg.text} {msg.sig && <a className="link" href={explorerTx(msg.sig)} target="_blank" rel="noreferrer">View</a>}
          </div>
        )}
      </div>
    </section>
  );
}
