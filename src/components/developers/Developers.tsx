"use client";
import { useState } from "react";
import { PageHead } from "@/components/shell/PageHead";
import { HOOK_ID } from "@/lib/hookium/constants";
import { brand } from "@/lib/brand";

const ID = HOOK_ID.toBase58();

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  {
    id: "overview",
    title: "Overview",
    body: (
      <>
        <p className="body">Hookium is one native Solana program that is a Token-2022 transfer hook. Any mint whose TransferHook extension names it gets an optional, per account lock: a holder seals a token account with the hash of a Winternitz one-time public key, and from then on the hook refuses every transfer out of that account unless a one-time signature approved that exact destination and amount.</p>
        <div className="code">{`Program id      ${ID}
Source          ${brand.repo}
Hash            SHA-256 (sol_sha256 syscall)
Scheme          WOTS, n = 32, w = 16, 64 + 3 chains
Signature       2,144 bytes
Seal account    2,384 bytes, PDA ["seal", token account]
Extra metas     PDA ["extra-account-metas", mint]`}</div>
      </>
    ),
  },
  {
    id: "wots",
    title: "One-time keys",
    body: (
      <>
        <p className="body">Digits: the 32-byte message hash split into 64 base-16 digits, then a 3-digit checksum of the sum of (15 minus digit). Chain step F(seed, i, j, x) = SHA-256(seed || i || j || x). A signature reveals chain i walked d_i steps; the verifier walks the rest to 15 and hashes all 67 ends.</p>
        <div className="code">{`pubSeed(k)   = SHA-256("hookium:v1:pub" || token || nonce || u32le(index))
sk(k, i)     = SHA-256("hookium:v1:sk" || seed || token || nonce || u32le(index) || u8(i))
pk_i         = F^15(sk(k, i))
commitment   = SHA-256("hookium:v1:pk" || pk_0 || ... || pk_66)

send message = SHA-256("hookium:v1:send" || program id || token || mint || destination
                       || u64le(amount) || u32le(index) || next commitment)
open message = SHA-256("hookium:v1:open" || program id || token || mint || recipient || u32le(index))`}</div>
        <p className="body">The 32-byte nonce is chosen at seal time and stored in the seal, so re-sealing an account never brings back a key an earlier seal already used. The seed is a random 32 bytes kept by the holder; it is not derived from a wallet signature, because Ed25519 signatures are deterministic and whoever breaks the wallet key could re-create it.</p>
      </>
    ),
  },
  {
    id: "instructions",
    title: "Instructions",
    body: (
      <div className="code">{`tag (8 bytes)  data                                      accounts
hkm_init       none                                      payer (s,w), mint, metas (w), system
hkm_seal       commitment[32] nonce[32]                  owner (s,w), token, mint, seal (w), system
hkm_stag       u16le offset, bytes                       owner (s), token, seal (w)
hkm_appr       dest[32] u64le amount next[32]            owner (s), token, seal (w)
               u16le offset, last bytes
hkm_cncl       none                                      owner (s), token, seal (w)
hkm_open       u16le offset, last bytes                  owner (s), token, seal (w), recipient (w)
Execute        Token-2022 transfer hook interface        source, mint, dest, authority, metas, seal (w)`}</div>
    ),
  },
  {
    id: "send",
    title: "A sealed send",
    body: (
      <>
        <p className="body">Three legacy transactions, signed together: stage bytes 0 to 960, stage 960 to 1,920, then one transaction with a compute limit of 400,000, the recipient&apos;s associated account (idempotent), hkm_appr carrying the last 224 bytes, and the TransferChecked. Measured on a local chain: 1,207, 1,207 and 837 bytes; verify plus transfer about 151,000 compute units.</p>
        <p className="body">TransferChecked carries the hook&apos;s extra accounts after the four standard ones: the source&apos;s seal (writable), the Hookium program, and the mint&apos;s extra-account-metas.</p>
        <p className="body">Never sign two different messages with the same index. The app stores what each index signed and only ever re-sends that same message until it lands.</p>
      </>
    ),
  },
  {
    id: "layout",
    title: "Seal layout",
    body: (
      <div className="code">{`0    disc "hkmseal1"       104  u32 key index        160  u64 sealed sends
8    token account          108  u8 bump              168  u64 last slot
40   mint                   109  u8 approval active   176  sealed by (wallet)
72   commitment             112  approved destination 208  nonce[32]
                            144  u64 approved amount  240  signature buffer[2144]
                            152  u64 sealed slot`}</div>
    ),
  },
  {
    id: "errors",
    title: "Errors",
    body: (
      <div className="code">{`0x484b0001  not called inside a transfer        0x484b0006  sealed: no matching approval
0x484b0002  wrong mint                          0x484b0007  one-time signature does not match
0x484b0003  mint does not use the Hookium hook  0x484b0008  bad instruction data
0x484b0004  signer is not the account owner     0x484b0009  no approval to cancel
0x484b0005  wrong seal account`}</div>
    ),
  },
  {
    id: "existing",
    title: "An existing mint",
    body: (
      <>
        <p className="body">A Token-2022 mint created with the TransferHook extension can be pointed at Hookium by its hook authority, then anyone may pay for the extra account list:</p>
        <div className="code">{`spl-token --program-id TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb \
  set-transfer-hook <MINT> ${ID}
# then send hkm_init (payer, mint, metas PDA, system program)`}</div>
        <p className="body">A mint without the TransferHook extension cannot add it later. Remove the hook authority afterwards so holders know their seals cannot be switched off.</p>
      </>
    ),
  },
  {
    id: "tests",
    title: "Tests",
    body: (
      <>
        <p className="body">scripts/e2e.ts runs every flow through the same SDK as this site against a local chain with the real Token-2022 program: 27 checks, including the six refusals, key rotation, replay, unseal with rent back, re-seal with a fresh nonce and the stolen-wallet case.</p>
        <div className="code">{`bash scripts/build-programs.sh
surfpool start --offline -p 9101 -w 9102 --no-tui --no-studio --no-deploy -y
solana program deploy programs/target/deploy/hookium.so --program-id <hook.json> -u http://127.0.0.1:9101
NEXT_PUBLIC_CLUSTER=localnet npx tsx scripts/e2e.ts`}</div>
      </>
    ),
  },
];

export function Developers() {
  const [cur, setCur] = useState(SECTIONS[0].id);
  const go = (id: string) => {
    setCur(id);
    document.getElementById("d-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <section className="wrap page">
      <PageHead eyebrow="Developers" title="The whole protocol on one page." lede="Byte formats, instructions and tests. If something here and the program disagree, the program is right; tell us." />
      <div className="docs-grid">
        <nav className="docs-nav">
          {SECTIONS.map((s) => (
            <button key={s.id} aria-current={cur === s.id} onClick={() => go(s.id)}>{s.title}</button>
          ))}
        </nav>
        <div>
          {SECTIONS.map((s) => (
            <div key={s.id} id={"d-" + s.id} className="docs-sec">
              <h2 className="h3">{s.title}</h2>
              {s.body}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
