/**
 * The commands a session sends about itself, from its hooks or its CLI: it
 * starts, is named, follows boards, prompts, runs tools, keeps its todos,
 * notifies, ends its turn, and says what it was told. None edits a board.
 */
import { boardId, type Fields, flag, LIMITS, list, optional, text, todo, whole } from "./command-fields.ts";
import type { Todo } from "./events.ts";

export type SessionCommand =
  | { kind: "session-start"; cwd?: string }
  | { kind: "name-session"; name: string }
  /** The session takes these boards, or lets go of them: it is told what the human changes on the boards it follows. */
  | { kind: "follow"; boards: string[] }
  | { kind: "unfollow"; boards: string[] }
  | { kind: "prompt"; text: string }
  | { kind: "tool-start"; call: string; tool: string; summary: string }
  | { kind: "tool-finish"; call: string; ok: boolean }
  | { kind: "todos"; todos: Todo[] }
  | { kind: "task-created"; id: string; text: string }
  | { kind: "task-completed"; id: string }
  | { kind: "notify"; message: string }
  /** `reply`: what Claude said last in the turn, when it said anything (T377). */
  | { kind: "turn-end"; reply?: string }
  | { kind: "session-end" }
  | { kind: "delivered"; upTo: number };

/** The session command these fields ask for, or undefined when their kind is not one. */
export function parseSessionCommand(f: Fields): SessionCommand | undefined {
  const kind = f.kind;
  switch (kind) {
    case "name-session":
      return { kind, name: text(f, "name", LIMITS.sessionName) };
    case "session-start":
      return { kind, cwd: optional(f, "cwd", (x, k) => text(x, k, 1000)) };
    case "follow":
    case "unfollow":
      return { kind, boards: list(f, "boards").map((board) => boardId({ board })) };
    case "prompt":
      return { kind, text: text(f, "text", LIMITS.prompt, true) };
    case "tool-start":
      return {
        kind,
        call: text(f, "call", 200),
        tool: text(f, "tool", 100),
        summary: text(f, "summary", LIMITS.summary, true),
      };
    case "tool-finish":
      return { kind, call: text(f, "call", 200), ok: flag(f, "ok") };
    case "todos":
      return { kind, todos: list(f, "todos").map(todo) };
    case "task-created":
      return { kind, id: text(f, "id", 200), text: text(f, "text", LIMITS.label) };
    case "task-completed":
      return { kind, id: text(f, "id", 200) };
    case "notify":
      return { kind, message: text(f, "message", LIMITS.note) };
    case "turn-end": {
      const reply = optional(f, "reply", (x, k) => text(x, k, LIMITS.prompt, true));
      return reply ? { kind, reply } : { kind };
    }
    case "session-end":
      return { kind };
    case "delivered":
      return { kind, upTo: whole(f, "upTo", 0, Number.MAX_SAFE_INTEGER) };
    default:
      return undefined;
  }
}
