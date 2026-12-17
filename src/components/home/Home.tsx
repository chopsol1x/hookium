import Link from "next/link";
import { LiveStrip } from "./LiveStrip";
import { Dive } from "./Dive";
import { CaLine } from "./CaLine";
import { brand } from "@/lib/brand";

function Sec({ n, label, title, lede, children }: { n: string; label: string; title: React.ReactNode; lede?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="wrap section">
      <div className="sec reveal">
        <div className="sec-head">
          <div className="sec-idx"><b>{n}</b>{label}</div>
          <div className="sec-title">
            <h2 className="h2">{title}</h2>
            {lede && <p className="lede">{lede}</p>}
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}

const REFUSED = [
  ["The owner's own wallet signature", "A plain transfer from a sealed account fails, even when the real owner signs it."],
  ["A delegate", "Approve a delegate and its transfer still fails: the hook checks the account, not who signs."],
  ["The wrong Hookium key", "A one-time signature from any other key does not match the sealed key and is refused."],
  ["A replayed signature", "Each key works once. After a send it is gone and the next key takes over."],
  ["A different amount", "An approval for 50 cannot move 60. The amount is inside the signed message."],
  ["A different destination", "An approval names one token account. Sending anywhere else fails."],
];

const FAQ = [
  ["Can anyone break Solana wallets today?", "No. Nobody has a quantum computer that can run Shor's algorithm against Ed25519. Hookium is for holders who want a second, hash-based lock in place before that changes, and for teams who want their token to offer it."],
  ["What exactly is quantum-safe here?", "The one-time signatures. They are Winternitz signatures over SHA-256, and their security rests only on the hash function. The best known quantum attack on SHA-256 is Grover's search, which leaves 128-bit security. Your wallet and SOL still use Ed25519."],
  ["Why three transactions for one send?", "A one-time signature is 2,144 bytes and a Solana transaction carries at most 1,232. Two transactions stage the signature, the third verifies it and makes the transfer. Your wallet asks once for all three."],
  ["What if I lose my Hookium key?", "Then tokens in your sealed accounts cannot move, by anyone. That is the point of the lock, so download the key when you make it and keep a copy offline."],
  ["What if my wallet key is stolen?", "The thief cannot move sealed tokens or unseal the account without your Hookium key. Token-2022 does not call hooks on burns, so they could burn sealed tokens; they cannot take them."],
  ["Does it work with any token?", "With tokens whose mint points its transfer hook at the Hookium program. Make a new one on the Create page in one flow, or point an existing Token-2022 mint at it if you hold its hook authority."],
  ["Can a token creator switch the hook off later?", "Not if they lock it. The Create page removes the hook authority by default, so the mint can never be pointed away from Hookium."],
  ["Can I trade a Hookium token on a DEX?", "Pools hold unsealed accounts, so trades work wherever a venue supports Token-2022 transfer hooks. Support differs by venue. Seal the account you hold for the long term."],
  ["Is it audited?", "Not yet. The program is open source and every rule on this page is checked by its test suite on a local chain. An independent audit comes first from $HOOKIUM creator fees."],
];

export function Home() {
  return (
    <>
      <Dive />
      <section className="k-hero">
        <div className="wrap">
          <div className="k-hero-grid">
            <div className="hero-copy">
              <span className="eyebrow amber">Token-2022 transfer hook · post-quantum</span>
              <h1 className="k-big">
                Lock your tokens behind a <span className="hl">quantum-safe</span> key.
              </h1>
              <p className="lede">
                Seal a token account and every send out of it needs a one-time hash-based signature for that exact amount and destination. Your wallet key alone can no longer move it.
              </p>
              <div className="hero-ctas">
                <Link href="/vault" className="btn btn-amber">Open the vault <span className="arrow">&rarr;</span></Link>
                <Link href="/developers" className="btn btn-ghost">Read the spec</Link>
              </div>
              <CaLine placeholder />
            </div>
            <div />
          </div>
        </div>
        <div className="wrap"><LiveStrip /></div>
      </section>

      <Sec
        n="01"
        label="The threat"
        title="Every Solana wallet is one Ed25519 key."
        lede="Shor's algorithm, run on a large enough quantum computer, recovers an Ed25519 private key from its public key, and a wallet's public key is its address. Nobody can do it today. When someone can, every balance whose only lock is that key is open."
      >
        <div className="cells c2">
          <div className="cell">
            <div className="cell-k"><span>Today</span><span>Ed25519</span></div>
            <h3 className="h3">One signature moves everything.</h3>
            <p className="body">Whoever holds the wallet key signs a transfer and the tokens leave. Break the key and you own the balance.</p>
          </div>
          <div className="cell">
            <div className="cell-k"><span className="lime">With Hookium</span><span>Ed25519 + WOTS</span></div>
            <h3 className="h3">Two keys, and one of them is hash-based.</h3>
            <p className="body">Sealed tokens move only with a Winternitz one-time signature as well. It rests on SHA-256 alone, which Shor's algorithm does not break.</p>
          </div>
        </div>
      </Sec>

      <Sec n="02" label="How it works" title="A hook that refuses every transfer you did not sign twice." lede="Token-2022 calls a mint's transfer hook inside every transfer. Hookium is that hook, and a sealed account is the one place it says no.">
        <div className="cells c3">
          {[
            ["01", "Seal", "Store the hash of your first one-time key on chain, in a seal tied to your token account. The rent comes back when you unseal."],
            ["02", "Approve", "To send, sign the exact destination and amount with the one-time key. The program checks the 2,144-byte signature on chain."],
            ["03", "Send", "Token-2022 calls the hook. It lets the approved transfer through, uses up the approval and rotates to your next key."],
          ].map(([k, t, b]) => (
            <div key={k} className="cell">
              <div className="cell-k"><span>{k}</span></div>
              <h3 className="h3">{t}</h3>
              <p className="body">{b}</p>
            </div>
          ))}
        </div>
      </Sec>

      <Sec n="03" label="A sealed send" title="Three transactions, one wallet prompt." lede="A Solana transaction carries 1,232 bytes, so the signature travels in pieces. Your wallet signs all three at once and they land in order.">
        <div className="cells c3">
          {[
            ["Transaction 1", "Stage", "The first 960 bytes of the one-time signature go into your seal.", "1,207 bytes"],
            ["Transaction 2", "Stage", "The next 960 bytes.", "1,207 bytes"],
            ["Transaction 3", "Verify and send", "The last 224 bytes, the check of all 67 hash chains, and the transfer itself.", "about 151,000 compute units"],
          ].map(([k, t, b, f]) => (
            <div key={k} className="cell">
              <div className="cell-k"><span>{k}</span><span>{f}</span></div>
              <h3 className="h3">{t}</h3>
              <p className="body">{b}</p>
            </div>
          ))}
        </div>
      </Sec>

      <Sec n="04" label="What it refuses" title="Six ways in, six refusals." lede="Each one is a check in the program's test suite, run against a real Token-2022 on a local chain: 27 of 27 pass.">
        <div className="cells c3">
          {REFUSED.map(([t, b]) => (
            <div key={t} className="cell">
              <div className="refuse">
                <span className="x">x</span>
                <div style={{ display: "grid", gap: 8 }}>
                  <h3 className="h4">{t}</h3>
                  <p className="small">{b}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Sec>

      <Sec n="05" label="Side by side" title="What changes when an account is sealed.">
        <div className="cmp">
          <div className="hd blank" />
          <div className="hd">Plain account</div>
          <div className="hd lime">Sealed with Hookium</div>
          {[
            ["Who can send", "Anyone with the wallet key", "Wallet key plus a one-time key, for one named transfer"],
            ["Breaks under Shor", "Yes, Ed25519", "The one-time key does not: Winternitz over SHA-256"],
            ["Key reuse", "One key forever", "A new key after every send"],
            ["Signature", "64 bytes", "64 bytes plus 2,144 bytes"],
            ["Checked by", "The Solana runtime", "The runtime, then the Hookium program on chain"],
          ].map(([k, a, b]) => (
            <div key={k} style={{ display: "contents" }}>
              <div className="k">{k}</div>
              <div>{a}</div>
              <div className="us">{b}</div>
            </div>
          ))}
        </div>
      </Sec>

      <Sec n="06" label="Scope" title="What it does not do." lede="Plain limits, so no claim goes further than the code.">
        <div className="prose-grid">
          {[
            ["Only sealed Hookium tokens", "It protects tokens of mints that use the Hookium hook, in accounts you sealed. Not SOL, not other tokens in the wallet."],
            ["Burns are not hooked", "Token-2022 does not call transfer hooks on burns. A stolen wallet key could destroy sealed tokens, never take them."],
            ["Your Hookium key is the lock", "Lose it and the sealed tokens stay where they are. The vault makes you download it."],
            ["Unaudited, not yet on mainnet", "The program is open source and tested locally. It needs SOL to deploy on mainnet; the strip at the top of this page reads its status live."],
          ].map(([t, b]) => (
            <div key={t} className="prose-card">
              <h3 className="h3">{t}</h3>
              <p className="body">{b}</p>
            </div>
          ))}
        </div>
      </Sec>

      <Sec n="07" label="For token creators" title="Give your holders the lock in one flow." lede="Create a Token-2022 mint whose transfer hook is Hookium, with metadata and supply, and remove the hook authority so it can never be switched off.">
        <div className="hero-ctas">
          <Link href="/create" className="btn btn-amber">Create a Hookium token <span className="arrow">&rarr;</span></Link>
          <Link href="/developers" className="btn btn-ghost">Point an existing mint</Link>
        </div>
      </Sec>

      <Sec n="08" label={brand.ticker} title="The coin pays for the road to mainnet." lede="$HOOKIUM is the project coin. Its creator fees pay for the mainnet program deploy first, then an independent audit, then buy back and burn $HOOKIUM in published rounds. No yield, no payouts. The fee use switches on only once the coin exists.">
        <CaLine empty={<p className="fine">Contract address posted here and on X at launch.</p>} />
      </Sec>

      <Sec n="09" label="Questions" title="Plain answers.">
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </Sec>

      <section className="wrap section">
        <div className="close reveal">
          <h2 className="h2">Seal what you hold for the long term.</h2>
          <div className="hero-ctas">
            <Link href="/vault" className="btn btn-amber">Open the vault <span className="arrow">&rarr;</span></Link>
          </div>
        </div>
      </section>
    </>
  );
}
