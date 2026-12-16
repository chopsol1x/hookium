"use client";
import { useConnection } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";
import { loadStats, type Stats } from "./read";

/** Live program state from chain. `null` while loading; `error` when the RPC refused. */
export function useStats(refreshMs = 30_000) {
  const { connection } = useConnection();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const go = () =>
      loadStats(connection)
        .then((s) => live && (setStats(s), setError(null)))
        .catch((e) => live && setError(String(e?.message ?? e)));
    go();
    const id = setInterval(go, refreshMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [connection, refreshMs]);
  return { stats, error };
}
