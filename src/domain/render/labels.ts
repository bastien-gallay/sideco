/**
 * How a label looks, on a card and in the page: a small chip whose colour says
 * what the label is about. Every label of one key (`type:`, `env:`, `@`) wears
 * one colour; a label without a key is coloured by its words. The colours are
 * a few light tints, each with a dark ink of its own hue that reads at AA.
 */

import { fnv1a32 } from "../hash.ts";

export interface LabelColours {
  fill: string;
  ink: string;
}

/** Light tints and their inks: blue, green, purple, orange, teal, pink, olive, grey. */
export const LABEL_COLOURS: readonly LabelColours[] = [
  { fill: "#DCEBFA", ink: "#0B4A85" },
  { fill: "#DDF3E4", ink: "#146C34" },
  { fill: "#ECE3FA", ink: "#5B2B9E" },
  { fill: "#FDE7D3", ink: "#8A3B00" },
  { fill: "#D6F2F0", ink: "#0D5E59" },
  { fill: "#FBE1EC", ink: "#8E1F52" },
  { fill: "#EEF0D2", ink: "#545A0C" },
  { fill: "#E6E8EB", ink: "#3A424B" },
];

/** The eight colours by name, in the order of `LABEL_COLOURS`: what a key is given when its colour is chosen. */
export const LABEL_COLOUR_NAMES = [
  "blue",
  "green",
  "purple",
  "orange",
  "teal",
  "pink",
  "olive",
  "grey",
] as const;
export type LabelColourName = (typeof LABEL_COLOUR_NAMES)[number];
/** The same colours as French says them, in the same order. */
export const NOMS_DES_COULEURS = [
  "bleu",
  "vert",
  "violet",
  "orange",
  "sarcelle",
  "rose",
  "olive",
  "gris",
] as const;
/** Per key, the colour chosen for it, by name. */
export type Chosen = Readonly<Record<string, string>>;

/** What a label is about: its key before ":", else its words; case does not count. */
export function labelKey(label: string): string {
  const at = label.indexOf(":");
  return (at > 0 ? label.slice(0, at) : label).toLowerCase();
}

/** Whether a label says a technology, as C4 writes it: tech:Bun, its key in any case (T414). */
export const isTech = (label: string): boolean => labelKey(label) === "tech" && label.length > "tech:".length;

/** The technologies a card's tech: labels say, in their order: what C4 writes after a container's kind. */
export const techsOf = (labels: readonly string[] | undefined): string[] =>
  (labels ?? []).filter(isTech).map((label) => label.slice("tech:".length));

/** Those technologies as C4 writes them, after a container's kind: "Bun, Hono"; empty when none. */
export const techSaid = (labels: readonly string[] | undefined): string => techsOf(labels).join(", ");

/**
 * The colours of a label: the one chosen for its key, else always the same for
 * one key, from a small FNV-1a hash of it.
 */
export function labelColours(label: string, chosen?: Chosen): LabelColours {
  const key = labelKey(label);
  const named =
    chosen && Object.hasOwn(chosen, key) ? LABEL_COLOUR_NAMES.indexOf(chosen[key] as LabelColourName) : -1;
  const picked = LABEL_COLOURS[named];
  if (picked) return picked;
  return hashedColours(key);
}

/** The colours always given to the same words, from a small FNV-1a hash of them. */
const hashedColours = (words: string): LabelColours =>
  LABEL_COLOURS[fnv1a32(words) % LABEL_COLOURS.length] ?? { fill: "#E6E8EB", ink: "#3A424B" };

/**
 * A Claude Code session's colours (S522, T661, D76): from its name alone, so they stay the same at each reload and
 * on each page, among the labels' colours. The name is always said beside them: a colour never speaks alone.
 */
export const sessionColours = (name: string): LabelColours => hashedColours(name);

/** The words a chip shows: an assignee the short way, `@name`; the rest as written. */
export function chipText(label: string): string {
  return label.toLowerCase().startsWith("assignee:") ? `@${label.slice("assignee:".length)}` : label;
}

/**
 * The words a chip shows on a card, where room is short: a keyed label its value alone, since its colour
 * already says the key (`type:bug` reads `bug`); an assignee `@name`. Its tooltip and name say it whole.
 */
export function cardChipText(label: string): string {
  const short = chipText(label);
  if (short !== label) return short;
  const colon = label.indexOf(":");
  return colon > 0 && colon < label.length - 1 ? label.slice(colon + 1) : label;
}
