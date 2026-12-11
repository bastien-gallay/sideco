/**
 * Parity of the surfaces (S486, T662): for each kind of command, whether the command line, a batch
 * (`sideco apply`), the MCP tools and the page send it, each claim checked against the code, and each
 * absence said why. A kind added without its row, or an absence without its reason, fails here.
 * The session's own commands are listed apart, each with its reason. Verbs above the commands, as
 * `relabel` (a label on every board) or `find`, are the command line's; renumbering a whole board
 * (`renumber --all`) is the human's tidying, from the command line (D77). The command line and a batch are
 * checked as they parse a line; an MCP call is run on a hub and must be taken; the page's file must send
 * the kind, `kind: "…"`, and a module of the domain must be loaded by src/web for its value.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { boardAction, parseBatch, tokenize } from "../../src/cli/argv.ts";
import { type Command, type CommandKind, parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import type { SessionCommand } from "../../src/domain/session-commands.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

/** Why a surface does not send a kind: a reason, or the card that will give it; the MCP action it would be. */
interface Absent {
  absent: string;
  /** `tool.action`: the action that would send it, which the tool must not have yet. */
  action?: string;
}

/** An MCP tool's call that sends the kind, after a human's batch and calls of the same session, if any. */
interface Call {
  tool: string;
  args: Record<string, unknown>;
  setup?: string;
  first?: Omit<Call, "first" | "setup">[];
}

interface Row {
  /** A line of the command line; a batch is sent the same line, unless said otherwise. */
  cli: string | Absent;
  mcp: Call | Absent;
  /** The file the page sends it from: under src/web, or a module of the domain src/web loads. */
  page: string | Absent;
}

/** An agent's own gesture, for undo and redo to take back and put back. */
const RENAMED = { tool: "sideco_cards", args: { action: "rename", card: "T2", title: "Deux bis" } };

/** The session's own kinds: none changes a board, so no surface is asked for them; each says why. */
const SESSION: Record<SessionCommand["kind"], string> = {
  "session-start": "a hook's, when a session starts",
  "session-end": "a hook's, when a session ends",
  "name-session": "the command line names its session; an MCP client names its own",
  prompt: "a hook's: the user's prompt",
  "turn-end": "a hook's: Claude stops",
  "tool-start": "a hook's: a tool starts",
  "tool-finish": "a hook's: a tool finishes",
  "task-created": "a hook's: a task of Claude Code",
  "task-completed": "a hook's: a task of Claude Code",
  todos: "a hook's: Claude Code's todo list",
  notify: "a hook's: Claude Code's notification",
  delivered: "the companion's: what a session was told",
  follow: "reading a board follows it: show, on every surface",
  unfollow: "the command line's, to stop following",
};

/** The kinds a board is changed by: a session's own are not a surface's. */
type BoardKind = Exclude<CommandKind, SessionCommand["kind"]>;

const RETYPE = "renumber and retype are the agent's: the page has no gesture for them (skill, D77)";

const SURFACES: Record<BoardKind, Row> = {
  "create-board": {
    cli: 'board new "Autre" --id autre',
    mcp: { tool: "sideco_boards", args: { action: "new", title: "Nouveau" } },
    page: "src/web/boards.ts",
  },
  "remove-board": {
    cli: "board rm k",
    mcp: { tool: "sideco_boards", args: { action: "rm", board: "k" } },
    page: "src/web/boards.ts",
  },
  "remove-boards": {
    cli: "board rm k autre",
    mcp: { tool: "sideco_boards", args: { action: "rm", boards: ["k", "autre"] } },
    page: "src/web/home-pick.ts",
  },
  origin: {
    cli: "origin T1",
    mcp: { tool: "sideco_boards", args: { action: "origin", board: "autre", card: "T1" } },
    page: { absent: "on the page, a board takes its card when made only: T667, later (D77)" },
  },
  purpose: {
    cli: 'purpose "Pourquoi ?"',
    mcp: { tool: "sideco_boards", args: { action: "purpose", board: "k", purpose: "Pourquoi ?" } },
    page: "src/web/board-changes.ts",
  },
  folder: {
    cli: "folder orga",
    mcp: { tool: "sideco_boards", args: { action: "folder", board: "k", folder: "orga" } },
    page: "src/web/board-changes.ts",
  },
  "file-boards": {
    cli: "folder orga --board k,autre",
    mcp: { tool: "sideco_boards", args: { action: "folder", boards: ["k", "autre"], folder: "orga" } },
    page: "src/web/home-pick.ts",
  },
  "rename-folder": {
    cli: 'folder orga --rename "équipe"',
    mcp: {
      tool: "sideco_boards",
      args: { action: "folder", folder: "orga", rename: "équipe" },
      setup: "folder orga",
    },
    page: "src/web/folder-rename.ts",
  },
  retitle: {
    cli: 'retitle "Autre"',
    mcp: { tool: "sideco_boards", args: { action: "retitle", board: "k", title: "Autre" } },
    page: "src/web/board-changes.ts",
  },
  "name-axis": {
    cli: 'axis x "Coût"',
    mcp: { tool: "sideco_boards", args: { action: "axis", board: "p", axis: "x", name: "Coût" } },
    page: "src/web/board-view.ts",
  },
  "colour-label": {
    cli: "colour prio blue",
    mcp: { tool: "sideco_boards", args: { action: "colour", key: "prio", colour: "blue" } },
    page: "src/web/label-colour.ts",
  },
  "add-lane": {
    cli: 'lane add "Bloqué"',
    mcp: { tool: "sideco_boards", args: { action: "lane", board: "k", name: "Bloqué" } },
    page: "src/web/lane-names.ts",
  },
  "name-lane": {
    cli: 'lane todo "À faire"',
    mcp: { tool: "sideco_boards", args: { action: "lane", board: "k", lane: "todo", name: "À faire" } },
    page: "src/web/lane-names.ts",
  },
  "hint-lane": {
    cli: 'lane hint todo "Le prochain"',
    mcp: { tool: "sideco_boards", args: { action: "hint", board: "k", lane: "todo", hint: "Le prochain" } },
    page: "src/web/lane-names.ts",
  },
  "move-lane": {
    cli: "lane move todo --before done",
    mcp: { tool: "sideco_boards", args: { action: "lane", board: "k", lane: "todo", before: "done" } },
    page: "src/web/view.ts",
  },
  "remove-lane": {
    cli: "lane rm todo",
    mcp: { tool: "sideco_boards", args: { action: "lane", board: "autre", lane: "todo", remove: true } },
    page: "src/web/lane-names.ts",
  },
  view: {
    cli: "view folded",
    mcp: { tool: "sideco_boards", args: { action: "view", board: "k", view: "folded" } },
    page: "src/web/view-fold.ts",
  },
  add: {
    cli: 'add task "Un" --lane todo',
    mcp: {
      tool: "sideco_cards",
      args: { action: "add", board: "k", type: "task", title: "Un", lane: "todo" },
    },
    page: "src/web/board-view.ts",
  },
  rename: {
    cli: 'rename T1 "Autre"',
    mcp: { tool: "sideco_cards", args: { action: "rename", card: "T1", title: "Autre" } },
    page: "src/web/board-view.ts",
  },
  annotate: {
    cli: 'detail T1 "Pourquoi"',
    mcp: { tool: "sideco_cards", args: { action: "detail", card: "T1", detail: "Pourquoi" } },
    page: "src/web/detail-edit.ts",
  },
  remove: {
    cli: "rm T1",
    mcp: { tool: "sideco_cards", args: { action: "rm", card: "T1" } },
    page: "src/web/board-view.ts",
  },
  mark: {
    cli: "done T1",
    mcp: { tool: "sideco_cards", args: { action: "done", card: "T1" } },
    page: "src/web/board-view.ts",
  },
  label: {
    cli: "label T1 type:bug",
    mcp: { tool: "sideco_cards", args: { action: "label", card: "T1", labels: ["type:bug"] } },
    page: "src/web/card-labels.ts",
  },
  unlabel: {
    cli: "unlabel T1 type:bug",
    mcp: {
      tool: "sideco_cards",
      args: { action: "unlabel", card: "T1", labels: ["type:bug"] },
      setup: "label T1 type:bug",
    },
    page: "src/web/card-labels.ts",
  },
  move: {
    cli: "move T1 --lane done",
    mcp: { tool: "sideco_cards", args: { action: "move", card: "T1", lane: "done" } },
    page: "src/web/view.ts",
  },
  transfer: {
    cli: "move T1 --to-board autre",
    mcp: { tool: "sideco_cards", args: { action: "move", card: "T1", to_board: "autre" } },
    page: "src/web/archive-ask.ts",
  },
  copy: {
    cli: "copy T1 --to-board autre",
    mcp: { tool: "sideco_cards", args: { action: "copy", card: "T1", to_board: "autre" } },
    page: "src/web/lane-options.ts",
  },
  renumber: {
    cli: "retype T1 bug",
    mcp: { tool: "sideco_cards", args: { action: "retype", card: "T1", type: "story" } },
    page: { absent: RETYPE },
  },
  place: {
    cli: "place T1 10 20",
    mcp: {
      tool: "sideco_cards",
      args: { action: "place", board: "d", card: "F1", x: 10, y: 20 },
      setup: "placing hand --board d",
    },
    page: "src/domain/frame-drop.ts",
  },
  placing: {
    cli: "placing hand",
    mcp: { tool: "sideco_cards", args: { action: "placing", board: "d", placing: "hand" } },
    page: "src/web/card-drop.ts",
  },
  "insert-column": {
    cli: "insert-col 2",
    mcp: { tool: "sideco_cards", args: { action: "insert-col", board: "f", col: 2 } },
    page: "src/web/board-view.ts",
  },
  "remove-column": {
    cli: "rm-col 2",
    mcp: {
      tool: "sideco_cards",
      args: { action: "rm-col", board: "f", col: 2 },
      setup: "insert-col 2 --board f",
    },
    page: "src/web/board-view.ts",
  },
  "move-column": {
    cli: "move-col 1 2",
    mcp: { tool: "sideco_cards", args: { action: "move-col", board: "f", col: 1, to_col: 2 } },
    page: "src/domain/activity-moves.ts",
  },
  attach: {
    cli: "attach T1 T2",
    mcp: { tool: "sideco_cards", args: { action: "attach", card: "T1", parent: "S1" } },
    page: "src/web/fold-attach.ts",
  },
  detach: {
    cli: "detach T1",
    mcp: { tool: "sideco_cards", args: { action: "detach", card: "T1" } },
    page: "src/web/card-links.ts",
  },
  gather: {
    cli: "gather T1 T2",
    mcp: { tool: "sideco_cards", args: { action: "gather", cards: ["Q1", "Q2"] } },
    page: "src/web/chosen-more.ts",
  },
  ungather: {
    cli: "ungather T1",
    mcp: { tool: "sideco_cards", args: { action: "ungather", card: "Q2" }, setup: "gather Q1 Q2 --board r" },
    page: "src/web/pile-buttons.ts",
  },
  top: {
    cli: "top T1",
    mcp: { tool: "sideco_cards", args: { action: "top", card: "Q2" }, setup: "gather Q1 Q2 --board r" },
    page: "src/web/pile-buttons.ts",
  },
  link: {
    cli: "link T1 T2",
    mcp: { tool: "sideco_links", args: { action: "link", src: "T1", dst: "T2" } },
    page: "src/web/card-links.ts",
  },
  unlink: {
    cli: "unlink T1 T2",
    mcp: { tool: "sideco_links", args: { action: "unlink", src: "T1", dst: "T2" } },
    page: "src/web/card-links.ts",
  },
  reverse: {
    cli: "reverse T1 T2",
    mcp: { tool: "sideco_links", args: { action: "reverse", src: "T1", dst: "T2" } },
    page: "src/web/link-reverse.ts",
  },
  relink: {
    cli: "relink T1 T2 --to T3",
    mcp: { tool: "sideco_links", args: { action: "relink", src: "T1", dst: "T2", to: "T3" } },
    page: "src/web/board-view.ts",
  },
  note: {
    cli: 'note "Pourquoi ?" --on T1',
    mcp: { tool: "sideco_notes", args: { action: "note", card: "T1", text: "Pourquoi ?" } },
    page: "src/web/notes-panel.ts",
  },
  reply: {
    cli: 'reply N1 "Parce que"',
    mcp: { tool: "sideco_notes", args: { action: "reply", note: "N1", text: "Parce que" } },
    page: "src/web/notes-panel.ts",
  },
  resolve: {
    cli: "resolve N1",
    mcp: { tool: "sideco_notes", args: { action: "resolve", note: "N1" } },
    page: "src/web/notes-panel.ts",
  },
  "resolve-all": {
    cli: "resolve --all",
    mcp: {
      absent:
        "closing every thread of a board at once is the human's sweep: an agent closes the ones it settled",
    },
    page: "src/web/notes-resolve-all.ts",
  },
  unresolve: {
    cli: "unresolve N1",
    mcp: { tool: "sideco_notes", args: { action: "unresolve", note: "N1" } },
    page: "src/web/notes-panel.ts",
  },
  focus: {
    cli: "focus T1",
    mcp: { tool: "sideco_turn", args: { action: "focus", cards: ["T1"] } },
    page: "src/web/focus-bar.ts",
  },
  pass: {
    cli: "pass",
    mcp: { tool: "sideco_turn", args: { action: "pass", board: "k" } },
    page: "src/web/main.ts",
  },
  undo: {
    cli: "undo",
    mcp: { tool: "sideco_cards", args: { action: "undo", board: "k" }, first: [RENAMED] },
    page: "src/web/main.ts",
  },
  redo: {
    cli: "redo",
    mcp: {
      tool: "sideco_cards",
      args: { action: "redo", board: "k" },
      first: [RENAMED, { tool: "sideco_cards", args: { action: "undo", board: "k" } }],
    },
    page: "src/web/main.ts",
  },
};

const isAbsent = (where: unknown): where is Absent =>
  typeof where === "object" && where !== null && "absent" in where;
const rows = Object.entries(SURFACES) as [BoardKind, Row][];
const ROOT = join(import.meta.dir, "../..");
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const filesOf = (dir: string): string[] =>
  readdirSync(join(ROOT, dir))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => read(`${dir}/${file}`));

/** A text sends a kind when a command it builds says so: `kind: "copy"`, or `kind: how === "copy" ? …`. */
const sends = (text: string, kind: string): boolean => new RegExp(`kind:[^,;\\n}]*"${kind}"`).test(text);

/** The kinds `Command` names, read from its declaration, comments left out: what the table must hold. */
function declaredKinds(): string[] {
  const source = read("src/domain/commands.ts");
  const [start, end] = [source.indexOf("export type Command ="), source.indexOf("export type CommandKind")];
  if (start < 0 || end < start) throw new Error("commands.ts: the union Command is not where it was");
  const union = source.slice(start, end).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  return [...new Set([...union.matchAll(/kind: "([^"]+)"/g)].map((m) => m[1] ?? ""))].sort();
}

/** The session's kinds, read as the board's are. */
function sessionKinds(): string[] {
  const source = read("src/domain/session-commands.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  return [...new Set([...source.matchAll(/kind: "([^"]+)"/g)].map((m) => m[1] ?? ""))].sort();
}

/** A hub with a kanban (k, and autre), an event storming of two steps (f) and a retro of two points (r). */
function fixture(): Hub {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const script = [
    'board new "Kanban" --format kanban --id k',
    'add task "Un" --lane todo --id T1',
    'add task "Deux" --lane todo --id T2',
    'add task "Trois" --lane todo --id T3',
    'add story "Histoire" --lane todo --id S1',
    "link T1 T2",
    'note "Pourquoi ?" --on T1',
    'board new "Autre" --format kanban --id autre',
    'board new "Frise" --id f',
    'add event "E" --col 1',
    'add event "F" --col 2',
    'board new "Rétro" --format retro --id r',
    'add point "Un" --lane went-well --id Q1',
    'add point "Deux" --lane went-well --id Q2',
    'board new "Tri" --format impact-effort --id p',
    'board new "Flux" --format flow --id d',
    'add action "Faire" --id F1',
  ].join("\n");
  hub.dispatch(parseBatch(script, undefined).map(parseCommand), { actor: "human" as Actor });
  return hub;
}

async function called(
  hub: Hub,
  call: Omit<Call, "first" | "setup">,
): Promise<{ text: string; isError: boolean }> {
  const tool = TOOLS.find((t) => t.name === call.tool);
  if (!tool) throw new Error(`no tool ${call.tool}`);
  return runTool(tool, { hub, session: "s1" }, call.args);
}

describe("parity of the surfaces (S486)", () => {
  test("every kind has its row, the session's theirs apart, and every absence its reason", () => {
    expect(Object.keys(SURFACES).sort()).toEqual(declaredKinds());
    expect(Object.keys(SESSION).sort()).toEqual(sessionKinds());
    const reasons = [
      ...Object.entries(SESSION).map(([kind, why]) => ({ kind, why })),
      ...rows.flatMap(([kind, row]) =>
        Object.values(row)
          .filter(isAbsent)
          .map((where) => ({ kind, why: where.absent })),
      ),
    ];
    for (const { kind, why } of reasons)
      expect({ kind, said: why.trim().length >= 5 }).toEqual({ kind, said: true });
  });

  test("the command line, and a batch, send each kind they claim", () => {
    for (const [kind, { cli }] of rows) {
      if (isAbsent(cli)) continue;
      const sent = boardAction(tokenize(cli), "k");
      const line = [sent.command, ...(sent.also ?? [])].map((c) => c.kind);
      const batch = parseBatch(cli, "k").map((c) => c.kind);
      expect({ kind, cli, line, batch }).toMatchObject({
        line: expect.arrayContaining([kind]),
        batch: expect.arrayContaining([kind]),
      });
    }
  });

  test("an MCP tool sends each kind it claims, and the hub takes it", async () => {
    for (const [kind, { mcp }] of rows) {
      if (isAbsent(mcp)) continue;
      const hub = fixture();
      if (mcp.setup) hub.dispatch(parseBatch(mcp.setup, "k").map(parseCommand), { actor: "human" as Actor });
      for (const call of mcp.first ?? []) expect(await called(hub, call)).toMatchObject({ isError: false });
      const sent: string[] = [];
      const dispatch = hub.dispatch.bind(hub);
      hub.dispatch = ((commands: Command[], ...rest: unknown[]) => {
        const done = (dispatch as (...a: unknown[]) => unknown)(commands, ...rest);
        // Written down once taken: a command refused is not sent.
        sent.push(...commands.map((c) => c.kind));
        return done;
      }) as typeof hub.dispatch;
      const answer = await called(hub, mcp);
      expect({ kind, sent, answer }).toMatchObject({
        sent: expect.arrayContaining([kind]),
        answer: { isError: false },
      });
    }
  });

  test("an MCP tool says nothing of a kind it is said not to send", () => {
    const server = filesOf("src/server").join("\n");
    for (const [kind, { mcp }] of rows) {
      if (!isAbsent(mcp)) continue;
      expect({ kind, sent: sends(server, kind) }).toEqual({ kind, sent: false });
      const [tool, action] = mcp.action?.split(".") ?? [];
      if (tool)
        expect({
          kind,
          action: Object.keys(TOOLS.find((t) => t.name === tool)?.actions ?? {}),
        }).not.toMatchObject({ action: expect.arrayContaining([action]) });
    }
  });

  test("the page sends each kind it claims, from src/web or a module of the domain it loads; none it is said not to", () => {
    const web = filesOf("src/web");
    for (const [kind, { page }] of rows) {
      if (isAbsent(page)) {
        expect({ kind, sent: web.some((text) => sends(text, kind)) }).toEqual({ kind, sent: false });
        continue;
      }
      expect({ kind, page, sent: sends(read(page), kind) }).toEqual({ kind, page, sent: true });
      if (page.startsWith("src/web/")) continue;
      // Loaded for a value, not a type alone: `import { place } from "../domain/frame-drop.ts"`.
      const module = page.replace(/^src\//, "../").replace(/\./g, "\\.");
      const imports = (text: string) => [
        ...text.matchAll(new RegExp(`import (type )?\\{([^}]*)\\} from "${module}"`, "g")),
      ];
      // Loaded for a value, not a type alone: `import { place } from "../domain/frame-drop.ts"`.
      const valued = (text: string): boolean =>
        imports(text).some(
          (m) => !m[1] && (m[2] ?? "").split(",").some((name) => /^\s*(?!type\s)\w/.test(name)),
        );
      expect({ kind, page, loaded: web.some(valued) }).toEqual({ kind, page, loaded: true });
    }
  });
});
