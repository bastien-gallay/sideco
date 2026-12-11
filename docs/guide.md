# Sideco · guide

What the [README](../README.md) leaves out. The [guide détaillé](guide.fr.md), in French, goes further: the full CLI, search, the data format.

## Contents

- [Other ways to install](#other-ways-to-install)
- [How a turn travels](#how-a-turn-travels)
- [In the page](#in-the-page)
- [Workshops](#workshops)
- [Tasks, frames and piles](#tasks-frames-and-piles)
- [Labels](#labels)
- [The commands](#the-commands)
- [With Claude Code's sandbox](#with-claude-codes-sandbox)
- [With agy](#with-agy)
- [Share a board](#share-a-board)
- [A public demo](#a-public-demo)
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

To give Claude a card along with your message, type `@` and its id or a word of its title in Claude Code's prompt: the open cards of every board are offered, and the one chosen goes with the message as `sideco show ID` prints it, with no command run. A card made since shows at once; a done card is not offered. This is Claude Code's alone: other agents read a card through the `sideco_boards` tool, the way all of them share (T563).

## In the page

| Gesture | Effect |
| --- | --- |
| Click a type in the palette | Adds a card of that type |
| Double-click a card | Renames it |
| `⋯` menu, « Title, question and folder… », or double-click the question in the palette | Changes the board's title, the question it asks and its folder; a question emptied gives the workshop's back, a folder emptied takes the board out of it |
| « How it works », under the question in the palette | Unfolds the workshop's guide: what it is for, how a session runs, what to ask Claude. Marked **New** until this browser first opens it |
| Drag a card | Moves it to another column, or within its cell. On a `flow`, a C4 or a `class-diagram`, puts it where it is let go; Snap then keeps it there |
| Select a card | Opens its action bar: rename, detail, a plus when the card leads to another, note for Claude; link, add a linked card, send to top or bottom, mark done and remove are under `⋯` |
| `I` on a card | Reads its detail in the right panel, without opening it for writing |
| `V` on a card, or `Read in a sheet` in its panel | Reads the card in a sheet anchored right over the board, the card still in sight beside it: its detail at a reading width, then its discussions, one open at a time, and a field for a new note on it. The sheet follows the card chosen; `V` again, `Escape` or its `×` closes it and gives the card the keyboard back; from a field of the sheet, `Escape` first gives the card the keyboard, the sheet still open. `E`, or `Edit the detail` under it, writes the detail in the sheet, as in the panel; the sheet closed meanwhile, the words go on in the panel. Its labels and links stay in the right panel |
| The name of a lane of a `story-map`, in the margin | Takes the gestures of a `kanban` column's name, its arrows turned a quarter: `Enter` renames it, `↑` `↓` go to the next lane, `→` to its stories, `Shift` + `↑` or `↓` moves it, `+` adds one under it, `Delete` removes an empty one. Under the pointer, the margin offers a « + » under each lane and a « × » on an empty one. A story dragged into another band, or moved by `Shift` + `↑` or `↓` past the end of its own, takes that lane |
| An activity of a `story-map` | Takes its steps and their stories along: `Shift` + `←` or `→` moves it past the whole activity beside it; dragged, it lands before or after the activity it is let go on, never in its middle. Its chevron `‹`, after its last column, folds it with its steps into one narrow band, its name upright; `C` then `Z` on any of its cards does too, and `C` then `A` chooses its stories, every lane; a click on the band opens it. The fold is yours: Claude, the exports and `publish` see the whole map |
| A lane of a `story-map` | Its chevron `‹`, at the edge of the margin, folds it into a narrow strip that says its name and how many stories it keeps; `H` then `Z` on one of its stories does too; a click on the strip opens it. `H` then `A` chooses the lane's stories. `H` is the lane across, as `C` is the column. The fold is yours, as an activity's |
| `E` on a card, or in its panel or its sheet | Writes its detail in the right panel, or in the sheet while the sheet reads the card; typed in a field, `e` is a letter |
| A path in the detail, such as `src/web/markdown.ts:26` (in backticks, the name alone does) or `[words](docs/guide.md)` | Opens the file with its app on your machine, if git tracks it in the project; one that would run, or that git leaves out, is refused and the link says why |
| `Shift` + `Home` or `End` on a card | Sends it to the top of its cell, or to its foot |
| Click a link | Opens its bar: Name, Reverse, No direction, Note, Remove. **No direction** makes it a plain relation, drawn without a head, on every workshop; pressed again, it gives the arrow back. **Note** writes a note on the link; **Notes · n** opens its threads. A link's notes follow it when it is reversed; removed, they stay in the Notes tab, marked « (removed) » |
| An image pasted (`⌘` / `Ctrl` + V) in the detail being written, a note, a reply, or the message to Claude | Kept beside the journal, in `.sideco/files/`, and cited where the caret was as `![](files/…)`, then shown where it is read, and Claude is given its path to read it; a PNG, JPEG, GIF or WebP of 5 MB at most, anything else is refused and nothing is written. Undo takes the citation back, the file stays |
| A card cited as `#T12` in a detail or a note | Leads to the card on its board; a card its board removed is a link struck through to that board, its bubble saying so; an id no board holds stays words, and a bare `T12` is never a link. A note cited as `#N253` leads to its discussion, struck through once its board is removed. Typing `#` there offers the project's cards, the board's first, then its open discussions, filtered as you type by id or title: `↑` `↓` choose, Enter or Tab writes `#ID`, Esc puts the list away |
| Reply in the Notes tab | Answers Claude in the thread of the card, in the small markdown of a detail; `⌘` / `Ctrl` + Enter sends the reply and hands the turn back. A reply being typed is kept through a reload of the tab; a thread Claude closes meanwhile keeps it, says so, and sending it opens the thread again (`sideco unresolve N1` does so from the terminal). While you write a reply, a note, a card's detail or its title, Claude is told so: it does not close a thread you are replying in. With two open threads or more, `Resolve all` closes them at once, as on an archive, and says how many; one Undo opens them again (`sideco resolve --all` from the terminal). From a thread's line or any of its buttons, its card's title, Reply or Resolve: `↓` `↑` go from thread to thread, `R` replies, `Shift` + `R` resolves, Esc gives its card; in a reply, `⌥↵` / `Alt` + Enter replies and resolves, as Resolve's name and the field say. The tab's foot says these keys |
| Undo and Redo, or `⌘Z` / `Ctrl+Z` | Takes back your last gesture, never one of Claude's: a card, a link, and a note, a reply, a thread closed or opened again (an answer that opened a closed thread, or Reply and resolve, goes in one step). When someone else has replied in that thread or closed it since, the page asks first, and offers to undo anyway |
| `X` on a card, then an arrow; or `Shift` and a click | Chooses several cards: `X` keeps the card chosen while the arrow goes to the next, chosen in its turn. On a kanban or a retro, `⌘A` or `Ctrl+A`, or `C` then `A`, chooses the whole column of a card, and `⌘A` once more every card of the board but those of a folded column or faded by the label filter. `D` and `Delete` are then for them all |
| `U` on a task, or a click on its `↳` | Chooses its story, the first of several, and brings it in sight, opening the folded column or pile that hides it |
| `A` on a card | Adds a card linked from it: of the kind it leads to when it leads to one (a story to a task), else of its own, then just under it in its cell (a card of another kind goes where the board keeps that kind: the task of a story to the first lane, the action of a point of a retro to Try); on a diagram, the next card |
| `B` then `B`, `S` | Out of a text being typed, `B` then `B` opens the boards' palette on a computer: type to keep the boards whose title or workshop match, the arrows choose, Enter goes, Escape closes; the other projects follow, one line each. Clicking the board's title opens it too. On a narrow screen or by touch, `B` then `B` gives the keyboard to the list of boards instead. `S` gives it to the list of Claude's sessions, where there are several. An arrow or a letter opens the list; Escape leaves it |
| `B` then `N` | Out of a text being typed, opens the sheet of a new board, as the entry of the boards' menu does: its title, its folder (one of the project's, offered, or a new one; left empty, none), then its workshop. |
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
| `impact-effort` | What do we do first, for what it brings and what it costs? | Quadrant; `export --format mermaid` writes a `quadrantChart`, each card in its cell |
| `c4-context` | Who uses the system, and what does it depend on? | Link from another card |
| `c4-container` | What is the system made of, and who talks to what? | Link from another card |
| `class-diagram` | Which objects, with which properties, and how do they hold together? | Link from another card |
| `sequence` | Who calls whom, and in what order? | Order added, `move M2 --before M1` or a drag to reorder; `link A B "name"` between two participants adds the message; `export --format mermaid` writes a `sequenceDiagram` |

A card's letters stand for one concept in the whole project: `P` is a person or an actor wherever it is, `S` a story. A card goes to another workshop by its letter, and takes there the kind of that letter: an event storming's external system `X` becomes a C4's external system, its actor `P` a person. Moved, it keeps its id; copied, it takes a new one under the same letter. A letter the other workshop has not is refused, and the refusal names the kinds it takes.

On any of these diagrams, `sideco add TYPE "Title" --between A B` puts a card on the link A → B: the link is cut, the card linked on both sides, the link's name kept from A, `--edge` naming the half to B; one Undo takes it all back. Snap puts it halfway along the link, beside the middle when a card stands there.

A `flow`, a `c4-context`, a `c4-container` or a `class-diagram` can also go **Snap**: its cards stay where you put them. Drag a card, nudge it with `Shift` and an arrow, press the Snap button of the palette, or have Claude run `sideco place ID X Y`: the whole diagram stays where it stands. A link added then moves no card and is drawn as a curve; a card added goes under the one it comes from. Releasing Snap, or `sideco placing auto`, gives the placing back to the links, and the places come back with Snap. The [guide détaillé](guide.fr.md#les-ateliers) says more.

An `event-storming` reads left to right: a column is a moment, and `--col N` puts a card in it. Between two column numbers the page offers a « + » that inserts a column, the next ones moving one place right (`sideco insert-col N`); an empty column before the last one in use goes by the « × » at its top, or `sideco rm-col N`; a column's header, dragged, moves it with its cards (`sideco move-col FROM TO`, or `FIRST-LAST TO` for a run of them). Undo takes each back.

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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-parts-dark.png">
  <img alt="A C4 container diagram: the online shop drawn as a frame round its web app, its order API and its orders database; the customer orders in the web app, and the API charges through a bank outside" src="img/sideco-parts.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/sideco-model-dark.png">
  <img alt="A class diagram: an order holds one or more order lines and at most one payment, each line one product, each class its properties under its name" src="img/sideco-model.png">
</picture>

<sub>Source: `bun scripts/screenshots.ts docs/img`, which photographs the page as it is.</sub>

## Tasks, frames and piles

Three ways a card belongs to another, none of them a link.

**A task and its story**, on a `kanban`. `sideco add task "…" --from S1` makes a task of S1; `sideco attach T2 S1` attaches one already there, `sideco detach T2` takes it out. In the page, choose the story and its tasks (`Shift` and a click, or `X`), then **Attach to S1** in the bar; the **Detach** button is on the « part of S1 » row of the Detail tab. The story counts its tasks done (`1/2`), the task names its story (`↳ S1`), and `sideco show`, the exports and Claude say it. Undo takes each back. `sideco move --to-board` keeps the story when it goes along or is there already, and says when it falls.

A kanban also shows **folded**: each story with its tasks right under it. The **Folded** switch of the palette, or `sideco view folded` and `sideco view plain`, changes the view, which undo takes back. Folded, a card dropped in a story's block becomes its task, a free card dropped right under a story with none becomes its first, and a task dragged out of its block leaves its story. Several cards chosen and carried into a block of another column all become its tasks.

**A container and its system**, on a `c4-container`. The system is drawn as a frame round its containers and databases: `sideco attach CT1 Y1`, or drop the card with its centre on the system, even an empty one; drag it out, or `sideco detach CT1`, to take it out. Dragging the frame, or `Shift` and an arrow, carries its cards, and the diagram goes Snap. A frame holds one level: a frame in a frame is not one. A link that crosses it goes on to the card inside. Mermaid writes it as a `System_Boundary`. A `c4-context` has no frames.

**A pile of points**, in a `retro`. Points that say the same form a group: `sideco gather Q1 Q2 Q3`, or choose them and press **Gather on Q1**. The group is drawn as one pile, the oldest on top until `sideco top Q2`, or **Put on top of its pile** in the Detail tab, puts another there; the top counts the others (`+2`), with a sheet behind it for each other point of its column, three at most. From five cards, the shut pile is drawn short, a token `×5` at its foot. It opens while one of its cards is chosen and shuts when another is; that is yours alone, Claude and the journal know nothing of it. `sideco ungather Q2`, or **Take out of its pile** in the Detail tab, takes a point out; of two, both leave, and Undo gathers them again.

## Labels

A label is a free word on a card. It belongs to no board: `type:bug` on the backlog and on a flow is the same label. Labels serve where a plain board is not enough: whose card it is, what kind of work, which version, which environment.

```bash
sideco label T3 type:bug @bastien release:0.4   # @bastien stands for assignee:bastien
sideco unlabel T3 release:0.4
sideco labels                                    # each label and its cards, across every board
sideco labels type                               # every type:…
sideco relabel type:bug type:issue               # the label renamed on every card, every board
```

Case does not count (`Type:Bug` is `type:bug`). `sideco show` puts a card's labels at the end of its line. Labels are undone, come back with a card restored and are kept in the model export.

In the page, a card wears its labels as chips at its foot, as many as fit, then "+N"; every label of one key has the same colour, and the chip says only its value (`bug` for `type:bug`, `@bastien` for `assignee:bastien`). The tooltip, the name read aloud and the `Detail` tab say them in full. The `Detail` tab of the card chosen shows them all: × takes one off, the "Add a label" field adds some (several at once, separated by commas; Enter) and offers those the project already uses. From a card, `T` goes straight there: the card chosen, its `Detail` tab open, the keyboard in the field. Escape empties the field; empty, it gives the card the keyboard back.

A label's colour comes from its key, what comes before `:` (`type`, `epic`, `assignee` for `@name`), or from its words when it has no key. Unchosen, chance gives it, and two unrelated keys can land on the same. To choose it: in the `Detail` tab, the dot at the start of a chip opens the eight colours of its key (`blue`, `green`, `purple`, `orange`, `teal`, `pink`, `olive`, `grey`) and `Auto`, which gives it back to chance; Escape puts them away. The choice holds for every label of the key, on every board of the project, in the page as in the exports. It is kept in `boards.jsonl` with the boards' history, and `sideco labels` recalls it on its last line. ⚠️ Undo does not take it back: choose again. It is not told to Claude among your changes, and the history shows it when it is about the whole project, not one board. The past is seen in the colours it had.

A label is renamed everywhere at once: `sideco relabel type:bug type:issue` in the terminal, or, in the page, the dot at the start of its chip (`Detail` tab), then the field under the colours and `Rename everywhere`. Every card that wears it, on every board, takes the new name. Renaming to a name already worn joins the two labels. Undo takes it back board by board: one undo for all the cards of a board. The label renamed goes last on the card, and Undo does not give it its place back.

A chip pressed, on a card or in the `Detail` tab, filters the board on its label: the cards that do not wear it fade where they are, the links to them too, and a bar on the corner of the board says the filter's labels and how many cards it keeps ("2 of 3 cards"). `@bastien` gives "my cards" that way. Another chip pressed joins the filter: among labels of one key, either will do (`type:bug` or `type:feature`); across keys, one of each is needed (`type:bug` and `@bastien`). The bar shows each label of the filter: pressed, it leaves, the others stay. The same chip pressed again takes it off too; "Show all" takes them all off at once and brings every card back. The filter follows from board to board, and lasts only while the page is open.

<sub>Source: `src/domain/workspace.ts` (`normalLabel`), `src/domain/digest.ts` (`describeLabels`), `src/domain/labels.ts` (`keptBy`), `src/web/label-filter.ts`, `src/web/label-colour.ts`; `tests/unit/labels.test.ts`, `tests/unit/label-filter.test.ts`.</sub>

## The commands

Claude runs `sideco` for you: in a session, the plugin puts it on the path of the commands Claude runs. Ask in plain words (*"export this board to Markdown"*) or name the command.

| Command | What it does |
| --- | --- |
| `sideco url` | Prints the address of the page, starting the server if it is not running; `sideco url T152`, a card's; `sideco url N253`, a note's, which opens its discussion in the Notes tab. Its `/go/` link is the one to share: clicked, it brings the page already open to the board, the card or the note; a page out of sight for a while, behind another tab, its window wholly covered or minimised, stays as it is and the link's own tab shows the card. A new board prints it too |
| `sideco status`, `sideco --version` | List the boards, the sessions and the server, and say the version: the output to join to an issue |
| `sideco stop` | Stops the companion, whichever projects it serves, and any other left holding a project; the logs stay, and the next command starts it again. One companion runs per home (`~/.sideco`): a second start meets the one running |
| `sideco close` | Closes this project alone; the companion goes on serving the others, and stops with the last |
| `sideco export BOARD --format md` | Writes one board as Markdown; also `html`, `svg`, `mermaid`, `json`, `excalidraw`, and `-o FILE`. The images cited in the details and the notes go along in `md` written with `-o`, beside it under `files/`, and inside an `html` page. The page's `⋯` menu, Export, offers the same |
| `sideco export --all [--empty] -o DIR` | Writes every board of the project as a `.model.json` file into `DIR`, numbered in the project's order: a template of your own, for `sideco init --template DIR` in another project. Its cards and links go along; with `--empty`, only the boards, their lanes and their questions |
| `sideco init --template product\|design\|coffee\|DIR` | Makes the boards of a template in the project, in one batch: `product` is an empty story map, kanban and impact / effort board, `design` an empty C4 context, event storming and flow, `coffee` the demo's coffee shop, nine boards filled in from the event storming to its class diagram, with the retro's piles and the containers' way back to their system, without their notes; a folder of `.model.json` files, as `sideco export --format json` writes them, is a template of your own, read in the order of their names. A board or a card id the project already holds is given anew, links and tasks' stories following. The empty home page offers the three as « Start with Product », « Start with Design » and « Start with Coffee shop » |
| `sideco publish` | Writes every board as a static site under the `site/` folder of the workspace, with the images its cards cite; its index groups the boards by folder, as the home page |
| `sideco retitle "Title"`, `sideco purpose "Question?"` | Give the board another title, or its own question; the page does both from the `⋯` menu |
| `sideco folder "Name"` | Files the board in a folder of the project, one level deep; `""` takes it out. `--board A,B,C` files those boards at once, one change that one Undo takes back. `sideco board new "Title" --folder "Name"` makes a board in a folder; with no `--folder`, a board that details a card (`--on`) or is made of cards (`move --to-new-board`) takes the folder of the board it comes from, as an archive does; `--folder ""` keeps it in none. `sideco folder "Old" --rename "New"` renames a folder, every board of it at once; `--rename ""` empties it. One Undo, on any of its boards, takes it all back, and the answer names the boards that moved. Renamed to another folder's name, the two are one. A folder new by its name but nearly one there already, by its case, its spaces or its accents, is taken with a warning that names the one there, on the command line and to Claude. The list of boards, the palette and the home page group the boards by folder; a folder is there while a board carries it. On the home page, a double click on a folder's name, or its `✎`, renames it in place: emptying it or joining another is said under the field and waits for Enter, Escape leaves it, and Undo is offered beside what the page says. On the home page too, boards are chosen to file at once: the box in a tile's corner, a click with Cmd or Ctrl, Shift and a click for a run, or Space on a tile; Escape lets them go. The bar over the tiles counts them and offers Put in a folder… and Remove…, which asks first, the titles and their cards said; one Undo, beside what the page says, takes either back, the boards removed with their cards. `sideco board rm A B C` removes several at once the same way. `sideco archive` files an archive with no folder in its source's |
| `sideco move ID... --to-board B [--lane L]`, or the bar's "Move to…" menu with several cards chosen | Pass the cards to another board of the project under their ids, with their detail, labels and the links between them; done cards to an archive, say. One undo, on either board, takes it back on both |
| `sideco move ID... --to-new-board "Title"`, or "A new board…" in the bar's "Move to…" menu | The same, to a board made for them, of the same workshop, its title asked (the first card's by default); its id is made from its title. One undo, on either board, brings the cards home and takes the new board away; one redo makes it again |
| `sideco archive [--board B] --to ARCHIVE [--dry-run]` | Pass the board's done cards to its archive in one gesture, as `move --to-board` does. A done card a link ties to a card still open on the board stays, an open story's task as a linked card; a `#ID` cited does not count. The command names those that stay and why; one undo takes it all back. In the page, the ⤓ button of the done column's heading, Archive…, shows the same before anything moves |
| `sideco copy ID... --to-board B [--lane L]`, or the bar's "Move to…" menu under "A copy on another board, new ids" | Copy the cards to another board of the project: each copy is a new card under a new id, with the detail, labels and the links between the cards copied. The terminal pairs each card with its copy and says how many links to cards not copied were left. The cards stay, with their notes. One undo on the receiving board takes the copies back |
| `sideco attach T1 S1`, `sideco detach T1` | Make a task a part of its story, or a container a part of its system's frame, and take it out; see [Tasks, frames and piles](#tasks-frames-and-piles) |
| `sideco gather Q1 Q2`, `sideco ungather Q2`, `sideco top Q2` | In a retro, group the points that say the same into a pile, take one out, put one on top |
| `sideco view folded`, `sideco view plain` | Show a kanban with each story's tasks under it, or flat again |
| `sideco link SRC DST --undirected`, `--directed` | A link without a head, or with one again |
| `sideco note "Text" --on 'SRC>DST'` | A note on a link, by its pair; quote the pair, or the shell reads `>` as a redirection |
| `sideco renumber ID`, `sideco retype ID TYPE` | Give a card another id, or another type; Claude only, the page has no gesture for them |
| `sideco usage on\|off\|show\|purge` | A journal of which gestures and commands you use, never what they say, to learn what Sideco is used for: off unless you turn it on, one file a month under `~/.sideco/usage/`, nothing leaves the machine; `show` counts them, `purge` deletes them |
| `sideco help` | Lists every command, those Claude uses to write a board included |

To type them in your own terminal, work from a clone and link its launcher: `ln -s ~/sideco/bin/sideco ~/.local/bin/sideco`. The [guide détaillé](guide.fr.md#la-ligne-de-commande), in French, describes the whole command line.

<sub>Source: `sideco help`, read on 2026-11-22 and on 2026-11-25; the 0.4 commands checked against the code on 2026-12-06.</sub>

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

## With Cursor

Cursor uses the same boards through Sideco's MCP tools. In the project, run
once:

```sh
sideco setup cursor
```

It declares the relay `sideco mcp` in `.cursor/mcp.json`, beside your own
servers; a file it cannot read is left as it is. Then restart Cursor, or turn
the sideco server on in Cursor Settings > MCP. It links no skill.

<sub>Source: the `.cursor/mcp.json` shape, as several sources give it (T564).
⚠️ Not tried in Cursor, whose own documentation was not read.</sub>

## Share a board

`sideco share HOST --team TEAM --aud AUD [--owner EMAIL]` opens this project's boards, or another's with `--space ID`, to the people a [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) application lets in. You need a tunnel that brings `HOST` to the companion's port, and that Access application: `TEAM` is the name in `TEAM.cloudflareaccess.com`, `AUD` its tag. The companion believes only the token Access signs; without it, it answers 401.

Through the host, people read and write the boards, each gesture named by the part of their e-mail before the @, and each undoes their own. Only `--owner` sends to Claude; with no owner, nobody does from outside. Claude's routes, the MCP server, the files and the other projects stay on the machine. The page and what is published run no script but their own, and a text written since 0.5.0 loses its control characters and the marks that turn its direction, so what one person writes shows as words to the others. `sideco share --stop`, or a restart of the companion, ends it. One share at a time. The [guide détaillé](guide.fr.md#les-données) says more.

## A public demo

`sideco serve --demo HOST`, or `SIDECO_DEMO_HOST=HOST`, starts the companion as a demo anyone writes in with no account; `sideco share HOST --demo` does the same for a companion already running. Nobody sends to Claude, a pasted image is refused, and a demo holds 12 boards and 50 removed boards, each with 150 cards, 300 links and 150 notes at most. A batch holds 20 commands and adds 200 changes at most, and a request weighs 1,048,576 bytes at most; a visitor sends no session's commands, and a `/go/` link takes only their own tab. An address follows the demo in 8 pages at most, and the demo is followed in 200 at most; a page far behind starts again from a snapshot, and one that reads no more is let go, and comes back by itself. Past 20,000 events since the last reset the demo takes no more writes, and still reads. A batch past a limit is refused whole. These limits bound the visitors only, not the machine. The machine is its loopback: in a container, a request from any other address is a visitor's, whatever its headers say, so only a command run inside (`docker exec … sideco reset`) resets or stops the demo; `GET /health` answers on the container's published port, not through the public host.

`sideco reset SEED` empties the demo and replays a `sideco apply` batch in it, the companion running, the ids the same each time; a bad line leaves the demo as it was. The repository's seed is `demo/seed.sideco`. A release also publishes an image, `ghcr.io/bastien-gallay/sideco`, for linux/amd64, which keeps everything under its `/data` volume and runs with `docker run --read-only`.

## Known limits

- One person per workspace on the machine. Several Claude Code sessions may share it, each following the boards it writes or reads; to let others in, [share a board](#share-a-board). Two people who edit `boards.jsonl` each on their side get a merge conflict: Sideco then names the line of the conflict and stops until one side is kept.
- The companion stops by itself 5 minutes after the last page and the last session left it; Claude starts it again at the next session.
- A Claude that waited more than 12 hours is no longer woken by a send: the page says so, and it reads your changes at your next message in the terminal.
- With the Mac asleep, lid closed, a send reaches Claude only at the Mac's next maintenance wake, about every 16 minutes, and at once when the lid opens. No send is lost: the hook waiting for it loses the companion while the Mac sleeps, and finds it again at a wake. Measured on 2026-12-09 (T205): 6 sends out of 6 woke Claude in one night, two of them after 939 s and 1 016 s, lid closed; 214 ms once the lid opened.
- A session without an interface (`claude -p`) is never woken by a send.
