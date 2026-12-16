#!/usr/bin/env bash
# Builds the Hookium program with cargo-build-sbf on Windows without Visual Studio:
# host build scripts link with platform-tools' lld-link against xwin's MSVC CRT + SDK libs.
set -e
T="$LOCALAPPDATA/hermes/tools/solana"
X="$(cygpath -w "$T/xwin-sdk")"
export PATH="$HOME/.cargo/bin:$T/solana-release/bin:$PATH"
export CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="$(cygpath -w "$HOME/.cache/solana/v1.57/platform-tools/llvm/bin/lld-link.exe")"
export LIB="$X\\crt\\lib\\x86_64;$X\\sdk\\lib\\um\\x86_64;$X\\sdk\\lib\\ucrt\\x86_64"
cd "$(dirname "$0")/../programs"
cargo-build-sbf --sbf-out-dir target/deploy -- -j 2 "$@"
ls -la target/deploy
