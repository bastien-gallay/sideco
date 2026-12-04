/**
 * What the Archive… dialog shows before anything moves (T443): the done cards that go, and each one that
 * stays with the open cards that hold it, its story named as such. Pure, for a test: archive-ask.ts draws it.
 */
import type { Archiving } from "../domain/archive.ts";
import type { Locale } from "../domain/i18n.ts";
import { kinOf } from "../domain/kin.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { WORDS } from "./archive-words.ts";

export interface Preview {
  leaving: string[];
  staying: string[];
}

const titled = (board: Board, id: string): string => {
  const title = findElement(board, id)?.label;
  return title ? `${id} ${title}` : id;
};

/** Each card by its id and title; one that stays says what holds it: its story first, by that name. */
export function previewOf(board: Board, plan: Archiving, locale: Locale): Preview {
  const w = WORDS[locale];
  const said = ({ id, open }: Archiving["stay"][number]): string => {
    const story = kinOf(board, id).parent;
    const holders = open.map((o) => (o === story ? w.itsStory(titled(board, o)) : titled(board, o)));
    return `${titled(board, id)} — ${w.heldBy(holders.join(", "))}`;
  };
  return { leaving: plan.take.map((id) => titled(board, id)), staying: plan.stay.map(said) };
}

/** The board the done cards go to first: its own archive, `<id>-archive`, or else one named an archive. */
export function archiveFor(board: string, others: readonly { id: string }[]): string | undefined {
  return (
    others.find((b) => b.id === `${board}-archive`)?.id ??
    others.find((b) => b.id.includes("archive"))?.id ??
    others[0]?.id
  );
}
