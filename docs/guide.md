# Sideco · guide

What the [README](../README.md) leaves out. The [guide détaillé](guide.fr.md), in French, goes further: the full CLI, labels, search, the data format.

## Contents

- [Other ways to install](#other-ways-to-install)
- [How a turn travels](#how-a-turn-travels)
- [In the page](#in-the-page)
- [Workshops](#workshops)
- [The commands](#the-commands)
- [With Claude Code's sandbox](#with-claude-codes-sandbox)
- [With agy](#with-agy)
- [Known limits](#known-limits)

## Other ways to install

Without Bun yet, install it first, in the same line:

```sh
curl -fsSL https://bun.sh/install | bash && claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

To try a clone without installing it, pass the plugin for one session:

```sh
git clone https://github.com/bastien-gallay/sideco.git ~/sideco
claude --plugin-dir ~/sideco
```

To keep the board's address in sight, Claude Code's status line can show `sideco · 127.0.0.1:4747/w/<id>`, a link where the terminal supports one, and nothing outside a Sideco project. A plugin cannot set the status line; ask Claude to run `sideco statusline --install`, which writes it into `~/.claude/settings.json`. A status line of your own is left as it is: the command prints the two lines to append to your script instead.

## How a turn travels

Three parts: Claude Code in the terminal, the companion (a local server started by the plugin), and the page in your browser.

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Page as Page (browser)
    participant Companion as Companion (local server)
    participant Claude as Claude Code (terminal)

    Claude->>Companion: sideco apply (a batch of cards)
    Companion-->>Page: events, shown at once
    Claude->>Companion: sideco pass "Who reserves the stock?"
    You->>Page: rename, move, link, annotate
    You->>Page: Send to Claude
    Companion-->>Claude: your changes, summarised
    Claude->>Companion: sideco show, then the next step
```

<sub>Source: `src/server/http.ts`, `src/cli/hook.ts`. `tests/e2e/companion.test.ts` checks that a write shows in the page, and that a send wakes Claude, in under 500 ms.</sub>

What Claude receives is net of back-and-forth: a card added then renamed reads as one addition.

## In the page

| Gesture | Effect |
| --- | --- |
| Click a type in the palette | Adds a card of that type |
| Double-click a card | Renames it |
| `⋯` menu, « Title and question… », or double-click the question in the palette | Changes the board's title and the question it asks; a question emptied gives the workshop's back |
| Drag a card | Moves it to another column, or within its cell. On a `flow` or a `c4-context`, puts it where it is let go; Snap then keeps it there |
| Select a card | Opens its action bar: rename, detail, a plus when the card leads to another, note for Claude; link, add a linked card, send to top or bottom, mark done and remove are under `⋯` |
| `I` on a card | Reads its detail in the right panel, without opening it for writing |
| The name of a lane of a `story-map`, in the margin | Takes the gestures of a `kanban` column's name, its arrows turned a quarter: `Enter` renames it, `↑` `↓` go to the next lane, `→` to its stories, `Shift` + `↑` or `↓` moves it, `+` adds one under it, `Delete` removes an empty one. Under the pointer, the margin offers a « + » under each lane and a « × » on an empty one. A story dragged into another band, or moved by `Shift` + `↑` or `↓` past the end of its own, takes that lane |
| An activity of a `story-map` | Takes its steps and their stories along: `Shift` + `←` or `→` moves it past the whole activity beside it; dragged, it lands before or after the activity it is let go on, never in its middle. Its chevron `‹`, after its last column, folds it with its steps into one narrow band, its name upright; `C` then `Z` on any of its cards does too, and `C` then `A` chooses its stories, every lane; a click on the band opens it. The fold is yours: Claude, the exports and `publish` see the whole map |
| A lane of a `story-map` | Its chevron `‹`, at the edge of the margin, folds it into a narrow strip that says its name and how many stories it keeps; `H` then `Z` on one of its stories does too; a click on the strip opens it. `H` then `A` chooses the lane's stories. `H` is the lane across, as `C` is the column. The fold is yours, as an activity's |
| `E` on a card, or in its panel | Writes its detail in the right panel; typed in a field of the panel, `e` is a letter |
| A path in the detail, such as `src/web/markdown.ts:26` (in backticks, the name alone does) or `[words](docs/guide.md)` | Opens the file with its app on your machine, if git tracks it in the project; one that would run, or that git leaves out, is refused and the link says why |
| `Shift` + `Home` or `End` on a card | Sends it to the top of its cell, or to its foot |
| An image pasted (`⌘` / `Ctrl` + V) in the detail being written, a note, a reply, or the message to Claude | Kept beside the journal, in `.sideco/files/`, and cited where the caret was as `![](files/…)`, then shown where it is read, and Claude is given its path to read it; a PNG, JPEG, GIF or WebP of 5 MB at most, anything else is refused and nothing is written. Undo takes the citation back, the file stays |
| A card cited as `#T12` in a detail or a note | Leads to the card on its board; a card its board removed is a link struck through to that board, its bubble saying so; an id no board holds stays words, and a bare `T12` is never a link. A note cited as `#N253` leads to its discussion, struck through once its board is removed. Typing `#` there offers the project's cards, the board's first, then its open discussions, filtered as you type by id or title: `↑` `↓` choose, Enter or Tab writes `#ID`, Esc puts the list away |
| Reply in the Notes tab | Answers Claude in the thread of the card, in the small markdown of a detail; `⌘` / `Ctrl` + Enter sends the reply and hands the turn back. A reply being typed is kept through a reload of the tab; a thread Claude closes meanwhile keeps it, says so, and sending it opens the thread again (`sideco unresolve N1` does so from the terminal). While you write a reply, a note, a card's detail or its title, Claude is told so: it does not close a thread you are replying in |
| Undo and Redo, or `⌘Z` / `Ctrl+Z` | Takes back your last gesture, never one of Claude's: a card, a link, and a note, a reply, a thread closed or opened again (an answer that opened a closed thread, or Reply and resolve, goes in one step) |
| `X` on a card, then an arrow; or `Shift` and a click | Chooses several cards: `X` keeps the card chosen while the arrow goes to the next, chosen in its turn. On a kanban or a retro, `⌘A` or `Ctrl+A`, or `C` then `A`, chooses the whole column of a card, and `⌘A` once more every card of the board but those of a folded column or faded by the label filter. `D` and `Delete` are then for them all |
| `A` on a card | Adds a card linked from it: of the kind it leads to when it leads to one (a story to a task), else of its own, then just under it in its cell (a card of another kind goes where the board keeps that kind: the task of a story to the first lane, the action of a point of a retro to Try); on a diagram, the next card |
| `B` then `B`, `S` | Out of a text being typed, `B` then `B` gives the keyboard to the list of boards and `S` to the list of Claude's sessions, where there are several. An arrow or a letter opens the list; Escape leaves it |
| `B` then `N` | Out of a text being typed, opens the sheet of a new board, as the entry of the boards' menu does: its title, then its workshop. |
| `B` then `Z`, or `Zen` at the top right | Zen: the board alone, to think about one subject. The bars and the side panels step aside: the bars come back while the keyboard is in them (`B` then `B`, `S`, `Tab`), a side panel when asked for (`<` and `>`, `E`, `I`, a tab) until it is folded again; a card chosen keeps its links sharp and the rest fades, as always. What Claude does stays as a word in a bottom corner, and `⌘` / `Ctrl` + Enter still hands the turn over. Every gesture still works. `B` then `Z` again, or `Leave zen` in the other corner, brings the page back; this browser keeps the choice |
| `P` then `D`, `N`, `H`, `S` | A tab of the right panel, in their order: Detail, Notes, History, Session; History keeps the notifications at its head. The panel opens with it, in zen too, and the keyboard stays where it was. Detail waits for a card chosen. A gesture of the page takes two keys in a row (`B` then `Z`, `C` then `Z` folds a column, `G` then a digit goes to it); after the first, a box at the foot of the page says what can follow |
| `Tab` to an axis of a plan, then `Enter` or `F2` | Renames the axis, or the word at one of its ends, for this board |
| `?` | Lists every key and gesture of the board on screen, and what each mark on a card means |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-payment-dark.png">
  <img alt="The whole page on a flow: the palette on the left, the board, the thread of notes on the right, and at the bottom the question Claude left you with the button that hands the turn back" src="img/sideco-payment.png">
</picture>

## Workshops

The name in the first column is the one the `sideco` command takes, as in `sideco board new "Title" --format retro`.

| Workshop | The question it asks | Cards are placed by |
| --- | --- | --- |
| `event-storming` | What happens in the domain, in what order? | Step |
| `flow` | Which way do we go, and where does the path split? | Link from another card |
| `kanban` | Where is the work, and what blocks it? | Column |
| `story-map` | Which journey, and what do we ship first? | Step |
| `retro` | What do we keep, stop and try? | Column |
| `impact-effort` | What do we do first, for what it brings and what it costs? | Quadrant |
| `c4-context` | Who uses the system, and what does it depend on? | Link from another card |
| `c4-container` | What is the system made of, and who talks to what? | Link from another card |
| `class-diagram` | Which objects, with which properties, and how do they hold together? | Link from another card |

A `flow` or a `c4-context` can also go **Snap**: its cards stay where you put them. Drag a card, nudge it with `Shift` and an arrow, press the Snap button of the palette, or have Claude run `sideco place ID X Y`: the whole diagram stays where it stands. A link added then moves no card and is drawn as a curve; a card added goes under the one it comes from. Releasing Snap, or `sideco placing auto`, gives the placing back to the links, and the places come back with Snap. The [guide détaillé](guide.fr.md#les-ateliers) says more.

Event storming and flow are in the README's first picture; the others follow.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-sprint-dark.png">
  <img alt="A kanban: a sprint in three columns, with a blocker in Doing" src="img/sideco-sprint.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-journey-dark.png">
  <img alt="A story map: activities, steps and stories above the line of the first release" src="img/sideco-journey.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-retro-dark.png">
  <img alt="A retrospective: five columns, Went well, Didn't go well, Keep, Stop and Try, with an action in Try linked to the point it answers" src="img/sideco-retro.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-next-dark.png">
  <img alt="An Impact / Effort board: four quadrants, Quick wins, Big bets, Fill-ins and Avoid" src="img/sideco-next.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-shop-dark.png">
  <img alt="A C4 context diagram: a customer orders with the online shop, which charges through a bank and reserves stock in a warehouse" src="img/sideco-shop.png">
</picture>

<sub>Source: `bun scripts/screenshots.ts docs/img`, which photographs the page as it is.</sub>

## The commands

Claude runs `sideco` for you: in a session, the plugin puts it on the path of the commands Claude runs. Ask in plain words (*"export this board to Markdown"*) or name the command.

| Command | What it does |
| --- | --- |
| `sideco url` | Prints the address of the page, starting the server if it is not running; `sideco url T152`, a card's; `sideco url N253`, a note's, which opens its discussion in the Notes tab |
| `sideco status` | Lists the boards, the sessions and the server: the output to join to an issue |
| `sideco stop` | Stops the companion, whichever projects it serves, and any other left holding a project; the logs stay, and the next command starts it again |
| `sideco close` | Closes this project alone; the companion goes on serving the others, and stops with the last |
| `sideco export BOARD --format md` | Writes one board as Markdown; also `html`, `svg`, `mermaid`, `json`, `excalidraw` (to open and retouch in Excalidraw), and `-o FILE`. The images of the details go along: beside a Markdown file under `files/`, inside an HTML page |
| `sideco publish` | Writes every board as a static site under the `site/` folder of the workspace, with the images its cards cite |
| `sideco retitle "Title"`, `sideco purpose "Question?"` | Give the board another title, or its own question; the page does both from the `⋯` menu |
| `sideco move ID... --to-board B [--lane L]`, or the bar's "Move to…" menu with several cards chosen | Pass the cards to another board of the project under their ids, with their detail, labels and the links between them; done cards to an archive, say. One undo, on either board, takes it back on both |
| `sideco archive [--board B] --to ARCHIVE [--dry-run]` | Pass the board's done cards to its archive in one gesture, as `move --to-board` does. A done card a link ties to a card still open on the board stays, an open story's task as a linked card; a `#ID` cited does not count. The command names those that stay and why; one undo takes it all back. In the page, the ⤓ button of the done column's heading, Archive…, shows the same before anything moves |
| `sideco copy ID... --to-board B [--lane L]`, or the bar's "Move to…" menu under "A copy on another board, new ids" | Copy the cards to another board of the project: each copy is a new card under a new id, with the detail, labels and the links between the cards copied. The terminal pairs each card with its copy and says how many links to cards not copied were left. The cards stay, with their notes. One undo on the receiving board takes the copies back |
| `sideco renumber ID`, `sideco retype ID TYPE` | Give a card another id, or another type; Claude only, the page has no gesture for them |
| `sideco help` | Lists every command, those Claude uses to write a board included |

To type them in your own terminal, work from a clone and link its launcher: `ln -s ~/sideco/bin/sideco ~/.local/bin/sideco`. The [guide détaillé](guide.fr.md#la-ligne-de-commande), in French, describes the whole command line.

<sub>Source: `sideco help`, read on 2026-11-22 and on 2026-11-25.</sub>

## With Claude Code's sandbox

By default, the sandbox of Claude Code's Bash tool blocks local connections. The plugin's hooks are not subject to it; the `sideco` commands Claude runs are. Reading (`sideco boards`, `sideco show`) works either way; writing answers `this shell may not connect to the companion`, and Claude runs the command again outside the sandbox, which may ask for your approval.

The setting that avoids it, in Claude Code's `settings.json` (`~/.claude/settings.json` for every project):

```json
{
  "sandbox": {
    "network": { "allowLocalBinding": true }
  }
}
```

<sub>Source: trials of 2026-11-17 and 2026-11-18 in a sandboxed Claude Code 2.1.326 session, recorded in the [guide détaillé](guide.fr.md#avec-le-bac-à-sable-de-claude-code).</sub>

## With agy

agy (Antigravity) uses the same boards through Sideco's MCP tools. In the
project, run once:

```sh
sideco setup agy
```

It declares the relay `sideco mcp` in `.agents/mcp_config.json`, beside your
own servers, and links the skill as `.agents/skills/sideco`. A file it cannot
read, or a skill folder of your own, is left as it is. `sideco open` reminds
you of the command while agy is installed and the project lacks it.

agy asks before it calls a tool. With `agy -p`, which cannot ask, allow the
tools for that session: `--settings '{"permissions":{"allow":["mcp(sideco/sideco_boards)"]}}'`,
one entry per tool.

<sub>Source: trial of agy on 2026-12-03 (T349). ⚠️ Not tried: a project
without git, and a `*` in place of the tool's name.</sub>

## Known limits

- One person per workspace. Several Claude Code sessions may share it, each following the boards it writes or reads. Two people who edit `boards.jsonl` each on their side get a merge conflict: Sideco then names the line of the conflict and stops until one side is kept.
- The companion stops by itself 5 minutes after the last page and the last session left it; Claude starts it again at the next session.
- A Claude that waited more than 12 hours is no longer woken by a send: the page says so, and it reads your changes at your next message in the terminal.
- A session without an interface (`claude -p`) is never woken by a send.
