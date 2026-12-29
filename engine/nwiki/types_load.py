"""Load project types.nwiki and resolve PropDecl type_ref / element_ref."""

from __future__ import annotations

from pathlib import Path

from .ast import Document, PropDecl
from .errors import NwikiError

_MAX_DEPTH = 5


def find_project_root(start: Path) -> Path | None:
    """Walk parents for nwiki.json; return that directory."""
    cur = start if start.is_dir() else start.parent
    for _ in range(12):
        if (cur / "nwiki.json").is_file():
            return cur
        parent = cur.parent
        if parent == cur:
            break
        cur = parent
    return None


def load_project_types(entry: Path) -> dict[str, PropDecl]:
    """Parse types.nwiki next to nwiki.json (empty if missing)."""
    root = find_project_root(entry)
    if root is None:
        return {}
    path = root / "types.nwiki"
    if not path.is_file():
        return {}
    from .parser import parse_types_file

    return parse_types_file(path)


def merge_type_envs(
    project: dict[str, PropDecl], local: dict[str, PropDecl]
) -> dict[str, PropDecl]:
    """Local file types override project types."""
    out = dict(project)
    out.update(local)
    return out


def resolve_decl_refs(
    decl: PropDecl, types: dict[str, PropDecl], *, depth: int = 0
) -> PropDecl:
    """Return a copy with type_ref/element_ref expanded to fields."""
    if depth > _MAX_DEPTH:
        raise NwikiError(
            f"type nesting exceeds max depth {_MAX_DEPTH}"
        )
    if decl.type_ref:
        target = types.get(decl.type_ref)
        if target is None:
            raise NwikiError(f"unknown type {decl.type_ref!r}")
        resolved = resolve_decl_refs(target, types, depth=depth + 1)
        return PropDecl(
            name=decl.name,
            optional=decl.optional,
            kind=resolved.kind,
            fields=resolved.fields,
            element_ref=resolved.element_ref,
            element_fields=resolved.element_fields,
        )

    fields = None
    if decl.fields is not None:
        fields = {
            k: resolve_decl_refs(v, types, depth=depth + 1)
            for k, v in decl.fields.items()
        }

    element_fields = decl.element_fields
    if decl.element_ref:
        target = types.get(decl.element_ref)
        if target is None:
            raise NwikiError(f"unknown type {decl.element_ref!r}")
        resolved = resolve_decl_refs(target, types, depth=depth + 1)
        if resolved.kind != "object" or resolved.fields is None:
            raise NwikiError(
                f"[{decl.element_ref}] element type must be an object shape"
            )
        element_fields = resolved.fields

    return PropDecl(
        name=decl.name,
        optional=decl.optional,
        kind=decl.kind,
        fields=fields,
        type_ref=None,
        element_ref=None,
        element_fields=element_fields,
    )


def resolve_props_decls(
    decls: dict[str, PropDecl], types: dict[str, PropDecl]
) -> dict[str, PropDecl]:
    return {k: resolve_decl_refs(v, types) for k, v in decls.items()}


def attach_resolved_types(doc: Document) -> dict[str, PropDecl]:
    """Load project+local types, resolve doc.prop_decls in place, return type env."""
    entry = Path(doc.path) if doc.path else Path(".")
    env = merge_type_envs(load_project_types(entry), doc.type_decls)
    # Resolve named types in the env itself (for JSON import checks)
    resolved_env = {
        k: resolve_decl_refs(v, env) for k, v in env.items()
    }
    doc.prop_decls = resolve_props_decls(doc.prop_decls, resolved_env)
    doc.type_decls = resolved_env
    return resolved_env
