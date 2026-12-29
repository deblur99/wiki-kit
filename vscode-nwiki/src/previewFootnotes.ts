/** Preview: namuwiki `[* body]` / `[*label body]` → HTML footnote marker. */

export type EscapeAttrFn = (s: string) => string;

export function footnoteDisplayLabel(label: string, rest: string | undefined): string {
  const hasBody = rest !== undefined && rest !== "";
  const note = hasBody ? (label ? `${label} ${rest}` : rest) : label;
  const display = label ? `[*${label}]` : "[*]";
  return display;
}

export function footnoteTitle(label: string, rest: string | undefined): string {
  const hasBody = rest !== undefined && rest !== "";
  return hasBody ? (label ? `${label} ${rest}` : rest) : label;
}

export function footnoteToHtml(
  label: string,
  rest: string | undefined,
  escapeAttr: EscapeAttrFn
): string {
  const display = footnoteDisplayLabel(label, rest);
  const note = footnoteTitle(label, rest);
  return `<span class="footnote" title="${escapeAttr(note)}">${display}</span>`;
}

/** Replace wiki footnote markers (after `[[…]]` link conversion). */
export function replaceFootnotes(s: string, escapeAttr: EscapeAttrFn): string {
  return s.replace(/\[\*([^\s\]]*)(?:\s+([^\]]*))?\]/g, (_m, label, rest) =>
    footnoteToHtml(label, rest, escapeAttr)
  );
}