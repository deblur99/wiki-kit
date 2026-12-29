# wiki-kit

`.nwiki`로 나무위키용 문서를 조립하고, 검증·빌드한 뒤 raw 마크다운(`outputs/*.md`)을 위키 편집기에 붙여넣을 수 있게 합니다.

나무위키 raw는 표·각주·중첩 `{{{` 한곳이 깨져도 전체가 망가지기 쉽습니다. 자주 쓰는 덩어리는 **컴포넌트·태그**로 두고, 문서에서는 조합만 합니다.

## 빠르게 해보기

저장소를 클론한 뒤 루트에서 실행합니다.

```bash
python3 scripts/build.py build examples/introduce.nwiki
# → outputs/introduce.md

python3 scripts/build.py build examples/introduce.nwiki --check-golden
python3 -m unittest tests/test_nwiki_introduce.py
```

`outputs/introduce.md` 내용을 복사해 나무위키 문서 편집기에 붙여넣으면 됩니다. 골든 테스트는 `fixtures/<파일이름>.golden.md`가 있을 때만 `--check-golden`으로 검사합니다.

## nwiki 한눈에

| 단계 | 내용 |
|------|------|
| 작성 | [`examples/`](examples/) — `import` · `includeFrame` · `<template>` |
| 스펙 | [`docs/SPEC.nwiki`](docs/SPEC.nwiki) (엔진 입력이 아닌 문법 정본) |
| 엔진 | `engine/nwiki/` — 파서 · 렌더 · `CommonFrame` · `import` 해석 |
| 검증 | 태그·속성 규칙, 색상·Heading 깊이 등 |
| 빌드 | 기본 `outputs/<stem>.md` (아래 **출력 위치** 참고) |
| 에디터 | [vscode-nwiki](vscode-nwiki/README.md) · [zed-nwiki](zed-nwiki/README.md) + [nwiki-lsp](nwiki-lsp/) |

## 예제로 익히기

| 파일 | 알아볼 내용 |
|------|-------------|
| [`introduce.nwiki`](examples/introduce.nwiki) | `import(ProfileTable)` 컴포넌트 조립 |
| [`ProfileTable.nwiki`](examples/ProfileTable.nwiki) | `props` + 재사용 컴포넌트 |
| [`with_data.nwiki`](examples/with_data.nwiki) | `import("./data/….json")` → `${designSystem.키}` |
| [`box_header.nwiki`](examples/box_header.nwiki) | `Box` · `Folding` · `Badge` |
| [`common_frames.nwiki`](examples/common_frames.nwiki) | `includeFrame(.adult)` 등 `CommonFrame` |
| [`types.nwiki`](examples/types.nwiki) | 프로젝트 공유 타입 (`nwiki.json` 옆) |
| [`optional_if_let.nwiki`](examples/optional_if_let.nwiki) | `if let` · 템플릿 분기 |

JSON 예제 데이터는 [`examples/data/design-system.json`](examples/data/design-system.json) 등 실제 파일명(`design-system.json`)을 따릅니다.

문법·태그 상세는 [`docs/SPEC.nwiki`](docs/SPEC.nwiki)와 확장 카탈로그(`vscode-nwiki/src/catalog.ts`)를 보세요.

## 출력 위치

- **이 저장소에서 예제만 빌드**: `wiki-kit/outputs/<stem>.md`
- **문서 프로젝트** (`nwiki.json`이 있는 폴더): `{프로젝트}/outputs/<stem>.md`

에디터 확장은 문서 폴더만 열어도 내장 `runtime/` 엔진으로 빌드할 수 있습니다.

## 에디터에서 쓰기

### VS Code / Cursor

```bash
cd vscode-nwiki
npm install
npm run install:local
```

**Developer: Reload Window** 후 `.nwiki`를 엽니다. 자동완성 · 진단 · HTML 근사 프리뷰 · 저장 시 빌드 등은 [vscode-nwiki/README.md](vscode-nwiki/README.md)를 참고하세요.

### Zed

tree-sitter 하이라이트는 [zed-nwiki](zed-nwiki/)가, 편집 기능(LSP)은 [nwiki-lsp](nwiki-lsp/)가 담당합니다. **저장소 루트**를 연 상태가 가장 단순합니다.

```bash
# 1) LSP
cd nwiki-lsp && npm install && npm run build

# 2) dev 확장 (저장소 루트 기준)
cd zed-nwiki
rustup target add wasm32-wasip2   # 최초 1회
npm run prepare:dev
```

Zed에서 **Install Dev Extension** → `zed-nwiki/.dev/extension`을 선택합니다. 설치·갱신 절차, Homebrew `rust` 이슈, wikis 폴더만 열 때 LSP 설정은 [zed-nwiki/README.md](zed-nwiki/README.md)를 따르세요.

루트 [`.zed/settings.json`](.zed/settings.json) · [`.zed/tasks.json`](.zed/tasks.json)에 저장 시 포맷·`buildOnSave`·**nwiki: build current file** 태스크가 들어 있습니다.

## 저장소 구조

```
├── docs/SPEC.nwiki
├── examples/              # introduce, with_data, types …
├── fixtures/*.golden.md
├── engine/nwiki/
├── vscode-nwiki/
├── nwiki-lsp/
├── zed-nwiki/
├── tests/
├── scripts/build.py
├── components/ · templates/ · pages/   # 레거시
└── outputs/                 # gitignore
```

## 레거시 CLI

`[@Component]` · `*.ncomp` · `pages/*.json` 경로도 같은 `scripts/build.py`에 남아 있으며 nwiki와 **병행**합니다.

```bash
python3 scripts/build.py list
python3 scripts/build.py validate
python3 scripts/build.py build
python3 scripts/build.py build demo-intro   # pages/*.json 이름
```

`.nwiki`가 아닌 인자는 레거시 페이지 빌드로 해석됩니다.

## 아직 초안인 것

- 엔진 전역 타입 추론 없음 (에디터는 카탈로그·휴리스틱)
- 레거시 `김마리/` 토큰 빌드와 nwiki 자동 연동 없음
- props 배열 map 등 고급 스크립트 미구현

## 기여·문의

버그와 개선은 [GitHub Issues](https://github.com/deblur99/wiki-kit/issues)에 올려 주세요.