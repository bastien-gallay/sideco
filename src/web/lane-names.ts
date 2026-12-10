/**
 * The names of a kanban's lanes, taken out of mountBoard (T363, tidy): what a double click,
 * the "+" and the "×" of the headings, and the keys on a name do with a lane. Each gesture
 * sends a command; the board changes when the event comes back.
 *
 * A story map's lanes (T404) are the same lanes laid across: their names, in the margin,
 * take the same gestures, the arrows turned a quarter (T363): ↑ ↓ to the next lane, → to
 * its stories, Shift and ↑ or ↓ to move it. What their margin offers under the pointer is
 * in story-lane-offers.ts.
 */

import { lanesOf } from "../domain/formats.ts";
import type { Scene } from "../domain/layout/index.ts";
import { inLane, laneKind } from "../domain/story-lanes.ts";
import type { Board } from "../domain/workspace.ts";
import { type Keyed, type LaneKey, laneKey } from "./board-keys.ts";
import type { mountEditor } from "./card-editor.ts";
import { t } from "./locale.ts";
import { isLive, send } from "./store.ts";
import { type Direction, laneKeyMove } from "./view.ts";

export { offersAt } from "./story-lane-offers.ts";

/** The name of any lane: a kanban's heading, or a story map's in the margin. */
export const LANE_NAME = "text.lane-label, text.slice-label";

/** The name of the lane `lane`, as a selector. */
export const laneNamed = (lane: string): string => `:is(${LANE_NAME})[data-lane="${CSS.escape(lane)}"]`;

/** A story map's lane is laid across: its name's arrows turn a quarter. */
const across = (label: Element): boolean => label.classList.contains("slice-label");

const TURNED: Record<string, string> = {
  ArrowUp: "ArrowLeft",
  ArrowDown: "ArrowRight",
  ArrowRight: "ArrowDown",
  ArrowLeft: "ArrowUp",
};

/** A key on a lane's name, as on a kanban's: across, ↑ ↓ go from lane to lane and → to its cards. */
const asKanban = (label: Element, e: Keyed): Keyed =>
  across(label)
    ? {
        key: TURNED[e.key] ?? e.key,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
      }
    : e;

/** The words of a board's lanes: a kanban's columns, a story map's lanes. */
const wordsOf = (board: Board) =>
  laneKind(board)
    ? {
        name: t.storyLaneName,
        movedTo: t.storyLaneMovedTo,
        notEmpty: t.storyLaneNotEmpty,
        removed: t.storyLaneRemoved,
      }
    : { name: t.laneName, movedTo: t.laneMovedTo, notEmpty: t.laneNotEmpty, removed: t.laneRemoved };

/** What the lanes' names need of the board on screen. */
export interface LaneNameHooks {
  board(): Board | undefined;
  bands(): Scene["bands"];
  heads: SVGGElement;
  open: ReturnType<typeof mountEditor>["open"];
  saved(sending: Promise<unknown>): Promise<boolean>;
  /** The lane whose name has the keyboard once the board is painted again. */
  arrive(lane: string | undefined): void;
  focusCard(id: string): void;
  announce(words: string): void;
  notice(words: string): void;
  removed(words: string): void;
}

export interface LaneNames {
  rename(heading: SVGTextElement): void;
  hint(lane: string): void;
  nameNew(offer: SVGGElement): void;
  remove(lane: string): void;
}

/** Opens the editor on the name of a lane: what is typed is the name this board gives it. */
function renameLane(hooks: LaneNameHooks, heading: SVGTextElement): void {
  const lane = heading.dataset.lane;
  const board = hooks.board();
  if (!board || !lane) return;
  const boardId = board.id;
  const box = heading.getBoundingClientRect();
  hooks.open(
    new DOMRect(box.left - 6, box.top - 6, 180, 36),
    heading.textContent ?? "",
    wordsOf(board).name,
    { fill: "var(--surface)", ink: "var(--ink)" },
    (label) => {
      return hooks.saved(send({ kind: "name-lane", board: boardId, lane, label }));
    },
  );
}

/**
 * Opens the editor on what a lane stands for, under its name: over the
 * subtitle, or where one would go. Emptied, the workshop's words come back.
 */
function hintLane(hooks: LaneNameHooks, lane: string): void {
  const board = hooks.board();
  if (!board || !isLive()) return;
  const boardId = board.id;
  const band = hooks.bands().find((b) => b.kind === "lane" && b.id === lane);
  const spot = hooks.heads.querySelector<SVGTextElement>(
    `text.lane-hint[data-lane="${CSS.escape(lane)}"], text.lane-hint-blank[data-lane="${CSS.escape(lane)}"]`,
  );
  const box = (
    spot ?? hooks.heads.querySelector(`text.lane-label[data-lane="${CSS.escape(lane)}"]`)
  )?.getBoundingClientRect();
  if (!box) return;
  hooks.open(
    new DOMRect(box.left - 6, box.top - 8, 220, 36),
    band?.hint ?? "",
    t.laneHintName,
    { fill: "var(--surface)", ink: "var(--ink)" },
    (hint) => hooks.saved(send({ kind: "hint-lane", board: boardId, lane, hint })),
    { name: t.laneHintName, lines: false, blank: true },
  );
}

/** Opens the editor on the edge where the "+" was: what is typed names the lane added there. */
function nameNewLane(hooks: LaneNameHooks, offer: SVGGElement): void {
  const box = offer.getBoundingClientRect();
  nameLaneAt(hooks, new DOMRect(box.left + box.width / 2 - 90, box.top - 7, 180, 36), offer.dataset.before);
}

/** The editor that names a lane added before `before`, else last; once drawn, its heading has the keyboard. */
function nameLaneAt(hooks: LaneNameHooks, box: DOMRect, before: string | undefined): void {
  const board = hooks.board();
  if (!board || !isLive()) return;
  const boardId = board.id;
  hooks.open(box, "", t.laneName, { fill: "var(--surface)", ink: "var(--ink)" }, (label) =>
    hooks.saved(
      send({ kind: "add-lane", board: boardId, label, ...(before ? { before } : {}) }).then((minted) => {
        const lane = minted?.[0];
        if (lane) hooks.arrive(lane);
        return minted;
      }),
    ),
  );
}

function removeLane(hooks: LaneNameHooks, lane: string): void {
  const board = hooks.board();
  if (!board || !isLive()) return;
  const named = hooks
    .bands()
    .find((band) => (band.kind === "lane" || band.kind === "slice") && band.id === lane);
  const name = named?.label ?? lane;
  void send({ kind: "remove-lane", board: board.id, lane }).then((done) => {
    if (done !== undefined) hooks.removed(wordsOf(board).removed(name));
  });
}

/** The name of a lane the keyboard is on, among the lanes of its board. */
interface OnLane {
  on: Board;
  label: SVGTextElement;
  lane: string;
  lanes: string[];
  at: number;
}

const focusLane = (hooks: LaneNameHooks, id: string | undefined): void =>
  id === undefined
    ? undefined
    : hooks.heads.querySelector<SVGTextElement>(laneNamed(id))?.focus({ preventScroll: true });

/** Moves a lane by its keys, and says where it got; false where it cannot go that way. */
function moveLaneByKey(
  hooks: LaneNameHooks,
  { on, label, lane, lanes, at }: OnLane,
  direction: Direction,
): boolean {
  const command = laneKeyMove(on, lane, direction);
  if (!command) return false;
  const name = label.textContent ?? lane;
  hooks.arrive(lane);
  void send(command).then((done) => {
    if (done !== undefined)
      hooks.announce(wordsOf(on).movedTo(name, at + (direction === "right" ? 2 : 0), lanes.length));
  });
  return true;
}

/** Removes a lane by its key: one that holds cards says why not, and the last one stays. */
function removeLaneByKey(hooks: LaneNameHooks, { on, label, lane, lanes, at }: OnLane): boolean {
  if (on.elements.some((e) => inLane(on, e, lane))) {
    hooks.notice(wordsOf(on).notEmpty(label.textContent ?? lane));
    return true;
  }
  if (lanes.length < 2) return false;
  hooks.arrive(lanes[at + 1] ?? lanes[at - 1]);
  removeLane(hooks, lane);
  return true;
}

type LaneActions = { [K in LaneKey["ask"]]: (l: OnLane, key: Extract<LaneKey, { ask: K }>) => unknown };

/** What each key of a lane's name does; false for a key that had nothing to do, left to the browser. */
function laneActions(hooks: LaneNameHooks): LaneActions {
  return {
    "to-lane": (l, key) => {
      const next = l.lanes[l.at + key.by];
      if (next) focusLane(hooks, next);
    },
    "to-cards": (l) => {
      const first = l.on.elements.find((e) => inLane(l.on, e, l.lane));
      if (first) hooks.focusCard(first.id);
    },
    move: (l, key) => moveLaneByKey(hooks, l, key.direction),
    add: (l, key) => {
      const box = l.label.getBoundingClientRect();
      nameLaneAt(
        hooks,
        new DOMRect(box.left - 6, box.bottom + 6, 180, 36),
        key.after ? l.lanes[l.at + 1] : l.lane,
      );
    },
    // A story map's lanes say nothing more under their names.
    hint: (l) => {
      if (across(l.label)) return false;
      hooks.arrive(l.lane);
      hintLane(hooks, l.lane);
    },
    rename: (l) => {
      hooks.arrive(l.lane);
      renameLane(hooks, l.label);
    },
    remove: (l) => removeLaneByKey(hooks, l),
  };
}

/**
 * A story map's lane name the keyboard lands on, under the columns' heading that covers it as the board scrolls
 * (T633): the board scrolls it clear, as far as the scroll padding a card is brought to keeps.
 */
function clearOfHeading(event: FocusEvent): void {
  const label = (event.target as Element | null)?.closest?.("text.slice-label");
  // Clicked, it stays where the pointer found it: moved, a double click's second click would miss it (T678).
  if (label?.matches(":active")) return;
  const scroll = label?.closest<HTMLElement>(".canvas-scroll");
  if (!label || !scroll) return;
  const under =
    scroll.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(scroll).scrollPaddingTop) || 0);
  const top = label.getBoundingClientRect().top;
  if (top < under) scroll.scrollBy(0, top - under);
}

export function laneNames(root: SVGSVGElement, hooks: LaneNameHooks): LaneNames {
  const onLane = laneActions(hooks);
  root.addEventListener("focusin", clearOfHeading);
  root.addEventListener("keydown", (event) => {
    const label = (event.target as Element | null)?.closest?.<SVGTextElement>(LANE_NAME);
    const lane = label?.dataset.lane;
    const board = hooks.board();
    if (!label || !lane || !board) return;
    const key = laneKey(asKanban(label, event));
    if (!key || !("reads" in key || isLive())) return;
    const lanes = lanesOf(board);
    const l: OnLane = { on: board, label, lane, lanes, at: lanes.indexOf(lane) };
    if ((onLane[key.ask] as (l: OnLane, key: LaneKey) => unknown)(l, key) === false) return;
    event.preventDefault();
    event.stopPropagation();
  });
  return {
    rename: (heading) => renameLane(hooks, heading),
    hint: (lane) => hintLane(hooks, lane),
    nameNew: (offer) => nameNewLane(hooks, offer),
    remove: (lane) => removeLane(hooks, lane),
  };
}
