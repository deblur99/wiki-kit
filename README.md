# wiki-kit

`.nwiki`로 문서를 조립하고, 검증·빌드 후 나무위키 raw(`outputs/*.md`)를 붙여넣는다.

## 왜 하는가

나무위키 raw는 표·각주·중첩 `{{{` 한곳이 깨져도 전체가 망가지기 쉽다.  
자주 쓰는 덩어리를 **컴포넌트/태그**로 두고 문서에서는 조합만 한다.

## nwiki 한눈에

| 단계 | 내용 |
|------|------|
| 작성 | `examples/*.nwiki` — `category` / `includeFrame` / `import` + `<template>` |
| 스펙 | [`docs/SPEC.nwiki`](docs/SPEC.nwiki) (엔진 입력 아님, 문법 정본) |
| 엔진 | `engine/nwiki/` — 파서 · 렌더 · `CommonFrame` · `import` 해석 |
| 검증 | 태그/속성 규칙, HexColor 3/6자리, Heading 중첩 깊이 등 |
| 빌드 | `outputs/<stem>.md` |
| 에디터 | [`vscode-nwiki/`](vscode-nwiki/README.md) · Zed [`zed-nwiki/`](zed-nwiki/README.md) + [`nwiki-lsp/`](nwiki-lsp/) |

레거시 `[@Component]` / `*.ncomp` / `pages/*.json` 도 같은 CLI에 남아 있으며, nwiki와 **병행**한다.

## 구조

```
├── docs/SPEC.nwiki
├── examples/
│   ├── introduce.nwiki       # import(ProfileTable) 소개 문서
│   ├── ProfileTable.nwiki
│   ├── box_header.nwiki      # Box / Folding / Badge
│   ├── common_frames.nwiki   # CommonFrame
│   └── subpage_nav.nwiki
├── fixtures/*.golden.md
├── engine/nwiki/             # ast · parser · render · frames · resolve …
├── vscode-nwiki/
├── nwiki-lsp/
├── zed-nwiki/
├── tests/test_nwiki_introduce.py
├── scripts/build.py
├── components/ · templates/ · pages/   # 레거시
└── outputs/                  # gitignore
```

## 빌드 · 테스트

```bash
python3 scripts/build.py build examples/introduce.nwiki
python3 scripts/build.py build examples/introduce.nwiki --check-golden
python3 scripts/build.py build examples/box_header.nwiki --check-golden
python3 -m unittest tests/test_nwiki_introduce.py
```

지원 문법 요약:

- `includeFrame(.adult)` / `.discussion("사유")` / 문자열 틀 제목
- `Box` 스타일 · `LinearGradient` / `ConicGradient` · `Heading`(중첩=`=` 깊이, 목차 자동) · `Folding`
- `import(ProfileTable)` → 컴포넌트 `.nwiki` 인라인
- `import("./data/designSystem.json")` → stem 네임스페이스로 `${designSystem.key}` 주입

## VS Code / Cursor 확장

```bash
cd vscode-nwiki && npm install && npm run install:local
```

설치 후 **Developer: Reload Window**.  
자동완성 · `///` 호버 · 근사 프리뷰 · `/`·`>` 태그 닫기 · 저장 시 빌드.

## Zed

[nwiki-lsp/](nwiki-lsp/)가 VS Code 확장과 같은 TypeScript 프로바이더를 LSP로 제공하고, [zed-nwiki/](zed-nwiki/)가 tree-sitter 하이라이트와 LSP 기동을 담당합니다. 상세는 [zed-nwiki/README.md](zed-nwiki/README.md).

### 1) LSP

```bash
cd nwiki-lsp
npm install
npm run build
npm test
```

### 2) Zed dev 확장 (WASM)

`wasm32-wasip2`는 **rustup stable** 툴체인에 설치합니다. PATH에 Homebrew `cargo`/`rustc`만 있으면 `npm run build:wasm`이 `can't find crate for core`로 실패할 수 있습니다. [`zed-nwiki/scripts/build-wasm.sh`](zed-nwiki/scripts/build-wasm.sh)가 rustup의 `cargo`·`rustc`를 고정해 이 문제를 피합니다.

```bash
rustup target add wasm32-wasip2

cd zed-nwiki
npm run build:wasm      # extension.wasm
npm run prepare:dev     # .dev/extension 조립
```

Zed: **Extensions → Install Dev Extension** → `zed-nwiki/.dev/extension` 선택 후 `.nwiki` 열기.

### 3) 워크스페이스 설정

저장소 루트 [`.zed/settings.json`](.zed/settings.json)과 [`.zed/tasks.json`](.zed/tasks.json):

- **settings**: nwiki 저장 시 포맷(`language_server`), `semantic_tokens: combined`, `nwiki-lsp` 설정(`buildOnSave` 등)
- **tasks**: `nwiki: build current file` — `scripts/build.py build $ZED_FILE`

다른 프로젝트 폴더만 열 때는 [zed-nwiki/README.md](zed-nwiki/README.md)의 `lsp.nwiki-lsp.binary.path` 예시를 참고하세요.

## 레거시 CLI

```bash
python3 scripts/build.py list
python3 scripts/build.py validate
python3 scripts/build.py build
python3 scripts/build.py build demo-intro
```

## 아직 초안인 것

- 완전한 타입 추론 없음 (확장 휴리스틱 카탈로그). Zed/기타 에디터용 LSP는 [`nwiki-lsp/`](nwiki-lsp/)
- 레거시 `김마리/` 토큰 빌드와 nwiki 자동 연동 없음
- props 배열 map 등 고급 스크립트 미구현
