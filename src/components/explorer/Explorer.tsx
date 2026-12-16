"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PageHead } from "@/components/shell/PageHead";
import { Gate } from "@/components/shell/Gate";
import { useStats } from "@/lib/hookium/useStats";
import { loadFeed, type HookEvent } from "@/lib/hookium/read";
import { explorerAddr, explorerTx, HOOK_ID } from "@/lib/hookium/constants";
import { n0, shortAddr } from "@/lib/format";

const LABEL: Record<string, string> = { seal: "Sealed", approve: "Approved", send: "Sealed send", refused: "Refused", cancel: "Cancelled", open: "Unsealed", init: "Mint set up" };

export function Explorer() {
  const { connection } = useConnection();
  const { stats, error } = useStats(30_000);
  const [feed, setFeed] = useState<HookEvent[] | null>(null);
  useEffect(() => {
    if (!stats?.deployed) return;
    loadFeed(connection, 25).then(setFeed).catch(() => setFeed([]));
  }, [connection, stats?.deployed]);

  return (
    <section className="wrap page">
      <PageHead eyebrow="Explorer" title="Every seal, read from chain." lede={<>Accounts owned by the Hookium program <a className="link" href={explorerAddr(HOOK_ID.toBase58())} target="_blank" rel="noreferrer">{shortAddr(HOOK_ID.toBase58(), 6)}</a> and its latest activity. Nothing here is cached or made up.</>} />
      <div style={{ display: "grid", gap: 16 }}>
        <Gate />
        {error && !stats && <div className="note warn">The RPC did not answer: {error}</div>}
        <div className="cells c4">
          {[
            ["Sealed accounts", stats?.deployed ? n0(stats.seals.length) : "0"],
            ["Sealed sends", stats?.deployed ? n0(stats.sends) : "0"],
            ["Tokens with seals", stats?.deployed ? n0(stats.tokens) : "0"],
            ["Hookium mints", stats?.deployed ? n0(stats.mints) : "0"],
          ].map(([k, v]) => (
            <div key={k} className="cell"><div className="cell-k"><span>{k}</span></div><div className="cell-v">{v}</div></div>
          ))}
        </div>
        <div className="hk-panel">
          <div className="feed-head"><span>Seals</span><span className="r">{stats?.deployed ? `${stats.seals.length} total` : ""}</span></div>
          {!stats?.deployed || stats.seals.length === 0 ? (
            <div className="feed-empty"><p className="small">{stats?.deployed ? "No sealed accounts yet." : "Nothing to show until the program is deployed."}</p></div>
          ) : (
            <div className="tbl">
              <div className="trow head" style={{ gridTemplateColumns: "1.2fr 1.2fr 0.6fr 0.6fr 0.8fr" }}><span>Token account</span><span>Mint</span><span>Key</span><span>Sends</span><span>Approval</span></div>
              {stats.seals.slice(0, 200).map((s) => (
                <div key={s.address} className="trow" style={{ gridTemplateColumns: "1.2fr 1.2fr 0.6fr 0.6fr 0.8fr" }}>
                  <a className="link mono" href={explorerAddr(s.token.toBase58())} target="_blank" rel="noreferrer">{shortAddr(s.token.toBase58(), 6)}</a>
                  <a className="link mono" href={explorerAddr(s.mint.toBase58())} target="_blank" rel="noreferrer">{shortAddr(s.mint.toBase58(), 6)}</a>
                  <span className="mono">#{s.index}</span>
                  <span className="mono">{n0(s.sends)}</span>
                  <span className="mono">{s.active ? "Waiting" : "None"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="hk-panel">
          <div className="feed-head"><span>Latest activity</span></div>
          {!feed || feed.length === 0 ? (
            <div className="feed-empty"><p className="small">{stats?.deployed ? (feed ? "No activity yet." : "Reading...") : "Nothing to show until the program is deployed."}</p></div>
          ) : (
            feed.map((e) => (
              <div key={e.sig} className="feed-row" style={{ gridTemplateColumns: "8px 140px 1fr auto" }}>
                <span className="d" style={{ background: e.ok ? "var(--amber)" : "var(--down)" }} />
                <span className="k">{e.kinds.map((k) => LABEL[k] ?? k).join(", ") || (e.ok ? "Call" : "Failed")}</span>
                <span className="t">{e.time ? new Date(e.time * 1000).toLocaleString() : "slot " + e.slot}</span>
                <a className="link mono" href={explorerTx(e.sig)} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>{shortAddr(e.sig, 6)}</a>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
