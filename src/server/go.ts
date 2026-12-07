/**
 * A link that sends the page already open to a card (T378): `/go/BOARD/ID`. A link
 * clicked in the terminal opens a tab; rather than show Sideco a second time, the
 * companion tells the open page to go to the card, and the new tab closes itself.
 *
 * The open page says it went. Out of sight for a while, behind another tab, its
 * window wholly covered or minimised, it says so instead, and stays: it would not be
 * brought forward, and the link's tab shows the card (T518). A window only partly
 * covered counts as in sight, and is not caught. Without a word, soon, the page may be asleep (Chrome's
 * Memory Saver) or its connection dead: the link's tab then shows the card itself.
 * No case leaves the human with no card on screen.
 *
 * Accepted risk: another web page can open this link and move the page shown. It is
 * a local navigation, with no write.
 */
import { LOCALES, type Locale, type Text } from "../domain/i18n.ts";
import { type Go, type Linked, linkOf, readLink } from "../domain/links.ts";
import { findBoard, findElement, type Workspace } from "../domain/workspace.ts";

/** How long a link waits for the open page to say it went. */
export const GO_WAIT_MS = 800;

/** The pages a link can send somewhere, and the links waiting for their answer. */
export class Guide {
  private readonly pages = new Set<(go: Go) => void>();
  private readonly waiting = new Map<string, (shown: boolean) => void>();

  /** A page that follows the stream; the returned function lets it go. */
  follow(page: (go: Go) => void): () => void {
    this.pages.add(page);
    return () => this.pages.delete(page);
  }

  /**
   * Tells the open pages where to go; true when one said, within `waitMs`, that it went and is in sight. A page in
   * sight wins at once; out of sight, only once every page told has said so, or the wait is over (T518).
   */
  send(target: Linked, waitMs: number): Promise<boolean> {
    if (this.pages.size === 0) return Promise.resolve(false);
    const nonce = crypto.randomUUID();
    let left = this.pages.size;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.settle(nonce, resolve, false), waitMs);
      this.waiting.set(nonce, (shown) => {
        left--;
        if (!shown && left > 0) return;
        clearTimeout(timer);
        this.settle(nonce, resolve, shown);
      });
      for (const page of this.pages) page({ ...target, nonce });
    });
  }

  /** A page answered a link: it went, in sight, or it is out of sight (T518); false for a word no link waits for. */
  answered(nonce: string, shown: boolean): boolean {
    const answer = this.waiting.get(nonce);
    answer?.(shown);
    return answer !== undefined;
  }

  /** A page's answer as `/api/go-ack` carries it; false for one malformed, or that no link waits for. */
  acknowledged(body: unknown): boolean {
    const { nonce, shown } = (body ?? {}) as { nonce?: unknown; shown?: unknown };
    if (typeof nonce !== "string" || typeof shown !== "boolean") return false;
    return this.answered(nonce, shown);
  }

  private settle(nonce: string, resolve: (went: boolean) => void, went: boolean): void {
    this.waiting.delete(nonce);
    resolve(went);
  }
}

/** The board and the card a link's path names, as the page's own link reads them, when they are there. */
export function linked(ws: Workspace, path: string): Linked | undefined {
  const link = readLink(`#/b/${path}`);
  const board = link && findBoard(ws, link.board);
  if (!link || !board) return undefined;
  return link.card === undefined || findElement(board, link.card) ? link : undefined;
}

/** Where a link leads in the page: the card, or the note, else its board. */
export const addressIn = (prefix: string, target: Linked): string =>
  `${prefix}/${linkOf("hash", target.board, target.card ?? target.note)}`;

/** What the link's tab answers: it goes to the card itself, or closes once the open page went. */
export async function going(
  guide: Guide,
  ws: Workspace,
  path: string,
  prefix: string,
  served: Locale,
  waitMs = GO_WAIT_MS,
): Promise<Response> {
  const target = linked(ws, path);
  if (!target) return redirect(`${prefix}/`);
  const address = addressIn(prefix, target);
  if (!(await guide.send(target, waitMs))) return redirect(address);
  return new Response(closing(address, served), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

const redirect = (location: string): Response =>
  new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

/** What the tab says when the browser keeps it open, before the link to the card. */
const KEPT: Text = {
  en: "Sideco shows the card in the tab already open: you may close this one.",
  fr: "Sideco montre la carte dans l'onglet déjà ouvert : tu peux fermer celui-ci.",
};
const HERE: Text = { en: "Open it here", fr: "L'ouvrir ici" };

/**
 * The tab that closes itself. A browser closes only a tab a script or a link opened:
 * one whose address was typed or pasted stays, and says it may be closed, in the
 * language the reader picked in the page (`sideco.lang`), else the page's.
 */
function closing(address: string, served: Locale): string {
  const said = LOCALES.map(
    (locale) => `<p lang="${locale}" hidden>${KEPT[locale]} <a href="${address}">${HERE[locale]}</a></p>`,
  ).join("\n");
  return `<!doctype html><html lang="${served}"><meta charset="utf-8"><title>Sideco</title>
${said}
<script>
setTimeout(() => {
  window.close();
  setTimeout(() => {
    let chosen = null;
    try { chosen = localStorage.getItem("sideco.lang"); } catch {}
    const lang = (chosen || document.documentElement.lang).slice(0, 2);
    const shown = document.querySelector(\`p[lang="\${lang}"]\`) || document.querySelector("p");
    shown.hidden = false;
  }, 300);
}, 100);
</script>
`;
}
