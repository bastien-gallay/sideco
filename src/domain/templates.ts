/**
 * The templates Sideco ships (S52, T375): sets of boards a new project starts from (D42), each with its workshop's
 * lanes and question; Product and Design empty, Coffee filled. Their files are model files that `sideco export --format json` wrote, never by hand,
 * under templates/; tests/unit/templates.test.ts makes each on a new project, so one that no longer loads fails
 * there, not on a newcomer's page. Coffee is filled (T605, S473): the boards of the demo's seed, written by
 * `sideco apply demo/seed.sideco` on an empty project and then `sideco export --all`; a model keeps the cards,
 * their links, their stories and the card a board details, not the notes nor the piles of a retro. That card is
 * laid once all the boards are made, followed to the id the template gave it (template-origins.ts, T653).
 */
import { freeBoardId } from "./board-from.ts";
import { type Command, CommandError } from "./commands.ts";
import type { Recorded } from "./events.ts";
import { modelSlug } from "./export/model.ts";
import { remember } from "./minting.ts";
import type { TemplateFile } from "./template.ts";
import { boardCommands, withOrigins } from "./template-origins.ts";
import coffeeEvents from "./templates/coffee/1-coffee-events.model.json";
import coffeeContext from "./templates/coffee/2-coffee-context.model.json";
import coffeeContainers from "./templates/coffee/3-coffee-containers.model.json";
import coffeeFlow from "./templates/coffee/4-coffee-flow.model.json";
import coffeeMap from "./templates/coffee/5-coffee-map.model.json";
import coffeeWork from "./templates/coffee/6-coffee-work.model.json";
import coffeeRetro from "./templates/coffee/7-coffee-retro.model.json";
import coffeeNext from "./templates/coffee/8-coffee-next.model.json";
import coffeeClasses from "./templates/coffee/9-coffee-classes.model.json";
import context from "./templates/design/1-context.model.json";
import domain from "./templates/design/2-domain.model.json";
import paths from "./templates/design/3-paths.model.json";
import journey from "./templates/product/1-journey.model.json";
import work from "./templates/product/2-work.model.json";
import next from "./templates/product/3-next.model.json";
import { apply, findBoard, type Workspace } from "./workspace.ts";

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
  template(
    "coffee",
    "Coffee shop",
    "An app to order a coffee ahead, filled in from the event storming to what comes next: a project to learn from.",
    {
      "1-coffee-events": coffeeEvents,
      "2-coffee-context": coffeeContext,
      "3-coffee-containers": coffeeContainers,
      "4-coffee-flow": coffeeFlow,
      "5-coffee-map": coffeeMap,
      "6-coffee-work": coffeeWork,
      "7-coffee-retro": coffeeRetro,
      "8-coffee-next": coffeeNext,
      "9-coffee-classes": coffeeClasses,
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
    const commands = named(file, () => boardCommands(file.model, board, plan));
    hold(plan, board, commands);
    return { model: file.model, board, commands };
  });
  // The card each board details, once all are made, as init lays it (T653).
  const { boards, commands } = withOrigins(made);
  return { boards, commands };
}

/** A file's refusal names the file, as `sideco init --template` does. */
function named<T>(file: TemplateFile, plan: () => T): T {
  try {
    return plan();
  } catch (error) {
    if (error instanceof CommandError) throw new CommandError(`${file.name}: ${error.message}`);
    throw error;
  }
}

/** A board planned, made on the plan as the next one reads it: its id, the card ids it gives, the highest of each letter. */
function hold(plan: Workspace, board: string, commands: readonly Command[]): void {
  apply(plan, {
    seq: plan.seq + 1,
    ts: "",
    actor: "system",
    event: "BoardCreated",
    board,
    title: "",
    format: "",
  } as Recorded);
  const held = findBoard(plan, board);
  if (!held) return;
  for (const command of commands)
    if (command.kind === "add" && command.id) {
      held.retired.push(command.id);
      remember(held, command.id);
    }
}
