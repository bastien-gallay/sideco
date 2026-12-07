/**
 * The boards a palette keeps for what the reader types (T536): every word typed found in the board's title, its
 * workshop or its id, case and accents aside. Those whose title starts with the first word come first; the rest keep
 * the project's order.
 */
import { fold as folded } from "./find.ts";

export interface Matchable {
  id: string;
  title: string;
  /** The workshop's name, as the page says it. */
  workshop: string;
  /** The folder it is filed in (T520): a word of it finds the board too. */
  folder?: string;
}

export function matchBoards<T extends Matchable>(boards: readonly T[], typed: string): T[] {
  const words = folded(typed).split(/\s+/).filter(Boolean);
  const [first] = words;
  if (first === undefined) return [...boards];
  const kept = boards.filter((board) => {
    const said = folded(`${board.title} ${board.workshop} ${board.folder ?? ""} ${board.id}`);
    return words.every((word) => said.includes(word));
  });
  const leads = (board: T): number => (folded(board.title).startsWith(first) ? 0 : 1);
  return kept.sort((a, b) => leads(a) - leads(b));
}
