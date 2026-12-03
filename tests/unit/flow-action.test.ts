/**
 * A flow's card for something done is an `action` (T385): a story map's step is a moment of the
 * journey, and the two no longer share a name. The letter F stays. A journal, a command or a model
 * written before still says `step`: it is read as an action.
 */
import { expect, test } from "bun:test";
import { findFormat, findType } from "../../src/domain/formats.ts";
import { apply, findElement } from "../../src/domain/workspace.ts";
import { T0, table } from "../support.ts";

const FLOW = `board new "Retour" --format flow --id retour`;

test("a flow's action is minted under F, and keeps the name it had", () => {
  const action = findFormat("flow")?.types.find((t) => t.id === "action");
  expect(action?.prefix).toBe("F");
  expect(action?.formerIds).toEqual(["step"]);
  expect(findFormat("flow")?.types.some((t) => t.id === "step")).toBe(false);
});

test("`add action` makes an F card; the former name still makes one", () => {
  const t = table(`${FLOW}\nadd action "Recevoir"\nadd step "Vérifier" --from F1`);
  expect(t.board().elements.map((e) => [e.id, e.type])).toEqual([
    ["F1", "action"],
    ["F2", "action"],
  ]);
});

test("a step an older journal left on a flow is read as an action", () => {
  const t = table(FLOW);
  const format = findFormat("flow");
  if (!format) throw new Error("no flow");
  expect(findType(format, "step")?.id).toBe("action");
  apply(t.ws, {
    seq: t.ws.seq + 1,
    ts: T0,
    actor: "agent",
    event: "ElementAdded",
    board: "retour",
    id: "F7",
    type: "step",
    label: "Rembourser",
    col: 0,
    lane: "",
  });
  expect(findElement(t.board(), "F7")?.type).toBe("action");
});
