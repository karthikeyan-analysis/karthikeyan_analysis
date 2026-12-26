/**
 * The formatting toolbar on question text. Bold / italic / underline are stored
 * as [b]…[/b], [i]…[/i], [u]…[/u] so existing questions (which may contain * or
 * _) read exactly as before. Superscripts, subscripts and symbols are stored as
 * real characters. Pure.
 */
export type TextStyle = "b" | "i" | "u";

export interface TextSegment {
  text: string;
  b: boolean;
  i: boolean;
  u: boolean;
}

const TAG = /\[(\/?)([biu])\]/g;

export function parseRichText(input: string): TextSegment[] {
  const out: TextSegment[] = [];
  const open: Record<TextStyle, number> = { b: 0, i: 0, u: 0 };
  let last = 0;
  const push = (text: string) => {
    if (text) out.push({ text, b: open.b > 0, i: open.i > 0, u: open.u > 0 });
  };
  for (const m of (input || "").matchAll(TAG)) {
    push(input.slice(last, m.index));
    const style = m[2] as TextStyle;
    open[style] = Math.max(0, open[style] + (m[1] ? -1 : 1));
    last = m.index! + m[0].length;
  }
  push((input || "").slice(last));
  return out;
}

export const plainText = (input: string) => (input || "").replace(TAG, "");

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Escaped HTML (line breaks kept) for the printed papers and response sheets. */
export function richTextToHtml(input: string): string {
  return parseRichText(input)
    .map((s) => {
      let html = escapeHtml(s.text).replace(/\r?\n/g, "<br />");
      if (s.u) html = `<u>${html}</u>`;
      if (s.i) html = `<em>${html}</em>`;
      if (s.b) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

const SUPERS: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", x: "ˣ", y: "ʸ",
};
const SUBS: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", n: "ₙ", i: "ᵢ", x: "ₓ", a: "ₐ", e: "ₑ",
};

export const toSuperscript = (s: string) => [...s].map((c) => SUPERS[c] ?? c).join("");
export const toSubscript = (s: string) => [...s].map((c) => SUBS[c] ?? c).join("");

export type RichAction = TextStyle | "sup" | "sub" | "bullet" | "number" | "sigma";

/** Applies a toolbar button to the selected part of a textarea value. */
export function applyRichAction(value: string, start: number, end: number, action: RichAction): { value: string; start: number; end: number } {
  const before = value.slice(0, start);
  const picked = value.slice(start, end);
  const after = value.slice(end);
  const wrap = (next: string, from: number, to: number) => ({ value: before + next + after, start: start + from, end: start + to });

  if (action === "b" || action === "i" || action === "u") {
    return wrap(`[${action}]${picked}[/${action}]`, 3, 3 + picked.length);
  }
  if (action === "sup" || action === "sub") {
    // Nothing selected: convert the character just typed ("x2" → "x²").
    const convert = action === "sup" ? toSuperscript : toSubscript;
    if (picked) return wrap(convert(picked), 0, convert(picked).length);
    if (!before) return { value, start, end };
    const next = before.slice(0, -1) + convert(before.slice(-1));
    return { value: next + after, start: next.length, end: next.length };
  }
  if (action === "sigma") return wrap("Σ", 1, 1);

  // Lists: prefix every selected line (from the start of the first one).
  const lineStart = before.lastIndexOf("\n") + 1;
  const block = value.slice(lineStart, end);
  const listed = block
    .split("\n")
    .map((line, i) => (action === "bullet" ? `• ${line}` : `${i + 1}. ${line}`))
    .join("\n");
  const out = value.slice(0, lineStart) + listed + after;
  return { value: out, start: lineStart + listed.length, end: lineStart + listed.length };
}
