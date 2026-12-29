#!/usr/bin/env bash
# Homebrew `rustc`/`cargo` on PATH do not ship wasm32-wasip2 stdlibs even when
# `rustup target add wasm32-wasip2` succeeded — force the rustup toolchain.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v rustup >/dev/null 2>&1; then
  echo "rustup not found. Install from https://rustup.rs" >&2
  exit 1
fi

TOOLCHAIN="${RUSTUP_TOOLCHAIN:-stable}"

if ! rustup target list --installed --toolchain "$TOOLCHAIN" | grep -qx 'wasm32-wasip2'; then
  echo "wasm32-wasip2 missing for toolchain $TOOLCHAIN — running rustup target add …" >&2
  rustup target add --toolchain "$TOOLCHAIN" wasm32-wasip2
fi

CARGO_BIN="$(rustup which cargo --toolchain "$TOOLCHAIN")"
export RUSTC="$(rustup which rustc --toolchain "$TOOLCHAIN")"
export RUSTDOC="$(rustup which rustdoc --toolchain "$TOOLCHAIN")"
# Avoid Homebrew rustc winning via bare `rustc` in child build scripts.
export PATH="$(dirname "$RUSTC"):$PATH"

# Prefer project-local target/ (npm may set CARGO_TARGET_DIR elsewhere).
unset CARGO_TARGET_DIR

exec "$CARGO_BIN" build --release --target wasm32-wasip2 "$@"