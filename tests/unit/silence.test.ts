import { describe, expect, test } from "bun:test";
import { describeSessions } from "../../src/domain/project-digest.ts";
import type { Session } from "../../src/domain/sessions.ts";
import { heardStatus, SILENT_MS, silenceDue } from "../../src/domain/silence.ts";
import { agentStatus, handOverHint, handOverNotice, listensFor } from "../../src/web/agent-status.ts";
import { repaintAtSilence } from "../../src/web/silence-watch.ts";
import { T0, type Table, table } from "../support.ts";

const AT = Date.parse(T0);

function thinking(): Table {
  const t = table();
  t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
  t.do({ kind: "prompt", text: "go" }, "agent", "s1");
  return t;
}
function session(t: Table): Session {
  const s = t.ws.sessions[0];
  if (!s) throw new Error("no session");
  return s;
}

describe("a turn cut by Esc ends with no event: past SILENT_MS the page no longer says Claude works (T390)", () => {
  test("busy and heard from: still thinking, silent once SILENT_MS has gone by", () => {
    const s = session(thinking());
    expect(heardStatus(s, AT + SILENT_MS - 1)).toBe("thinking");
    expect(heardStatus(s, AT + SILENT_MS)).toBe("silent");
    expect(silenceDue(s, AT + 1000)).toBe(SILENT_MS - 1000);
    expect(silenceDue(s, AT + 2 * SILENT_MS)).toBe(0);
  });

  test("a running tool falls silent too: one long tool says nothing until it ends", () => {
    const t = thinking();
    t.do({ kind: "tool-start", call: "c1", tool: "Bash", summary: "bun test" }, "agent", "s1");
    expect(heardStatus(session(t), AT + SILENT_MS)).toBe("silent");
  });

  test("the next event clears it", () => {
    const s = session(thinking());
    expect(heardStatus(s, AT + SILENT_MS)).toBe("silent");
    s.lastAt = new Date(AT + SILENT_MS).toISOString();
    expect(heardStatus(s, AT + SILENT_MS)).toBe("thinking");
  });

  test("`sideco sessions` says it too: the other sessions read it", () => {
    const t = thinking();
    expect(describeSessions(t.ws, undefined, AT)).toBe("s1  thinking  follows no board");
    expect(describeSessions(t.ws, undefined, AT + SILENT_MS)).toBe("s1  silent  follows no board");
  });

  test("a session at rest, waiting or ended never falls silent", () => {
    const t = table();
    t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
    expect(heardStatus(session(t), AT + 10 * SILENT_MS)).toBe("idle");
    expect(silenceDue(session(t), AT)).toBeUndefined();
    t.do({ kind: "notify", message: "Claude is waiting for your input" }, "agent", "s1");
    expect(heardStatus(session(t), AT + 10 * SILENT_MS)).toBe("waiting");
  });

  test("the page asserts nothing: it says how long it has heard nothing, and what to do if Esc cut the turn", () => {
    const s = session(thinking());
    expect(agentStatus(s, 0, AT, "en")).toEqual({ tone: "busy", text: "Claude is thinking" });
    expect(agentStatus(s, 0, AT + SILENT_MS, "fr")).toEqual({
      tone: "waiting",
      text: "Aucune nouvelle de Claude depuis plus de 5 min. S'il a été interrompu (Échap), écris-lui dans le terminal.",
    });
    expect(agentStatus(s, 0, AT + SILENT_MS, "en").text).toBe(
      "No word from Claude for over 5 min. If it was interrupted (Esc), write to it in the terminal.",
    );
    expect(agentStatus(s, 1, AT + SILENT_MS, "en").tone).toBe("listening");
  });

  test("the hand-over no longer promises a read after the current action", () => {
    expect(handOverHint("silent", 0)).toBe(
      "Claude will read them after its current action, or at your next message in the terminal if it was interrupted.",
    );
    expect(handOverNotice("silent", 0, "fr")).toBe(
      "Envoyé. Claude n'écoute pas, et ne dit plus rien depuis plus de 5 min : s'il a été interrompu, il le lira à ton prochain message dans le terminal.",
    );
    expect(handOverNotice("silent", 1)).toBeUndefined();
  });
});

describe("the page paints again when a session it shows falls silent: no event comes to say so", () => {
  test("one alarm, at the first silence; a new paint replaces it", async () => {
    const s = session(thinking());
    const now = Date.parse(s.lastAt) + SILENT_MS - 20;
    let painted = 0;
    repaintAtSilence([undefined, s], now, () => painted++);
    repaintAtSilence([undefined, s], now, () => painted++);
    await Bun.sleep(80);
    expect(painted).toBe(1);
  });

  test("none for a session at rest, nor for one already silent", async () => {
    const t = table();
    t.do({ kind: "session-start", cwd: "/repo" }, "agent", "s1");
    const silent = session(thinking());
    let painted = 0;
    repaintAtSilence([session(t), silent], Date.parse(T0) + SILENT_MS, () => painted++);
    await Bun.sleep(30);
    expect(painted).toBe(0);
  });
});

describe("the page sends to one session: whether that one listens, not whether some session does (T547)", () => {
  test("another session listening, the one sent to not: the page says it is not heard at once", () => {
    const s = session(thinking());
    expect(listensFor(s.id, ["s2"])).toBe(0);
    expect(listensFor(s.id, ["s2", "s1"])).toBe(1);
    expect(listensFor(undefined, ["s2", "s1"])).toBe(2);
    expect(handOverNotice("idle", listensFor(s.id, ["s2"]))).toBe(
      "Sent. Claude is not listening: it will read it at your next message in the terminal.",
    );
    expect(handOverNotice("idle", listensFor(s.id, ["s1"]))).toBeUndefined();
  });
});
