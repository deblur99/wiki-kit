"""nwiki AST node types."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Union


@dataclass
class EnumRef:
    name: str  # e.g. "right", "bold", "line-through"


@dataclass
class CallExpr:
    name: str
    args: list[Any] = field(default_factory=list)
    kwargs: dict[str, Any] = field(default_factory=dict)


@dataclass
class MemberAccess:
    """e.g. props.name"""

    parts: list[str]


@dataclass
class PathBind:
    """Attribute path bind: props.a.b / props.a.b? / props.a.b ?? \"default\"."""

    parts: list[str]
    omit_if_missing: bool = False
    default: Any = None  # string | number | bool literal


@dataclass
class InterpPart:
    """Part of an interpolated string: literal or expression."""

    kind: str  # literal | expr
    value: Any


@dataclass
class InterpString:
    parts: list[InterpPart]


AttrValue = Union[
    str,
    bool,
    int,
    float,
    EnumRef,
    CallExpr,
    InterpString,
    MemberAccess,
    PathBind,
    list,
    None,
]


@dataclass
class Element:
    name: str
    attrs: dict[str, AttrValue] = field(default_factory=dict)
    children: list[Element] = field(default_factory=list)
    self_closing: bool = False
    # attr name → absolute source index of value start (for diagnostics)
    attr_starts: dict[str, int] = field(default_factory=dict)
    # absolute source index of the tag name (right after '<')
    tag_start: int | None = None


@dataclass
class CallStmt:
    name: str  # category | include | includeFrame | import | document | frame
    args: list[Any] = field(default_factory=list)  # str | EnumRef | CallExpr
    kwargs: dict[str, Any] = field(default_factory=dict)


@dataclass
class PropDecl:
    """Prop/type field: string | string? | [string] | [Type] | Type | { shape }."""

    name: str
    optional: bool = False
    # string | list | object (shaped / named type resolved to fields)
    kind: str = "string"
    fields: dict[str, "PropDecl"] | None = None
    # Unresolved named type (`album: Album`)
    type_ref: str | None = None
    # List element named type (`tracks: [Track]`); None + kind=list → [string]
    element_ref: str | None = None
    # Element shape after resolve (for [Track])
    element_fields: dict[str, "PropDecl"] | None = None


@dataclass
class Document:
    path: str | None = None
    stmts: list[CallStmt] = field(default_factory=list)
    template: list[Element] = field(default_factory=list)
    # binding → JSON map (str | HexColor CallExpr for {light,dark} tokens)
    data_namespaces: dict[str, dict[str, Any]] = field(default_factory=dict)
    # import Logo from "….png" → Logo → basename for [[파일:…]]
    asset_bindings: dict[str, str] = field(default_factory=dict)
    document_name: str | None = None
    prop_decls: dict[str, PropDecl] = field(default_factory=dict)
    # top-level `type Name { … }` in this file
    type_decls: dict[str, PropDecl] = field(default_factory=dict)
    # top-level `stub { album: { title: "…" } }` — standalone preview seeds
    stub_data: dict[str, Any] = field(default_factory=dict)
    # top-level `<types />` — type declaration file; <template> may be omitted
    types_only: bool = False
