/**
 * The right panel's tabs in their order, and the key that opens each (T338):
 * 1 to 5, on the row of digits or the keypad. Plain rules, tested without a page.
 */

export type Tab = "session" | "notes" | "history" | "notices" | "detail";
export const TABS: Tab[] = ["session", "notes", "history", "notices", "detail"];

/** The key a tab is opened by, as the sheet and its title say it. */
export const keyOfTab = (tab: Tab): string => String(TABS.indexOf(tab) + 1);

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

/** The tab a key asks for: its digit, in the order of the tabs. */
export function tabOfKey(event: Pick<KeyboardEvent, "code" | "key">): Tab | undefined {
  const digit = digitOfKey(event);
  return digit === undefined ? undefined : TABS[digit - 1];
}
