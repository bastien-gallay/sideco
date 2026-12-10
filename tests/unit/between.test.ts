/**
 * A card put on a link (S526, T683, D80): `add TYPE "Title" --between A B` cuts the link A → B, lays the card,
 * and links it on both sides, in one gesture: A → N keeps the link's name, as a branch keeps leaving its
 * decision, and N → B takes `--edge`. On any diagram; a link has no point of its own, only its two cards.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { FLOW, T0, table } from "../support.ts";

const links = (t: ReturnType<typeof table>) =>
  t
    .board()
    .edges.map((e) => `${e.src}${e.undirected ? "--" : "->"}${e.dst}${e.label ? ` ${e.label}` : ""}`)
    .sort();

describe("a card put on a link (T683)", () => {
  test("cuts the link, the name kept on its first half, the second unnamed", () => {
    const t = table(FLOW);
    const id = t.do({
      kind: "add",
      board: "livraison",
      type: "step",
      label: "Réserver",
      between: { src: "D1", dst: "F2" },
    });
    expect(links(t)).toContain(`D1->${id} oui`);
    expect(links(t)).toContain(`${id}->F2`);
    expect(links(t)).not.toContain("D1->F2 oui");
  });

  test("--edge names the second half", () => {
    const t = table(`${FLOW}\nadd step "Réserver" --between D1 F2 --edge "réservé"`);
    expect(links(t)).toContain("F4->F2 réservé");
    expect(links(t)).toContain("D1->F4 oui");
  });

  test("one undo takes the whole gesture back", () => {
    const t = table(FLOW);
    const before = { links: links(t), cards: t.board().elements.length };
    t.do({
      kind: "add",
      board: "livraison",
      type: "step",
      label: "Réserver",
      between: { src: "D1", dst: "F2" },
    });
    t.do({ kind: "undo", board: "livraison" });
    expect({ links: links(t), cards: t.board().elements.length }).toEqual(before);
  });

  test("a plain relation stays plain on both halves", () => {
    const t = table(
      'board new "Ctx" --format c4-context --id ctx\nadd person "Client"\nadd system "Boutique"\nlink P1 Y1 "achète" --undirected',
    );
    t.script('add system "Caisse" --between P1 Y1', "agent", "ctx");
    expect(links(t)).toEqual(["P1--Y2 achète", "Y2--Y1"].sort());
  });

  test("the notes on the link follow its first half", () => {
    const t = table(`${FLOW}\nnote "Et si le stock baisse ?" --on D1>F2`);
    const id = t.do({
      kind: "add",
      board: "livraison",
      type: "step",
      label: "Réserver",
      between: { src: "D1", dst: "F2" },
    });
    expect(t.board().notes.find((n) => n.text.startsWith("Et si"))?.link).toEqual({
      src: "D1",
      dst: id ?? "",
    });
  });

  test("on any diagram: a class between two classes", () => {
    const t = table(
      'board new "M" --format class-diagram --id m\nadd class "Commande"\nadd class "Produit"\nlink CL1 CL2 "1..*"',
    );
    t.script('add class "Ligne" --between CL1 CL2 --edge "1"', "agent", "m");
    expect(links(t)).toEqual(["CL1->CL3 1..*", "CL3->CL2 1"]);
  });

  test("@names in --between, through a batch", () => {
    const t = table(
      `${FLOW}\nadd step "Préparer" --alias prep --from F1\nlink @prep F2\nadd step "Emballer" --between @prep F2`,
    );
    expect(links(t)).toContain("F4->F5");
    expect(links(t)).toContain("F5->F2");
  });

  test("--between reads its two ends wherever it stands on the line", () => {
    const t = table(`${FLOW}\nadd step --between D1 F2 "Réserver"`);
    expect(t.board().elements.find((e) => e.id === "F4")?.label).toBe("Réserver");
    expect(links(t)).toContain("F4->F2");
  });

  test("a plain relation is found either way round", () => {
    const t = table(
      'board new "Ctx" --format c4-context --id ctx\nadd person "Client"\nadd system "Boutique"\nlink Y1 P1 --undirected',
    );
    t.script('add system "Caisse" --between P1 Y1', "agent", "ctx");
    expect(links(t)).toEqual(["Y1--Y2", "Y2--P1"].sort());
  });

  test("the half that keeps the name stays the link of whoever drew it", () => {
    const t = table(FLOW, "human");
    t.do(
      { kind: "add", board: "livraison", type: "step", label: "Réserver", between: { src: "D1", dst: "F2" } },
      "agent",
    );
    const by = (src: string, dst: string) => t.board().edges.find((e) => e.src === src && e.dst === dst)?.by;
    expect([by("D1", "F4"), by("F4", "F2")]).toEqual(["human", "agent"]);
  });

  test("one undo puts the notes back on the link", () => {
    const t = table(`${FLOW}\nnote "Et si le stock baisse ?" --on D1>F2`);
    t.do({
      kind: "add",
      board: "livraison",
      type: "step",
      label: "Réserver",
      between: { src: "D1", dst: "F2" },
    });
    t.do({ kind: "undo", board: "livraison" });
    expect(t.board().notes.find((n) => n.text.startsWith("Et si"))?.link).toEqual({ src: "D1", dst: "F2" });
  });

  describe("refused, saying why", () => {
    test("no such link", () => {
      expect(() => table(`${FLOW}\nadd step "X" --between F1 F2`)).toThrow("no link F1 → F2");
    });

    test("--between with --from", () => {
      expect(() => table(`${FLOW}\nadd step "X" --between D1 F2 --from F1`)).toThrow("--between and --from");
      const t = table(FLOW);
      expect(() =>
        t.do({
          kind: "add",
          board: "livraison",
          type: "step",
          label: "X",
          between: { src: "D1", dst: "F2" },
          from: "F1",
        }),
      ).toThrow("--between and --from");
    });

    test("a board with no links to cut", () => {
      expect(() =>
        table(
          'board new "K" --format kanban --id k\nadd task "A" --lane todo\nadd task "B" --lane todo\nadd task "C" --lane todo --between T1 T2',
        ),
      ).toThrow("--between works on a flow, a C4 or a class diagram");
    });
  });

  describe("placed by hand (Snap)", () => {
    const snapped = () => table(`${FLOW}\nplacing hand`, "agent");

    test("the new card at the middle of the link, every other card where it stood", () => {
      const t = snapped();
      const at = (id: string) => t.board().elements.find((e) => e.id === id)?.at;
      const before = Object.fromEntries(t.board().elements.map((e) => [e.id, e.at]));
      const [d1, f2] = [at("D1"), at("F2")];
      const id =
        t.do({
          kind: "add",
          board: "livraison",
          type: "step",
          label: "Réserver",
          between: { src: "D1", dst: "F2" },
        }) ?? "";
      for (const [card, was] of Object.entries(before))
        expect({ card, at: at(card) }).toEqual({ card, at: was });
      if (!d1 || !f2) throw new Error("placed by hand, D1 and F2 have their places");
      const mid = at(id);
      expect(mid).toBeDefined();
      // Halfway down between the two; beside the middle when a card stands there, on that line.
      expect(Math.abs((mid?.y ?? 0) - (d1.y + f2.y) / 2)).toBeLessThan(40);
      expect(Math.abs((mid?.x ?? 0) - (d1.x + f2.x) / 2)).toBeLessThan(3 * 260);
    });
  });
});

describe("the command line and the MCP say it alike (T683)", () => {
  test("`add … --between A B` is the add command with its link", () => {
    expect(
      parseBatch('add step "Réserver" --between D1 F2 --edge "réservé"', "livraison").map(parseCommand),
    ).toEqual([
      {
        kind: "add",
        board: "livraison",
        type: "step",
        label: "Réserver",
        between: { src: "D1", dst: "F2" },
        edgeLabel: "réservé",
      },
    ]);
  });
});

describe("the MCP puts a card on a link (T683)", () => {
  const hubOf = () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(FLOW, undefined).map(parseCommand), { actor: "human" });
    return hub;
  };
  const call = (hub: Hub, args: Record<string, unknown>) => {
    const tool = TOOLS.find((t) => t.name === "sideco_cards");
    if (!tool) throw new Error("no sideco_cards");
    return runTool(tool, { hub, session: "agent-1" }, { board: "livraison", ...args });
  };

  test("between: [start, end] cuts the link, as the command line does", async () => {
    const hub = hubOf();
    const said = await call(hub, { action: "add", type: "step", title: "Réserver", between: ["D1", "F2"] });
    expect(said).toEqual({ text: "F4", isError: false });
    const edges = findBoard(hub.workspace, "livraison")?.edges.map((e) => `${e.src}->${e.dst}`) ?? [];
    expect(edges).toContain("D1->F4");
    expect(edges).toContain("F4->F2");
    expect(edges).not.toContain("D1->F2");
  });

  test("between not a pair is refused, naming what it takes", async () => {
    const said = await call(hubOf(), { action: "add", type: "step", title: "X", between: ["D1"] });
    expect(said.isError).toBe(true);
    expect(said.text).toContain("[start, end]");
  });

  test("between with from is refused, and says why", async () => {
    const said = await call(hubOf(), {
      action: "add",
      type: "step",
      title: "X",
      between: ["D1", "F2"],
      from: "F1",
    });
    expect(said.isError).toBe(true);
    expect(said.text).toContain("--between and --from");
  });
});
