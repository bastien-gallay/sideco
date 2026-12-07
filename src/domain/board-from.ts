/**
 * A new board, its id free on the workspace: the slug of its title, or that slug with the first free number.
 */
import { findBoard, type Workspace } from "./workspace.ts";

/** A board id not in use yet: the slug, or the slug with the first free number. */
export function freeBoardId(ws: Workspace, slug: string): string {
  if (!findBoard(ws, slug)) return slug;
  for (let n = 2; ; n++) {
    const candidate = `${slug.slice(0, 36)}-${n}`;
    if (!findBoard(ws, candidate)) return candidate;
  }
}
