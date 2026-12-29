"""Parse .nwiki source into Document AST."""

from __future__ import annotations

import re

from .ast import (
    CallStmt,
    Document,
    Element,
    EnumRef,
    InterpString,
    MemberAccess,
    PathBind,
    PropDecl,
)
from .errors import NwikiError
from .expr import (
    parse_attr_value,
    parse_call_args,
    parse_ident,
    parse_interp_string_content,
    parse_string,
    parse_value,
    skip_ws,
)


def _blank_span(source: str, start: int, end: int) -> str:
    """Replace [start, end) with spaces, keeping newlines so indices/lines stay aligned."""
    return "".join("\n" if source[j] == "\n" else " " for j in range(start, end))


def strip_comments(source: str) -> str:
    """Blank out /* */, <!-- -->, /// doc lines, and // line comments (non-nested).

    Comment text is replaced with spaces (newlines kept) so cleaned indices match
    the original source. Strings (\"…\" / '…') are left intact so URLs like http://
    survive. /// is blanked as a whole line before // matching.
    """
    out: list[str] = []
    i = 0
    n = len(source)
    in_dq = False
    in_sq = False
    while i < n:
        ch = source[i]

        if in_dq:
            out.append(ch)
            if ch == '"' and (i == 0 or source[i - 1] != "\\"):
                in_dq = False
            i += 1
            continue
        if in_sq:
            out.append(ch)
            if ch == "'" and (i == 0 or source[i - 1] != "\\"):
                in_sq = False
            i += 1
            continue

        if ch == '"':
            in_dq = True
            out.append(ch)
            i += 1
            continue
        if ch == "'":
            in_sq = True
            out.append(ch)
            i += 1
            continue

        if _at_line_start(source, i) and _is_doc_comment_line(source, i):
            start = i
            while i < n and source[i] != "\n":
                i += 1
            out.append(_blank_span(source, start, i))
            continue

        if source.startswith("/*", i):
            end = source.find("*/", i + 2)
            if end < 0:
                raise NwikiError("unterminated /* comment", index=i)
            end += 2
            out.append(_blank_span(source, i, end))
            i = end
            continue

        if source.startswith("<!--", i):
            end = source.find("-->", i + 4)
            if end < 0:
                raise NwikiError("unterminated <!-- comment", index=i)
            end += 3
            out.append(_blank_span(source, i, end))
            i = end
            continue

        # // line comment (not /// — already handled). Require start or whitespace.
        if source.startswith("//", i) and not source.startswith("///", i):
            if i == 0 or source[i - 1] in " \t\n":
                start = i
                while i < n and source[i] != "\n":
                    i += 1
                out.append(_blank_span(source, start, i))
                continue

        out.append(ch)
        i += 1
    return "".join(out)


def _at_line_start(source: str, i: int) -> bool:
    return i == 0 or source[i - 1] == "\n"


def _is_doc_comment_line(source: str, i: int) -> bool:
    j = i
    while j < len(source) and source[j] in " \t":
        j += 1
    return source.startswith("///", j)


_TEMPLATE = re.compile(r"<template>(.*?)</template>", re.DOTALL | re.IGNORECASE)
_TYPES_MARK = re.compile(r"<types\s*/>", re.IGNORECASE)
_SCRIPT_OPEN = re.compile(r"<script\b", re.IGNORECASE)
_CALL_HEAD = re.compile(
    r"\b(category|include|includeFrame|import|document|frame)\s*\("
)
_IMPORT_FROM = re.compile(
    r"\bimport\s+([A-Za-z_][\w]*)\s+from\s+"
)
_EXTENSION_REJECT = re.compile(r"\bextension\b")
_PROPS_HEAD = re.compile(r"\bprops\s*\{", re.DOTALL)
_TYPE_HEAD = re.compile(r"\btype\s+([A-Za-z_][\w]*)\s*\{", re.DOTALL)
_STUB_HEAD = re.compile(r"\bstub\s*\{", re.DOTALL)
_PROPS_SHAPE_MAX_DEPTH = 5
_LEGACY_PROP_MARKERS = frozenset({"required", "list", "map"})


def reject_extension(cleaned: str) -> None:
    """extension was removed — tokens live in JSON via import … from."""
    blocked = _blocked_ranges(cleaned)
    for m in _EXTENSION_REJECT.finditer(cleaned):
        if _in_blocked(m.start(), blocked):
            continue
        raise NwikiError(
            "extension is removed; put keys in a .json file and "
            'use import Name from "….json"',
            index=m.start(),
        )


def parse_props_block(cleaned: str) -> dict[str, PropDecl]:
    """Parse `props { name: string, album: Album, age: string? }`."""
    blocked = _blocked_ranges(cleaned)
    decls: dict[str, PropDecl] = {}
    for m in _PROPS_HEAD.finditer(cleaned):
        if _in_blocked(m.start(), blocked):
            continue
        open_brace = m.end() - 1
        end = _match_braced_block(cleaned, open_brace)
        block = cleaned[open_brace + 1 : end - 1]
        parsed = _parse_props_decls(
            block, depth=1, index_base=open_brace + 1
        )
        for name, decl in parsed.items():
            if name in decls:
                raise NwikiError(
                    f"duplicate prop declaration {name!r}",
                    index=open_brace,
                )
            decls[name] = decl
    return decls


def parse_type_decls(cleaned: str) -> dict[str, PropDecl]:
    """Parse top-level `type Name { … }` blocks (outside template)."""
    blocked = _blocked_ranges(cleaned)
    decls: dict[str, PropDecl] = {}
    for m in _TYPE_HEAD.finditer(cleaned):
        if _in_blocked(m.start(), blocked):
            continue
        tname = m.group(1)
        open_brace = m.end() - 1
        end = _match_braced_block(cleaned, open_brace)
        block = cleaned[open_brace + 1 : end - 1]
        fields = _parse_props_decls(
            block, depth=1, index_base=open_brace + 1
        )
        if tname in decls:
            raise NwikiError(
                f"duplicate type declaration {tname!r}",
                index=m.start(),
            )
        decls[tname] = PropDecl(
            name=tname, optional=False, kind="object", fields=fields
        )
    return decls


def parse_types_file(path) -> dict[str, PropDecl]:
    """Load types.nwiki (type blocks only; <template> optional/absent)."""
    from pathlib import Path

    p = Path(path)
    source = p.read_text(encoding="utf-8")
    cleaned = strip_comments(source)
    return parse_type_decls(cleaned)


def _parse_type_rhs(
    block: str, i: int, *, name: str, depth: int, index_base: int
) -> tuple[PropDecl, int]:
    """Parse type after `:` → PropDecl (name applied by caller)."""
    i = skip_ws(block, i)
    if i >= len(block):
        raise NwikiError(
            f"{name}: expected type after ':' "
            f"(string, string?, [string], [Type], Type, or {{ … }})",
            index=index_base + i,
        )

    # Inline shape { … }
    if block[i] == "{":
        end = _match_braced_block(block, i)
        inner = block[i + 1 : end - 1]
        fields = _parse_props_decls(
            inner, depth=depth + 1, index_base=index_base + i + 1
        )
        return (
            PropDecl(
                name=name, optional=False, kind="object", fields=fields
            ),
            end,
        )

    # [string] or [TypeName]
    if block[i] == "[":
        i += 1
        i = skip_ws(block, i)
        elem, i = parse_ident(block, i)
        i = skip_ws(block, i)
        if i >= len(block) or block[i] != "]":
            raise NwikiError(
                f"{name}: expected ']' after list element type",
                index=index_base + i,
            )
        i += 1
        if elem == "string":
            return (
                PropDecl(name=name, optional=False, kind="list"),
                i,
            )
        if elem in _LEGACY_PROP_MARKERS:
            raise NwikiError(
                f"{name}: use [string] or [TypeName], not [{elem}]",
                index=index_base + i,
            )
        return (
            PropDecl(
                name=name,
                optional=False,
                kind="list",
                element_ref=elem,
            ),
            i,
        )

    marker, i = parse_ident(block, i)
    if marker in _LEGACY_PROP_MARKERS:
        hint = {
            "required": f"'{name}: string'",
            "list": f"'{name}: [string]'",
            "map": f"'{name}: TypeName' or '{name}: {{ … }}'",
        }[marker]
        raise NwikiError(
            f"{name}: '{marker}' is removed; use {hint}",
            index=index_base + i - len(marker),
        )

    optional = False
    if i < len(block) and block[i] == "?":
        if marker != "string":
            raise NwikiError(
                f"{name}: only string? is allowed for optional "
                f"(got {marker}?)",
                index=index_base + i,
            )
        optional = True
        i += 1
        return (
            PropDecl(name=name, optional=True, kind="string"),
            i,
        )

    if marker == "string":
        return (
            PropDecl(name=name, optional=False, kind="string"),
            i,
        )

    if marker == "bool":
        return (
            PropDecl(name=name, optional=False, kind="bool"),
            i,
        )

    # Named type reference
    return (
        PropDecl(
            name=name, optional=False, kind="object", type_ref=marker
        ),
        i,
    )


def _parse_props_decls(
    block: str, *, depth: int, index_base: int
) -> dict[str, PropDecl]:
    """Parse prop/type field declarations inside a `{ … }` body."""
    if depth > _PROPS_SHAPE_MAX_DEPTH:
        raise NwikiError(
            f"type/props shape nesting exceeds max depth {_PROPS_SHAPE_MAX_DEPTH}",
            index=index_base,
        )
    decls: dict[str, PropDecl] = {}
    i = 0
    while True:
        i = skip_ws(block, i)
        if i >= len(block):
            break
        name, i = parse_ident(block, i)
        i = skip_ws(block, i)
        if i >= len(block) or block[i] != ":":
            raise NwikiError(
                f"prop {name}: type required after name "
                f"(use '{name}: string' or '{name}: string?')",
                index=index_base + i,
            )
        i += 1
        decl, i = _parse_type_rhs(
            block, i, name=name, depth=depth, index_base=index_base
        )
        if name in decls:
            raise NwikiError(
                f"duplicate prop declaration {name!r}",
                index=index_base + i,
            )
        decls[name] = decl
        i = skip_ws(block, i)
        if i >= len(block):
            break
        if block[i] == ",":
            i += 1
            continue
        raise NwikiError(
            "expected ',' between fields",
            index=index_base + i,
        )
    return decls


def _blocked_ranges(cleaned: str) -> list[tuple[int, int]]:
    ranges: list[tuple[int, int]] = []
    for m in _TEMPLATE.finditer(cleaned):
        ranges.append((m.start(), m.end()))
    return ranges


def _has_types_mark(cleaned: str) -> bool:
    """True when a top-level `<types />` appears outside `<template>`."""
    blocked = _blocked_ranges(cleaned)
    for m in _TYPES_MARK.finditer(cleaned):
        if not _in_blocked(m.start(), blocked):
            return True
    return False


def _in_blocked(pos: int, ranges: list[tuple[int, int]]) -> bool:
    return any(a <= pos < b for a, b in ranges)


def _match_braced_block(cleaned: str, open_brace: int) -> int:
    """Return index just past the matching `}` for `{` at open_brace."""
    if open_brace >= len(cleaned) or cleaned[open_brace] != "{":
        raise NwikiError("expected '{'", index=open_brace)
    depth = 0
    i = open_brace
    in_dq = False
    in_sq = False
    while i < len(cleaned):
        ch = cleaned[i]
        if in_dq:
            if ch == "\\" and i + 1 < len(cleaned):
                i += 2
                continue
            if ch == '"':
                in_dq = False
            i += 1
            continue
        if in_sq:
            if ch == "\\" and i + 1 < len(cleaned):
                i += 2
                continue
            if ch == "'":
                in_sq = False
            i += 1
            continue
        if ch == '"':
            in_dq = True
            i += 1
            continue
        if ch == "'":
            in_sq = True
            i += 1
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    raise NwikiError("unterminated { … }", index=open_brace)


def _stub_literal(val, *, index: int):
    """Coerce parsed stub values to plain literals (no expr / members)."""
    if isinstance(val, (str, int, float, bool)) or val is None:
        return val
    if isinstance(val, InterpString):
        parts: list[str] = []
        for p in val.parts:
            if p.kind != "literal":
                raise NwikiError(
                    "stub values must be literals (no ${…})",
                    index=index,
                )
            parts.append(str(p.value))
        return "".join(parts)
    if isinstance(val, list):
        return [_stub_literal(x, index=index) for x in val]
    if isinstance(val, dict):
        return {k: _stub_literal(v, index=index) for k, v in val.items()}
    raise NwikiError(
        "stub values must be string/number/bool/list/object literals",
        index=index,
    )


def parse_stub_block(cleaned: str) -> dict:
    """Parse top-level `stub { album: { title: \"…\" } }` (outside <template>)."""
    blocked = _blocked_ranges(cleaned)
    data: dict = {}
    for m in _STUB_HEAD.finditer(cleaned):
        if _in_blocked(m.start(), blocked):
            continue
        open_brace = m.end() - 1
        end = _match_braced_block(cleaned, open_brace)
        body = cleaned[open_brace:end]
        # body is `{ … }` — parse as object literal
        try:
            obj, j = parse_value(body, 0)
        except NwikiError as e:
            raise _rebase_error(e, open_brace) from e
        j = skip_ws(body, j)
        if j < len(body):
            raise NwikiError(
                "trailing content in stub { … }",
                index=open_brace + j,
            )
        if not isinstance(obj, dict):
            raise NwikiError("stub body must be an object", index=open_brace)
        lit = _stub_literal(obj, index=open_brace)
        for key, val in lit.items():
            if key in data:
                raise NwikiError(f"duplicate stub key {key!r}", index=open_brace)
            data[key] = val
    return data


def parse_import_from_stmts(cleaned: str) -> list[CallStmt]:
    """Parse `import Name from \"path\"` [type=…|values=[…]] outside <template>."""
    blocked = _blocked_ranges(cleaned)
    stmts: list[CallStmt] = []
    i = 0
    while True:
        m = _IMPORT_FROM.search(cleaned, i)
        if not m:
            break
        if _in_blocked(m.start(), blocked):
            i = m.end()
            continue
        binding = m.group(1)
        j = skip_ws(cleaned, m.end())
        if j >= len(cleaned) or cleaned[j] not in "\"'":
            raise NwikiError(
                'expected string path after import … from',
                index=j,
            )
        path, j = parse_string(cleaned, j)
        kwargs: dict = {"as": binding}
        j = skip_ws(cleaned, j)
        # type=Album | type=[Album] | values=[Album]
        if j < len(cleaned) and cleaned.startswith("type", j):
            if _end_word(cleaned, j, "type"):
                j = skip_ws(cleaned, j + 4)
                if j >= len(cleaned) or cleaned[j] != "=":
                    raise NwikiError(
                        "expected '=' after type",
                        index=j,
                    )
                j += 1
                j = skip_ws(cleaned, j)
                as_list = False
                if j < len(cleaned) and cleaned[j] == "[":
                    as_list = True
                    j += 1
                    j = skip_ws(cleaned, j)
                    tname, j = parse_ident(cleaned, j)
                    j = skip_ws(cleaned, j)
                    if j >= len(cleaned) or cleaned[j] != "]":
                        raise NwikiError(
                            "expected ']' after type=[…]",
                            index=j,
                        )
                    j += 1
                else:
                    tname, j = parse_ident(cleaned, j)
                kwargs["json_type"] = tname
                kwargs["json_type_list"] = as_list
        elif j < len(cleaned) and cleaned.startswith("values", j):
            if _end_word(cleaned, j, "values"):
                j = skip_ws(cleaned, j + 6)
                if j >= len(cleaned) or cleaned[j] != "=":
                    raise NwikiError(
                        "expected '=' after values",
                        index=j,
                    )
                j += 1
                j = skip_ws(cleaned, j)
                values_list = False
                if j < len(cleaned) and cleaned[j] == "[":
                    values_list = True
                    j += 1
                    j = skip_ws(cleaned, j)
                    tname, j = parse_ident(cleaned, j)
                    j = skip_ws(cleaned, j)
                    if j >= len(cleaned) or cleaned[j] != "]":
                        raise NwikiError(
                            "expected ']' after values=[…]",
                            index=j,
                        )
                    j += 1
                else:
                    tname, j = parse_ident(cleaned, j)
                kwargs["json_values"] = tname
                kwargs["json_values_list"] = values_list
        stmts.append(
            CallStmt(name="import", args=[path], kwargs=kwargs)
        )
        i = j
    return stmts


def _end_word(s: str, i: int, word: str) -> bool:
    if not s.startswith(word, i):
        return False
    end = i + len(word)
    return end >= len(s) or not (s[end].isalnum() or s[end] == "_")


def parse_top_level_calls(cleaned: str) -> list[CallStmt]:
    """Parse category/include/…/import(…) call form outside <template>."""
    blocked = _blocked_ranges(cleaned)
    stmts: list[CallStmt] = []
    i = 0
    while True:
        m = _CALL_HEAD.search(cleaned, i)
        if not m:
            break
        if _in_blocked(m.start(), blocked):
            i = m.end()
            continue
        # Skip `import Name from` — handled by parse_import_from_stmts
        if m.group(1) == "import":
            before = cleaned[m.start() : m.end()]
            # import( — OK; but if this match is somehow from-form, skip
            pass
        name = m.group(1)
        paren = m.end() - 1
        call, j = parse_call_args(cleaned, paren, name)
        args = list(call.args)
        if name == "import" and len(args) == 1 and isinstance(args[0], EnumRef):
            args = [args[0].name]
        stmts.append(CallStmt(name=name, args=args, kwargs=dict(call.kwargs)))
        i = j
    return stmts


def parse_document(source: str, *, path: str | None = None) -> Document:
    from .docpath import bind_document_name

    cleaned = strip_comments(source)

    sm = _SCRIPT_OPEN.search(cleaned)
    if sm:
        raise NwikiError(
            "<script> is removed; use top-level import/props and <template>",
            index=sm.start(),
        )

    tm = _TEMPLATE.search(cleaned)
    types_only = _has_types_mark(cleaned)
    if not tm and not types_only:
        raise NwikiError("missing required <template>…</template>")

    reject_extension(cleaned)

    doc = Document(path=path)
    doc.types_only = types_only
    doc.stmts = parse_import_from_stmts(cleaned)
    doc.stmts.extend(parse_top_level_calls(cleaned))
    doc.type_decls = parse_type_decls(cleaned)
    doc.prop_decls = parse_props_block(cleaned)
    doc.stub_data = parse_stub_block(cleaned)

    if tm:
        raw_body = tm.group(1)
        body = raw_body.strip()
        body_offset = tm.start(1) + (len(raw_body) - len(raw_body.lstrip()))
        try:
            elements, idx = parse_element_list(body, 0)
        except NwikiError as e:
            raise _rebase_error(e, body_offset) from e
        idx = skip_ws(body, idx)
        if idx < len(body):
            raise NwikiError(
                "trailing content in <template>",
                index=body_offset + idx,
            )
        _rebase_attr_starts(elements, body_offset)
        doc.template = elements
    else:
        doc.template = []

    bind_document_name(doc)
    return doc


def _rebase_attr_starts(elements: list[Element], offset: int) -> None:
    for el in elements:
        el.attr_starts = {k: v + offset for k, v in el.attr_starts.items()}
        if el.tag_start is not None:
            el.tag_start = el.tag_start + offset
        _rebase_attr_starts(el.children, offset)


def _rebase_error(err: NwikiError, offset: int) -> NwikiError:
    """Shift a body-relative NwikiError.index to a full-source absolute index."""
    if err.index is None:
        return err
    msg = err.args[0] if err.args else str(err)
    if isinstance(msg, str):
        suf = f" (at {err.index})"
        if msg.endswith(suf):
            msg = msg[: -len(suf)]
    return NwikiError(msg, index=offset + err.index)


def parse_element_list(s: str, i: int) -> tuple[list[Element], int]:
    elements: list[Element] = []
    while True:
        i = skip_ws(s, i)
        if i >= len(s):
            break
        if s.startswith("</", i):
            break
        if s.startswith("}", i):
            break
        # if let name = path { … } [else { … }]
        if s.startswith("if", i) and _end_word(s, i, "if"):
            el, i = parse_if_let(s, i)
            elements.append(el)
            continue
        if s[i] != "<":
            raise NwikiError(f"expected tag, got {s[i]!r}", index=i)
        el, i = parse_element(s, i)
        elements.append(el)
    return elements, i


def parse_if_let(s: str, i: int) -> tuple[Element, int]:
    """Parse `if let name = path { tags } [else { tags }]` → Element IfLet."""
    start = i
    if not (s.startswith("if", i) and _end_word(s, i, "if")):
        raise NwikiError("expected 'if'", index=i)
    i = skip_ws(s, i + 2)
    if not (s.startswith("let", i) and _end_word(s, i, "let")):
        raise NwikiError("expected 'let' after 'if'", index=i)
    i = skip_ws(s, i + 3)
    bind, i = parse_ident(s, i)
    i = skip_ws(s, i)
    if i >= len(s) or s[i] != "=":
        raise NwikiError("expected '=' after if let name", index=i)
    i = skip_ws(s, i + 1)
    value, i = parse_attr_value(s, i)
    if isinstance(value, PathBind):
        pass
    elif isinstance(value, MemberAccess):
        value = PathBind(parts=list(value.parts))
    else:
        raise NwikiError(
            "if let value must be a path (e.g. props.album.note)",
            index=i,
        )
    i = skip_ws(s, i)
    if i >= len(s) or s[i] != "{":
        raise NwikiError("expected '{' after if let … = …", index=i)
    i += 1
    then_kids, i = parse_element_list(s, i)
    i = skip_ws(s, i)
    if i >= len(s) or s[i] != "}":
        raise NwikiError("expected '}' to close if let block", index=i)
    i += 1
    children = list(then_kids)
    i = skip_ws(s, i)
    if s.startswith("else", i) and _end_word(s, i, "else"):
        i = skip_ws(s, i + 4)
        if i >= len(s) or s[i] != "{":
            raise NwikiError("expected '{' after else", index=i)
        i += 1
        else_kids, i = parse_element_list(s, i)
        i = skip_ws(s, i)
        if i >= len(s) or s[i] != "}":
            raise NwikiError("expected '}' to close else block", index=i)
        i += 1
        children.append(
            Element(name="Else", attrs={}, children=else_kids)
        )
    return (
        Element(
            name="IfLet",
            attrs={"bind": bind, "value": value},
            children=children,
            tag_start=start,
        ),
        i,
    )


def parse_element(s: str, i: int) -> tuple[Element, int]:
    if s[i] != "<":
        raise NwikiError("expected '<'", index=i)
    i += 1
    if i < len(s) and s[i] == "/":
        raise NwikiError("unexpected close tag", index=i)

    name_start = i
    name, i = _parse_tag_name(s, i)
    attrs: dict = {}
    attr_starts: dict[str, int] = {}
    i = skip_ws(s, i)
    while i < len(s) and s[i] not in "/>":
        if not (s[i].isalpha() or s[i] == "_"):
            raise NwikiError("expected attribute name", index=i)
        key_start = i
        while i < len(s) and (s[i].isalnum() or s[i] in "_-"):
            i += 1
        key = s[key_start:i]
        i = skip_ws(s, i)
        if i >= len(s) or s[i] != "=":
            raise NwikiError(
                f"expected '=' after attr {key}",
                index=key_start,
            )
        i += 1
        i = skip_ws(s, i)
        value_start = i
        if i < len(s) and s[i] in "\"'":
            raw, i = parse_string(s, i)
            val = parse_interp_string_content(raw)
        else:
            val, i = parse_attr_value(s, i)
        attrs[key] = val
        attr_starts[key] = value_start
        i = skip_ws(s, i)

    if i < len(s) and s.startswith("/>", i):
        return (
            Element(
                name=name,
                attrs=attrs,
                children=[],
                self_closing=True,
                attr_starts=attr_starts,
                tag_start=name_start,
            ),
            i + 2,
        )

    if i < len(s) and s[i] == ">":
        i += 1
        if name.lower() == "br":
            return (
                Element(
                    name="br",
                    attrs=attrs,
                    children=[],
                    self_closing=True,
                    attr_starts=attr_starts,
                    tag_start=name_start,
                ),
                i,
            )
        children, i = parse_element_list(s, i)
        i = skip_ws(s, i)
        close = f"</{name}>"
        if not s.startswith(close, i):
            raise NwikiError(f"expected {close}", index=i)
        return (
            Element(
                name=name,
                attrs=attrs,
                children=children,
                attr_starts=attr_starts,
                tag_start=name_start,
            ),
            i + len(close),
        )

    raise NwikiError("malformed tag", index=i)


def _parse_tag_name(s: str, i: int) -> tuple[str, int]:
    if i >= len(s) or not (s[i].isalpha() or s[i] == "_"):
        raise NwikiError("expected tag name", index=i)
    j = i + 1
    while j < len(s) and (s[j].isalnum() or s[j] in "_-"):
        j += 1
    return s[i:j], j


def parse_file(path: str, text: str | None = None) -> Document:
    from pathlib import Path

    p = Path(path)
    source = text if text is not None else p.read_text(encoding="utf-8")
    return parse_document(source, path=str(p))
