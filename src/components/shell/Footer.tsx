import Link from "next/link";
import { Mark } from "@/components/brand/Mark";
import { brand } from "@/lib/brand";

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot-in">
        <div>
          <div className="foot-brand">
            <span className="lime"><Mark size={26} /></span>
            <span className="wordmark-k">hookium</span>
          </div>
          <p className="small" style={{ marginTop: 14, maxWidth: 440 }}>{brand.pitch}</p>
          <div className="foot-links">
            <Link href="/vault">Vault</Link>
            <Link href="/create">Create a token</Link>
            <Link href="/explorer">Explorer</Link>
            <Link href="/developers">Developers</Link>
            <a href={brand.repo} target="_blank" rel="noreferrer">Source</a>
            <a href={brand.x} target="_blank" rel="noreferrer">{brand.xHandle}</a>
          </div>
        </div>
        <p className="fine">
          Hookium is open source software you run from your own wallet. It never holds your tokens or your keys. The program is unaudited. Nobody can break Ed25519 today; Hookium adds a hash-based key in front of sealed token balances in case someone can. It does not protect SOL or tokens without the Hookium hook, and Token-2022 does not call hooks on burns. Keep a backup of your Hookium key: without it, sealed tokens cannot move.
        </p>
      </div>
    </footer>
  );
}
