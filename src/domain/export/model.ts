/**
 * The interchange file: one JSON object per board, which `sideco import` turns
 * back into a board. It says its `version`. Version 3, written here, says a story
 * map's lanes as a kanban's, `to-sort` with them (absent, it was removed), and each
 * story's lane (T404). A version 3 file of the day before T404 said them as `slices`,
 * `slice-0` for `to-sort`; it still loads. Version 2 counts `col` from 1 as the
 * board does, and edges are `{src, dst, label}`; its `slices` leave `to-sort` unsaid,
 * and it is kept. A file with no version is version 1 and still loads: `col` from 0, edges
 * also as `[src, dst]` pairs, and `external` read as `system`. Unknown fields are
 * ignored on the way in. Version 4 says each card's `parent`, a task's story (T455); in an older
 * file, a link from a story to its task is read as the task's parent, as the journal reads it.
 * A card in a pile says its `group`, the id of the card on top of it (T668): an older file has none.
 */
import { type Command, CommandError, type Spot, slugify } from "../commands.ts";
import { addsLanes, type Format, findFormat, findType, wearsDone } from "../formats.ts";
import { membersOf } from "../groups.ts";
import { idParts, isElementId } from "../ids.ts";
import { heldBy, highestUsed } from "../minting.ts";
import { checkOrigin } from "../origin.ts";
import { holds, parentOf } from "../parent.ts";
import { DEFAULT_LANE, laneOfSlice } from "../story-lanes.ts";
import { type Board, findElement, type Workspace } from "../workspace.ts";

export interface ModelElement {
  id?: string;
  type: string;
  label: string;
  col?: number;
  lane?: string;
  detail?: string;
  labels?: string[];
  done?: boolean;
  /** On a diagram placed by hand, where the card stands. */
  at?: { x: number; y: number };
  /** The card it is a part of, a task's story (T455). */
  parent?: string;
  /** The pile it is in, a retro's points that say the same (T668), named by the card seen on top of it. */
  group?: string;
}

/** The version of the file `toModel` writes. */
export const MODEL_VERSION = 4;

export interface Model {
  version: number;
  title: string;
  format: string;
  /** The lanes the board calls its own way, by lane id. */
  lanes?: Record<string, string>;
  /** The board's lanes in order, when it added, moved or removed some of its workshop's. */
  laneOrder?: string[];
  /** The question the board asks, where it asks its own. */
  purpose?: string;
  folder?: string;
  /**
   * The card the board details (S13), and its name: import gives it back where a card of that id bears that name
   * and opens no other board (T574). Ids repeat from project to project: the name says it is the same card.
   */
  origin?: string;
  originLabel?: string;
  /** What the board says its lanes stand for, by lane id, where it says it its own way. */
  hints?: Record<string, string>;
  /** The axes of a plan the board names its own way. */
  axes?: Partial<Record<"x" | "y", { label: string; low?: string; high?: string }>>;
  /** A story map's lanes as said before T404: read, never written. */
  slices?: { id: string; label: string }[];
  /** A diagram whose cards stay where they were put. */
  byHand?: true;
  /** A kanban viewed folded, each story's tasks under it (T457). */
  view?: "folded";
  elements: ModelElement[];
  edges: { src: string; dst: string; label?: string }[];
}

/** Version 1 files may say `external` for `system`. */
const V1_TYPE_ALIASES: Record<string, string> = { external: "system" };

export function toModel(board: Board, originLabel?: string): Model {
  const layout = findFormat(board.format)?.layout;
  return {
    version: MODEL_VERSION,
    title: board.title,
    format: board.format,
    ...(Object.keys(board.lanes).length > 0 ? { lanes: { ...board.lanes } } : {}),
    ...(board.laneOrder ? { laneOrder: [...board.laneOrder] } : {}),
    ...(board.purpose ? { purpose: board.purpose } : {}),
    ...(board.folder ? { folder: board.folder } : {}),
    ...(board.origin ? { origin: board.origin, ...(originLabel ? { originLabel } : {}) } : {}),
    ...(board.hints && Object.keys(board.hints).length > 0 ? { hints: { ...board.hints } } : {}),
    ...(board.axes && Object.keys(board.axes).length > 0 ? { axes: structuredClone(board.axes) } : {}),
    ...(board.byHand ? { byHand: true as const } : {}),
    ...(board.view ? { view: board.view } : {}),
    elements: board.elements.map((e) => ({
      id: e.id,
      type: e.type,
      label: e.label,
      ...(layout === "timeline" ? { col: e.col } : {}),
      // A story map's story keeps its lane (T404).
      ...(layout === "columns" || e.lane ? { lane: e.lane } : {}),
      ...(e.detail ? { detail: e.detail } : {}),
      ...(wearsDone(board, e) ? { done: true } : {}),
      ...(e.labels?.length ? { labels: [...e.labels] } : {}),
      ...(e.at ? { at: { ...e.at } } : {}),
      ...(parentOf(board, e) ? { parent: e.parent } : {}),
      ...pileOf(board, e.group),
    })),
    edges: board.edges.map((edge) => ({
      src: edge.src,
      dst: edge.dst,
      ...(edge.label ? { label: edge.label } : {}),
    })),
  };
}

/** The id a model's board is made under, not yet free: the slug of its title, or of its file's name, extensions left out. */
export function modelSlug(model: unknown, fileName: string): string {
  const title = (model as { title?: unknown } | null)?.title;
  return slugify(typeof title === "string" ? title : fileName.replace(/^.*\//, "").replace(/\..*$/, ""));
}

/**
 * The commands that rebuild a model as a new board. Elements keep the order of
 * the file, which is their stacking order, and the ids of the file, which is how
 * people refer to them. An id under a letter its kind no longer takes is given
 * anew, and so is, given the project's workspace, an id it already holds, since
 * an id is given once in the whole project.
 */
export function fromModel(input: unknown, board: string, ws?: Workspace): Command[] {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new CommandError("a model file is a JSON object");
  }
  const model = input as Record<string, unknown>;
  const version = readVersion(model.version);
  const v1 = version === 1;
  const formatId = typeof model.format === "string" ? model.format : "event-storming";
  const format = findFormat(formatId);
  const layout = format?.layout;
  const title = typeof model.title === "string" && model.title.trim() ? model.title : board;
  // The card it details comes along where it can (T574).
  const origin =
    typeof model.origin === "string" && !originLeftOut(model, board, ws) ? model.origin : undefined;
  const commands: Command[] = [
    { kind: "create-board", board, title, format: formatId, ...(origin ? { origin } : {}) },
  ];
  const names = (typeof model.lanes === "object" && model.lanes !== null ? model.lanes : {}) as Record<
    string,
    unknown
  >;
  const said = (lane: string): string => (typeof names[lane] === "string" ? (names[lane] as string) : "");
  const given = new Set(format?.lanes.map((lane) => lane.id));
  const order = Array.isArray(model.laneOrder)
    ? model.laneOrder.filter((lane): lane is string => typeof lane === "string")
    : undefined;
  // The board's own lanes first, under their ids; the workshop's it dropped go; then each takes its place.
  if (order && addsLanes(format)) {
    for (const lane of order)
      if (!given.has(lane)) commands.push({ kind: "add-lane", board, lane, label: said(lane) });
    for (const lane of given) if (!order.includes(lane)) commands.push({ kind: "remove-lane", board, lane });
    for (const lane of order) commands.push({ kind: "move-lane", board, lane });
  }
  for (const lane of Object.keys(names)) {
    if (said(lane) && given.has(lane) && (!order || order.includes(lane)))
      commands.push({ kind: "name-lane", board, lane, label: said(lane) });
  }
  if (typeof model.purpose === "string" && model.purpose)
    commands.push({ kind: "purpose", board, purpose: model.purpose });
  if (typeof model.folder === "string" && model.folder)
    commands.push({ kind: "folder", board, folder: model.folder });
  const lanes = order ?? [...given];
  const hints = (typeof model.hints === "object" && model.hints !== null ? model.hints : {}) as Record<
    string,
    unknown
  >;
  for (const [lane, hint] of Object.entries(hints))
    if (typeof hint === "string" && hint && lanes.includes(lane))
      commands.push({ kind: "hint-lane", board, lane, hint });
  const axes = (typeof model.axes === "object" && model.axes !== null ? model.axes : {}) as Record<
    string,
    unknown
  >;
  if (format?.grid)
    for (const axis of ["x", "y"]) {
      const said = (typeof axes[axis] === "object" && axes[axis] !== null ? axes[axis] : {}) as Record<
        string,
        unknown
      >;
      const word = (key: string) =>
        typeof said[key] === "string" && said[key] ? { [key]: said[key] as string } : {};
      if (typeof said.label === "string" && said.label)
        commands.push({ kind: "name-axis", board, axis, label: said.label, ...word("low"), ...word("high") });
    }

  if (format?.sliced && !order && Array.isArray(model.slices))
    commands.push(...sliceCommands(board, model.slices, version >= 3));

  const elements = Array.isArray(model.elements) ? model.elements.map((e, i) => readElement(e, i, v1)) : [];
  // An id the project already holds, or under a letter its kind no longer takes, is given anew; links follow.
  const fits = (e: ModelElement): boolean =>
    !!e.id &&
    idParts(e.id).prefix === (format && findType(format, e.type)?.prefix) &&
    !(ws && heldBy(ws, e.id));
  const idFor = idGiver(format, elements.filter(fits), ws);
  const renamed = new Map<string, string>();
  const spots: Spot[] = [];
  for (const e of elements) {
    const id = (fits(e) ? e.id : undefined) ?? idFor(e.type);
    if (e.id && id && id !== e.id) renamed.set(e.id, id);
    commands.push({
      kind: "add",
      board,
      type: e.type,
      label: e.label,
      id,
      col: layout === "timeline" && e.col !== undefined ? e.col + (v1 ? 1 : 0) : undefined,
      lane: layout === "columns" || e.lane ? e.lane : undefined,
      detail: e.detail,
    });
    // On a kanban, done is the lane the card is in: a mark would move it.
    if (e.done && id && !format?.doneLast) commands.push({ kind: "mark", board, id, done: true });
    if (e.labels?.length && id) commands.push({ kind: "label", board, id, labels: e.labels });
    if (e.at && id && layout === "graph") spots.push({ id, ...e.at });
  }
  const named = (id: string): string => renamed.get(id) ?? id;
  const links = (Array.isArray(model.edges) ? model.edges : []).map((edge) => readEdge(edge, v1));
  const parentOf = parentsOf(formatId, elements, links, version);
  for (const [src, dst, label] of links) {
    if (parentOf.get(dst) === src && version < 4) continue;
    commands.push({ kind: "link", board, src: named(src), dst: named(dst), label });
  }
  for (const [id, parent] of parentOf)
    commands.push({ kind: "attach", board, id: named(id), parent: named(parent) });
  commands.push(...piles(board, elements, named));
  // Placed after the links, so that the cards with no place of their own take the one the links give them.
  if (spots.length > 0) commands.push({ kind: "place", board, cards: spots });
  if (spots.length > 0 && model.byHand !== true) commands.push({ kind: "placing", board, byHand: false });
  if (model.view === "folded") commands.push({ kind: "view", board, view: "folded" });
  return commands;
}

/**
 * Ids for the elements that came without one, or with one they cannot keep,
 * chosen above every id the file keeps and the project used, so that none
 * collide whatever their order.
 */
function idGiver(
  format: Format | undefined,
  elements: readonly ModelElement[],
  ws: Workspace | undefined,
): (type: string) => string | undefined {
  const highest = new Map<string, number>();
  for (const e of elements) {
    if (!e.id) continue;
    const { prefix, number } = idParts(e.id);
    highest.set(prefix, Math.max(highest.get(prefix) ?? 0, number));
  }
  return (typeId) => {
    const prefix = format ? findType(format, typeId)?.prefix : undefined;
    if (!prefix) return undefined;
    const n = Math.max(highest.get(prefix) ?? 0, ws ? highestUsed(ws, prefix) : 0) + 1;
    highest.set(prefix, n);
    return `${prefix}${n}`;
  };
}

/** A file with no version is version 1, from before files said theirs. */
function readVersion(input: unknown): number {
  if (input === undefined) return 1;
  if (typeof input !== "number" || !Number.isInteger(input))
    throw new CommandError("`version` is a whole number");
  if (input < 1 || input > MODEL_VERSION) {
    throw new CommandError(
      `this model file is version ${input}; this Sideco reads versions 1 to ${MODEL_VERSION}`,
    );
  }
  return input;
}

/** A word of the file, or undefined: an empty string says nothing. */
const given = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** A card's pile in the file: the id of the card seen on top of it, when it holds more than one (T668). */
function pileOf(board: Board, group: string | undefined): { group?: string } {
  const [top, ...under] = membersOf(board, group);
  return top && under.length > 0 ? { group: top.id } : {};
}

/** The piles of a file (T668): the cards of each gathered again, in the file's order, and its top put back on top. */
function piles(board: string, elements: readonly ModelElement[], named: (id: string) => string): Command[] {
  const groups = new Map<string, string[]>();
  for (const e of elements)
    if (e.group && e.id) groups.set(e.group, [...(groups.get(e.group) ?? []), named(e.id)]);
  return [...groups]
    .filter(([, ids]) => ids.length > 1)
    .flatMap(([top, ids]): Command[] => [
      { kind: "gather", board, ids },
      { kind: "top", board, id: named(top) },
    ]);
}

function readElement(input: unknown, index: number, v1: boolean): ModelElement {
  const e = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  if (typeof e.type !== "string" || typeof e.label !== "string") {
    throw new CommandError(`elements[${index}] needs a \`type\` and a \`label\``);
  }
  return {
    id: typeof e.id === "string" && isElementId(e.id) ? e.id : undefined,
    type: (v1 ? V1_TYPE_ALIASES[e.type] : undefined) ?? e.type,
    label: e.label,
    col: readCol(e.col, v1),
    lane: typeof e.lane === "string" ? e.lane : undefined,
    detail: typeof e.detail === "string" && e.detail ? e.detail : undefined,
    done: e.done === true ? true : undefined,
    at: readPoint(e.at),
    parent: typeof e.parent === "string" && isElementId(e.parent) ? e.parent : undefined,
    group: given(e.group),
    labels: Array.isArray(e.labels)
      ? e.labels.filter((label): label is string => typeof label === "string" && label.trim() !== "")
      : undefined,
  };
}

/** A point of the scene, in whole units from its top left corner; anything else is no place. */
function readPoint(input: unknown): { x: number; y: number } | undefined {
  const p = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
  return whole(p.x) && whole(p.y) ? { x: p.x, y: p.y } : undefined;
}

/** A step: from 0 in a version 1 file, from 1 since. */
function readCol(input: unknown, v1: boolean): number | undefined {
  return typeof input === "number" && Number.isInteger(input) && input >= (v1 ? 0 : 1) ? input : undefined;
}

function readEdge(input: unknown, v1: boolean): [string, string, string | undefined] {
  if (v1 && Array.isArray(input) && typeof input[0] === "string" && typeof input[1] === "string") {
    return [input[0], input[1], undefined];
  }
  const edge = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  if (typeof edge.src !== "string" || typeof edge.dst !== "string") {
    throw new CommandError(
      v1 ? "an edge is [src, dst] or {src, dst, label}" : "an edge is {src, dst, label}",
    );
  }
  return [edge.src, edge.dst, typeof edge.label === "string" && edge.label ? edge.label : undefined];
}

/**
 * The commands that give a story map the lanes a model said as slices, before T404,
 * top to bottom: each above To sort, which `slice-0` names. A version 3 file said its
 * slices whole: To sort, unsaid, was removed; a version 2 file never said it.
 */
function sliceCommands(board: string, raws: readonly unknown[], whole: boolean): Command[] {
  const lanes = raws
    .map((raw) => (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>)
    .filter((slice) => typeof slice.label === "string")
    .map((slice) => ({
      label: slice.label as string,
      lane: typeof slice.id === "string" ? laneOfSlice(slice.id) : undefined,
    }));
  const commands: Command[] = lanes
    .filter((lane) => lane.lane !== DEFAULT_LANE)
    .map((lane) => ({
      kind: "add-lane",
      board,
      label: lane.label,
      ...(lane.lane ? { lane: lane.lane } : {}),
    }));
  const kept = lanes.find((lane) => lane.lane === DEFAULT_LANE);
  if (kept?.label) commands.push({ kind: "name-lane", board, lane: DEFAULT_LANE, label: kept.label });
  else if (!kept && whole && commands.length > 0)
    commands.push({ kind: "remove-lane", board, lane: DEFAULT_LANE });
  return commands;
}

/**
 * Each card's parent, by its id in the file (T455): said by the card from version 4; read before from the first
 * link from a card to one of its kind of parts, as the journal reads an older link.
 */
function parentsOf(
  format: string,
  elements: readonly ModelElement[],
  links: readonly [string, string, string | undefined][],
  version: number,
): Map<string, string> {
  const parents = new Map<string, string>();
  if (version >= 4) {
    for (const e of elements) if (e.id && e.parent) parents.set(e.id, e.parent);
    return parents;
  }
  const byId = new Map(elements.flatMap((e) => (e.id ? [[e.id, e] as const] : [])));
  for (const [src, dst] of links)
    if (!parents.has(dst) && holds({ format }, byId.get(src), byId.get(dst))) parents.set(dst, src);
  return parents;
}

/**
 * Why the card a model's board details is left out of `board`, imported into `ws` (T574); undefined when it comes
 * along: a card of that id, of that name, there and opening no other board. Read without the project, it is left out.
 */
export function originLeftOut(model: unknown, board: string, ws: Workspace | undefined): string | undefined {
  const { origin, originLabel } = (model ?? {}) as { origin?: unknown; originLabel?: unknown };
  if (typeof origin !== "string") return undefined;
  if (!ws) return "read without its project";
  const card = ws.boards.map((b) => findElement(b, origin)).find((el) => el !== undefined);
  if (card && typeof originLabel !== "string") return `the model does not say the name of ${origin}`;
  if (card && card.label !== originLabel) return `${origin} is "${card.label}" here, not "${originLabel}"`;
  try {
    checkOrigin(ws, board, origin);
    return undefined;
  } catch (error) {
    if (error instanceof CommandError) return error.message;
    throw error;
  }
}
