/**
 * The one card Tab stops at (out of board-view.ts, T451): the board is a single stop, and the arrows go from card
 * to card inside it. Which card it is, whether the reader chose it, and the card just added that takes the
 * keyboard once drawn.
 */

/** What the stop needs of the board: the node of a card, drawn or not. */
export interface TabStopHooks {
  node(id: string): SVGGElement | undefined;
  /** The element that writes on a card: a card just added takes the keyboard from it. */
  writing(): Element;
  /** Opens the editor on a card's name. */
  rename(id: string): void;
}

export class TabStop {
  /** The card Tab stops at. */
  private current: string | undefined;
  /** The reader put the keyboard on `current`, or selected it: until then, Tab enters at the first card read. */
  private chosen = false;
  /** A card the human just added, not drawn yet: it comes back on the stream, after the save is answered. */
  private arriving: string | undefined;
  /** The card arriving has its name written as it takes the keyboard. */
  private naming = false;

  constructor(private readonly hooks: TabStopHooks) {}

  /** The card just added takes the keyboard once drawn. */
  expect(id: string): void {
    this.arriving = id;
    this.naming = false;
  }

  /** A message drawn in the page (T599): once drawn, it takes the keyboard and its name is written. */
  readonly named = (id: string): void => {
    this.arriving = id;
    this.naming = true;
  };

  /** Whether a card just added is still waited for. */
  waiting(): boolean {
    return this.arriving !== undefined;
  }

  /** A card under a new id: the stop follows it, and the keyboard on it comes back to it once drawn. */
  renamed(from: string, to: string, focused: boolean): void {
    if (this.current === from) this.current = to;
    if (focused) this.arriving = to;
    this.naming = false;
  }

  /** The node of the card Tab stops at. */
  here(): SVGGElement | undefined {
    return this.hooks.node(this.current ?? "");
  }

  /** The keyboard is on a card: Tab comes back to that one. */
  enter(id: string): void {
    this.chosen = true;
    if (id !== this.current) this.moveTo(id);
  }

  /** The keyboard goes to the card, which Tab then stops at; brought into view, in the middle if `centred`. */
  focus(id: string, centred = false): void {
    const g = this.hooks.node(id);
    if (!g) return;
    this.moveTo(id);
    this.chosen = true;
    g.focus({ preventScroll: true });
    const at = centred ? "center" : "nearest";
    g.scrollIntoView({ block: at, inline: at });
  }

  private moveTo(id: string): void {
    this.here()?.setAttribute("tabindex", "-1");
    this.hooks.node(id)?.setAttribute("tabindex", "0");
    this.current = id;
  }

  /** The stop, as the board is painted: the selected card, else the last one the keyboard was on, else `first`. */
  keep(
    nodes: Iterable<[string, { g: SVGGElement }]>,
    alive: ReadonlySet<string>,
    first: string | undefined,
    selected: string | null,
    switched: boolean,
  ): void {
    if (switched) {
      this.chosen = false;
      // A card added that another board hid before it was drawn is waited for no longer.
      this.arriving = undefined;
      this.naming = false;
    }
    if (selected && alive.has(selected)) {
      this.current = selected;
      this.chosen = true;
    }
    // A card nobody chose is never kept: the first one read may change as cards come and go.
    if (!this.chosen || !this.current || !alive.has(this.current)) {
      this.current = first;
      this.chosen = false;
    }
    for (const [id, node] of nodes) node.g.setAttribute("tabindex", id === this.current ? "0" : "-1");
  }

  /** The card just added takes the keyboard once drawn, unless the human has gone on elsewhere. */
  land(alive: ReadonlySet<string>): void {
    if (!this.arriving || !alive.has(this.arriving)) return;
    const [id, naming] = [this.arriving, this.naming];
    this.arriving = undefined;
    this.naming = false;
    const at = document.activeElement;
    // A message drawn ends on a card, which holds the keyboard: it is the human's gesture still. Writing
    // elsewhere meanwhile, the human has gone on: the editor is not taken from them.
    const free = naming
      ? at === null || at === document.body || at.closest("g.card") !== null
      : at === null || at === document.body || at === this.hooks.writing();
    if (!free) return;
    this.focus(id);
    if (naming) this.hooks.rename(id);
  }
}
