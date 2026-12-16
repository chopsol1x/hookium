#!/usr/bin/env bash
# Deploys (or upgrades) the Hookium program at its fixed id.
# usage: bash scripts/deploy-programs.sh devnet|mainnet-beta|<rpc url> [--dry]
# Needs: the program built (scripts/build-programs.sh) and SOL on ~/.hookium-keys/deployer.json.
set -e
URL="${1:-devnet}"
K="$HOME/.hookium-keys"
T="$LOCALAPPDATA/hermes/tools/solana"
export PATH="$T/solana-release/bin:$PATH"
D="$(dirname "$0")/../programs/target/deploy"
KN="$(cygpath -m "$K")"
DEPLOYER="$(solana-keygen pubkey "$KN/deployer.json")"
SIZE=$(stat -c %s "$D/hookium.so")
RENT=$(solana rent $((SIZE * 2)) -u "$URL" --lamports | grep -o '[0-9]*' | head -1)
BAL=$(solana balance "$DEPLOYER" -u "$URL" --lamports | grep -o '[0-9]*' | head -1)
echo "cluster:  $URL"
echo "deployer: $DEPLOYER"
echo "program:  $SIZE bytes, rent about $(awk "BEGIN{print $RENT/1e9}") SOL (2x size for upgrades, plus fees and a temporary buffer)"
echo "balance:  $(awk "BEGIN{print $BAL/1e9}") SOL"
if [ "$2" = "--dry" ]; then exit 0; fi
if [ "$BAL" -lt $((RENT + 50000000)) ]; then echo "Not enough SOL on the deployer yet."; exit 1; fi
solana program deploy "$D/hookium.so" --program-id "$KN/hook.json" -k "$KN/deployer.json" -u "$URL" --with-compute-unit-price 1000 --max-sign-attempts 30 --max-len $((SIZE * 2))
solana program show "$(solana-keygen pubkey "$KN/hook.json")" -u "$URL"
