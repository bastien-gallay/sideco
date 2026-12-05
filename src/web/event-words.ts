/**
 * One line of history per event, in the reader's language: who did what, on
 * which lane, to which session a turn went. Pure, so the wording is tested like
 * any other rule.
 */

import { columnRunAt } from "../domain/column-run.ts";
import type { Recorded } from "../domain/events.ts";
import { FORMATS, findFormat, laneName, laneWord } from "../domain/formats.ts";
import { DEFAULT_LOCALE, type Locale } from "../domain/i18n.ts";
import { glyph } from "../domain/model.ts";
import { LABEL_COLOUR_NAMES, NOMS_DES_COULEURS } from "../domain/render/labels.ts";
import type { Session } from "../domain/sessions.ts";
import { laneOfSlice } from "../domain/story-lanes.ts";
import { findSession, type Workspace } from "../domain/workspace.ts";
import { type Names, nameOf } from "./person.ts";
import { type Reader, readerNow } from "./reader.ts";

const MAX_LINE = 90;

/** A label's colour as French says it. */
const couleur = (name: string): string =>
  NOMS_DES_COULEURS[(LABEL_COLOUR_NAMES as readonly string[]).indexOf(name)] ?? name;

/**
 * One line of history, in the reader's language. With the workspace, a
 * hand-over says the session it went to.
 */
/** A kind named in the reader's language, as its first format writes it: "story", "tâche". */
function kindName(type: string, locale: Locale): string {
  const kind = FORMATS.flatMap((f) => f.types).find((k) => k.id === type);
  return kind ? kind.label[locale].toLowerCase() : type;
}

/** What a note is on: its card, or its link said by its pair (T333). */
const noteOn = (e: { target?: string; link?: { src: string; dst: string } }): string | undefined =>
  e.link ? `${e.link.src} → ${e.link.dst}` : e.target;

export function describeEvent(
  e: Said,
  locale: Locale = DEFAULT_LOCALE,
  ws?: Workspace,
  reader: Reader = readerNow(),
): string {
  const session = e.event === "TurnPassed" && e.target && ws ? findSession(ws, e.target) : undefined;
  return clip(
    WORDING[locale](
      e,
      session ? ` (${sessionName(session)})` : "",
      laneCalled(e, locale, ws),
      across(e, ws),
      reader,
    ) + answered(e, locale),
  );
}

/**
 * A moment of the history in one line: an event, or the run of columns its
 * gesture moved, told once at its end (T425).
 */
export function describeMoment(
  events: readonly Recorded[],
  e: Recorded,
  locale: Locale = DEFAULT_LOCALE,
  ws?: Workspace,
): string {
  if (e.event !== "ColumnMoved") return describeEvent(e, locale, ws);
  // The rows told are near the end of the journal.
  return describeEvent({ ...e, ...columnRunAt(events, events.lastIndexOf(e)) }, locale, ws);
}

/**
 * How a line names a lane: by the name the reader sees, quoted, when the board
 * is at hand, else by its id. `workshop` asks for the name its workshop gives,
 * the one a renaming starts from.
 */
type LaneCalled = (lane: string, workshop?: boolean) => string;

function laneCalled(e: Recorded, locale: Locale, ws?: Workspace): LaneCalled {
  const board = ws && "board" in e ? ws.boards.find((b) => b.id === e.board) : undefined;
  if (!board) return (lane) => lane;
  const format = findFormat(board.format);
  const [open, close] = locale === "fr" ? ["« ", " »"] : ["“", "”"];
  return (lane, workshop = false) => {
    const name = laneName(format, workshop ? { lanes: {} } : board, lane, locale);
    return name === lane ? lane : `${open}${name}${close}`;
  };
}

/** An event as a line says it: a column moved may be the first of a run, `last` its last (T425). */
type Moved = Extract<Recorded, { event: "ColumnMoved" }>;
type Said = Exclude<Recorded, Moved> | (Moved & { last?: number });

/** Whether the event's board lays its lanes across, as a story map does: they are lanes, not columns (T363). */
function across(e: Recorded, ws?: Workspace): boolean {
  const board = ws && "board" in e ? ws.boards.find((b) => b.id === e.board) : undefined;
  return board !== undefined && laneWord(findFormat(board.format)) === "lane";
}

/** A session as the page names it: its name once given, else its folder and the start of its id. */
export function sessionName(session: Session): string {
  if (session.name) return session.name;
  const id = session.id.slice(0, 6);
  const folder = session.cwd?.split("/").filter(Boolean).at(-1);
  return folder ? `${folder} · ${id}` : id;
}

/** `to` is said after Claude in a hand-over: the session it went to, or nothing. */
/** Who does, and who changed since, as each language names them (T474). */
const EN_DOES: Names = { human: "You", agent: "Claude", system: "Sideco", owner: "The owner" };
const EN_BY: Names = { ...EN_DOES, human: "you", owner: "the owner" };
const FR_DOES: Names = { human: "Tu", agent: "Claude", system: "Sideco", owner: "Le propriétaire" };
const FR_BY: Names = { ...FR_DOES, human: "toi", owner: "le propriétaire" };

const WORDING: Record<
  Locale,
  (e: Said, to: string, lane: LaneCalled, across: boolean, reader: Reader) => string
> = {
  en: english,
  fr: french,
};

const ANSWERS: Record<Locale, { undo: string; redo: string }> = {
  en: { undo: " (undo)", redo: " (redo)" },
  fr: { undo: " (annulation)", redo: " (rétablissement)" },
};

/** Says that the line takes an earlier gesture back, or puts it back. */
function answered(e: Recorded, locale: Locale): string {
  if (!("board" in e)) return "";
  if (e.undoes !== undefined) return ANSWERS[locale].undo;
  return e.redoes !== undefined ? ANSWERS[locale].redo : "";
}

const noteId = (e: { id: string } | { note: { id: string } }): string => ("id" in e ? e.id : e.note.id);

function english(e: Said, to: string, lane: LaneCalled, across: boolean, reader: Reader): string {
  const col = across ? "lane" : "column";
  const { you, who } = nameOf(e.actor, e.author, EN_DOES, reader);
  /** `You add`, `Claude adds`. */
  const does = (verb: string, third = `${verb}s`): string => `${who} ${you ? verb : third}`;
  switch (e.event) {
    case "BoardCreated":
      return `${does("create")} the board “${e.title}”`;
    case "BoardRetitled":
      return `${does("rename")} the board to “${e.title}”`;
    case "BoardPurposed":
      return e.purpose
        ? `${does("ask")} the board “${e.purpose}”`
        : `${does("give")} the board its workshop's question back`;
    case "LaneNamed":
      return e.label
        ? `${does("name")} the ${col} ${lane(e.lane, true)} “${e.label}”`
        : `${does("give")} the ${col} ${lane(e.lane)} its workshop's name back`;
    case "LaneHinted":
      return e.hint
        ? `${does("say")} what the ${col} ${lane(e.lane)} stands for: “${e.hint}”`
        : `${does("give")} the ${col} ${lane(e.lane)} its workshop's hint back`;
    case "AxisNamed":
      return e.label
        ? `${does("name")} the axis ${e.axis} “${e.label}”${e.low || e.high ? `, from “${e.low ?? "…"}” to “${e.high ?? "…"}”` : ""}`
        : `${does("give")} the axis ${e.axis} its workshop's name back`;
    case "LaneAdded":
      return e.label
        ? `${does("add")} the ${col} “${e.label}”`
        : `${does("put")} the ${col} ${lane(e.lane)} back`;
    case "LaneRemoved":
      return `${does("remove")} the ${col} ${lane(e.lane)}`;
    case "LaneMoved":
      return `${does("move")} the ${col} ${lane(e.lane)}`;
    case "SliceAdded":
      return `${does("add")} the lane “${e.label}”`;
    case "SliceRemoved":
      return `${does("remove")} the lane ${laneOfSlice(e.slice)}`;
    case "SliceNamed":
      return e.label
        ? `${does("name")} the lane ${laneOfSlice(e.slice)} “${e.label}”`
        : `${does("give")} the lane ${laneOfSlice(e.slice)} its default name back`;
    case "BoardRemoved":
      return `${does("remove")} the board “${e.title}”`;
    case "BoardRestored":
      return `${does("restore")} the board “${e.title}”`;
    case "ElementAdded":
      return `${does("add")} ${e.id} “${e.label}”`;
    case "ElementRenamed":
      return `${does("rename")} ${e.id} to “${e.label}”`;
    case "ElementAnnotated":
      return `${does("detail")} ${e.id}`;
    case "ElementMarked":
      return `${does("mark")} ${e.id} ${e.done ? "done" : "not done"}`;
    case "ElementLabeled":
      return `${does("label")} ${e.id} “${e.label}”`;
    case "ElementUnlabeled":
      return `${does("take")} the label “${e.label}” off ${e.id}`;
    case "ElementMoved":
      return `${does("move")} ${e.id}`;
    case "ElementPlaced":
      // Kept where the links drew it as the diagram went Snap: nobody moved it.
      return e.drawn ? `${e.id} stays in place` : `${does("move")} ${e.id}`;
    case "BoardPlacing":
      return `${does("place")} the cards ${e.byHand ? "by hand" : "by their links"}`;
    case "BoardViewed":
      return `${does("show")} the tasks ${e.view ? "under their story" : "where they are"}`;
    case "ElementRemoved":
      return `${does("remove")} ${e.id}`;
    case "ElementRenumbered":
      if (e.type) return `${does("turn")} ${e.id} into ${kindName(e.type, "en")} ${e.to}`;
      return `${does("renumber")} ${e.id} as ${e.to}`;
    case "ElementRestored":
      return `${does("restore")} ${e.id} “${e.label}”`;
    case "ColumnInserted":
      return `${does("insert")} a column at ${e.at}`;
    case "ColumnRemoved":
      return `${does("remove")} column ${e.at}`;
    case "ColumnMoved":
      // A run moved in one gesture says its first and last columns (T425).
      if (e.last) return `${does("move")} columns ${e.from} to ${e.last} to ${e.to}`;
      return `${does("move")} column ${e.from} to ${e.to}`;
    case "EdgeAdded":
      return `${does("link")} ${e.src} ${glyph(e)} ${e.dst}${e.label ? ` “${e.label}”` : ""}`;
    case "EdgeRemoved":
      return `${does("remove")} the link ${e.src} → ${e.dst}`;
    case "ElementAttached":
      return `${does("attach")} ${e.id} to ${e.parent}`;
    case "ElementDetached":
      return `${does("detach")} ${e.id} from ${e.parent}`;
    case "ElementGathered":
    case "ElementScattered":
      return `${does(e.event === "ElementGathered" ? "gather" : "ungather")} ${e.id}`;
    case "FocusSet":
      return `${does("put")} the focus on ${e.ids.join(", ")}${e.reason ? `: ${e.reason}` : ""}`;
    case "FocusCleared":
      return `${does("clear")} the focus`;
    case "LinkNotesMoved":
      return `${does("move")} the notes of ${e.src} → ${e.dst} to ${e.newSrc} → ${e.newDst}`;
    case "NoteAdded": {
      const on = noteOn(e) ? ` on ${noteOn(e)}` : "";
      if (e.thread) return `${does("reply", "replies")} to ${e.thread}${on}: ${e.text}`;
      return `${does("note")}${on}: ${e.text}`;
    }
    case "NoteResolved":
      return `${does("resolve")} the note ${e.id}`;
    case "NoteReopened":
      return `${does("reopen")} the note ${e.id}`;
    case "NoteWithdrawn":
    case "NoteRestored":
      return `${does(e.event === "NoteWithdrawn" ? "withdraw" : "restore")} the note ${noteId(e)}`;
    case "TurnPassed": {
      const message = e.message ? `: ${e.message}` : "";
      if (e.to === "agent") return `${does("send")} to Claude${to}${message}`;
      return you ? `You keep the turn${message}` : `${who} passes you the turn${message}`;
    }
    case "UndoRefused": {
      const by = nameOf(e.by, e.byAuthor, EN_BY, reader).who;
      return `${you ? "Your" : `${who}'s`} ${e.way} is refused: changed since by ${by}`;
    }
    case "SessionStarted":
      return "Session started";
    case "SessionNamed":
      return `Claude names its session “${e.name}”`;
    case "BoardsFollowed":
      return `Claude follows ${e.boards.join(", ")}`;
    case "BoardsLeft":
      return `Claude no longer follows ${e.boards.join(", ")}`;
    case "PromptSubmitted":
      return `Prompt: ${e.text}`;
    case "ToolStarted":
      return `Claude runs ${e.tool} ${e.summary}`.trim();
    case "ToolFinished":
      return e.ok ? "Tool finished" : "Tool failed";
    case "TodosUpdated":
      return "Claude updates its tasks";
    case "AgentNotified":
      return `Claude is waiting for you: ${e.message}`;
    case "TurnEnded":
      return "Claude ended its turn";
    case "SessionEnded":
      return "Session ended";
    case "ChangesDelivered":
      return "Claude read your changes";
    case "JournalVersioned":
      return `Journal format ${e.version}`;
    case "LabelColoured":
      return e.colour
        ? `${does("colour")} the “${e.key}” labels ${e.colour}`
        : `${does("give")} the “${e.key}” labels their own colour back`;
  }
}

function french(e: Said, to: string, lane: LaneCalled, across: boolean, reader: Reader): string {
  const [la, àLa] = across ? ["le couloir", "au couloir"] : ["la colonne", "à la colonne"];
  const { you, who, unnamed } = nameOf(e.actor, e.author, FR_DOES, reader);
  /** `Tu ajoutes`, `Claude ajoute`. */
  const verb = (second: string, third: string): string => `${who} ${you ? second : third}`;
  switch (e.event) {
    case "BoardCreated":
      return `${verb("crées", "crée")} le tableau « ${e.title} »`;
    case "BoardRetitled":
      return `${verb("renommes", "renomme")} le tableau en « ${e.title} »`;
    case "BoardPurposed":
      return e.purpose
        ? `${verb("poses", "pose")} au tableau la question « ${e.purpose} »`
        : `${verb("rends", "rend")} au tableau la question de son atelier`;
    case "LaneNamed":
      return e.label
        ? `${verb("nommes", "nomme")} ${la} ${lane(e.lane, true)} « ${e.label} »`
        : `${verb("rends", "rend")} ${àLa} ${lane(e.lane)} le nom de son atelier`;
    case "LaneHinted":
      return e.hint
        ? `${verb("dis", "dit")} ce que ${la} ${lane(e.lane)} représente : « ${e.hint} »`
        : `${verb("rends", "rend")} ${àLa} ${lane(e.lane)} le sous-titre de son atelier`;
    case "AxisNamed":
      return e.label
        ? `${verb("nommes", "nomme")} l'axe ${e.axis} « ${e.label} »${e.low || e.high ? `, de « ${e.low ?? "…"} » à « ${e.high ?? "…"} »` : ""}`
        : `${verb("rends", "rend")} à l'axe ${e.axis} le nom de son atelier`;
    case "LaneAdded":
      return e.label
        ? `${verb("ajoutes", "ajoute")} ${la} « ${e.label} »`
        : `${verb("remets", "remet")} ${la} ${lane(e.lane)}`;
    case "LaneRemoved":
      return `${verb("supprimes", "supprime")} ${la} ${lane(e.lane)}`;
    case "LaneMoved":
      return `${verb("déplaces", "déplace")} ${la} ${lane(e.lane)}`;
    case "SliceAdded":
      return `${verb("ajoutes", "ajoute")} le couloir « ${e.label} »`;
    case "SliceRemoved":
      return `${verb("supprimes", "supprime")} le couloir ${laneOfSlice(e.slice)}`;
    case "SliceNamed":
      return e.label
        ? `${verb("nommes", "nomme")} le couloir ${laneOfSlice(e.slice)} « ${e.label} »`
        : `${verb("rends", "rend")} au couloir ${laneOfSlice(e.slice)} son nom par défaut`;
    case "BoardRemoved":
      return `${verb("supprimes", "supprime")} le tableau « ${e.title} »`;
    case "BoardRestored":
      return `${verb("restaures", "restaure")} le tableau « ${e.title} »`;
    case "ElementAdded":
      return `${verb("ajoutes", "ajoute")} ${e.id} « ${e.label} »`;
    case "ElementRenamed":
      return `${verb("renommes", "renomme")} ${e.id} en « ${e.label} »`;
    case "ElementAnnotated":
      return `${verb("détailles", "détaille")} ${e.id}`;
    case "ElementMarked":
      return `${verb("marques", "marque")} ${e.id} comme ${e.done ? "fait" : "non fait"}`;
    case "ElementLabeled":
      return `${verb("étiquettes", "étiquette")} ${e.id} « ${e.label} »`;
    case "ElementUnlabeled":
      return `${verb("retires", "retire")} à ${e.id} l'étiquette « ${e.label} »`;
    case "ElementMoved":
      return `${verb("déplaces", "déplace")} ${e.id}`;
    case "ElementPlaced":
      return e.drawn ? `${e.id} reste en place` : `${verb("déplaces", "déplace")} ${e.id}`;
    case "BoardPlacing":
      return `${verb("places", "place")} les cartes ${e.byHand ? "à la main" : "par leurs liens"}`;
    case "BoardViewed":
      return `${verb("montres", "montre")} les tâches ${e.view ? "sous leur story" : "à leur place"}`;
    case "ElementRemoved":
      return `${verb("supprimes", "supprime")} ${e.id}`;
    case "ElementRenumbered":
      if (e.type) return `${verb("changes", "change")} ${e.id} en ${kindName(e.type, "fr")} ${e.to}`;
      return `${verb("renumérotes", "renumérote")} ${e.id} en ${e.to}`;
    case "ElementRestored":
      return `${verb("restaures", "restaure")} ${e.id} « ${e.label} »`;
    case "ColumnInserted":
      return `${verb("insères", "insère")} une colonne en ${e.at}`;
    case "ColumnRemoved":
      return `${verb("supprimes", "supprime")} la colonne ${e.at}`;
    case "ColumnMoved":
      if (e.last) return `${verb("déplaces", "déplace")} les colonnes ${e.from} à ${e.last} en ${e.to}`;
      return `${verb("déplaces", "déplace")} la colonne ${e.from} en ${e.to}`;
    case "EdgeAdded":
      return `${verb("relies", "relie")} ${e.src} ${glyph(e)} ${e.dst}${e.label ? ` « ${e.label} »` : ""}`;
    case "EdgeRemoved":
      return `${verb("retires", "retire")} le lien ${e.src} → ${e.dst}`;
    case "ElementAttached":
      return `${verb("rattaches", "rattache")} ${e.id} à ${e.parent}`;
    case "ElementDetached":
      return `${verb("détaches", "détache")} ${e.id} de ${e.parent}`;
    case "ElementGathered":
    case "ElementScattered":
      return e.event === "ElementGathered"
        ? `${verb("regroupes", "regroupe")} ${e.id}`
        : `${verb("sors", "sort")} ${e.id} de son groupe`;
    case "FocusSet":
      return `${verb("mets", "met")} le focus sur ${e.ids.join(", ")}${e.reason ? ` : ${e.reason}` : ""}`;
    case "FocusCleared":
      return `${verb("retires", "retire")} le focus`;
    case "LinkNotesMoved":
      return `${verb("déplaces", "déplace")} les notes de ${e.src} → ${e.dst} vers ${e.newSrc} → ${e.newDst}`;
    case "NoteAdded": {
      const on = noteOn(e) ? ` sur ${noteOn(e)}` : "";
      if (e.thread) return `${verb("réponds", "répond")} à ${e.thread}${on} : ${e.text}`;
      return `${verb("notes", "note")}${on} : ${e.text}`;
    }
    case "NoteResolved":
      return `${verb("résous", "résout")} la note ${e.id}`;
    case "NoteReopened":
      return `${verb("rouvres", "rouvre")} la note ${e.id}`;
    case "NoteWithdrawn":
    case "NoteRestored":
      return `${e.event === "NoteWithdrawn" ? verb("retires", "retire") : verb("remets", "remet")} la note ${noteId(e)}`;
    case "TurnPassed": {
      const message = e.message ? ` : ${e.message}` : "";
      if (e.to === "agent") return `${verb("envoies", "envoie")} à Claude${to}${message}`;
      return you ? `Tu gardes la main${message}` : `${who} te rend la main${message}`;
    }
    case "UndoRefused": {
      const by = nameOf(e.by, e.byAuthor, FR_BY, reader).who;
      const what =
        e.way === "undo"
          ? ["Ton annulation", "L'annulation", "refusée"]
          : ["Ton rétablissement", "Le rétablissement", "refusé"];
      return `${you ? what[0] : `${what[1]} ${unnamed ? "du propriétaire" : `de ${who}`}`} est ${what[2]} : changé depuis par ${by}`;
    }
    case "SessionStarted":
      return "Session démarrée";
    case "SessionNamed":
      return `Claude nomme sa session « ${e.name} »`;
    case "BoardsFollowed":
      return `Claude suit ${e.boards.join(", ")}`;
    case "BoardsLeft":
      return `Claude ne suit plus ${e.boards.join(", ")}`;
    case "PromptSubmitted":
      return `Prompt : ${e.text}`;
    case "ToolStarted":
      return `Claude lance ${e.tool} ${e.summary}`.trim();
    case "ToolFinished":
      return e.ok ? "Outil terminé" : "Outil en échec";
    case "TodosUpdated":
      return "Claude met à jour ses tâches";
    case "AgentNotified":
      return `Claude t'attend : ${e.message}`;
    case "TurnEnded":
      return "Claude a fini son tour";
    case "SessionEnded":
      return "Session terminée";
    case "ChangesDelivered":
      return "Claude a lu tes changements";
    case "JournalVersioned":
      return `Journal au format ${e.version}`;
    case "LabelColoured":
      return e.colour
        ? `${verb("colores", "colore")} les étiquettes « ${e.key} » en ${couleur(e.colour)}`
        : `${verb("rends", "rend")} leur couleur aux étiquettes « ${e.key} »`;
  }
}

/** A text on one line, cut with an ellipsis past `max` characters. */
export function clip(text: string, max = MAX_LINE): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
