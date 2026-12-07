/**
 * What is being typed in the Notes tab, per board and discussion (T448): kept
 * in the tab's sessionStorage too, so it outlives a reload of the page, and a
 * thread closed meanwhile still shows it. Read from storage once, when made.
 */

const PREFIX = "sideco-draft:";

/** A storage that may refuse: a private window, a full quota. */
type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const keyOf = (board: string, thread: string): string => `${board}/${thread}`;

export class Drafts {
  private readonly words = new Map<string, string>();

  /** `prefix` keeps one list's drafts apart from another's, in the same storage: a card's sheet (T543). */
  constructor(
    private readonly kept: Kept | undefined = globalThis.sessionStorage,
    private readonly prefix = PREFIX,
  ) {
    this.attempt(() => {
      for (let i = 0; i < (kept?.length ?? 0); i++) {
        const key = kept?.key(i);
        const words = key?.startsWith(prefix) ? kept?.getItem(key) : null;
        if (key && words) this.words.set(key.slice(prefix.length), words);
      }
    });
  }

  get(board: string, thread: string): string {
    return this.words.get(keyOf(board, thread)) ?? "";
  }

  /** Empty words forget the draft. */
  set(board: string, thread: string, words: string): void {
    const key = keyOf(board, thread);
    if (words === "") {
      this.delete(board, thread);
      return;
    }
    this.words.set(key, words);
    this.attempt(() => this.kept?.setItem(this.prefix + key, words));
  }

  delete(board: string, thread: string): void {
    const key = keyOf(board, thread);
    this.words.delete(key);
    this.attempt(() => this.kept?.removeItem(this.prefix + key));
  }

  /** Storage refused: the draft is held in memory, not past a reload. */
  private attempt(act: () => void): void {
    try {
      act();
    } catch {
      // Held in memory only.
    }
  }
}
