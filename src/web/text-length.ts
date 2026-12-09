/** How long a text of the board is in its font, measured once (out of headings.ts, T620). */

/**
 * A heading's words are as long as their text in their font, wherever they are: measured once (T600). Measured at
 * each paint, among the board's other changes, each measure laid the whole board out again first.
 */
const lengths = new Map<string, number>();
const LENGTHS_KEPT = 500;
if (typeof document !== "undefined") {
  document.fonts?.addEventListener("loadingdone", () => lengths.clear());
  void document.fonts?.ready.then(() => lengths.clear());
}

export function textLength(text: SVGTextElement): number {
  const key = `${text.getAttribute("class")}|${text.textContent}`;
  const known = lengths.get(key);
  if (known !== undefined) return known;
  const length = text.getComputedTextLength();
  // A heading out of the page, or hidden, measures 0: measured again once shown.
  if (length > 0 && text.isConnected) {
    if (lengths.size >= LENGTHS_KEPT) lengths.clear();
    lengths.set(key, length);
  }
  return length;
}
