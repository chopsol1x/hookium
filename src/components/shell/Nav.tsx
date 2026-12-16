"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Mark } from "@/components/brand/Mark";
import { shortAddr } from "@/lib/format";
import { brand } from "@/lib/brand";

export const NAV = [
  { href: "/vault", label: "Vault" },
  { href: "/create", label: "Create a token" },
  { href: "/explorer", label: "Explorer" },
  { href: "/developers", label: "Developers" },
];

export function Nav() {
  const path = usePathname();
  const { publicKey, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const home = (e: React.MouseEvent) => {
    setOpen(false);
    if (path !== "/" || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cur = (h: string) => path.startsWith(h);
  return (
    <header className="nav">
      <div className="wrap nav-in">
        <Link href="/" onClick={home} className="nav-brand" aria-label="Hookium home">
          <span className="lime"><Mark size={30} /></span>
          <span className="wordmark-k">hookium</span>
        </Link>
        <nav className="nav-links">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={cur(n.href) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="nav-end">
          <a href={brand.x} target="_blank" rel="noreferrer" className="nav-x" aria-label={`Hookium on X ${brand.xHandle}`}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
          </a>
          {publicKey ? (
            <button onClick={() => disconnect()} title="Disconnect" className="nav-ca">{shortAddr(publicKey.toBase58())}</button>
          ) : (
            <button onClick={() => setVisible(true)} className="btn btn-amber btn-sm">Connect</button>
          )}
          <button className="nav-menu nav-x" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d={open ? "M3 3l10 10M13 3L3 13" : "M2 5h12M2 11h12"} /></svg>
          </button>
        </div>
      </div>
      {open && (
        <div className="wrap nav-sheet">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={cur(n.href) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
