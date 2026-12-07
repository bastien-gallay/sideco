/**
 * The page. One screen: the board in the middle, what you can add on the left,
 * what Claude is doing on the right, time and the hand-over at the bottom.
 * Everything shown is a function of the journal; every gesture sends a command.
 */

import { findFormat } from "../domain/formats.ts";
import { formerly, WORDS } from "../domain/i18n.ts";
import { readPair } from "../domain/model.ts";
import { SVG_STYLE } from "../domain/render/svg.ts";
import { readerOf, shownSession, TURNS_SHOWN } from "../domain/sessions.ts";
import { heardStatus } from "../domain/silence.ts";
import { foldsTasks } from "../domain/viewing.ts";
import { findBoard } from "../domain/workspace.ts";
import { arrived, keepChosen, noteArrived } from "./address.ts";
import { type Status, shownStatus } from "./agent-status.ts";
import { axesNamed, ownAxes } from "./axis-words.ts";
import { boardMenu, mountBoardMenu } from "./board-menu.ts";
import { mountBoard } from "./board-view.ts";
import {
  boardPicker,
  boardTiles,
  brand,
  home,
  newBoardSheet,
  paintBoardPicker,
  paintHome,
  pathSaid,
  removeSheet,
} from "./boards.ts";
import { completeCards } from "./card-complete.ts";
import { cardFacts, kindSaid } from "./card-facts.ts";
import {
  type LabelsModel,
  labelSection,
  onLabelsLeft,
  projectLabels,
  refocusLabelField,
} from "./card-labels.ts";
import { linkSection } from "./card-links.ts";
import { mountCardSheet } from "./card-sheet.ts";
import { askDetail, cardRead, chosenBar, paintChosen } from "./chosen-more.ts";
import { cardBoard } from "./cited.ts";
import { type Discussion, discussions, resolvedDiscussions } from "./discussions.ts";
import { clock, h, region, stepShown } from "./dom.ts";
import { describeMoment, sessionName } from "./event-words.ts";
import { mountFind } from "./find-bar.ts";
import { firstSteps, showFirstSteps } from "./first-steps.ts";
import { focusBar, focusButton, focusShown, paintFocusBar, pointAtChosen } from "./focus-bar.ts";
import { handsOver } from "./hand-over-right.ts";
import { sendKeys } from "./key-notation.ts";
import { keysSheet, openKeys } from "./keys-sheet.ts";
import { filterBar, mountLabelFilter, paintLabelFilter } from "./label-filter.ts";
import { paintUnseen } from "./lane-unseen.ts";
import { mountLinkHint } from "./link-hint.ts";
import { type LinkRow, linkRows } from "./link-rows.ts";
import { languagePicker, locale, t } from "./locale.ts";
import { markdownNodes, refreshCited } from "./markdown.ts";
import { messageField } from "./message-field.ts";
import { mountNotes, type NotesHooks } from "./notes-panel.ts";
import { mountNotices, type Offer } from "./notices.ts";
import { turnFor } from "./owners-words.ts";
import { mountPageKeys } from "./page-keys.ts";
import { type PaletteModel, paletteContent } from "./palette.ts";
import { editFromPanel } from "./panel-keys.ts";
import { pasteImages } from "./paste-image.ts";
import { topButton, toTop } from "./pile-top.ts";
import { readerNow } from "./reader.ts";
import { meetUpdates } from "./reload.ts";
import { paintWidth, widthButton } from "./right-width.ts";
import { readSeen, writeSeen } from "./seen-store.ts";
import { paintSession, sessionPanel } from "./session-panel.ts";
import {
  choosable,
  onSessionChosen,
  paintSessionPicker,
  sessionChoices,
  sessionPicker,
} from "./session-picker.ts";
import { repaintAtSilence } from "./silence-watch.ts";
import {
  caughtUpYet,
  changed,
  currentBoard,
  currentSession,
  heldSince,
  isLive,
  journal,
  journalFor,
  onRenumbered,
  openBoard,
  send,
  settled,
  shown,
  start,
  state,
  travelTo,
} from "./store.ts";
import { fitTabsIn, nameTab, TABS, type Tab, tabIcon, tabKeys, tabName, titleOfTab } from "./tabs.ts";
import { letGoGone, revealThreads, shownFromNotes } from "./thread-reveal.ts";
import { askBeforeUndo, lastGesture } from "./undo-ask.ts";
import {
  agentStatus,
  claudeWaits,
  handOverHint,
  handOverNotice,
  heardBy,
  historyBoard,
  historyPlace,
  historyStep,
  historyStops,
  keptLines,
  listensFor,
  mentions,
  pendingChanges,
  recentTurns,
  redoTarget,
  sinceLastVisit,
  tabTitle,
  undoTarget,
  unreadOn,
  type Waiting,
  waitsNotice,
} from "./view.ts";
import { watchWriting } from "./writing.ts";
import { mountZen } from "./zen.ts";

const TOOLS_SHOWN = 8;

const app = document.getElementById("app");
if (!app) throw new Error("the page has no #app");
// Zen puts the side panels away: they open again by their keys, or by a tab or a detail asked for.
const zen = mountZen(app, () => {
  zenShown.left = zenShown.right = false;
  paintFolds();
});
document.head.prepend(h("style", {}, SVG_STYLE));

// ── Shell, built once ────────────────────────────────────────────────────────

const statusPill = h("div", { class: "status", role: "status", "aria-live": "polite" });
/** Claude waits for the human: said beside what Claude does, whatever board is on screen. */
const waitsPill = h("div", { class: "waits", role: "status", "aria-live": "polite" });
const claudeSays = [sessionPicker, statusPill, waitsPill];
/** Says the zoom, and fits the whole board when pressed: on a large board, the way to see all of it. */
const zoomLabel = h(
  "button",
  { type: "button", class: "zoom-label", title: t.fitHint, "aria-label": t.fitHint, onclick: () => fit() },
  "100 %",
);
const undoGroup = h("div", { class: "undo" });
/** What is done to the board as a whole: a new one, an export, its removal. Out of the way, one click off. */
const banner = h("div", { class: "banner", hidden: true });
const palette = h("section", { class: "palette", "aria-label": t.palette });
/** The discussions of the board, a tab of the right panel: open ones first, resolved ones folded under. */
const notes = h("section", {
  class: "notes",
  id: "tab-notes-panel",
  role: "tabpanel",
  "aria-labelledby": "tab-notes",
  hidden: true,
});
/** What Claude changed on the board while the reader was away: said once, over the board, until they have seen it. */
const visitBar = h("div", { class: "visit-bar", role: "status", hidden: true });
const canvas = h("div", { class: "canvas" });
/** The card chosen on the board, as it reads in full: shown while a card is chosen, folded on demand. */
const cardPanel = h("section", {
  class: "card-panel",
  id: "tab-detail-panel",
  role: "tabpanel",
  "aria-labelledby": "tab-detail",
  hidden: true,
});

// ── The right panel's tabs: what Claude's session does, and the chosen card ───

/** What the page said on its own; an error is said until resolved, or dismissed. */
const notices = mountNotices(() => {
  state.error = null;
});
const { spoken, say, speak } = notices;
/** The page opens on Notes, or on Detail for a card it was asked for, never on Session (T539). */
let tab: Tab = "notes";
/** The tab is still the page's choice: none was chosen by the reader. */
let tabByPage = true;
/**
 * The board the panel last opened on: a board switched to opens on its waiting notes. Apart from waitingSeen,
 * because the rule must run after a newly chosen card has opened Detail, so that the notes win.
 */
let openedOn: string | undefined;
/** The tab the reader was on before Detail opened for a card: given back when the card is left. */
let tabBack: Tab | undefined;
/** The card the Detail tab was last opened for: a new choice opens it again, a repaint does not. */
let detailFor: string | null = null;

/** On the Notes tab: how many discussions are open; marked when one waits for the reader's answer. */
const notesCount = h("span", { class: "tab-count", hidden: true });
const tabButtons: Record<Tab, HTMLButtonElement> = Object.fromEntries(
  TABS.map((id) => [
    id,
    h(
      "button",
      {
        type: "button",
        role: "tab",
        class: "tab",
        id: `tab-${id}`,
        // History's name stays its name, whatever its count of notifications unseen.
        "aria-label": id === "history" ? tabName(id) : undefined,
        "aria-controls": `tab-${id}-panel`,
        onclick: () => chooseTab(id),
      },
      tabIcon(id),
      h("span", { class: "tab-label" }, tabName(id)),
      id === "notes" && notesCount,
      id === "history" && notices.count,
    ),
  ]),
) as Record<Tab, HTMLButtonElement>;
const tabList = h(
  "div",
  { class: "tabs", role: "tablist", "aria-label": t.sidePanel },
  ...TABS.map((id) => tabButtons[id]),
);

/** A tab chosen opens the panel too: from the rail, it is the way back in. */
function chooseTab(id: Tab, focus = false): void {
  if (tabButtons[id].getAttribute("aria-disabled") === "true") return;
  tab = id;
  tabBack = undefined;
  tabByPage = false;
  // The reader chose a tab of their own: leaving a card later must not fold the panel under them (T294).
  unfoldedForCard = false;
  if (isFolded("right")) toggleFold("right");
  paintTabs();
  if (focus) tabButtons[id].focus();
}

/** The History tab, shown. */
function seeHistory(): void {
  chooseTab("history");
  render();
}

/** Opens the Detail tab, keeping the one it replaces to give it back. */
function openDetailTab(): void {
  if (tab !== "detail") tabBack = tab;
  tab = "detail";
}

function paintTabs(): void {
  const can: Record<Tab, boolean> = {
    session: true,
    notes: true,
    history: true,
    detail: !cardPanel.dataset.empty,
  };
  // The card left, the reader gets back the tab they were on before its detail.
  if (!can[tab]) {
    tab = tabBack ?? "notes";
    tabBack = undefined;
  }
  for (const id of TABS) {
    const button = tabButtons[id];
    const chosen = id === tab;
    button.setAttribute("aria-selected", String(chosen));
    button.tabIndex = chosen ? 0 : -1;
    if (can[id]) button.removeAttribute("aria-disabled");
    else button.setAttribute("aria-disabled", "true");
    if (id !== "notes") button.title = titleOfTab(id, can[id] ? tabName(id) : t.detailTabEmpty);
  }
  fitTabs();
  sessionPanel.hidden = tab !== "session";
  notes.hidden = tab !== "notes";
  historyPanel.hidden = tab !== "history";
  cardPanel.hidden = tab !== "detail";
  notices.paint();
}

const fitTabs = (): void => fitTabsIn(tabList, isFolded("right"));
new ResizeObserver(() => fitTabs()).observe(tabList);

tabKeys(
  tabList,
  tabButtons,
  () => tab,
  (next) => chooseTab(next, true),
);
const historyLabel = h("output", { class: "history-label" });
/** The events, newest first: a click shows the board as that event left it. Repainted on its own. */
const historyList = h("ol", { class: "history-list", "aria-label": t.history });
/** The reader asked the history for every event, not only the board's. Kept while the page is open. */
let wholeJournal = false;
const historyScope = h(
  "select",
  {
    name: "history-scope",
    "aria-label": t.historyScope,
    onchange: () => {
      wholeJournal = historyScope.value === "everything";
      changed();
    },
  },
  h("option", { value: "board" }, t.thisBoard),
  h("option", { value: "everything" }, t.everything),
);
/**
 * The History tab: what the page said lately, when it said anything (T356); then the board's history,
 * where it stands, how far it reaches, and its events.
 */
const historyPanel = h(
  "section",
  {
    class: "history-panel",
    id: "tab-history-panel",
    role: "tabpanel",
    "aria-labelledby": "tab-history",
    hidden: true,
  },
  notices.panel,
  h(
    "div",
    { class: "history" },
    h(
      "button",
      { type: "button", "aria-label": t.previousEvent, title: t.previousEvent, onclick: () => step(-1) },
      "◄",
    ),
    h(
      "button",
      { type: "button", "aria-label": t.nextEvent, title: t.nextEvent, onclick: () => step(1) },
      "►",
    ),
    historyScope,
    historyLabel,
  ),
  historyList,
);
/** How many of the latest events the list shows; "Earlier" shows more. */
const HISTORY_PAGE = 200;
let historyShown = HISTORY_PAGE;

// In the list, ↑ goes to a newer moment, ↓ to an older one, and the keyboard follows.
historyList.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  keepHistoryFocus = true;
  step(event.key === "ArrowUp" ? 1 : -1);
});
/** The list is repainted under the keyboard: it goes back to the moment shown. */
let keepHistoryFocus = false;

/** What the bar says of the turn. Repainted apart from the message beside it. */
const turnSays = h("div", { class: "turn-says" });
/** Made once: a message being typed for Claude keeps its words and the keyboard through every repaint. */
const passMessage = messageField(t.messagePlaceholder, t.messageForClaude, say);
/** With a choice of sessions, the one the turn goes to, said on the button itself (S337). */
const passName = h("span", { class: "pass-name", hidden: true });
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
// The key that sends from anywhere, drawn on the button where it is used, out of its name (T526).
const passButton = h(
  "button",
  { type: "submit", class: "primary", "data-key": sendKeys(mac) },
  t.handOver,
  passName,
);
/** The board the turn is handed over on: the one on screen. */
let passOn: string | undefined;
/** "Your turn"; to a guest, the owner's (T477). */
const theirTurn = (): string => turnFor(locale, readerNow(), t.theirTurn);
/** Through a public host, the owner alone sends the turn (T470): the companion says so once. */
let mayHandOver = true;
/** ⌘↵ in a field of the Notes tab: once its words are saved, the turn goes to Claude with them (T208); with none, at once (T407). */
function handOverAfter(sending: boolean): void {
  // With nothing to send, any count will do: the turn goes at once.
  const before = sending ? state.gestures : -1;
  void settled().then(() => state.gestures > before && passButton.form?.requestSubmit(passButton));
}
const turnBar = h(
  "div",
  { class: "turn" },
  turnSays,
  h(
    "form",
    {
      class: "pass",
      onsubmit: (event: Event) => {
        event.preventDefault();
        if (!passOn || !mayHandOver) return;
        // The turn goes to the session the page tells about: the one chosen at the foot, else the board's.
        const to = shownSession(state.live, passOn, state.sessionId ?? undefined);
        void send({
          kind: "pass",
          board: passOn,
          to: "agent",
          message: passMessage.value.trim() || undefined,
          ...(to ? { target: to.id } : {}),
        });
        passMessage.value = "";
        // The page cannot wake a terminal at rest: say what will make Claude read this.
        const notice = handOverNotice(
          to && heardStatus(to, Date.now()),
          listensFor(to?.id, state.listening),
          locale,
        );
        if (notice) say(notice);
      },
    },
    passMessage,
    passButton,
  ),
);
void handsOver().then((may) => {
  mayHandOver = may;
  render();
});
/** The first stop of the keyboard: straight to the board, past the header and the palette. */
const skip = h(
  "a",
  {
    class: "skip",
    href: "#board",
    onclick: (event: Event) => {
      event.preventDefault();
      // No card yet: to what adds one, a kind of card on a board; on the home page, the first board, else a workshop.
      const to =
        canvas.querySelector<SVGGElement>('g.card[tabindex="0"]') ??
        palette.querySelector<HTMLButtonElement>("button.type:not(:disabled)") ??
        home.querySelector<HTMLButtonElement>(".board-tile, button.format:not(:disabled)");
      to?.focus();
    },
  },
  t.skipToBoard,
);

/** The card chosen, its Detail tab opened, and the panel with it if it was folded. */
function showDetail(id: string): void {
  // Not by chooseTab: the Detail tab is quiet until the repaint learns of the card.
  state.selected = askDetail(id);
  openDetailTab();
  if (isFolded("right")) toggleFold("right");
  render();
}

const view = mountBoard(canvas, {
  removed: (said) => say(said, undoOffer()),
  announce: speak,
  notice: (text) => say(text),
  editDetail: (id) => editDetail(id, "card"),
  showNotes: (id) => showNotes(id),
  showDetail,
  editLabels: (id) => {
    showDetail(id);
    refocusLabelField();
  },
});
// Escape in the field that adds a label, empty: the keyboard goes back to the card.
onLabelsLeft((id) => id && view.focus(id));

/** The search over the cards of every board: `/` or Ctrl+K opens it. */
const find = mountFind({ view, open: openBoard });

// ── Side panels, folded into rails ───────────────────────────────────────────

type Side = "left" | "right";
const FOLDED = "sideco.folded";
/** Under this width, both panels fold of themselves: the board keeps the room. */
const NARROW = window.matchMedia("(max-width: 1100px)");

/** What the reader folded, kept by this browser. The page works the same without it. */
const chosenFolds: Record<Side, boolean> = (() => {
  try {
    const kept = JSON.parse(localStorage.getItem(FOLDED) ?? "{}") as Partial<Record<Side, boolean>>;
    return { left: kept.left === true, right: kept.right === true };
  } catch {
    return { left: false, right: false };
  }
})();
/** A narrow window folds both; what the reader then unfolds holds until the window changes again. */
let narrowFolds: Record<Side, boolean> | undefined = NARROW.matches ? { left: true, right: true } : undefined;
/** The right panel was unfolded by a card chosen in a narrow window: it folds back when the card is left. */
let unfoldedForCard = false;

const foldButton = (side: Side): HTMLButtonElement =>
  h("button", {
    type: "button",
    class: "fold quiet",
    "aria-controls": `panel-${side}`,
    onclick: () => toggleFold(side),
  }) as HTMLButtonElement;
const folds: Record<Side, HTMLButtonElement> = { left: foldButton("left"), right: foldButton("right") };

/** In zen, a panel is away until opened for a while; what the reader folded otherwise is kept for after. */
const zenShown: Record<Side, boolean> = { left: false, right: false };

function isFolded(side: Side): boolean {
  return zen.on ? !zenShown[side] : (narrowFolds ?? chosenFolds)[side];
}

function toggleFold(side: Side): void {
  if (side === "right" && !zen.on) unfoldedForCard = false;
  if (zen.on) zenShown[side] = !zenShown[side];
  else if (narrowFolds) narrowFolds[side] = !narrowFolds[side];
  else {
    chosenFolds[side] = !chosenFolds[side];
    try {
      localStorage.setItem(FOLDED, JSON.stringify(chosenFolds));
    } catch {
      // Kept for this page only.
    }
  }
  paintFolds();
}

function paintFolds(): void {
  const work = app?.querySelector(".work");
  for (const side of ["left", "right"] as const) {
    const folded = isFolded(side);
    // Folded in zen, a panel is away, not a rail.
    work?.classList.toggle(`fold-${side}`, folded && !zen.on);
    work?.classList.toggle(`away-${side}`, folded && zen.on);
    const button = folds[side];
    button.setAttribute("aria-expanded", String(!folded));
    const label = folded ? t.showPanel[side] : t.hidePanel[side];
    button.setAttribute("aria-label", label);
    button.title = `${label} (${side === "left" ? "<" : ">"})`;
    // The arrow points where the panel goes.
    button.textContent = (side === "left") === folded ? "›" : "‹";
  }
  fitTabs();
}

NARROW.addEventListener("change", () => {
  unfoldedForCard = false;
  narrowFolds = NARROW.matches ? { left: true, right: true } : undefined;
  paintFolds();
});

app.append(
  skip,
  h(
    "header",
    { class: "top" },
    // The top is the board's (S336): which one, then the view of it. What Claude does is at the foot.
    h("nav", { class: "top-board", "aria-label": pathSaid }, brand, boardPicker, boardMenu),
    h(
      "div",
      { class: "top-view" },
      undoGroup,
      h(
        "div",
        { class: "zoom" },
        h("button", { type: "button", "aria-label": t.zoomOut, onclick: () => zoom(-1) }, "−"),
        zoomLabel,
        h("button", { type: "button", "aria-label": t.zoomIn, onclick: () => zoom(1) }, "+"),
      ),
      languagePicker,
      zen.enter,
    ),
  ),
  banner,
  h(
    "main",
    { class: "work" },
    h("aside", { class: "left", id: "panel-left" }, folds.left, palette),
    h(
      "section",
      { class: "stage" },
      visitBar,
      focusBar,
      chosenBar,
      filterBar,
      find.bar,
      firstSteps,
      canvas,
      home,
    ),
    h(
      "aside",
      { class: "right", id: "panel-right" },
      folds.right,
      widthButton,
      tabList,
      sessionPanel,
      notes,
      historyPanel,
      cardPanel,
    ),
  ),
  // The foot is the agents' (S336): which session and what it does, then what is said to it.
  h("footer", { class: "bottom" }, h("div", { class: "bottom-claude" }, ...claudeSays), turnBar),
  notices.bottom,
  newBoardSheet,
  removeSheet,
  keysSheet,
  spoken,
  zen.leave,
);

paintFolds();
paintWidth();

/** The board the history follows: none when the reader asked for everything, or no board is there. */
function historyFollows(): string | undefined {
  return wholeJournal ? undefined : historyBoard(state.events, state.boardId, currentBoard()?.id);
}

function historyStopsShown(): number[] {
  return historyStops(journal(historyPanel.hidden ? state.live.seq : 0), historyFollows());
}

function step(by: -1 | 1): void {
  travelTo(historyStep(historyStopsShown(), state.cursor, by));
}

// The card chosen is let go on the stage beside the drawing and on the bare header or footer; panels and controls work on it.
const BARE = ".canvas, header.top, footer.bottom";
const KEEPS =
  ".sideco-board, .card-tools, .card-editor, button, a, input, textarea, select, summary, label, [tabindex]";
document.addEventListener("click", (event) => {
  const target = event.target as Element;
  if (target.closest(BARE) && !target.closest(KEEPS)) view.letGo();
});

function zoom(by: -1 | 1): void {
  zoomLabel.textContent = `${Math.round(view.zoomBy(by) * 100)} %`;
}

function fit(): void {
  zoomLabel.textContent = `${Math.round(view.fit() * 100)} %`;
}

// ── Regions: each repaints only when its own model changes ───────────────────

/** As the reader's keyboard writes them: ⌘ on a Mac, Ctrl elsewhere. */
const SHORTCUTS = /Mac|iPhone|iPad/.test(navigator.platform)
  ? { undo: "⌘Z", redo: "⇧⌘Z", send: "⌘↵" }
  : {
      undo: "Ctrl + Z",
      redo: locale === "fr" ? "Ctrl + Maj + Z" : "Ctrl + Shift + Z",
      send: locale === "fr" ? "Ctrl + Entrée" : "Ctrl + Enter",
    };

const paintUndo = region(undoGroup, (m: { undo: boolean; redo: boolean }) => [
  h(
    "button",
    {
      type: "button",
      title: t.undo(SHORTCUTS.undo),
      "aria-label": t.undo(SHORTCUTS.undo),
      disabled: !m.undo,
      onclick: () => void undo(),
    },
    t.undoAction,
  ),
  h(
    "button",
    {
      type: "button",
      title: t.redo(SHORTCUTS.redo),
      "aria-label": t.redo(SHORTCUTS.redo),
      disabled: !m.redo,
      onclick: () => void redo(),
    },
    t.redoAction,
  ),
]);

const paintStatus = region(statusPill, (m: Status) => [
  h("span", { class: `dot tone-${m.tone}`, "aria-hidden": "true" }),
  // What the words leave out is in the tooltip for a pointer, and said after them to who cannot rest one.
  h(
    "span",
    { class: "status-text", title: m.title ?? m.text },
    m.text,
    m.title && h("span", { class: "said-only" }, ` ${m.title}`),
  ),
]);

interface Waits {
  waiting: Waiting | undefined;
  current: string | undefined;
  listening: number;
}

const paintWaits = region(waitsPill, (m: Waits) => {
  const w = m.waiting;
  const here = w?.board === m.current;
  const notice = w && waitsNotice(w, here, m.listening, locale);
  if (!w || !notice) return [];
  return [
    h(
      "button",
      {
        type: "button",
        class: notice.blocked ? "quiet is-blocked" : "quiet",
        "data-board": w.board,
        title: w.message,
        // Pressed, it leads to the board and says why: Claude's words, wherever the reader was.
        onclick: () => {
          if (!here) openBoard(w.board);
          say(w.message ? `${theirTurn()}${t.colon} ${w.message}` : theirTurn());
        },
      },
      h("span", { class: "waits-dot", "aria-hidden": "true" }),
      notice.text,
      notice.also &&
        h(
          "span",
          { class: "waits-more", title: notice.also, "aria-label": notice.also },
          ` +${w.also.length}`,
        ),
    ),
  ];
});

const paintBoardMenu = mountBoardMenu({
  say: (text) => say(text),
  removed: (title) => say(t.boardRemoved(title), undoOffer()),
});

const paintPalette = region(palette, (m: PaletteModel) =>
  paletteContent(m, {
    add: (type) => view.beginAdd(type),
    keys: () => openKeys(currentBoard(), axesNamed(currentBoard())),
    snap: (on) => view.snap(on),
    fold: (on) => {
      const board = currentBoard();
      if (board) void send({ kind: "view", board: board.id, ...(on ? { view: "folded" as const } : {}) });
    },
  }),
);

const notesHooks: NotesHooks = {
  say: (text) => say(text),
  handOverAfter,
  selectFromNotes,
  selected: () => state.selected,
  point: () => view.point,
};
const notesPanel = mountNotes(notes, notesHooks);
const cardSheet = mountCardSheet(canvas, {
  notes: notesHooks,
  select,
  toCard: (id) => view.focus(id),
  repaint: render,
});

/** Opens the Notes tab, the panel too when folded; given a card, its first discussion is brought into view. */
function showNotes(card?: string): void {
  tab = "notes";
  tabByPage = false;
  // The card being chosen by the same click keeps the reader here, not in its detail; a link's pair is no card.
  if (card && !readPair(card)) detailFor = card;
  if (isFolded("right")) toggleFold("right");
  render();
  if (!card) return;
  const item = [...notes.querySelectorAll<HTMLElement>(".thread[data-thread]")].find(
    (thread) => thread.dataset.on === card,
  );
  item?.scrollIntoView({ block: "nearest" });
}

/**
 * The Notes tab, said: how many discussions are open, and a mark while one waits for the reader.
 * A note Claude adds, that waits for them, opens the tab on its own, unless the reader is writing
 * elsewhere. The discussions already waiting when the board is first shown are opened by render, once (T539).
 */
let waitingSeen: { board: string; notes: Set<string> } | undefined;
function paintNotesTab(board: string | undefined, threads: Discussion[], live: boolean): void {
  const yours = threads.filter((thread) => thread.waits === "you");
  notesCount.hidden = threads.length === 0;
  notesCount.textContent = String(threads.length);
  notesCount.classList.toggle("is-yours", yours.length > 0);
  nameTab(tabButtons.notes, "notes", t.notesTab(threads.length, yours.length));
  const latest = yours.map((thread) => thread.notes.at(-1)?.id ?? thread.id);
  if (!board || !live || !caughtUpYet()) return;
  if (waitingSeen?.board !== board) {
    waitingSeen = { board, notes: new Set(latest) };
    return;
  }
  const arrived = latest.filter((id) => !waitingSeen?.notes.has(id));
  for (const id of latest) waitingSeen.notes.add(id);
  if (arrived.length === 0 || tab === "notes" || writingElsewhere()) return;
  // The discussion that called the reader is the one open (T516).
  const calling = yours.find((thread) => arrived.includes(thread.notes.at(-1)?.id ?? thread.id));
  if (calling) notesPanel.open(board, calling.id);
  tab = "notes";
  tabBack = undefined;
  // Opened for a question: a card chosen next does not take it out of sight.
  tabByPage = false;
  if (isFolded("right") && !zen.on) toggleFold("right");
  // Opened without being asked (in zen, the tab only): said, so a screen reader is not left on a panel that changed.
  speak(t.notesOpened);
}

/** The reader writes outside the notes: a detail, a card's name, a message to Claude. */
function writingElsewhere(): boolean {
  const active = document.activeElement;
  const typing = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
  return (typing && !notes.contains(active)) || detailEdit !== undefined;
}

interface CardPanelModel extends LabelsModel {
  /** The ids it went by, renumbered since: "formerly T1". */
  former: string | undefined;
  label: string;
  type: string | undefined;
  /** Who added it, who changed it last and when, and whether it is done (S311). */
  facts: string;
  /** None while it is being written: the field holds the words then. */
  detail: string | undefined;
  editing: boolean;
  saving: boolean;
  /** The card's open discussions: said under its detail, a click away in the Notes tab. */
  notes: number;
  /** Pointed at, by Claude or by the reader (S334). */
  inFocus: boolean;
  /** Its links, each way, for the keyboard (S310). */
  links: LinkRow[];
  /** In a pile, not on top: it can be put there (T460). */
  toTop: boolean;
}

/** The detail being written in the panel: its card, and where the keyboard was when it was asked for. */
let detailEdit: { id: string; from: "card" | "panel" } | undefined;
// A card given a new id keeps the words being written on it, and the keyboard (T224).
onRenumbered((r) => {
  if (r.board === state.boardId && detailEdit?.id === r.id) detailEdit = { ...detailEdit, id: r.to };
  if (r.board === state.boardId) view.renamed(r.id, r.to);
});
/** Made once: the words being written keep their place and the keyboard through every repaint. */
// A # offers the cards (T344); an image pasted is kept beside the journal (T345).
const detailField = pasteImages(
  completeCards(
    h("textarea", { name: "detail", class: "card-panel-editor", rows: 3, "aria-describedby": "detail-keys" }),
  ),
  say,
);
const fitDetailField = (): void => {
  detailField.style.height = "auto";
  detailField.style.height = `${detailField.scrollHeight + 2}px`;
};
detailField.addEventListener("input", fitDetailField);
detailField.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeDetail();
  } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    void saveDetail();
  }
});
let detailSaving = false;

const paintCardPanel = region(cardPanel, (m: CardPanelModel) => [
  h("h2", {}, t.cardPanelOf(m.id)),
  m.former && h("p", { class: "hint card-panel-former" }, m.former),
  h("p", { class: "card-panel-name" }, m.label),
  m.type !== undefined && h("p", { class: "hint" }, m.type),
  m.facts && h("p", { class: "hint card-panel-facts" }, m.facts),
  m.notes > 0 &&
    h(
      "button",
      { type: "button", class: "quiet card-panel-notes", onclick: () => showNotes(m.id) },
      tabIcon("notes"),
      t.cardNotes(m.notes),
    ),
  ...(m.editing
    ? [
        detailField,
        h("p", { class: "hint card-panel-keys", id: "detail-keys" }, t.detailKeys(SHORTCUTS.send)),
        h(
          "div",
          { class: "card-panel-actions" },
          h(
            "button",
            { type: "button", class: "primary", disabled: m.saving, onclick: () => void saveDetail() },
            t.saveDetail,
          ),
          h("button", { type: "button", disabled: m.saving, onclick: () => closeDetail() }, t.cancel),
        ),
      ]
    : [
        m.detail
          ? h("div", { class: "card-panel-detail" }, ...markdownNodes(m.detail, cardBoard))
          : h("p", { class: "hint card-panel-detail" }, t.noDetail),
        m.live &&
          h(
            "button",
            { type: "button", class: "edit-detail", onclick: () => editDetail(m.id, "panel") },
            m.detail ? t.editDetail : t.addDetail,
          ),
        cardSheet.readButton(m.id),
      ]),
  // Read first: the detail, then what is said about the card (T537).
  labelSection(m, speak),
  m.live && !m.editing && focusButton(m.id, m.inFocus),
  m.live && !m.editing && m.toTop && topButton(m.id),
  linkSection(m.links, m.live, WORDS[locale].links, select),
]);

/** Opens the card's detail for writing, in the panel: the words from their first line, the keyboard in them. */
function editDetail(id: string, from: "card" | "panel"): void {
  const element = currentBoard()?.elements.find((e) => e.id === id);
  if (!element || !isLive()) return;
  if (detailEdit?.id !== id) detailField.value = element.detail ?? "";
  detailEdit = { id: askDetail(id), from };
  detailField.setAttribute("aria-label", t.detailOf(id));
  // Written in the Detail tab: it is opened, and the panel with it if it was folded.
  openDetailTab();
  if (isFolded("right")) toggleFold("right");
  render();
  fitDetailField();
  detailField.focus();
  detailField.setSelectionRange(0, 0);
  detailField.scrollTop = 0;
}

editFromPanel(cardPanel, () => state.selected && editDetail(state.selected, "panel"));

/** Leaves the detail as it was, and gives the keyboard back where it was taken from. */
function closeDetail(): void {
  const edit = detailEdit;
  detailEdit = undefined;
  render();
  if (!edit) return;
  if (edit.from === "panel") cardPanel.querySelector<HTMLButtonElement>("button.edit-detail")?.focus();
  else view.focus(edit.id);
}

/** Keeps the words written: nothing is sent when they say what the card already says. */
async function saveDetail(): Promise<void> {
  const edit = detailEdit;
  const board = currentBoard();
  const element = board?.elements.find((e) => e.id === edit?.id);
  if (!edit || !board || !element || detailSaving) return;
  const detail = keptLines(detailField.value);
  if (detail === (element.detail ?? "")) {
    closeDetail();
    return;
  }
  detailSaving = true;
  render();
  const done = await send({ kind: "annotate", board: board.id, id: edit.id, detail });
  detailSaving = false;
  if (done === undefined) {
    // Refused or not sent: the words stay, to be saved again or cancelled.
    render();
    detailField.focus();
    return;
  }
  closeDetail();
  speak(t.detailSaved(edit.id));
}

interface TurnModel {
  board: string | undefined;
  live: boolean;
  pending: number;
  hint: string;
  theirs: string | undefined;
  /** The session a hand-over would go to, by its name; none when no session runs. */
  to: string | undefined;
  /** Several sessions run: the one the turn goes to is worth saying on the button, not only in its tooltip. */
  several: boolean;
  /** The ids on the board shown, of cards and of notes: those Claude's words can lead to. */
  known: string[];
}

const paintTurnSays = region(turnSays, (m: TurnModel) => {
  const count = m.pending === 0 ? t.upToDate : t.pending(m.pending);
  return [
    m.theirs !== undefined &&
      h(
        "p",
        // Cut at two lines on the page; the pointer reads the rest.
        { class: "theirs", title: m.theirs || undefined },
        h("strong", {}, theirTurn()),
        m.theirs ? `${t.colon} ` : "",
        ...linked(m.theirs, m.known),
      ),
    // When Claude has read everything, when it will read is beside the point.
    // The count, quiet, leads to what is not read yet (T526); when Claude will read them follows, quieter.
    h(
      "p",
      { class: "pending" },
      h("button", { type: "button", class: "pending-count", onclick: seeHistory }, count),
      m.pending > 0 && mayHandOver ? ` · ${m.hint}` : "",
    ),
  ];
});

/** Claude's words, with each card or discussion they name made a link to it. */
function linked(text: string, known: string[]): (string | HTMLElement)[] {
  return mentions(text, new Set(known)).map((piece) =>
    typeof piece === "string"
      ? piece
      : h("button", { type: "button", class: "mention", onclick: () => goTo(piece.id) }, piece.id),
  );
}

/** Leads to what an id names: a card is selected on the board, a discussion opened in the notes. */
function goTo(id: string): void {
  const board = currentBoard();
  if (!board) return;
  if (board.elements.some((e) => e.id === id)) {
    select(id);
    view.focus(id);
    return;
  }
  const thread = board.notes.find((n) => n.id === id);
  const opening = thread?.thread ?? thread?.id;
  if (!opening) return;
  if (board.notes.find((n) => n.id === opening)?.resolved) notesPanel.openResolved();
  else notesPanel.open(board.id, opening);
  showNotes();
  const item = document.getElementById(`thread-${opening}`);
  item?.scrollIntoView({ block: "nearest" });
  item?.classList.add("is-called");
  setTimeout(() => item?.classList.remove("is-called"), 2400);
}

function paintTurn(m: TurnModel): void {
  paintTurnSays(m);
  passOn = m.board;
  passMessage.disabled = passButton.disabled = !m.live || !m.board || !mayHandOver;
  if (passButton.form) passButton.form.hidden = !mayHandOver;
  const to = m.to !== undefined ? ` · ${t.handOverTo} ${m.to}` : "";
  passButton.title = `${t.withKey(t.handOver, SHORTCUTS.send)}${to}`;
  passName.textContent = m.several && m.to !== undefined ? ` · ${m.to}` : "";
  passName.hidden = passName.textContent === "";
}

interface HistoryModel {
  live: boolean;
  label: string;
  /** The history follows a board; otherwise it steps through every event. */
  board: boolean;
  /** False when the reader wants a board and none is there to follow. */
  choice: boolean;
}

function paintHistory(m: HistoryModel): void {
  historyLabel.textContent = m.label;
  historyScope.value = m.board ? "board" : "everything";
  historyScope.disabled = !m.choice;
}

// ── What changed while the reader was away ───────────────────────────────────

/** The visit under way: the board, the reader's last look before it, their return, and what changed between. */
let visit: { board: string; since: number; until: number; count: number; cards: string[] } | undefined;

/** A board comes on screen: what Claude did there since it was last seen is measured once, for this visit. */
function arrive(board: string, latest: number): void {
  const since = readSeen()[board];
  const found =
    since !== undefined && since < latest ? sinceLastVisit(state.events, board, since, latest) : undefined;
  visitAt = -1;
  visit = {
    board,
    since: since ?? latest,
    until: latest,
    count: found?.count ?? 0,
    cards: found?.cards ?? [],
  };
}

function seeVisit(): void {
  if (visit) visit = { ...visit, count: 0, cards: [] };
  render();
}

/** The changed card the bar went to last: the next press goes on to the one after. */
let visitAt = -1;
function nextChanged(): void {
  const cards = visit?.cards ?? [];
  if (cards.length === 0) return;
  visitAt = (visitAt + 1) % cards.length;
  const id = cards[visitAt];
  if (id === undefined) return;
  select(id);
  view.focus(id);
}

const paintVisit = region(visitBar, (m: { count: number; cards: number }) =>
  m.count === 0
    ? []
    : [
        h("span", {}, t.sinceVisit(m.count)),
        h(
          "span",
          { class: "visit-actions" },
          m.cards > 0 &&
            h("button", { type: "button", class: "quiet", onclick: nextChanged }, t.nextChanged(m.cards)),
          h("button", { type: "button", class: "quiet", onclick: seeHistory }, t.seeInHistory),
          h("button", { type: "button", onclick: seeVisit }, t.gotIt),
        ),
      ],
);

interface HistoryListModel {
  live: boolean;
  /** The moment shown, or null when live. */
  current: number | null;
  more: number;
  moments: { seq: number; to: number | null; at: string; by: string; text: string; missed: boolean }[];
}

const paintHistoryList = region(historyList, (m: HistoryListModel) => {
  const shown = (seq: number, k: number): boolean => (m.current === null ? k === 0 : seq === m.current);
  const items = m.moments.map((moment, k) =>
    h(
      "li",
      {},
      h(
        "button",
        {
          type: "button",
          class: `moment by-${moment.by || "none"}${moment.missed ? " moment-missed" : ""}`,
          ...stepShown(shown(moment.seq, k)),
          "aria-description": moment.missed ? t.changedSinceVisit : undefined,
          onclick: () => travelTo(moment.to),
        },
        k === 0 && h("span", { class: "moment-live" }, m.live ? t.liveNow : t.backToLive),
        moment.at && h("time", {}, moment.at),
        h("span", { class: "moment-text" }, moment.text),
      ),
    ),
  );
  return [
    ...items,
    m.more > 0 &&
      h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "quiet history-more",
            onclick: () => {
              historyShown += HISTORY_PAGE;
              changed();
            },
          },
          t.earlier(m.more),
        ),
      ),
  ];
});

// ── Actions ──────────────────────────────────────────────────────────────────

function select(id: string | undefined): void {
  if (!id) return;
  state.selected = id;
  changed();
  // Once painted: a card out of the window of its column is drawn then.
  requestAnimationFrame(() => view.reveal(id));
}

/** A card chosen from its discussion: shown on the board, and the reader stays in the Notes tab. */
function selectFromNotes(on: string | undefined): void {
  // A link's discussion chooses the card it starts from (T333).
  const id = readPair(on)?.src ?? on;
  if (!id) return;
  detailFor = id;
  shownFromNotes(id);
  select(id);
}

/**
 * Takes back the human's latest gesture: on the board shown, or the removal of a
 * board if that came after; one Claude changed since, once asked (B8). Never Claude's own.
 */
async function undo(ifChanged?: "overwrite"): Promise<void> {
  const board = isLive() ? undoTarget(state.live, state.boardId ?? undefined) : undefined;
  if (!board) return;
  // Said once taken back: who does not see the board change hears what came back.
  const gesture = lastGesture(board);
  if (gesture?.blocked && !ifChanged) return askBeforeUndo(board, gesture, () => void undo("overwrite"));
  const event = gesture && state.events.find((e) => e.seq === gesture.seq);
  if (await send({ kind: "undo", board, ifChanged }))
    speak(t.undone(event ? describeMoment(state.events, event, locale) : board));
}

/** Undo, offered beside what was just done: it holds until the reader's next gesture, which Undo would take back instead. */
function undoOffer(): Offer {
  const at = state.gestures;
  return { label: t.undoAction, run: () => void undo(), holds: () => state.gestures === at };
}

async function redo(): Promise<void> {
  const board = isLive() ? redoTarget(state.live, state.boardId ?? undefined) : undefined;
  if (board && (await send({ kind: "redo", board }))) speak(t.redone);
}

// The keys of the whole page: what each one does here, which key asks for it in page-keys.ts.
mountPageKeys({
  find: () => {
    if (shown().boards.length === 0) return false;
    find.open();
    return true;
  },
  keys: () => openKeys(currentBoard(), axesNamed(currentBoard())),
  focus: pointAtChosen,
  fold: toggleFold,
  zen: zen.toggle,
  tab: chooseTab,
  undo: () => void undo(),
  redo: () => void redo(),
  send: () => {
    if (passButton.disabled) return false;
    passButton.form?.requestSubmit(passButton);
    return true;
  },
});

/** Meets each build the companion serves: a reload when no words would be lost, else an offer. */
const meet = meetUpdates(say, () => notesPanel.holdsWords());

// ── The paint ────────────────────────────────────────────────────────────────

function render(): void {
  keepChosen(currentBoard()?.id);
  const ws = shown();
  const board = currentBoard();
  const session = currentSession();
  const live = isLive();
  const now = Date.now();
  const status = agentStatus(session, live ? listensFor(session?.id, state.listening) : 0, now, locale);
  // What Claude would be told, for the session the page tells about: the one chosen, else the board's.
  const liveSession = shownSession(state.live, board?.id, state.sessionId ?? undefined);
  const pending = pendingChanges(journalFor(liveSession), liveSession);
  // The marks tell about now: a board shown as it was carries none. They are
  // measured against the session the board is for, not the last one to speak.
  const unread =
    live && board
      ? unreadOn(
          pendingChanges(journalFor(readerOf(state.live, board.id)), readerOf(state.live, board.id)),
          board.id,
        )
      : { cards: [], threads: [] };

  paintBoardPicker({
    boards: boardTiles(ws, undefined),
    current: board?.id,
    live,
  });
  paintSessionPicker(sessionChoices(ws.sessions, session));
  paintStatus(shownStatus(status, state, locale));
  repaintAtSilence([session, liveSession], now, render);
  paintBoardMenu({ board: board && { id: board.id, title: board.title }, live });
  // With no session known to have handed over, the one of the board Claude waits on, not of the board shown.
  const heardOn = (wait: { board: string; by?: string }): number =>
    heardBy(wait.by, shownSession(state.live, wait.board, state.sessionId ?? undefined)?.id, state.listening);
  // A wait a session listens for is said first: Claude does nothing until it is answered (T551).
  const waits = live ? claudeWaits(ws, (wait) => heardOn(wait) > 0) : undefined;
  const heard = waits ? heardOn(waits) : 0;
  paintWaits({ waiting: waits, current: board?.id, listening: heard });
  const mine = live ? (state.boardId ?? undefined) : undefined;
  paintUndo({
    undo: live && undoTarget(state.live, mine) !== undefined,
    redo: live && redoTarget(state.live, mine) !== undefined,
  });
  paintPalette({
    format: board?.format,
    purpose: board?.purpose,
    axes: ownAxes(board),
    live,
    from: board && findFormat(board.format)?.layout === "graph" ? state.selected : null,
    snap: board && findFormat(board.format)?.layout === "graph" ? board.byHand === true : undefined,
    folded: board && foldsTasks(findFormat(board.format)) ? board.view === "folded" : undefined,
  });
  notesPanel.paint({
    board: board?.id,
    live,
    selected: state.selected,
    threads: board ? discussions(board) : [],
    resolved: board ? resolvedDiscussions(board) : [],
    unread: unread.threads,
  });
  cardSheet.paint(board, live, unread.threads);
  revealThreads(notes, state.selected);
  letGoGone(notes, view.point);
  paintNotesTab(board?.id, board ? discussions(board) : [], live);

  paintFocusBar(board, live, speak);

  canvas.hidden = !board;
  home.hidden = Boolean(board);
  if (!board) paintHome({ boards: boardTiles(ws, waits?.board), live });
  // The board's visit: measured on arrival; the last look moves on while the board is on screen.
  const newest = state.live.seq;
  if (live && board && newest > 0 && caughtUpYet() && heldSince(readSeen()[board.id] ?? newest)) {
    if (visit?.board !== board.id) arrive(board.id, newest);
    if (document.visibilityState === "visible") writeSeen(board.id, newest);
  }
  const away = live && board && visit?.board === board.id ? visit : undefined;
  paintVisit({ count: away?.count ?? 0, cards: away?.cards.length ?? 0 });
  visitBar.hidden = !away?.count;
  showFirstSteps(Boolean(board), live);
  view.paint(focusShown(board), unread.cards, away?.cards ?? []);
  paintChosen(canvas, speak);
  paintUnseen(canvas, board);
  paintLabelFilter(board, canvas);
  const landing = arrived(board?.id);
  if (landing) requestAnimationFrame(() => view.focus(landing, true));
  const note = noteArrived(board?.id);
  // A link to a note (T406) arrives as a mention does on its discussion; one gone is said.
  if (note) requestAnimationFrame(() => (note.thread ? goTo(note.id) : say(t.noteGone(note.id))));

  // The card whose detail is being written stays in the panel until it is saved or left.
  if (detailEdit && !board?.elements.some((e) => e.id === detailEdit?.id)) {
    const words = detailField.value.trim();
    if (words) say(t.wordsOrphaned(detailEdit.id, words));
    detailEdit = undefined;
  }
  const editing = live && detailEdit !== undefined;
  const chosen = board?.elements.find((e) => e.id === (editing ? detailEdit?.id : cardRead(board)));
  // A card newly chosen shows its detail while the tab is the page's, or the reader was only watching the session;
  // reading the notes or the history by their own choice, they stay there. While it stays chosen, the tab is theirs.
  if (chosen && chosen.id !== detailFor && (tabByPage || tab === "session")) {
    openDetailTab();
    // Folded only because the window is narrow: the detail is shown, until the card is left.
    if (narrowFolds?.right) {
      narrowFolds.right = false;
      unfoldedForCard = true;
      paintFolds();
    }
  }
  if (!chosen && tab === "detail" && unfoldedForCard && narrowFolds) {
    narrowFolds.right = true;
    unfoldedForCard = false;
    paintFolds();
  }
  // A board switched to opens on what waits for the reader's answer, before a card's detail: the next card chosen
  // opens its detail, as it would from Session.
  if (board && caughtUpYet() && board.id !== openedOn) {
    openedOn = board.id;
    if (tabByPage && discussions(board).some((thread) => thread.waits === "you")) {
      tab = "notes";
      tabBack = undefined;
      unfoldedForCard = false;
    }
  }
  detailFor = chosen?.id ?? null;
  if (chosen) delete cardPanel.dataset.empty;
  else cardPanel.dataset.empty = "true";
  cardPanel.classList.toggle("is-editing", editing);
  if (board && chosen) {
    paintCardPanel({
      id: chosen.id,
      former: formerly(chosen.formerIds, locale),
      label: chosen.label,
      type: kindSaid(board, chosen.id, locale),
      facts: cardFacts(board, chosen.id, state.events, locale),
      detail: editing ? undefined : chosen.detail,
      live,
      editing,
      saving: detailSaving,
      notes: discussions(board).filter((thread) => thread.on?.id === chosen.id).length,
      labels: chosen.labels ?? [],
      known: projectLabels(),
      colours: shown().colours ?? {},
      inFocus: board.focus?.ids.includes(chosen.id) ?? false,
      links: linkRows(board, chosen.id),
      toTop: toTop(board, chosen.id),
    });
  }

  paintTabs();
  paintSession({
    status,
    todos: (session?.todos ?? []).map((t) => ({ text: t.text, status: t.status })),
    turns: recentTurns(session, TURNS_SHOWN).map((turn) => ({
      at: clock(turn.startedAt),
      prompt: turn.prompt,
      hidden: Math.max(0, turn.tools.length - TOOLS_SHOWN),
      tools: turn.tools
        .slice(-TOOLS_SHOWN)
        .map((t) => ({ tool: t.tool, summary: t.summary, status: t.status })),
    })),
  });
  sessionPanel.scrollTop = sessionPanel.scrollHeight;

  const followed = historyFollows() !== undefined;
  const stops = historyStopsShown();
  const place = historyPlace(stops, state.cursor);
  const latest = state.events.find((e) => e.seq === place.seq);
  paintHistory({
    live,
    // Cut off from the companion, the page is not live: it says so here too, where "Live" would be.
    label: !state.connected
      ? t.disconnected
      : live
        ? t.live(place.of)
        : place.at === 0
          ? t.beforeFirst
          : `${place.at} / ${place.of}${latest ? ` · ${clock(latest.ts)} · ${describeMoment(state.events, latest, locale, state.live)}` : ""}`,
    board: followed,
    choice: wholeJournal || followed,
  });

  paintHistoryList({
    live,
    current: live ? null : (place.seq ?? 0),
    more: Math.max(0, stops.length - historyShown),
    moments: stops
      .slice(-historyShown)
      .reverse()
      .map((seq, k) => {
        const e = seq > 0 ? state.events.find((ev) => ev.seq === seq) : undefined;
        return {
          seq,
          // The newest stop is the present: choosing it is going back to live.
          to: k === 0 ? null : seq,
          at: e ? clock(e.ts) : "",
          by: e?.actor ?? "",
          text: e ? describeMoment(state.events, e, locale, state.live) : t.beforeFirst,
          // Claude's, while the reader was away and not yet seen: the list marks them too.
          missed:
            visit !== undefined &&
            visit.count > 0 &&
            e?.actor === "agent" &&
            seq > visit.since &&
            seq <= visit.until,
        };
      }),
  });

  // The moment shown stays in sight in the list, and keeps the keyboard when it had it.
  const current = historyList.querySelector<HTMLButtonElement>('[aria-current="step"]');
  if (!historyPanel.hidden && !live) current?.scrollIntoView({ block: "nearest" });
  if (keepHistoryFocus) {
    keepHistoryFocus = false;
    current?.focus();
  }

  banner.hidden = live;
  if (!live && banner.childElementCount === 0) {
    banner.append(
      h("span", {}, t.past),
      h("button", { type: "button", class: "primary", onclick: () => travelTo(null) }, t.backToLive),
    );
  }

  const turn = board ? findBoard(state.live, board.id)?.turn : undefined;
  // The button names the session the turn goes to: the one the page tells about.
  const addressed = live && board ? liveSession : undefined;
  paintTurn({
    board: board?.id,
    live,
    pending: pending.count,
    hint: handOverHint(
      liveSession && heardStatus(liveSession, now),
      listensFor(liveSession?.id, state.listening),
      locale,
    ),
    theirs: turn?.to === "human" ? (turn.message ?? "") : undefined,
    to: addressed ? sessionName(addressed) : undefined,
    several: state.live.sessions.filter((s) => choosable(s, now)).length > 1,
    known: board ? [...board.elements.map((e) => e.id), ...board.notes.map((n) => n.id)] : [],
  });

  notices.showError(state.error);
  notices.paint();
  if (state.notice) {
    say(state.notice);
    state.notice = null;
  }
  meet(state.served);
  // A card cited by #ID that was removed, or came back, since its words were painted (T402).
  refreshCited(document, cardBoard);
  // The tab says that Claude waits too: the reader may be looking at another one.
  document.title = tabTitle(
    waits && waitsNotice(waits, waits.board === board?.id, heard, locale),
    board?.title,
  );
}

onSessionChosen(render);
mountLabelFilter(canvas, { changed: render, speak });
mountLinkHint(canvas, speak);
start(render);
// Where the human is writing, told to the companion (T449).
watchWriting();
render();
