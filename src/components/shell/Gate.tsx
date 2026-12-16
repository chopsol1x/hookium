"use client";
import { useStats } from "@/lib/hookium/useStats";
import { CLUSTER, HOOK_ID } from "@/lib/hookium/constants";

/** Shown while the program is not deployed on this cluster, so no button pretends to work. */
export function Gate() {
  const { stats } = useStats(60_000);
  if (!stats || stats.deployed) return null;
  return (
    <div className="gate">
      <span className="idle-dot" style={{ marginTop: 7, flex: "none" }} />
      <div>
        <b>The Hookium program is not deployed on {CLUSTER === "mainnet" ? "mainnet" : CLUSTER} yet.</b> Sealing and sealed sends open the moment it is.
        Program id <span className="mono" style={{ fontSize: 12.5 }}>{HOOK_ID.toBase58()}</span>.
      </div>
    </div>
  );
}
