# nwiki for Zed

Zed용 `.nwiki` 지원: **tree-sitter** 하이라이트 + **[nwiki-lsp](../nwiki-lsp/)** (VS Code 확장과 동일한 TS 로직).

## 1. LSP 빌드

```bash
cd nwiki-lsp
npm install
npm run build
npm test
```

PATH에 올리려면:

```bash
cd nwiki-lsp && npm link
# 또는 Zed settings: lsp.nwiki-lsp.binary.path (아래 참고)
```

## 2. Zed dev 확장 준비

Rust **wasm32-wasip2**는 **rustup 툴체인**에 설치해야 합니다. PATH의 Homebrew `cargo`/`rustc`만 쓰면 `can't find crate for core`가 납니다. `npm run build:wasm`은 rustup의 `cargo`·`rustc`를 자동으로 씁니다.

```bash
rustup target add wasm32-wasip2

cd zed-nwiki
npm run build:wasm
npm run prepare:dev
```

Zed에서:

1. `zed: install dev extension`
2. 폴더 선택: `zed-nwiki/.dev/extension`
3. `.nwiki` 파일 열기 → **Reload** 한 번

## 3. 워크스페이스 설정

저장소 루트 [`.zed/settings.json`](../.zed/settings.json)에 nwiki LSP·저장 시 포맷·`semantic_tokens: combined`가 들어 있습니다.

다른 프로젝트만 열었을 때 LSP를 찾게 하려면:

```json
{
  "lsp": {
    "nwiki-lsp": {
      "binary": {
        "path": "/절대경로/저장소루트/nwiki-lsp/bin/nwiki-lsp.js",
        "arguments": []
      },
      "settings": {
        "pythonPath": "python3",
        "buildOnSave": true
      }
    }
  }
}
```

(`prepare:dev`가 `.dev/lsp-path.txt`에 번들 경로를 기록합니다.)

## 4. 빌드 태스크

`.zed/tasks.json`의 **nwiki: build current file** — `scripts/build.py build $ZED_FILE`.

## 5. VS Code와 차이

| 기능 | Zed |
|------|-----|
| 완성·진단·호버·정의·포맷·색상·시맨틱 토큰·퀵픽스 | LSP |
| 저장 시 `build.py` | LSP 설정 `buildOnSave` |
| HTML 프리뷰 webview | 없음 |
| `/` 태그 패드·Enter 확장 | 없음 |
| New Document 마법사 | 없음 (퀵픽스·명령으로 파일 생성은 LSP) |

## 문제 해결

- **LSP가 안 뜸**: `nwiki-lsp`에서 `npm run build`, Zed 로그(`zed: open log`)에서 `nwiki-lsp not found` 확인.
- **문법 하이라이트 없음**: dev 확장 재설치 전 `npm run prepare:dev`로 grammar git rev 갱신.
- **wasm 빌드 실패**: `rustup target add wasm32-wasip2` 후 `npm run build:wasm` 재시도.