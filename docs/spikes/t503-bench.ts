import { writeFileSync } from "node:fs";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { sceneToSvg } from "../../src/domain/render/svg.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";

const people = ["Browser", "Web app", "Auth API", "User DB", "Mailer"];
const steps: [number, number, string, boolean][] = [
  [0, 1, "open /login", false], [1, 0, "login form", true], [0, 1, "submit e-mail, password", false],
  [1, 2, "POST /session", false], [2, 3, "find user by e-mail", false], [3, 2, "user row", true],
  [2, 2, "check password hash", false], [2, 3, "record attempt", false], [3, 2, "ok", true],
  [2, 4, "send sign-in alert", false], [4, 2, "queued", true], [2, 1, "session token", true],
  [1, 0, "set cookie, redirect", true], [0, 1, "GET /home", false], [1, 2, "verify token", false],
  [2, 1, "claims", true], [1, 3, "load profile", false], [3, 1, "profile", true],
  [1, 1, "render page", false], [1, 0, "home page", true],
];
const lines = ['board new "Sign in" --id seq --format sequence'];
people.forEach((p, i) => lines.push(`add participant "${p}" --alias p${i}`));
steps.forEach(([a, b, label, back], k) => {
  lines.push(`add ${back ? "return" : "message"} "${label}" --alias m${k}`);
  lines.push(`link @p${a} @m${k}`, `link @m${k} @p${b}`);
});
const hub = new Hub(memoryJournal());
hub.dispatch(parseBatch(lines.join("\n"), undefined).map((c) => parseCommand(c)), { actor: "agent" });
const board = hub.workspace.boards[0];
if (!board) throw new Error("no board");
const runs: number[] = [];
for (let i = 0; i < 50; i++) {
  const t0 = performance.now();
  layoutBoard(board);
  runs.push(performance.now() - t0);
}
runs.sort((a, b) => a - b);
const scene = layoutBoard(board);
console.log(JSON.stringify({ commands: lines.length, cards: board.elements.length, edges: board.edges.length, first: runs.at(-1)?.toFixed(2), median: runs[25]?.toFixed(2), width: scene.width, height: scene.height, connectors: scene.connectors.length }));
writeFileSync(process.argv[2] ?? "seq.svg", sceneToSvg(scene, "Sign in"));
