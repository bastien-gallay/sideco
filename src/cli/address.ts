/** Where a board or a card is in the page, said by the command line (the address itself: domain/address.ts). */
import { addressIn } from "../domain/address.ts";
import type { Links } from "../domain/links.ts";
import type { Board } from "../domain/workspace.ts";
import { UsageError } from "./argv.ts";
import type { Server } from "./client.ts";

/** The board's address, or one of its cards'; a card it does not hold is refused in words. */
export function addressOf(origin: string, board: Board, card: string | undefined, links: Links): string {
  const address = addressIn(origin, board, card, links);
  if (address === undefined) throw new UsageError(`no ${card} on ${board.id}`);
  return address;
}

/** Says, apart from the address, that the companion runs code older than /go/ links, and how to renew it (T393). */
export function warnIfOld(server: Server | undefined): void {
  if (server?.links === "hash")
    console.error(
      "the companion runs older code: `sideco stop`, then `sideco url`, gives links that bring the open page",
    );
}
