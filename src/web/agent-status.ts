/**
 * What Claude is doing and when it will read the human's changes, in words: pure
 * functions of the session, so the wording is tested like any other rule.
 */

import { DEFAULT_LOCALE, type Locale } from "../domain/i18n.ts";
import type { Session } from "../domain/sessions.ts";
import { busy, type Heard, heardStatus, SILENT_MS } from "../domain/silence.ts";
import { MESSAGES, type Messages } from "./messages.ts";

export type Tone = "off" | "idle" | "busy" | "waiting" | "listening";

/** What Claude is doing, in words; the title is what the words leave out. */
export interface Status {
  tone: Tone;
  text: string;
  title?: string;
}

/** What Claude Code says when it waits: read, so the page says it in its own language. */
const NEEDS_PERMISSION = /^Claude needs your permission to use (.+)$/;
const WAITS_FOR_INPUT = "Claude is waiting for your input";

/** A reason the page knows goes in the sentence; any other stays whole in the tooltip, as Claude Code wrote it. */
function waitingStatus(why: string | undefined, m: Messages): Status {
  const tool = why?.match(NEEDS_PERMISSION)?.[1];
  const said = tool !== undefined || !why || why === WAITS_FOR_INPUT;
  return { tone: "waiting", text: m.waitingInTerminal(tool), ...(said ? {} : { title: why }) };
}

/** The minutes `SILENT_MS` stands for, as the page says them. */
const SILENT_MINUTES = SILENT_MS / 60_000;

/**
 * How many of the sessions listening hear `session` (T547): 1 or 0 for a session, all of them for none. A page
 * that counted every session said "listening" while the one it sends to had stopped.
 */
export function listensFor(session: string | undefined, listening: readonly string[]): number {
  return session ? Number(listening.includes(session)) : listening.length;
}

/** Whether the session that waits for the human listens: the one that handed over, else the one shown (T549). */
export const heardBy = (
  by: string | undefined,
  shown: string | undefined,
  listening: readonly string[],
): number => listensFor(by ?? shown, listening);

/** What Claude is doing at `now`: a busy session not heard from for long says so (T390). */
export function agentStatus(
  session: Session | undefined,
  listening: number,
  now: number,
  locale: Locale = DEFAULT_LOCALE,
): Status {
  const m = MESSAGES[locale];
  if (listening > 0) return { tone: "listening", text: m.listening };
  if (!session) return { tone: "off", text: m.noSession };
  switch (heardStatus(session, now)) {
    case "ended":
      return { tone: "off", text: m.noSession };
    case "idle":
      return { tone: "idle", text: m.idle };
    case "thinking":
      return { tone: "busy", text: m.thinking };
    case "running":
      return { tone: "busy", text: m.running(session.statusDetail) };
    case "waiting":
      return waitingStatus(session.statusDetail, m);
    case "silent":
      return { tone: "waiting", text: m.silent(SILENT_MINUTES) };
  }
}

/** The status the foot of the page shows. A save still waiting says so first: the human's words are on their way, not lost. */
export function shownStatus(
  status: Status,
  link: { connected: boolean; saving: boolean },
  locale: Locale = DEFAULT_LOCALE,
): Status {
  if (!link.connected) return { tone: "off", text: MESSAGES[locale].disconnected };
  return link.saving ? { tone: status.tone, text: MESSAGES[locale].saving } : status;
}

/** The honest answer to "when will Claude see what I just did?". */
export function handOverHint(
  status: Heard | undefined,
  listening: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const m = MESSAGES[locale];
  if (listening > 0) return m.hintListening;
  if (status === undefined || status === "ended") return m.hintNoSession;
  if (status !== undefined && busy(status)) return m.hintWorking;
  return status === "silent" ? m.hintSilent : m.hintIdle;
}
/**
 * What the page says right after a hand-over that Claude will not read at once:
 * the page cannot wake a terminal at rest, so it says what will.
 */
export function handOverNotice(
  status: Heard | undefined,
  listening: number,
  locale: Locale = DEFAULT_LOCALE,
): string | undefined {
  const m = MESSAGES[locale];
  if (listening > 0) return undefined;
  if (status === undefined || status === "ended") return m.handedOverNoSession;
  if (status !== undefined && busy(status)) return m.handedOverWorking;
  return status === "silent" ? m.handedOverSilent(SILENT_MINUTES) : m.handedOverIdle;
}
