/**
 * The keyboard kept through a repaint (T451): back to the element of the same key, its caret too; to the key a
 * gesture named ahead, at the paint that draws it; else to the part's fallback; never to the page.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { type Focusable, focusKey, focusNext, forgetNext, keepingFocusOn } from "../../src/web/keep-focus.ts";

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
  /** As the DOM's: the focusin the page listens to is heard while focus() runs. */
  focus(): void {
    this.page.activeElement = this;
    forgetNext(this);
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
  /** As replaceChildren: every element is taken off, the one focused losing the keyboard, put back or not. */
  draw(...children: El[]): void {
    if (this.activeElement && this.children.includes(this.activeElement)) this.activeElement = this.body;
    for (const old of this.children) old.isConnected = children.includes(old);
    this.children = children;
  }
}

let stage: Stage;
beforeEach(() => {
  stage = new Stage();
  forgetNext();
});

const repaint = (children: El[], fallback?: (lost: string | undefined) => El | undefined) =>
  keepingFocusOn(stage.host, () => stage.draw(...children), fallback ? { fallback } : {}, stage);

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

  test("leaves the keyboard alone when it was not in the part; gives it back to its element put back", () => {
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
  test("waits while the element the keyboard is on is drawn again, the rule's own focus forgetting nothing", () => {
    const removing = stage.el({ "data-focus": "remove:type:bug" });
    stage.draw(removing, stage.el({ "data-focus": "remove:@ana" }));
    removing.focus();
    focusNext("remove:@ana");
    // A paint before the label is taken off: its × is drawn again, and keeps the keyboard.
    const still = stage.el({ "data-focus": "remove:type:bug" });
    repaint([still, stage.el({ "data-focus": "remove:@ana" })]);
    expect(stage.activeElement).toBe(still);
    // Taken off: the keyboard goes to the × named ahead.
    const next = stage.el({ "data-focus": "remove:@ana" });
    repaint([next]);
    expect(stage.activeElement).toBe(next);
  });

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

describe("a field done writing, outside the part (T452)", () => {
  test("holds the keyboard for nothing: the key named ahead takes it", () => {
    const editor = stage.el({ name: "word" });
    editor.focus();
    focusNext("axis:x:low");
    const word = stage.el({ "data-focus": "axis:x:low" });
    keepingFocusOn(stage.host, () => stage.draw(word), { idle: (el) => el === editor }, stage);
    expect(stage.activeElement).toBe(word);
  });

  test("while it still writes, keeps it", () => {
    const editor = stage.el({ name: "word" });
    editor.focus();
    focusNext("axis:x:low");
    keepingFocusOn(stage.host, () => stage.draw(stage.el({ "data-focus": "axis:x:low" })), {}, stage);
    expect(stage.activeElement).toBe(editor);
  });
});

describe("the element of a key named ahead, drawn again with the keyboard on it", () => {
  test("ends the wait: a later paint gives it nothing", () => {
    const lane = stage.el({ "data-focus": "lane:a" });
    stage.draw(lane);
    lane.focus();
    focusNext("lane:a");
    repaint([stage.el({ "data-focus": "lane:a" })]);
    // Taken off the page by no focus of the reader's: no focusin forgets the key.
    stage.activeElement = stage.body;
    repaint([stage.el({ "data-focus": "lane:a" })]);
    expect(stage.activeElement).toBe(stage.body);
  });
});
