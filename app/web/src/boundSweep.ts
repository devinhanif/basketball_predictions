// Test helpers for the chance-printing policy (Devin, 2026-12-03, "Exact number"): a checked prop chance prints its exact percent everywhere; only
// a model-only number keeps the grid's bounds ("95%+", "<5%"). Imported by tests only; nothing in the app imports this file.

/** Markup to the text a reader sees: tags removed, the escapes the renderer writes decoded, spaces collapsed. */
export function strip(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ");
}

/** Every attribute value in rendered markup (aria-label, title, data-*), decoded: the screen reader's text must say the same number. */
export function attrs(html: string): string {
  return [...html.matchAll(/\s[\w:-]+="([^"]*)"/g)].map((m) => (m[1] ?? "").replace(/&lt;/g, "<").replace(/&amp;/g, "&")).join(" | ");
}

/** The bound tokens in a text ("95%+", "<5%"): a checked chance must never be printed as one. */
export function boundTokens(text: string): string[] {
  return text.match(/95%\+|<\s?5%/g) ?? [];
}

/** Percent tokens beyond a bound that are not the bound itself ("97%", "3%"): a model-only number at a bound must never be printed as one. */
export function beyondBound(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(<\s?)?(\d+(?:\.\d+)?)%(\+)?/g)) {
    const v = Number(m[2]);
    const bound = (m[3] === "+" && v === 95) || (m[1] !== undefined && v === 5);
    if (bound) continue;
    if (v > 95 || v < 5) out.push(m[0]);
  }
  return out;
}
