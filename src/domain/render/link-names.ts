/**
 * The names written along links (out of svg.ts): a link's, on its lines, and a sequence's message's, cut to its
 * arrow on a ground of its own. Cut short, a name says itself whole on hover.
 */
import { LABEL_CHAR_W, NAME_LINE_H, NAME_LINES, nameLines } from "../layout/connector-labels.ts";
import { wrap } from "../layout/scene.ts";
import { esc } from "./escape.ts";

/**
 * A message's name on a sequence (S371): cut to the width its arrow gives, its last line just above the arrow,
 * on a ground of its own so that a lifeline it crosses does not strike it through; cut, it is said whole on hover.
 */
export function groundedName(label: string, x: number, y: number, width: number): string {
  const lines = wrap(label, Math.max(1, Math.floor(width / LABEL_CHAR_W)), NAME_LINES);
  const top = y - (lines.length - 1) * NAME_LINE_H;
  const longest = Math.max(...lines.map((l) => l.length)) * LABEL_CHAR_W;
  const ground = `<rect class="conn-label-ground" x="${x - 2}" y="${top - 10}" width="${longest + 4}" height="${lines.length * NAME_LINE_H + 2}" rx="2"/>`;
  return ground + nameText(lines, label, x, top);
}

/** A link's name on its lines; cut short, the link says it whole on hover. */
export function connectorName(label: string, x: number, y: number): string {
  const lines = nameLines(label);
  if (lines.length === 1 && lines[0] === label)
    return `<text class="conn-label" x="${x}" y="${y}">${esc(label)}</text>`;
  return nameText(lines, label, x, y);
}

/** A name on its lines, from (x, y) down; cut short, it says itself whole on hover. */
function nameText(lines: readonly string[], label: string, x: number, y: number): string {
  const spans = lines.map((l, k) => `<tspan x="${x}" dy="${k === 0 ? 0 : NAME_LINE_H}">${esc(l)}</tspan>`);
  const whole = lines.join(" ") === label ? "" : `<title>${esc(label)}</title>`;
  return `<text class="conn-label" x="${x}" y="${y}">${whole}${spans.join("")}</text>`;
}
