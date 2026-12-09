/**
 * The templates Sideco ships (S52, T375): sets of empty boards, each with its workshop's lanes and question, as a new
 * project starts from (D42). Their files are model files that `sideco export --format json` wrote, never by hand,
 * under templates/; tests/unit/templates.test.ts makes each on a new project, so one that no longer loads fails
 * there, not on a newcomer's page. A filled template, the coffee of the running example (S473), joins the list later.
 */
import { freeBoardId } from "./board-from.ts";
import type { Command } from "./commands.ts";
import { fromModel, modelSlug } from "./export/model.ts";
import { idParts } from "./ids.ts";
import type { Board, Element } from "./model.ts";
import type { TemplateFile } from "./template.ts";
import context from "./templates/design/1-context.model.json";
import domain from "./templates/design/2-domain.model.json";
import paths from "./templates/design/3-paths.model.json";
import journey from "./templates/product/1-journey.model.json";
import work from "./templates/product/2-work.model.json";
import next from "./templates/product/3-next.model.json";
import type { Workspace } from "./workspace.ts";

export interface Template {
  /** What `sideco init --template` takes. */
  id: string;
  name: string;
  /** One line for the page: what the boards are for. */
  says: string;
  files: readonly TemplateFile[];
}

function template(id: string, name: string, says: string, models: Record<string, unknown>): Template {
  const files = Object.entries(models).map(([file, model]) => ({ name: `${file}.model.json`, model }));
  return { id, name, says, files };
}

export const TEMPLATES: readonly Template[] = [
  template(
    "product",
    "Product",
    "A story map, a kanban and an impact / effort board: what ships, and in what order.",
    {
      "1-journey": journey,
      "2-work": work,
      "3-next": next,
    },
  ),
  template(
    "design",
    "Design",
    "A C4 context, an event storming and a flow: the system, its domain and its paths.",
    {
      "1-context": context,
      "2-domain": domain,
      "3-paths": paths,
    },
  ),
];

export const findTemplate = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);

/**
 * A shipped template's boards as the page plans them (T375): each board against the project and the ids the boards
 * before it give, not against those boards played, so that the page needs no decide (template.ts plans the whole). A
 * card id given anew on one board is not given again on the next (T605); tests/unit/templates.test.ts checks this
 * plan is the whole one for each.
 */
export function shippedCommands(
  ws: Workspace,
  template: Template,
): { boards: string[]; commands: Command[] } {
  const plan: Workspace = { ...ws, boards: [...ws.boards] };
  const made = template.files.map((file) => {
    const board = freeBoardId(plan, modelSlug(file.model, file.name));
    const commands = fromModel(file.model, board, plan);
    plan.boards.push(holding(board, commands));
    return { board, commands };
  });
  return { boards: made.map((m) => m.board), commands: made.flatMap((m) => m.commands) };
}

/** A board planned, as the next one reads it: its id, and the card ids it gives with the highest of each letter. */
function holding(board: string, commands: readonly Command[]): Board {
  const ids = commands.flatMap((c) => (c.kind === "add" && c.id ? [c.id] : []));
  const minted: Record<string, number> = {};
  for (const { prefix, number } of ids.map(idParts)) minted[prefix] = Math.max(minted[prefix] ?? 0, number);
  return {
    id: board,
    title: "",
    format: "",
    elements: ids.map((id) => ({ id }) as Element),
    edges: [],
    lanes: {},
    notes: [],
    focus: null,
    turn: null,
    minted,
    retired: [],
    trails: {},
    createdSeq: 0,
    changedSeq: 0,
  };
}
