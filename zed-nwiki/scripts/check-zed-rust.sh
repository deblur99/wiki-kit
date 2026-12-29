#!/usr/bin/env bash
# Zed dev extension installs run plain `cargo build --target wasm32-wasip2`.
# Homebrew rustc often has no usable wasm32-wasip2 std in GUI Zed's PATH.
set -euo pipefail

TARGET=wasm32-wasip2
FAIL=0
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

say() { printf '%s\n' "$*"; }

rustc_path="$(command -v rustc || true)"
cargo_path="$(command -v cargo || true)"

say "rustc: ${rustc_path:-<not found>}"
say "cargo: ${cargo_path:-<not found>}"

if [[ -z "${rustc_path}" ]]; then
  say "ERROR: rustc 없음. https://rustup.rs 로 설치하세요."
  exit 1
fi

if ! command -v rustup >/dev/null 2>&1; then
  say "WARN: rustup 없음. Zed는 target 없을 때 rustup target add 를 호출합니다."
fi

libdir="$(rustc --print target-libdir --target "$TARGET" 2>/dev/null || true)"
has_std=0
if [[ -n "${libdir}" && -d "${libdir}" ]]; then
  if compgen -G "${libdir}/libcore-"*.rlib >/dev/null 2>&1; then
    has_std=1
  fi
fi
if [[ "${has_std}" -eq 0 ]]; then
  FAIL=1
  say ""
  if [[ -n "${libdir}" && ! -d "${libdir}" ]]; then
    say "ERROR: rustc 가 알려준 wasm32-wasip2 libdir 가 실제로 없습니다:"
    say "       ${libdir}"
  else
    say "ERROR: wasm32-wasip2 표준 라이브러리(libcore rlib)가 없습니다."
  fi
  say "       (Zed 로그의 can't find crate for \`core\` 와 동일)"
  say ""
  if [[ "${rustc_path}" == *"/opt/homebrew/"* ]] || rustc --version 2>&1 | grep -qi homebrew; then
    say "원인: Homebrew rustc/cargo 가 PATH 에 잡혀 있습니다."
    say "      rustup target add 만으로는 Homebrew rustc 가 wasm std 를 쓰지 않습니다."
    say ""
    say "해결:"
    say "  1) npm run prepare:dev  — .dev/extension/.cargo/config.toml 이 rustup rustc 고정"
    say "     이후 Zed에서 dev extension 재설치 (GUI PATH 에서도 통과하는 경우가 많음)"
    say "  2) brew unlink rust 후 rustup default stable && rustup target add wasm32-wasip2"
    say "  3) 임시: PATH=\"\$(dirname \"\$(rustup which rustc)\"):\$PATH\" zed"
  else
    say "해결: rustup target add wasm32-wasip2"
    say "      which rustc 가 ~/.rustup/... 인지 확인."
  fi
else
  say "OK: wasm32-wasip2 std 사용 가능 (${libdir})"
fi

if [[ -f "${ROOT}/.dev/extension/.cargo/config.toml" ]]; then
  say "dev bundle: ${ROOT}/.dev/extension/.cargo/config.toml ($(rg '^rustc' "${ROOT}/.dev/extension/.cargo/config.toml" || true))"
else
  say "힌트: npm run prepare:dev 로 .dev/extension/.cargo/config.toml 생성"
fi

if command -v rustup >/dev/null 2>&1; then
  if ! rustup target list --installed | grep -qx "$TARGET"; then
    say "WARN: rustup 에 $TARGET 미설치 — rustup target add $TARGET"
  fi
fi

exit "$FAIL"