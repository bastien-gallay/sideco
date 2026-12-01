/**
 * The right panel's tabs in their order, and the key that opens each (T338):
 * 1 to 5, on the row of digits or the keypad. Plain rules, tested without a page.
 */

export type Tab = "session" | "notes" | "history" | "notices" | "detail";
export const TABS: Tab[] = ["session", "notes", "history", "notices", "detail"];

/** The key a tab is opened by, as the sheet and its title say it. */
export const keyOfTab = (tab: Tab): string => String(TABS.indexOf(tab) + 1);

/**
 * The tab a key asks for, read by where the key stands (`code`), not what it writes:
 * on a French keyboard the key of 1 writes &, and is still 1. A key of the keypad
 * counts only while it writes its digit: with Num Lock off, it is an arrow, or End.
 */
export function tabOfKey({ code, key }: Pick<KeyboardEvent, "code" | "key">): Tab | undefined {
  const [, pad, digit] = /^(Digit|Numpad)([1-9])$/.exec(code) ?? [];
  if (digit === undefined || (pad === "Numpad" && key !== digit)) return undefined;
  return TABS[Number(digit) - 1];
}
