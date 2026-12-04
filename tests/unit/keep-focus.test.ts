/**
 * The keyboard kept through a repaint (T451): back to the element of the same key, its caret too; to the key a
 * gesture named ahead, at the paint that draws it; else to the part's fallback; never to the page.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { type Focusable, focusKey, focusNext, forgetNext, keepingFocus } from "../../src/web/keep-focus.ts";

/** An element of the stand-in page: its attributes, and whether it is drawn. */
class El implements Focusable {
  isConnected = true;
  value?: string;
  selectionStart?: number | null;
  selectionEnd?: number | null;
  constructor(
    private readonly page: Stage,
    private readonly attrs: Record<string, string> = {},
  ) {}
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  focus(): void {
    this.page.activeElement = this;
  }
  setSelectionRange(start: number, end: number): void {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
}

/** A page with one part drawn again by `draw`: what it holds is replaced, as replaceChildren does. */
class Stage {
  body = new El(this);
  activeElement: El | null = this.body;
  children: El[] = [];
  readonly host = {
    contains: (node: El | null) => node !== null && this.children.includes(node),
    querySelectorAll: () => this.children.filter((el) => focusKey(el) !== undefined),
  };
  el(attrs: Record<string, string> = {}): El {
    return new El(this, attrs);
  }
  draw(...children: El[]): void {
    const held = this.activeElement && this.children.includes(this.activeElement);
    for (const old of this.children) old.isConnected = children.includes(old);
    if (held && this.activeElement && !children.includes(this.activeElement)) this.activeElement = this.body;
    this.children = children;
  }
}

let stage: Stage;
beforeEach(() => {
  stage = new Stage();
  forgetNext();
});

const repaint = (children: El[], fallback?: (lost: string | undefined) => El | undefined) =>
  keepingFocus(stage.host, () => stage.draw(...children), fallback ? { fallback } : {}, stage);

describe("an element's key", () => {
  test("is its data-focus, else its id, else its name", () => {
    expect(focusKey(stage.el({ "data-focus": "name:T1>T2", id: "x" }))).toBe("name:T1>T2");
    expect(focusKey(stage.el({ id: "thread-N1" }))).toBe("thread-N1");
    expect(focusKey(stage.el({ name: "reply-N1" }))).toBe("name:reply-N1");
    expect(focusKey(stage.el())).toBeUndefined();
  });
});

describe("a repaint", () => {
  test("gives the keyboard back to the element of the same key, and its caret when its words are the same", () => {
    const field = stage.el({ name: "reply-N1" });
    field.value = "Non, attends";
    stage.draw(field, stage.el({ name: "note" }));
    field.focus();
    field.setSelectionRange(4, 4);
    const again = stage.el({ name: "reply-N1" });
    again.value = "Non, attends";
    repaint([again, stage.el({ name: "note" })]);
    expect(stage.activeElement).toBe(again);
    expect([again.selectionStart, again.selectionEnd]).toEqual([4, 4]);
  });

  test("leaves the keyboard alone when it was not in the part, or its element is still there", () => {
    const outside = stage.el({ id: "elsewhere" });
    outside.focus();
    repaint([stage.el({ name: "note" })]);
    expect(stage.activeElement).toBe(outside);
    const kept = stage.el({ name: "note" });
    stage.draw(kept);
    kept.focus();
    repaint([kept, stage.el({ name: "other" })]);
    expect(stage.activeElement).toBe(kept);
  });

  test("an element gone takes the keyboard to the fallback the part declares, told what was lost", () => {
    const gone = stage.el({ "data-focus": "remove:type:bug" });
    stage.draw(gone);
    gone.focus();
    const field = stage.el({ name: "labels" });
    let told: string | undefined;
    repaint([field], (lost) => {
      told = lost;
      return field;
    });
    expect(told).toBe("remove:type:bug");
    expect(stage.activeElement).toBe(field);
  });

  test("with no fallback, the keyboard is left where the paint put it", () => {
    const gone = stage.el({ id: "a" });
    stage.draw(gone);
    gone.focus();
    repaint([stage.el({ id: "b" })]);
    expect(stage.activeElement).toBe(stage.body);
  });
});

describe("a key named ahead", () => {
  test("takes the keyboard at the paint that draws it, however many paints come first", () => {
    focusNext("dot:genre");
    repaint([stage.el({ "data-focus": "dot:sorte" })]);
    expect(stage.activeElement).toBe(stage.body);
    const dot = stage.el({ "data-focus": "dot:genre" });
    repaint([dot]);
    expect(stage.activeElement).toBe(dot);
    // Given, it waits no more.
    stage.body.focus();
    repaint([stage.el({ "data-focus": "dot:genre" })]);
    expect(stage.activeElement).toBe(stage.body);
  });

  test("takes it from the element the gesture leaves", () => {
    const reverse = stage.el({ "data-focus": "reverse:T1>T2" });
    stage.draw(reverse);
    reverse.focus();
    focusNext("reverse:T2>T1");
    const turned = stage.el({ "data-focus": "reverse:T2>T1" });
    repaint([turned]);
    expect(stage.activeElement).toBe(turned);
  });

  test("is forgotten once the keyboard is taken elsewhere", () => {
    focusNext("dot:genre");
    forgetNext(stage.el({ id: "elsewhere" }));
    repaint([stage.el({ "data-focus": "dot:genre" })]);
    expect(stage.activeElement).toBe(stage.body);
  });

  test("is kept when the focus taken is its own element", () => {
    focusNext("dot:genre");
    forgetNext(stage.el({ "data-focus": "dot:genre" }));
    const dot = stage.el({ "data-focus": "dot:genre" });
    repaint([dot]);
    expect(stage.activeElement).toBe(dot);
  });
});
