/**
 * What the page says of Claude: what it does, and when it will read the
 * human's changes. Out of messages.ts, which keeps every other word (T390).
 */
import type { Locale } from "../domain/i18n.ts";

/** The agent, in the status pill and the session panel. */
export interface AgentWords {
  noSession: string;
  idle: string;
  thinking: string;
  running: (what: string | undefined) => string;
  waitingInTerminal: (tool?: string) => string;
  /** Busy, but not heard from for that many minutes: Esc may have cut the turn (T390). */
  silent: (minutes: number) => string;
  listening: string;
  disconnected: string;
  /** A save still waiting for the companion's answer. */
  saving: string;
  /** A save the companion did not answer in time, or could not be reached for. */
  noAnswer: string;
  unreachable: string;

  // When the agent will read the human's changes.
  hintListening: string;
  hintNoSession: string;
  hintWorking: string;
  hintIdle: string;
  hintSilent: string;
  handedOverNoSession: string;
  handedOverWorking: string;
  handedOverIdle: string;
  handedOverSilent: (minutes: number) => string;
}

const en: AgentWords = {
  noSession: "No Claude Code session linked",
  idle: "Claude is idle",
  thinking: "Claude is thinking",
  running: (what) => `Claude is running ${what ?? "a tool"}`,
  waitingInTerminal: (tool) => `Claude is waiting for you in the terminal${tool ? ` to allow ${tool}` : ""}`,
  listening: "Claude is waiting for you to send",
  silent: (minutes) =>
    `No word from Claude for over ${minutes} min. If it was interrupted (Esc), write to it in the terminal.`,
  disconnected: "Companion disconnected, reconnecting…",
  saving: "Saving…",
  noAnswer: "The companion did not answer: nothing was saved.",
  unreachable: "The companion is out of reach: nothing was saved.",

  hintListening: "Claude reads them as soon as you send.",
  hintNoSession: "No Claude session here yet: they will be read when one starts.",
  hintWorking: "Claude will read them after its current action.",
  hintIdle: "Claude will read them at your next message in the terminal.",
  hintSilent:
    "Claude will read them after its current action, or at your next message in the terminal if it was interrupted.",
  handedOverNoSession: "Sent. No Claude session here yet: it will be read when one starts.",
  handedOverWorking: "Sent. Claude will read it after its current action.",
  handedOverIdle: "Sent. Claude is not listening: it will read it at your next message in the terminal.",
  handedOverSilent: (minutes) =>
    `Sent. Claude is not listening, and has said nothing for over ${minutes} min: if it was interrupted, it will read it at your next message in the terminal.`,
};

const fr: AgentWords = {
  noSession: "Aucune session Claude Code reliée",
  idle: "Claude est au repos",
  thinking: "Claude réfléchit",
  running: (what) => `Claude exécute ${what ?? "un outil"}`,
  waitingInTerminal: (tool) => `Claude t'attend dans le terminal${tool ? ` pour autoriser ${tool}` : ""}`,
  listening: "Claude attend ton envoi",
  silent: (minutes) =>
    `Aucune nouvelle de Claude depuis plus de ${minutes} min. S'il a été interrompu (Échap), écris-lui dans le terminal.`,
  disconnected: "Compagnon déconnecté, reconnexion…",
  saving: "Enregistrement…",
  noAnswer: "Le compagnon n'a pas répondu : rien n'est enregistré.",
  unreachable: "Le compagnon est injoignable : rien n'est enregistré.",

  hintListening: "Claude les lit dès que tu envoies.",
  hintNoSession: "Pas encore de session Claude ici : ils seront lus quand une session démarrera.",
  hintWorking: "Claude les lira après son action en cours.",
  hintIdle: "Claude les lira à ton prochain message dans le terminal.",
  hintSilent:
    "Claude les lira après son action en cours, ou à ton prochain message dans le terminal s'il a été interrompu.",
  handedOverNoSession: "Envoyé. Pas encore de session Claude ici : ce sera lu quand une session démarrera.",
  handedOverWorking: "Envoyé. Claude le lira après son action en cours.",
  handedOverIdle: "Envoyé. Claude n'écoute pas : il le lira à ton prochain message dans le terminal.",
  handedOverSilent: (minutes) =>
    `Envoyé. Claude n'écoute pas, et ne dit plus rien depuis plus de ${minutes} min : s'il a été interrompu, il le lira à ton prochain message dans le terminal.`,
};

export const AGENT_WORDS: Record<Locale, AgentWords> = { en, fr };
