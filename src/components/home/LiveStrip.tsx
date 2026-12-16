"use client";
import { useStats } from "@/lib/hookium/useStats";
import { CLUSTER } from "@/lib/hookium/constants";
import { n0 } from "@/lib/format";

/** Four live figures read from chain. Before the program is deployed it says so instead of showing zeros as activity. */
export function LiveStrip() {
  const { stats, error } = useStats();
  const deployed = stats?.deployed;
  const cells: [string, string][] = [
    ["Program on " + (CLUSTER === "mainnet" ? "mainnet" : CLUSTER), stats ? (deployed ? "Live" : "Not deployed yet") : error ? "RPC busy" : "Reading"],
    ["Sealed accounts", stats && deployed ? n0(stats.seals.length) : "0"],
    ["Sealed sends", stats && deployed ? n0(stats.sends) : "0"],
    ["Hookium tokens", stats && deployed ? n0(stats.mints) : "0"],
  ];
  return (
    <div className="hero-strip">
      <div className="cells c4">
        {cells.map(([k, v], i) => (
          <div key={k} className="cell">
            <div className="cell-k">
              <span>{k}</span>
              {i === 0 && <span className={deployed ? "live-dot" : "idle-dot"} />}
            </div>
            <div className="cell-v">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
