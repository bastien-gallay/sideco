/**
 * The words of the history for what is done to a board itself, not to its cards: made, retitled, asked its
 * question, filed (out of event-words.ts, which says the rest).
 */
import type { Recorded } from "../domain/events.ts";

/** `You create`, `Claude creates`: how a line starts, said by its writer. */
type Does = (verb: string, third?: string) => string;
type Verb = (second: string, third: string) => string;
/** The events done to a board itself. */
export type OnBoard = Extract<
  Recorded,
  { event: "BoardCreated" | "BoardRetitled" | "BoardPurposed" | "BoardFoldered" | "BoardOriginSet" }
>;

/** In English, what was done to the board. */
export function boardEnglish(e: OnBoard, does: Does): string {
  switch (e.event) {
    case "BoardCreated":
      return `${does("create")} the board “${e.title}”${e.folder ? ` in “${e.folder}”` : ""}`;
    case "BoardRetitled":
      return `${does("rename")} the board to “${e.title}”`;
    case "BoardPurposed":
      return e.purpose
        ? `${does("ask")} the board “${e.purpose}”`
        : `${does("give")} the board its workshop's question back`;
    case "BoardFoldered":
      return e.folder
        ? `${does("file")} the board in “${e.folder}”`
        : `${does("take")} the board out of its folder`;
    case "BoardOriginSet":
      return e.origin
        ? `${does("make")} the board the detail of ${e.origin}`
        : `${does("let")} the board's card go`;
  }
}

/** In French, what was done to the board. */
export function boardFrench(e: OnBoard, verb: Verb): string {
  switch (e.event) {
    case "BoardCreated":
      return `${verb("crées", "crée")} le tableau « ${e.title} »${e.folder ? ` dans « ${e.folder} »` : ""}`;
    case "BoardRetitled":
      return `${verb("renommes", "renomme")} le tableau en « ${e.title} »`;
    case "BoardPurposed":
      return e.purpose
        ? `${verb("poses", "pose")} au tableau la question « ${e.purpose} »`
        : `${verb("rends", "rend")} au tableau la question de son atelier`;
    case "BoardFoldered":
      return e.folder
        ? `${verb("ranges", "range")} le tableau dans « ${e.folder} »`
        : `${verb("sors", "sort")} le tableau de son dossier`;
    case "BoardOriginSet":
      return e.origin
        ? `${verb("fais", "fait")} du tableau le détail de ${e.origin}`
        : `${verb("détaches", "détache")} le tableau de sa carte`;
  }
}
