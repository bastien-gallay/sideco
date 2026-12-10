/**
 * What a double click writes, by what it lands on: a lane's name, its hint, a word
 * of an axis, a link's name. board-view.ts says how each is written; this module
 * says which one a double click is for.
 */
import { LANE_NAME } from "./lane-names.ts";

/** How each thing a double click may land on is written. */
export interface Writers {
  heading: (text: SVGTextElement) => void;
  hint: (lane: string) => void;
  axis: (text: SVGTextElement) => void;
  link: (src: string, dst: string) => void;
}

/** Writes what a double click lands on; false for none of them, where a card is added instead. */
export function writeUnder(target: Element | null, write: Writers): boolean {
  const heading = target?.closest<SVGTextElement>(LANE_NAME);
  const hinted = target?.closest<SVGTextElement>("text.lane-hint, text.lane-hint-blank")?.dataset.lane;
  const axis = target?.closest<SVGTextElement>("text.axis-label, text.axis-bound");
  const conn = target?.closest<SVGGElement>("g.conn")?.dataset;
  if (heading) write.heading(heading);
  else if (hinted) write.hint(hinted);
  else if (axis) write.axis(axis);
  else if (conn?.src && conn.dst) write.link(conn.src, conn.dst);
  else return false;
  return true;
}
