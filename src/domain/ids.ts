/**
 * The ids that have rules: a board's and an element's.
 *
 * Each is a branded string: a plain string becomes one only through the function
 * that checks its rule, so a value typed `BoardId` or `ElementId` has been
 * checked. An element id is given once in the whole project, removed boards
 * included (by letter since 0.2.0, by prefix since T412): it names its card on
 * every board, though a link still carries the board, which says where to look.
 */

declare const brand: unique symbol;
type Branded<T, B extends string> = T & { readonly [brand]: B };

export type BoardId = Branded<string, "BoardId">;
export type ElementId = Branded<string, "ElementId">;

/** Lowercase letters, digits and inner dashes, 40 at most. */
const BOARD_ID = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
/** One or two capitals, its prefix, and a number without leading zero, like E1, C12 or CT12 (T412). */
const ELEMENT_ID = /^([A-Z]{1,2})([1-9][0-9]{0,5})$/;

export function isBoardId(value: string): value is BoardId {
  return BOARD_ID.test(value);
}

export function isElementId(value: string): value is ElementId {
  return ELEMENT_ID.test(value);
}

export function asBoardId(value: string): BoardId | undefined {
  return isBoardId(value) ? value : undefined;
}

export function asElementId(value: string): ElementId | undefined {
  return isElementId(value) ? value : undefined;
}

/**
 * An element id's prefix, every capital before its number, and its number: CT12 is
 * CT and 12, never C (T412). An id an older journal gave outside the rule keeps its
 * leading capitals for prefix and the number after them, as before T412 (E01 is E
 * and 1), or 0 when none follows.
 */
export function idParts(id: string): { prefix: string; number: number } {
  const valid = ELEMENT_ID.exec(id);
  if (valid) return { prefix: valid[1] ?? "", number: Number(valid[2]) };
  const [, prefix = "", rest = ""] = /^([A-Z]*)(.*)$/.exec(id) ?? [];
  const n = Number(rest);
  return { prefix, number: Number.isInteger(n) && n > 0 ? n : 0 };
}

/** Two ids in order: by prefix, then by number, so T99 comes before T613 and CT2 after C40. */
export function byIdParts(x: string, y: string): number {
  const [a, b] = [idParts(x), idParts(y)];
  return a.prefix.localeCompare(b.prefix) || a.number - b.number;
}

/** A board id from a title: lowercase ASCII words joined by dashes. */
export function slugify(title: string): BoardId {
  const slug = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const id = slug || "board";
  if (!isBoardId(id)) throw new Error(`slugify made ${id}, not a board id`);
  return id;
}
