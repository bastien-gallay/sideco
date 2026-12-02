/**
 * The right panel's tabs in their order, and the letter that opens each after P (T338, T353): a letter, not a
 * digit, as the tabs and their order are not settled yet. Plain rules, tested without a page.
 */

export type Tab = "session" | "notes" | "history" | "notices" | "detail";
export const TABS: Tab[] = ["session", "notes", "history", "notices", "detail"];

const LETTERS: Record<Tab, string> = { detail: "D", notes: "N", history: "H", notices: "A", session: "S" };

/** The tabs in the order of their letters, as the sheet and the box after P tell them: Detail first. */
export const LETTERED = Object.keys(LETTERS) as Tab[];

/** The letter a tab is opened by after P, as the sheet and its title say it. */
export const letterOfTab = (tab: Tab): string => LETTERS[tab];

/** The tab a letter asks for after P, in either case. */
export const tabOfLetter = (key: string): Tab | undefined =>
  TABS.find((tab) => LETTERS[tab] === key.toUpperCase());

/**
 * The digit of a key, 1 to 9, read by where the key stands (`code`), not what it writes:
 * on a French keyboard the key of 1 writes &, and is still 1. A key of the keypad
 * counts only while it writes its digit: with Num Lock off, it is an arrow, or End.
 */
export function digitOfKey({ code, key }: Pick<KeyboardEvent, "code" | "key">): number | undefined {
  const [, pad, digit] = /^(Digit|Numpad)([1-9])$/.exec(code) ?? [];
  if (digit === undefined || (pad === "Numpad" && key !== digit)) return undefined;
  return Number(digit);
}
