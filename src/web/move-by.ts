/**
 * A move asked by a key or a list, out of the board's view: it is sent, then the card is
 * followed, and where it went is said once it got there: the eye sees the move, the ear hears it.
 */
import type { Command } from "../domain/commands.ts";
import type { Scene } from "../domain/layout/index.ts";
import { findBoard } from "../domain/workspace.ts";
import { sendMoved, whereTo } from "./card-drop.ts";
import { t } from "./locale.ts";
import { shown } from "./store.ts";

/** What a move needs of the board's view. */
export interface MoveHooks {
  /** The scene drawn now, in whose words a place is said. */
  scene(): Scene;
  /** The card got there: the view follows it and gives it the keyboard. */
  landed(id: string): void;
  announce(text: string): void;
}

/** Sends a move asked by a key or a list, then follows the card and says where it went. */
export function moveBy(hooks: MoveHooks, id: string, command: Command | undefined): void {
  if (!command || !["move", "place", "move-column"].includes(command.kind)) return;
  const place = whereTo(command, hooks.scene());
  const board = "board" in command ? findBoard(shown(), command.board) : undefined;
  void sendMoved(board, command).then((done) => {
    if (done === undefined) return;
    hooks.landed(id);
    if (place) hooks.announce(t.moved(id, place));
  });
}
