# Hookium

A Token-2022 transfer hook that lets any holder lock their token account behind a quantum-safe one-time key.

Seal a token account and every transfer out of it needs a Winternitz one-time signature (SHA-256, w = 16, 67 chains,
2,144 bytes) for that exact destination and amount, on top of the wallet's Ed25519 signature. The key rotates after
every send. Unsealed accounts (pools, exchanges) transfer as normal.

Why: Shor's algorithm on a large enough quantum computer breaks Ed25519, the key behind every Solana wallet. Nobody
can do that today. Hash-based signatures rest only on SHA-256, which it does not break.

## Scope
- Protects tokens of mints whose transfer hook is Hookium, in accounts you sealed. Not SOL, not other tokens.
- Token-2022 does not call hooks on burns: a stolen wallet key can burn sealed tokens, not take them.
- Lose your Hookium key and sealed tokens cannot move.
- Unaudited. Not yet deployed on mainnet.

## Layout
| Path | What |
|---|---|
| `programs/hookium` | The on-chain program (native Rust): seal, stage, approve, cancel, unseal, Execute |
| `src/lib/hookium` | TypeScript SDK: WOTS (`wots.ts`), instructions, flows, chain reads |
| `scripts/e2e.ts` | 27 checks against a local chain with the real Token-2022 program |
| `src/app` | The site: vault, create a token, explorer, developers (static export) |

## Run locally
```
bash scripts/build-programs.sh
surfpool start --offline -p 9101 -w 9102 --no-tui --no-studio --no-deploy -y
solana program deploy programs/target/deploy/hookium.so --program-id <hook keypair> -u http://127.0.0.1:9101 --use-rpc
NEXT_PUBLIC_CLUSTER=localnet npx tsx scripts/e2e.ts
NEXT_PUBLIC_CLUSTER=localnet npm run dev   # http://localhost:9100
```

## Env
| Var | Default |
|---|---|
| `NEXT_PUBLIC_CLUSTER` | `mainnet` (`devnet`, `localnet`) |
| `NEXT_PUBLIC_RPC_URL` | public RPC for the cluster |
| `NEXT_PUBLIC_HOOK_ID` | `DoYz4houXSKYbPsFSZB3Nx8wCdrNVFsnfPyEm2G5Eytm` |
| `PAGES_BASE` | `/hookium` on GitHub Pages |

MIT licence.
