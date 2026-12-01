/**
 * The companion's own address, where every project is a space (T313): the list
 * of them, as a page and as data for the selector of the board page. A card
 * link written before the spaces (`/#/b/BOARD/ID`) still leads to its card: the
 * page follows it to the one project holding that board, else keeps it on each link.
 */
import type { Space } from "./spaces.ts";

export interface SpaceEntry {
  id: string;
  root: string;
  /** Whether the companion serves it now; a known project opens when it is asked for. */
  open: boolean;
  /** The boards of an open project; a closed one is not read. */
  boards: string[];
}

/** The open projects first, then the others the home knows (`root → id`), by folder. */
export function entries(open: Space[], known: Record<string, string>): SpaceEntry[] {
  const served = new Set(open.map((space) => space.id));
  const others = Object.entries(known)
    .filter(([, id]) => !served.has(id))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([root, id]) => ({ id, root, open: false, boards: [] }));
  const opened = open.map((space) => ({
    id: space.id,
    root: space.root,
    open: true,
    boards: space.hub.workspace.boards.map((board) => board.id),
  }));
  return [...opened, ...others];
}

/**
 * The project an address's fragment leads to: the only one holding the board it
 * names. Runs in the page too (see `lobby`): it uses nothing from outside.
 */
export function holderOf(hash: string, spaces: { id: string; boards: string[] }[]): string | undefined {
  // A board id is a slug: the address carries it as is, nothing to decode.
  const board = /^#\/b\/([^/?]+)/.exec(hash)?.[1];
  if (!board) return undefined;
  const holding = spaces.filter((space) => space.boards.includes(board));
  return holding.length === 1 ? holding[0]?.id : undefined;
}

/** The list of projects, each a link that keeps the fragment of the address it was reached by. */
export function lobby(spaces: SpaceEntry[]): Response {
  const items = spaces
    .map(
      (space) =>
        `<li><a data-space href="/w/${space.id}/">${escapeHtml(space.root)}</a>${space.open ? "" : " <small>(closed)</small>"}</li>`,
    )
    .join("\n");
  const data = JSON.stringify(spaces.map(({ id, boards }) => ({ id, boards }))).replace(/</g, "\\u003c");
  const open = spaces.filter((space) => space.open).length;
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Sideco</title><h1>Sideco</h1>
<ul>
${items}
</ul>
<p>${open} open of ${spaces.length} known projects.</p>
<script>
const holderOf = ${holderOf.toString()};
const to = holderOf(location.hash, ${data});
if (to) location.replace("/w/" + to + "/" + location.hash);
else for (const link of document.querySelectorAll("a[data-space]")) link.href += location.hash;
</script>
`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
