# nwiki for Zed

Zed에서 `.nwiki`를 다루려면 **tree-sitter**([zed-nwiki](.))와 **LSP**([nwiki-lsp](../nwiki-lsp/))를 준비한 뒤 dev 확장을 설치합니다. 아래 순서는 **wiki-kit 저장소 루트**에 `nwiki-lsp/`, `zed-nwiki/`가 있을 때 기준입니다.

## 순서대로 설치하기

### 1. LSP 빌드

```bash
cd nwiki-lsp
npm install
npm run build
npm test
```

선택: `npm link`로 PATH에 `nwiki-lsp`를 두거나, 아래 3절처럼 Zed `binary.path`를 지정합니다.

### 2. dev 확장 번들 만들기

```bash
cd ../zed-nwiki
rustup target add wasm32-wasip2    # 최초 1회, rustup 필수
npm run check:zed-rust             # 터미널 PATH 진단 (참고용)
npm run build:wasm                 # 선택: 로컬에서 wasm 확인
npm run prepare:dev                # 필수 — .dev/extension 생성
```

`prepare:dev`는 다음을 수행합니다.

- tree-sitter grammar를 로컬 git rev로 고정
- 스니펫·`languages/`·Cargo 소스를 `.dev/extension`에 복사
- `.dev/extension/.cargo/config.toml`에 **rustup `rustc` 절대 경로** 기록 (GUI Zed가 Homebrew `cargo`를 써도 wasm 빌드 가능)
- 이 머신의 `nwiki-lsp/bin/nwiki-lsp.js` 절대 경로를 dev용 `DEV_LSP_SCRIPT`에 주입
- `languages/nwiki/config.toml`에 lookahead `(?…)` 정규식이 없는지 검사

`src/lib.rs`나 `config.toml`을 수정했다면 **반드시 `prepare:dev`를 다시 실행**한 뒤 Zed에서 dev 확장을 재설치합니다.

### 3. Zed에 설치

1. Zed 완전 종료 후 다시 실행 (선택이지만 권장)
2. `zed: install dev extension`
3. 폴더: `zed-nwiki/.dev/extension` (`.dev/extension` 자체, `zed-nwiki` 루트가 아님)
4. 로그에 `finished compiling extension`이 보이면 성공
5. `.nwiki` 열기 → **Reload** 한 번

설치에 성공한 뒤 소스만 바꾸었을 때도 위 2~3단계를 반복하면 WASM·grammar·LSP 경로가 맞춰집니다.

## LSP를 찾는 방법

| 상황 | 동작 |
|------|------|
| **wiki-kit 루트** 워크트리 | `nwiki-lsp/bin/nwiki-lsp.js` 또는 `prepare:dev`가 주입한 dev 경로 |
| **`wikis/…`만** 열었을 때 | Zed 설정에 `binary.path` 필요 (아래 JSON) |
| 사용자 지정 | `lsp.nwiki-lsp.binary.path`가 최우선 |

wikis만 열 때 예시 ([`../.zed/settings.json`](../.zed/settings.json)와 병행):

```json
{
  "lsp": {
    "nwiki-lsp": {
      "binary": {
        "path": "/절대경로/wiki-kit/nwiki-lsp/bin/nwiki-lsp.js",
        "arguments": []
      },
      "settings": {
        "pythonPath": "python3",
        "buildOnSave": true,
        "openOutputAfterBuild": false
      }
    }
  }
}
```

확장 WASM은 Zed의 `lsp.nwiki-lsp.settings`를 LSP 초기화·workspace configuration으로 넘깁니다.

## 워크스페이스

저장소 루트 [`.zed/settings.json`](../.zed/settings.json): nwiki 저장 시 `language_server` 포맷, `semantic_tokens: combined`, `buildOnSave`.

[`.zed/tasks.json`](../.zed/tasks.json): **nwiki: build current file** → `scripts/build.py build $ZED_FILE`.

## VS Code와 차이

| 기능 | Zed |
|------|-----|
| 완성·진단·호버·정의·포맷·시맨틱 토큰·퀵픽스 | LSP |
| 저장 시 `build.py` | LSP `buildOnSave` |
| HTML 프리뷰 | 없음 |
| `/` 태그 패드·Enter 확장 | 없음 |
| New Document 마법사 | 없음 |

자세한 LSP 동작은 [nwiki-lsp/README.md](../nwiki-lsp/README.md), VS Code 기능은 [vscode-nwiki/README.md](../vscode-nwiki/README.md)를 보세요.

## 문제 해결

| 증상 | 조치 |
|------|------|
| `look-around … is not supported` | 오래된 `.dev/extension` — `npm run prepare:dev` 후 dev extension 재설치 |
| `can't find crate for core` | `prepare:dev`로 `.cargo/config.toml` 확인 · `brew unlink rust` |
| `nwiki-lsp not found` | `cd nwiki-lsp && npm run build` · wiki-kit 루트로 워크스페이스 열기 또는 `binary.path` |
| 하이라이트 없음 | `prepare:dev` 후 dev extension 재설치 |

로그: `zed: open log`