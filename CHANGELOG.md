# Changelog

All notable changes to Sideco are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A shut pile of five cards or more is drawn short: its last sheet dotted,
  a token at its foot saying how many cards it holds; open, it shows every
  card (T461).
- A retro's pile opens while its top, or one of its cards, is chosen or
  holds the keyboard: its cards come one under another, a little in, the
  top keeping its count. Another card chosen shuts it. The opening is the
  reader's: the journal and Claude know nothing of it (T459).
- In a retro, the points of a group are drawn as one pile: the oldest on
  top, keeping its count, a sheet behind it for each other point, three at
  most. A point of the group in another lane keeps its place there and
  names the top (T458).
- A kanban viewed folded: each story with its tasks right under it, a
  little in from the left. The Folded switch in the palette, or
  `sideco view folded|plain`; the plain view stays the default, undo takes
  it back, and a task whose story is in another lane keeps its place and
  its ↳ S1 (T457).
- A task's story is its parent, distinct from its links: `sideco attach T1 S1`
  and `sideco detach T1`, the MCP cards tool, Attach to S1 in the page and
  Detach in a card's Detail tab, each taken back by undo. A link from a story
  to its task in an older journal or model file is read as its parent; a
  link laid now stays a relation. `show`, the exports and Claude say the
  parent; `move --to-board` keeps it when the story goes along or is there,
  and says when it falls. The model file is version 4 (T455).
- Undo and Redo, from the page and `sideco undo` / `redo` (`--dry-run`
  included), take back a gesture on the notes: a note or a reply added, a
  thread closed or opened again, and an answer that opened a closed thread,
  in one step, as Reply and resolve is (T454). Each takes back their own; a reply taken back leaves its
  thread, the journal keeps it, and Claude is told `− note N5 taken back`
  (T453).
- `sideco unresolve N1` opens a closed thread again; in the page, a reply
  sent to a thread closed while it was typed reopens it, the reply in it.
  Told to Claude as `↺ note N1 reopened` (T448).
- Claude knows where the human is writing in the page: a reply, a new note,
  a card's detail or title. `sideco changes`, and what Claude is told, say
  it; `sideco resolve` refuses a thread the human is replying in, and a
  rename, removal or detail on a card they are writing on comes with a
  warning. It passes, and nothing of it enters the journal (T449).
- Sideco as one binary a machine without Bun runs, for macOS (Apple chip and
  Intel), Linux (x64 and arm64) and Windows (x64): the command line and the
  companion, the page built in. `bun scripts/build-binaries.ts` makes them; a
  release published gets them attached, with their `SHA256SUMS`. Not signed
  yet. `sideco --version` says the version (T447).
- `sideco archive [--board B] --to ARCHIVE [--dry-run]` passes a board's
  done cards to its archive in one gesture; a done card linked to a card
  still open stays, and the command says which and why (T442). In the
  page, the done column's heading offers the same gesture, Archive…: it
  shows what goes and what stays before anything moves (T443).
- `sideco export BOARD --format excalidraw` writes a board as an Excalidraw
  drawing: each card a shape where the page draws it, each link an arrow
  bound to its two cards, with its name; a plain link has no head. The
  page's Export menu offers it too (T438).
- In the Excalidraw drawing, a kanban's, a retro's and an impact-effort's
  lanes are frames, an event storming's columns holding cards too, and a
  story map's slices; each card lies in its frame and moves with it (T439).
- In the Excalidraw drawing, a story map's slices stand apart, room for
  each name above its frame, and a plan's two axes are arrows with their
  names and the words of their ends, out of the frames (T441).
- A note cited as `#N253` in a detail or a note is a link to its
  discussion, struck through once its board is removed; typing `#` offers
  the open discussions after the cards (T432).
- A companion started before the code it runs from changed says so: its
  health notes and its presence to the page carry `stale: true` and the
  hour it started, `started` (T394). It looks at most every 25 s, and no
  more once stale.
- `B` then `N` opens the sheet of a new board, as the boards' menu does
  (T423).
- A class diagram exports to Mermaid as a `classDiagram`: a class a card,
  its properties as written, `+ - # ~` left for Mermaid to read; a link an
  association named by its label (T411).
- A class lists its properties on its card, one per line, from the left,
  under a rule that parts them from its name; a line too long is cut with
  `…`, and past eight the last says how many more (T410).
- A workshop for classes, `class-diagram`: one kind of card, the class
  (`CL`), its detail its properties, one per line, shown under its name;
  its relations are ordinary links, named freely (T409). Drawn in outline,
  as the C4s, without a kind in brackets.
- A C4 card says its technology as C4 does, from a `tech:` label:
  `[Container: Bun]`, `[Conteneur : Bun]` in French; the label's chip leaves
  the card, and no new field is needed (T414).
- A workshop for C4 level 2, `c4-container`: the containers (`CT`) and
  databases (`DB`) of a system, with level 1's person and systems under
  their letters (T413). A container and a database share one blue and say
  which they are in brackets; a queue is a container. Copy a context's
  cards, then retype its system as a container. The system detailed has no
  frame yet. Its Mermaid export is `C4Container`: `Container` and
  `ContainerDb` take the technology of their `tech:` labels (T415).
- On a story map, a band in each activity's colour spans the columns it owns,
  from its own to the one before the next activity, as its steps already sat
  (T370). It is in the SVG export too.

### Changed

- A C4 diagram, level 1 or 2, draws its own shapes: a person is a
  silhouette, a head rising out of its shoulders, a database a cylinder, and
  an external system stands out in grey; the key under an export draws them
  so too. The other kinds keep their box, and the Mermaid C4 is unchanged
  (T445).
- Cards moved to another board come back with one undo, on either board,
  and go again with one redo: the cards are never on no board between two
  undos. `undo --dry-run` names both boards (T442).
- `sideco changes` tells a run of columns moved in one gesture in one line,
  as the history does: "columns 2 to 3 moved to 1 with their cards" (T427).
- In `sideco apply`, `\n` between double quotes is a line break, so a
  detail, a note or a reply goes on several lines; `\\n` keeps the two
  characters (T410). It was read as `n`.
- The button that turns on the system notifications says what it is for:
  "Notify me when Claude needs me" ("Me notifier quand Claude a besoin de
  moi"); its tooltip keeps the detail (T420).
- A story map's slices are lanes, the kanban's laid across its columns (T404):
  `lane add`, `lane rm`, `lane move`, `lane L "Name"` and `move --lane` work
  on it, and its own lane `to-sort` (« To sort », « À trier ») stays under the
  others, holding the stories of no lane. Its lanes are drawn as bands once
  there are two. The slices of a journal read as lanes, `slice-0` as
  `to-sort`; the exports say « Lane » (« Couloir »).
- The JSON export is version 3: a story map says its lanes as a kanban does,
  `to-sort` with them, and each story's lane. A version 2 file still loads,
  its slices read as lanes; an older Sideco refuses a version 3 file with a
  clear message instead of guessing.

- An id is one or two capitals, its prefix, then a number: `CT12` has the
  prefix `CT`, distinct from `C`, each counted on its own (T412). An id is
  given once per prefix in the whole project; the ids of one letter stay as
  they are, with no migration. No prefix starts with `N`, the notes'.

### Deprecated

- `slice add`, `slice rm` and `slice rename` still work, as the lane
  commands, for one version: use `lane add`, `lane rm` and `lane L "Name"`.

### Fixed

- A thread closed while its answer was being typed kept the answer out of
  sight: the field stays now, its text and caret too, and says the thread
  was closed meanwhile. What is typed in the Notes tab also outlives a
  reload of the tab (T448).
- `sideco show BOARD --lane L` reads a lane of a story map, its stories with
  the activities and steps of their columns; it said the board had no
  columns (T433).
- An image an agent read in `sideco show`, at its path under `.sideco/`,
  and wrote back in a detail, a note or a reply stays an image: the path
  comes back as the page cites it, `files/<sha>.png` (T422).

## [0.2.0] - 2026-12-03

### Added

#### One companion for every project

- One companion serves every project of the machine at
  `http://127.0.0.1:4747/w/<id>/`, each with its own journal (T326). Its own
  address lists the projects; a picker after the name switches between them
  (T313); a card link written before (`/#/b/BOARD/ID`) still leads to its
  project. `sideco stop` stops it; `sideco close` closes the current project,
  and the companion stops with the last. A command line refuses a companion
  of another protocol, and a project an older companion still holds is
  refused, so a journal never has two writers.
- A session is bound to its project: a request for another project is refused,
  and the refusal names the project that holds the session (T314).
- A new project keeps its boards under `~/.sideco` (`$SIDECO_HOME`), shared by
  every worktree of a clone; a project with a `.sideco/` keeps it.
  `sideco data` lists the projects; `--relink` finds a moved project again and
  `--move` takes its boards into or out of its `.sideco/` (T322).
- An MCP server: `sideco mcp` relays an agent (Claude Code, agy) to the
  companion's `/w/<id>/mcp`. Its tools list, show and find boards, read the
  changes (T349), and write cards, links, notes and whole batches (T350).
- `sideco setup agy` declares that relay to agy in `.agents/mcp_config.json`
  and links the skill; `sideco open` suggests it while agy is installed. The
  skill teaches the MCP tools first, the CLI as fallback (T351).
- `sideco_turn` takes the whole turn: `focus`, `pass` with a question, and
  `wait` for the user's send, 150 s at most, under agy's 180 s limit (T351).

#### Installing

- From GitHub, no clone:
  `claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco`.
- Two short guides, Start and Install, in English and French, linked from the
  README.
- `sideco statusline --install` adds the companion's address to Claude Code's
  status line and leaves a status line of your own alone.
- Without Bun, `sideco` says how to install it, and finds it in `~/.bun/bin`.

#### Cards and boards

- A kanban holds stories (`S`) beside tasks (`T`): a task splits a story, and
  the story counts its tasks done (`1/2`).
- `sideco renumber ID [NEW]` and `sideco retype ID TYPE [NEW]` give a card a
  new id or a new kind; links, notes and focus follow, and undo restores
  them. `renumber --all` settles a whole project (`--dry-run` to preview).
- `sideco move ID… --to-board B` moves cards to another board, with their
  detail, labels and links; in the page, "Move to…" with several cards
  chosen (T331).
- A kanban or retro column folds into a narrow band, kept per reader.
- A link is turned round with Reverse, or `sideco reverse SRC DST`; the wire
  drawn from a card ends on an arrow, says what comes next, and scrolls the
  board near its edge. A link already there is not laid twice.
- A label's chip filters the board by that label; `@name` gives "my cards".
- A repository path in a detail (`src/x.ts:55`) is a link that opens the file
  (T327); notes read bold, italic, code, lists and links (T335).
- The Detail tab says who added a card, who changed it last and when.
- C4 exports are headed "System context:" with a key of the three kinds of
  card.

#### Keyboard

- Two-key gestures: `B` then `Z` for zen (the board alone), `B` then `B` or
  `S` for the lists of boards and sessions, `C` then `Z` to fold a column,
  `C` then `A` to choose it, `P` then `D`, `N`, `H` or `S` for a tab of the
  right panel.
- `G` then a digit goes to a column; `O` follows a card's links,
  `Shift` + `O` comes back; `R` answers a card's open note, `Shift` + `R`
  resolves it; `I` reads a card's detail; `A` adds a linked card;
  `Shift` + `Home` or `End` sends a card to an end of its cell; `M` moves the
  cards chosen to a column; `C` on a label opens its colours.
- Choosing: `Shift` + `Space` chooses a range, `⌘A` / `Ctrl+A` the column
  then the board (folded or filtered cards left out); carried, the cards
  chosen move together and one Undo brings them back; `F` puts them all in
  the focus.
- The sheet of keys (`?`) shows each key in one line, in two columns when
  wide, with `⌘` on a Mac and `Ctrl` elsewhere.

#### History

- What the page said is kept at the head of the `History` tab, newest first:
  the latest three, then `Show all`, with `Undo` or `Reload` still pressable;
  the tab counts what you have not seen, in red for an error (T356).

### Fixed

- A hand-over wakes Claude after a `/compact` or a resume, and once the prompt
  is idle, not only at the end of a turn (T336). A hand-over made by another
  session wakes it once, with its words, instead of an empty wake in a loop
  (T387). After a turn interrupted with `Esc`, Claude Code still sends nothing:
  Claude reads the hand-over at your next message; the page says when Claude
  has not been heard from for 5 minutes, instead of "thinking" (T390).
- A git conflict left in the journal is reported with its line and what to do,
  instead of a silent failure (T358).
- In Detail, the card at the other end of a link is a button that chooses it.
- The sheet of keys shows its first headings whole.
- A card brought into view stops a margin from the board's edge.
- `P` then `D` with no card chosen opens Detail on the card under the
  keyboard, or says to choose one.
- Folding a column by keyboard keeps the keyboard on the fold; after a link
  drawn by its handle, it stays on the card the wire left from.
- In the dark theme, tab and fold buttons draw their focus in the light
  accent.
- The history list is one `Tab` stop; `Escape` in a card's `⋯` list closes
  the list first.
- `sideco export` writes a long export whole to a pipe (past 64 KB it lost
  the end).
- A project opened in your home folder no longer takes `~/.sideco` for its
  own `.sideco/` (T324).
- `sideco url` and `sideco show` find a card held by one board without
  `--board` (T325).
- A card moved to another board takes its notes along (T368), and keeps its
  column from one timeline to another (T367).
- A batch reaches the page as one frame: a card added at a place is drawn
  there, not first at the end of its lane (T380).

### Changed

- One letter per kind of card across the project. Event Storming: actor P,
  policy R, read model V, aggregate G, external system X; C4: system Y;
  retro: point Q, action T; story map: step J. `sideco renumber --all`
  moves old ids; `import` and `add --id` read the former letters.
- An id is given once per letter in the whole project, removed boards
  included; `sideco status` lists ids an older journal gave twice.
- A flow's card is an `action` (was `step`, still read); a timeline's place
  is a column (was step).
- The words follow the glossary: what Undo takes back is a change; in French,
  a label is an « étiquette ».
- The right panel's tabs are Detail, Notes, History, Session. `Z` and digits
  alone do nothing any more.
- The JSON export says its `version`: 2 counts `col` from 1 and writes edges
  as `{src, dst, label}`; a file without a version is read as version 1. Files
  are no longer promised compatible with faceto.

## [0.1.0] - 2026-11-20

The first installable version: a live board, open in a browser beside the
terminal, that you and Claude Code model on together.

### Install

You need [Bun](https://bun.sh) (tested with 1.4.4) and Claude Code.

```sh
git clone https://github.com/bastien-gallay/sideco.git ~/sideco
claude plugin marketplace add ~/sideco
claude plugin install sideco@sideco
```

Then ask Claude, in any project: *"let's model the checkout flow on the board"*.

### The loop

- Claude writes on the board with the `sideco` command (`apply` takes a whole
  batch, all or nothing) and reads it back with `sideco show`, whole or in part.
- You rename, move, link, annotate and remove cards in the page, then press
  `Send to Claude`, with an optional word.
- Claude receives a net summary of what you changed: a card added then renamed
  reads as one addition. It gets it whether it is waiting on you, working, or
  idle with the page open, up to 12 hours after its last turn.
- Notes open threads on a card, addressed to one side, answered from the page or
  with `sideco reply`, and resolved when done.
- Claude can put your attention on a few cards (the focus); you clear it from
  the page. The page marks what Claude has not read yet, and what it changed
  since your last visit.
- Several Claude Code sessions can share a project: each follows the boards it
  writes on or reads, and a hand-over goes to the session chosen at the top of
  the page.

### Workshops

Seven formats, each with its own lanes, card types and layout:

| Workshop | The question it asks |
| --- | --- |
| `event-storming` | What happens in the domain, in what order, and what triggers it? |
| `flow` | Which way does it go, and where does the path split? |
| `kanban` | Where does the work stand, and what is blocking it? |
| `story-map` | What journey does the user follow, and what ships first? |
| `retro` | What do we keep, what do we stop, what do we try? |
| `impact-effort` | What do we do first, for what it brings and what it costs? |
| `c4-context` | Who uses the system, and what does it depend on? |

Kanban, retro and impact-effort boards can rename their lanes and give them
subtitles; kanban and retro boards can also add, remove and reorder lanes. An
impact-effort plan names its own axes, and any board can ask its own question
in place of the workshop's.

### In the page

- Add where you point: a `+` appears over a cell or a lane, one per card type.
- Cards size to their text, carry a description, labels (`type:bug`,
  `@someone`), shared across the project's boards, and a done mark.
- Search every board with `/` or `⌘K` / `Ctrl+K`.
- Undo and redo your own gestures; Claude undoes its own with `sideco undo`.
  A gesture the other side has changed since is refused, with the reason.
- History: replay any board as it was, event by event.
- Link names are written beside their own link, never over a card or another
  name; with no free spot, a name reads on hover.
- Keyboard: the cards of a board are one Tab stop and arrows move between
  them; kanban and retro lane headings and a plan's axis words are stops of
  their own. A sheet (`?`) lists the keys and gestures. Screen readers hear each
  card's place (step and row, or lane) and marks; on flow and C4 boards, its
  links.
- English by default, French at the reader's choice (`--lang`, `SIDECO_LANG`,
  or the page's picker). What Claude reads stays in English.
- While the companion runs, Mermaid flowcharts in Claude's answers become
  editable flow boards by themselves (the first 60 nodes).

### Export and data

- Every board exports to Markdown, HTML, SVG, Mermaid (C4 notation for
  `c4-context`) or JSON, and imports from JSON. `sideco publish` turns them all
  into a static site.
- Everything is an event in an append-only log, `.sideco/boards.jsonl`, in your
  project: commit it, and the board's history travels with the code.
- The companion listens on `127.0.0.1` only, refuses requests from another
  origin, and stops on its own 5 minutes after the last page and session leave
  (`SIDECO_IDLE_MS` changes the delay).

### Known limits

- One person and one active agent per workspace: two people editing the same
  `boards.jsonl` will get a merge conflict.
- A session run without an interface (`claude -p`) is never woken by a
  hand-over.
- Claude idle for more than 12 hours is no longer woken: it reads your changes
  at your next message in the terminal.
- Some page gestures are mouse only: inserting, moving or removing a step of a
  timeline, reaching a link, and naming an impact-effort quadrant or its
  subtitle.
- Workshops cannot yet be defined by the community in files.

[0.2.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.2.0
[0.1.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.1.0
