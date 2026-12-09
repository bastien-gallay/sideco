/**
 * What a gesture did, in the words of the CLI that would do it (out of undo.ts):
 * the name an undo, a redo and a refusal say it by.
 */
import type { BoardEvent } from "./events.ts";
import { findFormat } from "./formats.ts";
import type { Board } from "./workspace.ts";

/** The card a board details from now on (S13), as the command that says it. */
const originNamed = (origin: string): string => (origin ? `origin ${origin}` : "origin --clear");

/** What an event did, in the words of the CLI that would do it. */
export function nameOf(board: Board, e: BoardEvent): string {
  const q = (text: string): string => JSON.stringify(text);
  switch (e.event) {
    case "BoardCreated":
      return `board new ${q(e.title)}`;
    case "BoardRetitled":
      return `retitle ${q(e.title)}`;
    case "BoardPurposed":
      return `purpose ${q(e.purpose)}`;
    case "BoardFoldered":
      return `folder ${q(e.folder)}`;
    case "BoardOriginSet":
      return originNamed(e.origin);
    case "LaneNamed":
      return `lane ${e.lane} ${q(e.label)}`;
    case "LaneHinted":
      return `lane hint ${e.lane} ${q(e.hint)}`;
    case "AxisNamed":
      return `axis ${e.axis} ${q(e.label)}`;
    case "LaneAdded":
      return `lane add ${q(e.label || e.lane)}`;
    case "LaneRemoved":
      return `lane rm ${e.lane}`;
    case "LaneMoved":
      return `lane move ${e.lane}${e.before ? ` --before ${e.before}` : ""}`;
    case "BoardRemoved":
      return `board rm ${e.board}`;
    case "BoardRestored":
      return `restore board ${e.board}`;
    case "ElementAdded":
      return `add ${e.type} ${q(e.label)} (${e.id})`;
    case "ElementRestored":
      return `restore ${e.id}`;
    case "ElementRenamed":
      return `rename ${e.id} ${q(e.label)}`;
    case "ElementAnnotated":
      return `detail ${e.id}`;
    case "ElementMarked":
      return `${e.done ? "done" : "undone"} ${e.id}`;
    case "ElementLabeled":
      return `label ${e.id} ${q(e.label)}`;
    case "ElementUnlabeled":
      return `unlabel ${e.id} ${q(e.label)}`;
    case "ElementMoved":
      return movedName(board, e);
    case "ElementRemoved":
      return `rm ${e.id}`;
    case "ElementAttached":
      return `attach ${e.id} ${e.parent}`;
    case "ElementDetached":
      return `detach ${e.id}`;
    case "ElementGathered":
      return `gather ${e.id}`;
    case "ElementScattered":
      return `ungather ${e.id}`;
    case "ElementTopped":
      return `top ${e.id}`;
    case "ElementPlaced":
    case "BoardPlacing":
    case "BoardViewed":
      return placingName(e);
    case "ElementRenumbered":
      return e.type ? `retype ${e.id} ${e.type} ${e.to}` : `renumber ${e.id} ${e.to}`;
    case "ColumnInserted":
      return `insert-col ${e.at}`;
    case "ColumnRemoved":
      return `rm-col ${e.at}`;
    case "ColumnMoved":
      return `move-col ${e.from} ${e.to}`;
    case "EdgeAdded":
      return `link ${e.src} ${e.dst}${e.label ? ` ${q(e.label)}` : ""}${e.undirected ? " --undirected" : ""}`;
    case "EdgeRemoved":
      return `unlink ${e.src} ${e.dst}`;
    default:
      return noteName(e) ?? e.event;
  }
}

/** What a gesture on the notes did, in the words of the CLI (T453). */
function noteName(e: BoardEvent): string | undefined {
  switch (e.event) {
    case "NoteAdded":
      return e.thread
        ? `reply ${e.thread} ${JSON.stringify(e.text)}`
        : `note ${JSON.stringify(e.text)}${noteOn(e)}`;
    case "NoteResolved":
      return `resolve ${e.id}`;
    case "NoteReopened":
      return `unresolve ${e.id}`;
    // Said when the undo of a note stands in another author's way.
    case "NoteWithdrawn":
      return `undo note ${e.id}`;
    case "NoteRestored":
      return `redo note ${e.note.id}`;
    default:
      return undefined;
  }
}

/** What a note is on, as `sideco note` says it: a card, a link, or the board alone. */
function noteOn(e: Extract<BoardEvent, { event: "NoteAdded" }>): string {
  if (e.link) return ` --on ${e.link.src}>${e.link.dst}`;
  return e.target ? ` --on ${e.target}` : "";
}

/** What placing by hand did, in the words of the CLI. */
/** Where the cards stand, by hand, by their links, or under their story (T457). */
function placingName(
  e: Extract<BoardEvent, { event: "ElementPlaced" | "BoardPlacing" | "BoardViewed" }>,
): string {
  if (e.event === "BoardViewed") return `view ${e.view ?? "plain"}`;
  if (e.event === "BoardPlacing") return `placing ${e.byHand ? "hand" : "auto"}`;
  return e.at ? `place ${e.id} ${e.at.x} ${e.at.y}` : `place ${e.id}`;
}

/** A move in the words of its board: a lane, a column, or on a sequence, the card it goes before (T598). */
function movedName(board: Board, e: Extract<BoardEvent, { event: "ElementMoved" }>): string {
  const layout = findFormat(board.format)?.layout;
  if (layout === "sequence") return `move ${e.id}${e.before ? ` --before ${e.before}` : ""}`;
  return layout === "columns" ? `move ${e.id} --lane ${e.lane}` : `move ${e.id} --col ${e.col}`;
}
