"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_URL } from "@/lib/hookium/constants";

/** Drops web3.js's custom `solana-client` header: some RPCs (and local validators) refuse it in CORS preflight. */
const plainFetch: typeof fetch = (input, init) => {
  const h = new Headers(init?.headers);
  h.delete("solana-client");
  return fetch(input, { ...init, headers: h });
};

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed", fetch: plainFetch }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
