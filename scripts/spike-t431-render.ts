import { writeFileSync } from "node:fs";
import { layoutBoard } from "../src/domain/layout/index.ts";
import { sceneToSvg } from "../src/domain/render/svg.ts";
import { table } from "../tests/support.ts";

const script = `board new "Boutique" --format c4-container --id c
add person "Client" --alias client
add system "Boutique" --alias shop --from @client --edge "achète"
add container "Web" --alias web --from @client --edge "utilise"
add container "API" --alias api --from @web --edge "appelle"
add database "Commandes" --alias db --from @api --edge "lit, écrit"
add system "Paiement" --alias pay --from @api --edge "débite"
label @web in:Y1
label @api in:Y1
label @db in:Y1
`;
const t = table(script);
const board = t.ws.boards.find((b) => b.id === "c");
if (!board) throw new Error("no board");
console.log(board.elements.map((e) => `${e.id}:${e.label}:${(e.labels ?? []).join(",")}`).join("  "));
const t0 = performance.now();
const scene = layoutBoard(board, "fr");
console.log("layout ms", (performance.now() - t0).toFixed(2), scene.width, scene.height);
for (const c of scene.cards) console.log(c.id, c.x, c.y, c.w, c.h);
writeFileSync(process.argv[2] ?? "out.svg", sceneToSvg(scene, "Boutique"));
for (const c of scene.connectors) console.log("edge", c.src, c.dst, c.d.slice(0, 50));
