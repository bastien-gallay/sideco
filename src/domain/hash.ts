/** FNV-1a over the code points of a text, as an unsigned 32-bit number: the same text, the same number. */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash;
}
