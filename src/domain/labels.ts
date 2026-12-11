/**
 * The labels of a card, shared by every board of the project: how one is kept,
 * and when two are the same.
 */
import { labelKey } from "./render/labels.ts";

/**
 * A label as it is kept: spaces at the edges dropped, runs of spaces made one;
 * `@name` is the short way to say `assignee:name`.
 */
export function normalLabel(raw: string): string {
  const said = raw.trim().replace(/\s+/g, " ");
  return said.startsWith("@") && said.length > 1 ? `assignee:${said.slice(1)}` : said;
}

/** Two labels are one when they differ only by case. */
export function sameLabel(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function hasLabel(el: { labels?: readonly string[] }, label: string): boolean {
  return (el.labels ?? []).some((own) => sameLabel(own, label));
}

/** The labels of a filter by key, in the order first pressed (S120): what keptBy reads. */
export const byKey = (filter: readonly string[]): string[][] => [...Map.groupBy(filter, labelKey).values()];

/**
 * Whether a card is kept by a filter of several labels, grouped by byKey (S120): of one key, any of them
 * (type:bug or type:feature); of several keys, one of each (type:bug and @bastien). None keeps every card.
 */
export const keptBy = (el: { labels?: readonly string[] }, groups: readonly (readonly string[])[]): boolean =>
  groups.every((any) => any.some((label) => hasLabel(el, label)));
