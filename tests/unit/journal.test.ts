import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { openJournal } from "../../src/server/journal.ts";
import { ORDERING, table } from "../support.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "sideco-journal-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const lines = (file: string): unknown[] =>
  readFileSync(join(dir, file), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

function mixed(): ReturnType<typeof table> {
  const t = table();
  t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
  t.do({ kind: "prompt", text: "Modélise la commande" }, "agent", "s1");
  t.script(ORDERING);
  t.do({ kind: "tool-start", call: "c1", tool: "Bash", summary: "bun test" }, "agent", "s1");
  t.do({ kind: "rename", board: "commande", id: "E1", label: "Validée" }, "human");
  return t;
}

describe("the journal on disk", () => {
  test("design history and session trace go to separate files", () => {
    const t = mixed();
    openJournal(dir).append(t.events);
    const boards = lines("boards.jsonl") as { event: string }[];
    const sessions = lines("sessions.jsonl") as { event: string }[];
    expect(boards.length + sessions.length).toBe(t.events.length);
    expect(sessions.map((e) => e.event)).toEqual(["SessionStarted", "PromptSubmitted", "ToolStarted"]);
    expect(JSON.stringify(boards)).not.toContain("Modélise la commande");
    expect(JSON.stringify(boards)).not.toContain("bun test");
  });

  test("loading merges the two files back into one order", () => {
    const t = mixed();
    const journal = openJournal(dir);
    journal.append(t.journal);
    expect(journal.load()).toEqual(JSON.parse(JSON.stringify(t.journal)));
    expect(replay(journal.load())).toEqual(JSON.parse(JSON.stringify(t.ws)));
  });

  test("appending adds lines and never rewrites the ones before", () => {
    const t = mixed();
    const journal = openJournal(dir);
    journal.append(t.events.slice(0, 5));
    const first = readFileSync(join(dir, "boards.jsonl"), "utf8");
    journal.append(t.events.slice(5));
    expect(readFileSync(join(dir, "boards.jsonl"), "utf8").startsWith(first)).toBe(true);
    expect(journal.load()).toHaveLength(t.events.length);
  });

  test("an empty workspace has no files, and appending nothing creates none", () => {
    const journal = openJournal(join(dir, "fresh"));
    expect(journal.load()).toEqual([]);
    journal.append([]);
    expect(existsSync(join(dir, "fresh"))).toBe(false);
  });

  test("a line from a newer build is left out of the projection and stays in the file", () => {
    const journal = openJournal(dir);
    journal.append(table(ORDERING).events);
    const future = '{"seq":99,"ts":"t","actor":"agent","event":"BoardArchived","board":"commande"}\n';
    appendFileSync(join(dir, "boards.jsonl"), `${future}\n   \n42\n`);
    expect(journal.load().some((e) => e.seq === 99)).toBe(false);
    expect(readFileSync(join(dir, "boards.jsonl"), "utf8")).toContain("BoardArchived");
  });

  test("a damaged line stops the load and names the file and the line", () => {
    writeFileSync(
      join(dir, "boards.jsonl"),
      '{"seq":1,"ts":"t","actor":"agent","event":"BoardCreated","board":"b","title":"B","format":"flow"}\n{"seq":2,"ts"\n',
    );
    expect(() => openJournal(dir).load()).toThrow(`${join(dir, "boards.jsonl")}:2 is not valid JSON`);
  });

  test("a git conflict left in the journal is said as one, with its line and what to do (T358)", () => {
    const line =
      '{"seq":1,"ts":"t","actor":"agent","event":"BoardCreated","board":"b","title":"B","format":"flow"}';
    writeFileSync(
      join(dir, "boards.jsonl"),
      `${line}\n<<<<<<< HEAD\n${line}\n=======\n${line}\n>>>>>>> bob\n`,
    );
    expect(() => openJournal(dir).load()).toThrow(
      `${join(dir, "boards.jsonl")}:2 holds a git conflict marker; keep one side of the conflict, then start again`,
    );
  });

  test("a hub restarted on the same directory carries on from the last sequence number", () => {
    const first = new Hub(openJournal(dir));
    first.dispatch([{ kind: "create-board", board: "b", title: "B", format: "flow" }], { actor: "agent" });
    first.dispatch([{ kind: "prompt", text: "hello" }], { actor: "agent", session: "s1" });
    const second = new Hub(openJournal(dir));
    expect(second.workspace).toEqual(JSON.parse(JSON.stringify(first.workspace)));
    const done = second.dispatch([{ kind: "add", board: "b", type: "step", label: "A" }], { actor: "human" });
    // The journal's version (T464), the board, the prompt: the add is the fourth.
    expect(done.events[0]?.seq).toBe(4);
  });
});

describe("a session trace kept within bounds (T570)", () => {
  /** Six turns of three tools each in s1, a board between them: only the tools of the last four turns are shown. */
  function long(): ReturnType<typeof table> {
    const t = table();
    t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
    t.script(ORDERING);
    for (let turn = 1; turn <= 6; turn++) {
      t.do({ kind: "prompt", text: `tour ${turn}` }, "agent", "s1");
      for (let k = 1; k <= 3; k++) {
        t.do({ kind: "tool-start", call: `c${turn}.${k}`, tool: "Bash", summary: `pas ${k}` }, "agent", "s1");
        t.do({ kind: "tool-finish", call: `c${turn}.${k}`, ok: true }, "agent", "s1");
      }
      t.do({ kind: "turn-end" }, "agent", "s1");
    }
    return t;
  }
  const calls = (): string[] =>
    (lines("sessions.jsonl") as { call?: string }[]).flatMap((e) => (e.call === undefined ? [] : [e.call]));

  test("past the cap, a start drops the tools of the turns no page shows, and nothing else", () => {
    const t = long();
    openJournal(dir).append(t.journal);
    const boards = readFileSync(join(dir, "boards.jsonl"), "utf8");
    const hub = new Hub(openJournal(dir, { sessionsCap: 1 }));
    expect(calls().some((c) => c.startsWith("c1.") || c.startsWith("c2."))).toBe(false);
    expect(calls().filter((c) => c.startsWith("c6."))).toHaveLength(6);
    expect(
      (lines("sessions.jsonl") as { event: string }[]).filter((e) => e.event === "PromptSubmitted"),
    ).toHaveLength(6);
    expect(readFileSync(join(dir, "boards.jsonl"), "utf8")).toBe(boards);
    const shown = (ws: ReturnType<typeof replay>) => ws.sessions[0]?.turns.slice(-4);
    expect(shown(hub.workspace)).toEqual(shown(t.ws));
    expect(hub.events.every((e) => !("call" in e) || !String(e.call).match(/^c[12]\./))).toBe(true);
    expect(hub.workspace).toEqual(replay(openJournal(dir).load()));
    expect(hub.workspace.seq).toBe(t.ws.seq);
  });

  test("under the cap, the trace is left as it was written", () => {
    openJournal(dir).append(long().journal);
    const before = readFileSync(join(dir, "sessions.jsonl"), "utf8");
    new Hub(openJournal(dir));
    expect(readFileSync(join(dir, "sessions.jsonl"), "utf8")).toBe(before);
  });

  test("past the cap with nothing a page hides, the trace is not rewritten", () => {
    openJournal(dir).append(mixed().journal);
    const sessions = join(dir, "sessions.jsonl");
    appendFileSync(sessions, "\n");
    const before = readFileSync(sessions, "utf8");
    new Hub(openJournal(dir, { sessionsCap: 1 }));
    expect(readFileSync(sessions, "utf8")).toBe(before);
  });

  test("a trim that cannot write leaves the trace whole, and the project opens (T570)", () => {
    openJournal(dir).append(long().journal);
    const before = readFileSync(join(dir, "sessions.jsonl"), "utf8");
    chmodSync(dir, 0o555);
    try {
      const hub = new Hub(openJournal(dir, { sessionsCap: 1 }));
      expect(hub.events.some((e) => "call" in e && e.call === "c1.1")).toBe(true);
    } finally {
      chmodSync(dir, 0o755);
    }
    expect(readFileSync(join(dir, "sessions.jsonl"), "utf8")).toBe(before);
    expect(existsSync(join(dir, "sessions.jsonl.trimmed"))).toBe(false);
  });

  test("a session that began with a tool, in a turn no page shows, keeps its start (T570)", () => {
    const t = table();
    for (let k = 0; k < 6; k++) {
      t.do({ kind: "tool-start", call: `s2.${k}`, tool: "Bash", summary: "reprise" }, "agent", "s2");
      t.do({ kind: "tool-finish", call: `s2.${k}`, ok: true }, "agent", "s2");
    }
    t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
    t.do({ kind: "delivered", upTo: 2 }, "agent", "s1");
    for (let turn = 1; turn <= 5; turn++) {
      t.do({ kind: "prompt", text: `tour ${turn}` }, "agent", "s2");
      t.do({ kind: "turn-end" }, "agent", "s2");
    }
    openJournal(dir).append(t.journal);
    const hub = new Hub(openJournal(dir, { sessionsCap: 1 }));
    expect(calls()).toEqual(["s2.0"]);
    const s2 = (ws: ReturnType<typeof replay>) => ws.sessions.find((s) => s.id === "s2");
    expect(s2(hub.workspace)?.startedAt).toBe(s2(t.ws)?.startedAt);
    expect(s2(hub.workspace)?.deliveredUpTo).toBe(s2(t.ws)?.deliveredUpTo);
    expect(hub.workspace.sessions.map((s) => s.id)).toEqual(t.ws.sessions.map((s) => s.id));
  });

  test("a line a newer Sideco wrote stays, though this one cannot read it", () => {
    openJournal(dir).append(long().journal);
    appendFileSync(join(dir, "sessions.jsonl"), `${JSON.stringify({ seq: 9999, event: "FromTheFuture" })}\n`);
    new Hub(openJournal(dir, { sessionsCap: 1 }));
    expect(readFileSync(join(dir, "sessions.jsonl"), "utf8")).toContain("FromTheFuture");
  });
});
