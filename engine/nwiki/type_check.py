"""Validate runtime/JSON values against PropDecl shapes (build + shared by IDE)."""

from __future__ import annotations

from typing import Any

from .ast import PropDecl
from .errors import NwikiError


def validate_against_decl(decl: PropDecl, val: Any, *, path: str) -> None:
    """Raise NwikiError if val does not match decl (resolved type_ref/fields)."""
    if decl.kind == "list":
        if not isinstance(val, list):
            raise NwikiError(
                f"{path}: expected list, got {type(val).__name__}"
            )
        elem = _element_decl(decl)
        if elem is not None:
            for i, item in enumerate(val):
                validate_against_decl(elem, item, path=f"{path}[{i}]")
        else:
            for i, item in enumerate(val):
                if not isinstance(item, str):
                    raise NwikiError(
                        f"{path}[{i}]: expected string, got {type(item).__name__}"
                    )
        return

    if decl.kind == "object":
        if not isinstance(val, dict):
            raise NwikiError(
                f"{path}: expected object, got {type(val).__name__}"
            )
        fields = decl.fields or {}
        for key in val:
            if key not in fields:
                raise NwikiError(
                    f"{path}: unknown field {key!r} (not in type shape)"
                )
        for fname, fdecl in fields.items():
            if not fdecl.optional and fname not in val:
                raise NwikiError(
                    f"{path}: missing required field {fname!r}"
                )
            if fname not in val:
                continue
            validate_against_decl(fdecl, val[fname], path=f"{path}.{fname}")
        return

    if decl.kind == "bool":
        if not isinstance(val, bool):
            raise NwikiError(
                f"{path}: expected bool, got {type(val).__name__}"
            )
        return

    # string
    if not isinstance(val, str):
        raise NwikiError(
            f"{path}: expected string, got {type(val).__name__}"
        )


def _element_decl(decl: PropDecl) -> PropDecl | None:
    """Typed list element decl, or None for [string]."""
    if decl.element_fields is not None:
        return PropDecl(
            name="_elem",
            optional=False,
            kind="object",
            fields=decl.element_fields,
        )
    if decl.element_ref:
        # Unresolved — caller should resolve first
        return None
    return None


def validate_json_root(
    data: Any,
    *,
    type_name: str | None,
    as_list: bool,
    values_elem: str | None,
    values_as_list: bool = False,
    types: dict[str, PropDecl],
    path: str,
) -> None:
    """
    Check loaded JSON against import annotation.

    - type=Album → root matches Album
    - type=[Album] → root is list of Album
    - values=Album → root object; each value is Album
    - values=[Album] → root object; each value is [Album]
    """
    if values_elem is not None:
        if not isinstance(data, dict):
            raise NwikiError(
                f"{path}: values= expects a JSON object root"
            )
        elem = types.get(values_elem)
        if elem is None:
            raise NwikiError(f"unknown type {values_elem!r} on JSON import")
        if elem.kind != "object" or elem.fields is None:
            raise NwikiError(
                f"values={values_elem}: type must be an object shape"
            )
        if values_as_list:
            item_decl = PropDecl(
                name="_",
                kind="list",
                element_fields=elem.fields,
            )
        else:
            item_decl = elem
        for key, val in data.items():
            validate_against_decl(item_decl, val, path=f"{path}.{key}")
        return

    if type_name is None:
        return

    tdecl = types.get(type_name)
    if tdecl is None:
        raise NwikiError(f"unknown type {type_name!r} on JSON import")

    if as_list:
        list_decl = PropDecl(
            name="_",
            kind="list",
            element_fields=tdecl.fields if tdecl.kind == "object" else None,
        )
        if tdecl.kind != "object":
            raise NwikiError(
                f"type=[{type_name}]: type must be an object shape"
            )
        validate_against_decl(list_decl, data, path=path)
        return

    validate_against_decl(tdecl, data, path=path)
