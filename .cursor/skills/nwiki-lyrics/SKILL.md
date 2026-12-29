---
name: nwiki-lyrics
description: >-
  Formats song lyrics for nwiki/wiki-kit discography JSON (one \\n per text line,
  extra \\n where the source has a blank line). Use when adding or editing track
  lyrics, raw lyric text to data/*.json, or build_discography.py constants.
---

# nwiki 가사 줄바꿈 처리

나무위키 디스코그래피용 가사는 `TrackDetail`의 `Text`로 렌더된다. 원문을 JSON·빌드 스크립트에 넣을 때 아래 규칙을 따른다.

## 규칙 요약

| 필드 | 텍스트 줄 | 원문 빈 줄(절 구분) |
|------|-----------|-------------------|
| 트랙 `lyrics` | 줄마다 `\n` **한 번** | 빈 줄 위치에 `\n` **한 번 더** → 연속 `\n\n` |
| 앨범 `intro` | 문단마다 `\n\n` | (가사와 동일한 이중 규칙이 아님, 문단 단위) |

- 원문을 **위에서부터 그대로** 따른다: 빈 줄을 삭제하지 않는다.
- 줄 끝 **불필요한 `\n` 없음** (마지막 가사 줄 다음 이스케이프 없음).
- 원문의 공백·괄호·하이픈(`아 -`)·표기는 **의도적으로 바꾸지 않음**.
- 여러 원문 줄을 **한 JSON 줄로 합치지 않음**.

### 변환 알고리즘

1. 원문을 줄 단위로 읽는다.
2. **내용이 있는 줄** → 문자열에 붙이고 끝에 `\n`.
3. **빈 줄** → 추가 텍스트 없이 `\n`만 하나 더 붙인다 (이전 줄이 이미 `\n`으로 끝났다면 결과는 `\n\n`).
4. 마지막 불필요한 `\n`은 제거한다.

## 작업 순서

1. 위 규칙으로 JSON 문자열을 만든다.
2. 저장:
   - 위키 `data/discography-*.json` → `"lyrics"`
   - `scripts/build_discography.py`의 `LYRICS_*` 상수가 있으면 **동일 문자열**로 수정
3. wiki-kit 빌드 후 위키 `outputs/*.md` folding 가사에서 절 간 빈 줄 확인.

```bash
python3 scripts/build.py nwiki-build "/path/to/wiki/pages/….nwiki"
```

## 렌더 참고

- 위키 `components/TrackDetail.nwiki` — `lineHeight=1.9`, `wordBreak=.keepAll`.
- JSON의 `\n`·`\n\n`은 빌드 결과 `{{{+1 …}}}` 안 **실제 줄바꿈**과 1:1 대응.

## 예시

**원문**

```text
요즘 난 재밌는 게 없고
되는 것도 하나 없네
사랑도 마음처럼 되지 않아

예전 같지 않아 모든 게
```

**JSON (`lyrics`)**

```json
"lyrics": "요즘 난 재밌는 게 없고\n되는 것도 하나 없네\n사랑도 마음처럼 되지 않아\n\n예전 같지 않아 모든 게"
```

**잘못된 예** (빈 줄 생략)

```json
"lyrics": "요즘 난 재밌는 게 없고\n되는 것도 하나 없네\n사랑도 마음처럼 되지 않아\n예전 같지 않아 모든 게"
```

**Python 상수**

```python
LYRICS_EXAMPLE = (
    "첫 줄\n"
    "둘째 줄\n"
    "\n"
    "다음 절 첫 줄\n"
    "마지막 줄"
)
```

## 검증 체크리스트

- [ ] 원문 빈 줄 수 = 가사 문자열 안 `\n\n` 구간 수(해당 위치)
- [ ] 텍스트 줄 수 = 단일 `\n`으로 이어진 줄 수
- [ ] JSON과 `LYRICS_*` 동일 (해당 시)
- [ ] 빌드 후 절·후렴 구분이 원문과 같음