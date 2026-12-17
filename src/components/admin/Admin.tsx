"use client";
import { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PageHead } from "@/components/shell/PageHead";
import { ADMIN, buildCaMemo, isMint, parseAddr, useCA } from "@/lib/hookium/ca";
import { signAndSend, plainError } from "@/lib/hookium/run";
import { CLUSTER } from "@/lib/hookium/constants";
import { shortAddr } from "@/lib/format";

type Msg = { kind: "ok" | "err" | "info"; text: string } | null;

/** Owner-only page (not linked anywhere): puts the $HOOKIUM contract address on the site with one signed memo. */
export function Admin() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const { st, reload } = useCA();
  const [ca, setCa] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const me = wallet.publicKey;
  const isAdmin = !!(ADMIN && me && me.equals(ADMIN));

  const put = async (value: string) => {
    if (!ADMIN || !isAdmin) return;
    setBusy(true);
    try {
      if (value !== "none") {
        const pk = parseAddr(value);
        if (!pk) throw new Error("That is not a Solana address.");
        setMsg({ kind: "info", text: "Checking the address on chain..." });
        if (!(await isMint(connection, pk))) throw new Error("That address is not a token mint on " + (CLUSTER === "mainnet" ? "mainnet" : CLUSTER) + ". Paste the coin's contract address (its mint).");
        value = pk.toBase58();
      }
      setMsg({ kind: "info", text: "Check your wallet." });
      await signAndSend(connection, wallet, [await buildCaMemo(connection, ADMIN, value)]);
      setMsg({ kind: "ok", text: value === "none" ? "Removed. The site no longer shows a contract address." : "Done. The site now shows this contract address for every visitor." });
      setCa("");
      reload();
    } catch (e) {
      setMsg({ kind: "err", text: plainError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="wrap page">
      <PageHead eyebrow="Admin" title={<>Contract address.</>} lede="Put the $HOOKIUM contract address on the site. Your admin wallet signs it once as a short memo on Solana, and every visitor's browser reads the newest one from chain. No server, no password." />
      <div style={{ display: "grid", gap: 16, maxWidth: 820 }}>
        <div className="hk-panel" style={{ padding: 20, display: "grid", gap: 10 }}>
          <span className="label">On the site now</span>
          <div className="kv">
            <span className="v" style={{ whiteSpace: "normal", wordBreak: "break-all" }}>{st === null ? "Reading..." : st.ca ?? "No contract address yet"}</span>
          </div>
          {st?.source === "build" && <p className="fine">Set in the site&apos;s build settings. A memo from the admin wallet replaces it.</p>}
        </div>

        {!ADMIN ? (
          <div className="note warn">No admin wallet is set for this site yet. Its address goes in the site&apos;s build settings (NEXT_PUBLIC_ADMIN); after that, this page works for that wallet only.</div>
        ) : !me ? (
          <div className="hk-panel" style={{ padding: 24, display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
            <p className="body">Connect the admin wallet ({shortAddr(ADMIN.toBase58())}).</p>
            <button className="btn btn-amber" onClick={() => setVisible(true)}>Connect</button>
          </div>
        ) : !isAdmin ? (
          <div className="note warn">This wallet ({shortAddr(me.toBase58())}) is not the admin. Connect {shortAddr(ADMIN.toBase58())}.</div>
        ) : (
          <div className="hk-panel" style={{ padding: 20, display: "grid", gap: 14 }}>
            <div className="field">
              <span className="label">Contract address</span>
              <input className="input" placeholder="The coin's mint address" value={ca} onChange={(e) => setCa(e.target.value)} spellCheck={false} autoComplete="off" />
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <button className="btn btn-amber" disabled={busy || !ca.trim()} onClick={() => put(ca.trim())}>Put on site</button>
              {st?.ca && (
                <button className="btn btn-text" disabled={busy} onClick={() => put("none")}>Remove from site</button>
              )}
            </div>
            <p className="fine">One network fee, about 0.000005 SOL. Visitors see the change when they next open the site. Keep this wallet safe: whoever holds it can change the address shown.</p>
          </div>
        )}
        {msg && <div className={`note ${msg.kind === "ok" ? "ok" : msg.kind === "err" ? "warn" : ""}`}>{msg.text}</div>}
      </div>
    </section>
  );
}
