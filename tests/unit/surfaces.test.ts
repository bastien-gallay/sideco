/**
 * Parity of the surfaces (S486, T662): for each kind of command, whether the command line, a batch
 * (`sideco apply`), the MCP tools and the page send it, each claim checked against the code, and each
 * absence said why. A kind added without its row, or an absence without its reason, fails here.
 * Left out: the session's own commands (a hook's, `session name`: an MCP client names its session
 * itself), and verbs above the commands, as `relabel` (a label on every board) or `find`, the command
 * line's; renumbering a whole board (`renumber --all`) is the human's tidying, from the command line (D77).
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

/** Why a surface does not send a kind: a reason, or the card that will give it. */
interface Absent {
  absent: string;
}

/** An MCP tool's call that sends the kind. */
interface Call {
  tool: string;
  args: Record<string, unknown>;
}

interface Row {
  /** A line of the command line; a batch is sent the same line, unless said otherwise. */
  cli: string | Absent;
  mcp: Call | Absent;
  /** The file the page sends it from: under src/web, or a module of the domain src/web loads. */
  page: string | Absent;
}

/** The kinds a board is changed by: a session's own are not a surface's. */
type BoardKind = Exclude<CommandKind, SessionCommand["kind"]>;

const RETYPE = "renumber and retype are the agent's: the page has no gesture for them (skill, D77)";

const SURFACES: Record<BoardKind, Row> = {
  "create-board": {
    cli: 'board new "Autre" --id autre',
    mcp: { tool: "sideco_boards", args: { action: "new", title: "Autre" } },
    page: "src/web/boards.ts",
  },
  "remove-board": {
    cli: "board rm k",
    mcp: { tool: "sideco_boards", args: { action: "rm", board: "k" } },
    page: "src/web/boards.ts",
  },
  origin: {
    cli: "origin T1",
    mcp: { tool: "sideco_boards", args: { action: "origin", board: "k", card: "T1" } },
    page: { absent: "on the page, a board takes its card when made only: T667, later (D77)" },
  },
  purpose: { cli: 'purpose "Pourquoi ?"', mcp: { absent: "0.7: T663" }, page: "src/web/board-changes.ts" },
  folder: { cli: "folder orga", mcp: { absent: "0.7: T663" }, page: "src/web/board-changes.ts" },
  retitle: {
    cli: 'retitle "Autre"',
    mcp: { tool: "sideco_boards", args: { action: "retitle", board: "k", title: "Autre" } },
    page: "src/web/board-changes.ts",
  },
  "name-axis": { cli: 'axis x "Coût"', mcp: { absent: "0.7: T663" }, page: "src/web/board-view.ts" },
  "colour-label": { cli: "colour prio red", mcp: { absent: "0.7: T663" }, page: "src/web/label-colour.ts" },
  "add-lane": { cli: 'lane add "Bloqué"', mcp: { absent: "0.7: T664" }, page: "src/web/lane-names.ts" },
  "name-lane": { cli: 'lane todo "À faire"', mcp: { absent: "0.7: T664" }, page: "src/web/lane-names.ts" },
  "hint-lane": {
    cli: 'lane hint todo "Le prochain"',
    mcp: { tool: "sideco_boards", args: { action: "hint", board: "k", lane: "todo", hint: "Le prochain" } },
    page: "src/web/lane-names.ts",
  },
  "move-lane": { cli: "lane move todo --before done", mcp: { absent: "0.7: T664" }, page: "src/web/view.ts" },
  "remove-lane": { cli: "lane rm todo", mcp: { absent: "0.7: T664" }, page: "src/web/lane-names.ts" },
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
    mcp: { tool: "sideco_cards", args: { action: "unlabel", card: "T1", labels: ["type:bug"] } },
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
    mcp: { tool: "sideco_cards", args: { action: "retype", card: "T1", type: "bug" } },
    page: { absent: RETYPE },
  },
  place: { cli: "place T1 10 20", mcp: { absent: "0.7: T665" }, page: "src/domain/frame-drop.ts" },
  placing: { cli: "placing hand", mcp: { absent: "0.7: T665" }, page: "src/web/card-drop.ts" },
  "insert-column": { cli: "insert-col 2", mcp: { absent: "0.7: T665" }, page: "src/web/board-view.ts" },
  "remove-column": { cli: "rm-col 2", mcp: { absent: "0.7: T665" }, page: "src/web/board-view.ts" },
  "move-column": {
    cli: "move-col 1 2",
    mcp: { tool: "sideco_cards", args: { action: "move-col", board: "f", col: 1, to_col: 2 } },
    page: "src/domain/activity-moves.ts",
  },
  attach: {
    cli: "attach T1 T2",
    mcp: { tool: "sideco_cards", args: { action: "attach", card: "T1", parent: "T2" } },
    page: "src/web/fold-attach.ts",
  },
  detach: {
    cli: "detach T1",
    mcp: { tool: "sideco_cards", args: { action: "detach", card: "T1" } },
    page: "src/web/card-links.ts",
  },
  gather: {
    cli: "gather T1 T2",
    mcp: { tool: "sideco_cards", args: { action: "gather", cards: ["T1", "T2"] } },
    page: "src/web/chosen-more.ts",
  },
  ungather: {
    cli: "ungather T1",
    mcp: { tool: "sideco_cards", args: { action: "ungather", card: "T1" } },
    page: { absent: "0.7: T666, for eng-ui" },
  },
  top: {
    cli: "top T1",
    mcp: { tool: "sideco_cards", args: { action: "top", card: "T1" } },
    page: "src/web/pile-top.ts",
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
    mcp: { tool: "sideco_cards", args: { action: "undo", board: "k" } },
    page: "src/web/main.ts",
  },
  redo: {
    cli: "redo",
    mcp: { tool: "sideco_cards", args: { action: "redo", board: "k" } },
    page: "src/web/main.ts",
  },
};

const isAbsent = (where: unknown): where is Absent =>
  typeof where === "object" && where !== null && "absent" in where;
const rows = Object.entries(SURFACES) as [BoardKind, Row][];

/** The kinds `Command` names, read from its declaration: what the table must hold, whatever the type checker says. */
function declaredKinds(): string[] {
  const source = readFileSync(join(import.meta.dir, "../../src/domain/commands.ts"), "utf8");
  const union = source.slice(
    source.indexOf("export type Command ="),
    source.indexOf("export type CommandKind"),
  );
  return [...new Set([...union.matchAll(/kind: "([a-z-]+)"/g)].map((m) => m[1] ?? ""))].sort();
}

describe("parity of the surfaces (S486)", () => {
  test("every kind of command has its row, and every absence its reason", () => {
    expect(Object.keys(SURFACES).sort()).toEqual(declaredKinds());
    for (const [kind, row] of rows)
      for (const [surface, where] of Object.entries(row))
        if (isAbsent(where))
          expect({ kind, surface, reason: where.absent.trim().length >= 5 }).toMatchObject({ reason: true });
  });

  test("the command line, and a batch, send each kind they claim", () => {
    for (const [kind, { cli }] of rows) {
      if (isAbsent(cli)) continue;
      const sent = boardAction(tokenize(cli), "k");
      expect({
        kind,
        line: cli,
        sent: [sent.command, ...(sent.also ?? [])].map((c) => c.kind),
      }).toMatchObject({
        sent: expect.arrayContaining([kind]),
      });
      expect({ kind, batch: parseBatch(cli, "k").map((c) => c.kind) }).toMatchObject({
        batch: expect.arrayContaining([kind]),
      });
    }
  });

  test("an MCP tool sends each kind it claims", async () => {
    for (const [kind, { mcp }] of rows) {
      if (isAbsent(mcp)) continue;
      const hub = new Hub(memoryJournal(), () => new Date(T0));
      const script = [
        'board new "Kanban" --format kanban --id k',
        'add task "Un" --lane todo --id T1',
        'add task "Deux" --lane todo --id T2',
        'add task "Trois" --lane todo --id T3',
        "link T1 T2",
        'note "Pourquoi ?" --on T1',
        'board new "Autre" --format kanban --id autre',
        'board new "Frise" --id f',
        'add event "E" --col 1',
      ].join("\n");
      hub.dispatch(parseBatch(script, undefined).map(parseCommand), { actor: "human" as Actor });
      const sent: string[] = [];
      const dispatch = hub.dispatch.bind(hub);
      hub.dispatch = ((commands: Command[], ...rest: unknown[]) => {
        sent.push(...commands.map((c) => c.kind));
        return (dispatch as (...a: unknown[]) => unknown)(commands, ...rest);
      }) as typeof hub.dispatch;
      const tool = TOOLS.find((t) => t.name === mcp.tool);
      if (!tool) throw new Error(`no tool ${mcp.tool}`);
      const answer = await runTool(tool, { hub, session: "s1" }, mcp.args);
      expect({ kind, call: mcp, sent, answer: answer.isError ? answer.text : "" }).toMatchObject({
        sent: expect.arrayContaining([kind]),
      });
    }
  });

  test("the page sends each kind it claims, from src/web or a module of it", () => {
    const root = join(import.meta.dir, "../..");
    const web = readdirSync(join(root, "src/web")).map((f) => readFileSync(join(root, "src/web", f), "utf8"));
    for (const [kind, { page }] of rows) {
      if (isAbsent(page)) continue;
      expect({
        kind,
        page,
        says: readFileSync(join(root, page), "utf8").includes(`"${kind}"`),
      }).toMatchObject({ says: true });
      if (page.startsWith("src/web/")) continue;
      const module = page.replace(/^src\//, "../").replace(/\.ts$/, "");
      expect({ kind, page, loaded: web.some((text) => text.includes(`${module}.ts"`)) }).toMatchObject({
        loaded: true,
      });
    }
  });
});
