# Changelog

All notable changes to Sideco are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.7.0] - 2026-12-11

Folders to file boards in, and a story map that says what each version is for.
Boards go in folders, named, renamed and undone at once, and several chosen on
the home page are filed or removed together; a story map's version takes its
goal and its measure from the terminal or the MCP, is put in focus, dragged,
and given a story in its own cell. Labels filter on several at once, a card
goes on a link where you point, and every workshop exports and comes back from
its json file whole.

### Added

- Boards chosen on the home page are removed at once by Remove…, which asks
  first, their titles and cards said; one Undo brings them all back, their
  cards with them; `sideco board rm A B C` and Claude's `rm` with `boards` do
  the same (S533, T710).
- Boards chosen on the home page, by the box in a tile's corner, Cmd or Ctrl
  and a click, Shift and a click for a run, or Space on a tile, are put in a
  folder at once, one Undo taking them all back; `sideco folder "Name" --board
  A,B,C` and Claude's `folder` with `boards` do the same (S533, T709).
- The "+" on a link and Insert a card, in the bar of a link, put a card on a
  link of a C4 or of classes too, not only a step on a flow's: a system on a
  context, a container on containers, in the frame of the system both ends are
  in, a class on classes; the link's name stays on its first half (T693).
- A "+" between two cards of a stack, on a kanban, a retro, an event storming
  or a story map, inserts a card of the kind of the card above, before the one
  below; it shows only while the pointer is in the gap, never in a group folded
  under its story. A double click in a kanban's column, between two cards or
  level with a card's upper half, lands before that card now, not at the
  column's foot (S53, T700).
- A folder new by its name but nearly one there already, by its case, spaces
  or accents, is taken with a warning naming the one there; `sideco publish`
  groups its index by folder, as the home page (S527, T688).
- `sideco board new "Title" --folder "Name"` makes a board in a folder, and the
  MCP's new takes a folder; a board that details a card, or is made of cards,
  takes the folder of the board it comes from when given none (S527, T687).
- `sideco folder "Old" --rename "New"` renames a folder, every board of it at
  once, and `--rename ""` empties it; the answer names the boards that moved,
  and the MCP's folder action takes `rename` (S527, T686).
- `sideco add TYPE "Title" --between A B` puts a card on a diagram's link:
  the link is cut through it, its name kept from A, in one Undo; the MCP's
  add takes `between: [A, B]` (S526, T683).
- On a flow, a "+" in the middle of the link under the pointer, and Insert a
  step in the bar of a link picked, put a step on the link: its name written,
  the link is cut through it, in one Undo; never on the past (S526, T684).
- The dialog of a new board files it in a folder, one of the project's or a
  new one, as `board new --folder` does; a name that nearly is a folder there
  already is said under the field, there and in a board's sheet (S527, T689).
- Insert a step, in the row of a flow's link in a card's Detail tab, puts a
  step on the link from the keyboard, as the link's "+" does: its editor where
  the "+" is, the keyboard on the new card, or back on the card if given up
  (S526, T694).
- On the home page, a folder is renamed in place, by a double click on its
  name or its `✎`: emptying it or joining another is said under the field and
  waits for Enter, and one Undo, offered beside what the page says, takes it
  all back (S527, T699).
- The label filter fades the links to the cards it leaves out too, as faint as
  those cards, and offers no step on them; a link between two cards it keeps
  stays whole (S118, T701).
- The label filter holds several labels: of one key, a card wears any of
  them (`type:bug` or `type:feature`); of several keys, one of each
  (`type:bug` and `@bastien`). The bar shows each label, pressed to take it
  off, and the count of the cards kept; "Show all" takes them all off at once
  (S120, T702).
- In the Notes tab, a thread's keys work from any of its buttons too, its
  card's title, Reply or Resolve, as from its line; `⌥↵` / `Alt` + Enter,
  which replies and resolves from a reply, is said on Resolve and in the
  field, and the tab's foot says the keys of a thread (S531, T706).
- A story map scrolled down keeps each activity in its frozen headings once,
  over the steps it spans, with its bounds, how many of its stories are done,
  and the chevron that folds it; each step's own card is said under it, in a
  quieter line (S499, T680).
- The coffee shop, the demo and its template, gains a ninth board: a class
  diagram of what an order holds; the template now keeps the retro's pile.
  The tutorial says it, and the guide shows a C4 container diagram and a class
  diagram, says that any diagram goes Snap, and how an event storming's
  columns are inserted, removed and moved (S524, T672).
- A story map's version is dragged by its name, up or down, and lands before
  the version the line shows, in one Undo; To sort stays last, as `lane move`
  keeps it. Where To sort was put elsewhere, a version moved or added to the
  end goes to the end (S501, T679).
- On a story map, a double click in a version's empty cell writes the story
  in that version, rather than in To sort; the "+" of a cell under the pointer
  adds there too, at the foot of the version. On every board in columns, a
  double click between two cards writes the new one there (S500, T677).
- A retro's piles are said in its exports: Markdown and HTML name each one,
  its top first; Mermaid says each pile it draws loose in a `%% lossy:` line;
  an Excalidraw drawing lays the sheets of a pile under its top, as the svg
  and the page do (S524, T669).
- The MCP tool `sideco_cards` inserts and removes an empty column of a
  timeline (`insert-col`, `rm-col`), lays a diagram out by hand (`placing`)
  and sets a card there (`place`), as the command line does; the two share
  one table of verbs (T665).
- A card of a pile is taken out of it from its panel, by a button beside
  the one that puts it on top; of two cards, both leave, as the command
  line's `ungather` does, and one Undo gathers them again (S523, T666).
- The MCP tool `sideco_boards` adds, renames, moves and removes a lane of a
  kanban or a retro, a story map's version, with its action `lane`, as
  `sideco lane` does (T664).
- The MCP tool `sideco_boards` sets a board's question (`purpose`), its
  folder (`folder`), the name and ends of an axis of a sort (`axis`), and the
  colour of a label's key (`colour`), as the command line does; `clear`
  takes a question or a folder away (T663).
- The bottom bar says to whom a turn goes, beside what is written to it:
  with several sessions, the session's picker stands just before the
  field, drawn as the board's, its name in the session's own colour, drawn
  from its name among the labels' colours; the field takes the room the
  bar leaves it and stays one line tall while empty (S505, S522, T659,
  T660, T661).
- The Notes tab is read by the keyboard: on a thread's line, ↓ and ↑ go
  from thread to thread, R answers, Shift+R resolves and goes on to the
  next one, and Escape gives the keyboard to the thread's card; in an
  answer, Alt+Enter answers and resolves the thread at once (S506, S521,
  T657, T658).
- A story map's version can be put in focus by ◎ under its name, or by H
  then F: the other versions fold, To sort among them, and so do the
  activities that hold none of its stories; pressed again, the folds come
  back as they were. The page alone keeps it, as it keeps the folds (S503,
  S520, T655, T656).
- A project template keeps the card each board details: laid once all its
  boards are made, the card followed to the id the template gave it, the
  same from the page and from `sideco init --template`. The coffee shop's
  container diagram details its app again (T653).
- `sideco apply` takes `board new "Title" --from CONTEXT [--system ID]`:
  the container diagram of a context, even one the same batch made, its
  copy one gesture; its id is the title's, as any `board new` in a batch,
  unless `--id` (T607).
- In a batch, `board new --on @name`, `--system @name` and `origin @name`
  take the card an earlier line named, as `link` and `note` do (T608).
- A kanban's view turns from the board's menu ⋯ and from B then F, as the
  palette's Folded switch does, and from the MCP tool `sideco_boards`, whose
  `view` action takes `folded` or `plain` as `sideco view` does (T589).
- A story map's version has a description, its goal and its measure:
  `sideco lane hint`, or `hint` of the MCP tool `sideco_boards`, writes it;
  `sideco show` says it once under the lanes, and the Markdown and HTML
  exports under the version's name (T637). The page does not show it yet.
- `sideco move ID... --lane L` or `--col N` moves several cards at once, in
  one gesture one undo takes back; `sideco help` gives `insert-col` a line
  of its own, and `move-col` past the last column proposes it (T638).
- A story chosen again, by a click or Space, takes its tasks on the board
  shown with it; once more, they go and the story stays chosen; of several
  chosen, it is chosen alone (T636).
- Every open note of a board closed at once, as on an archive: `Resolve all`
  in the Notes tab says how many, and one Undo opens them again;
  `sideco resolve --all`, and `all` in the MCP tool, do the same (T618).
- `sideco note`, `reply` and `detail` warn when the text cites a file or a
  card the page cannot open, `warning: docs/x.md is not a file of the
  repository` or `warning: #T999 is on no board`, and write it all the same;
  the MCP tools return the same warning (T594).
- For contributors: `bun run check` names the cards a commit cites since the
  last tag that have no entry here, and `bun run changelog --strict` fails on
  them before a release is tagged. A card folded into another's entry is cited
  in it (T626).
- For contributors: `bun scripts/bump-version.ts X.Y.Z` prepares a release,
  the version said in each file that says it and [Unreleased] made its dated
  section; CONTRIBUTING walks a release from there to its tag (T627).

### Changed

- A second chip pressed adds its label to the label filter instead of taking
  the place of the first: to filter by another label alone, take the first off
  in the bar, or press "Show all" first (T702).
- One undo takes a folder's renaming back, on any of its boards: every board
  is back in its folder, two folders made one are two again, an emptied one
  holds its boards; a board changed since refuses it, by its name (S527, T692).
- An impact / effort board exports to Mermaid as a `quadrantChart`, each
  card a point in its cell, the cells and the axes named as the board names
  them, where it was a kanban (S524, T670).
- A test holds the parity of the surfaces: for each kind of command, whether
  the command line, a batch, the MCP tools and the page send it, each claim
  checked against the code and each absence said why (S523, T662).
- End-to-end tests cover a C4 context and a class diagram in the page: their
  shapes, a description, properties as a list, a link and its multiplicity,
  Snap; and the keyboard taking an impact / effort card from cell to cell
  (S524, T671).
- Every card cited by a commit since 0.6.0 has its line here, each story
  beside its tasks' lines (T705).
- The end-to-end test of Notify me, when the button is not offered, says
  what the page holds: the stand-in, its permission, the focus bar, the
  address, how the page came. It was seen to fail under load once, and not
  since (T704).
- `sideco show BOARD` gives each card's detail by its first line, a cut one
  ending in `…`, and says how to read the rest: `sideco show ID`, or
  `--details` for every card;
  `--brief` still leaves details out. `sideco show ID` gives a resolved
  thread by its id, whole with `--resolved` (T577).
- Claude is told where the companion is when its session starts, resumes
  or compacts, then only when that line changes, when the human wrote on a
  board, or every twenty prompts, rather than at every prompt (T572).
- `bun run check` counts what a paint and a hook cost, instead of timing
  them: a paint with no new event replays nothing, and a hook reads no
  journal and loads no more than a hook needs (T591, T654, T571).
- A card a session moves glides longer and settles softly, then a halo
  lights around it as it arrives and puts itself out; with reduced motion,
  the card goes at once and the halo alone says it (T614).
- A kanban or a retro whose columns hide cards out of sight counts them
  without forcing the page to be laid out again: no longer once a column,
  nor at each frame of a side panel opening (T629).
- A page cut from its companion, as a restart does, asks again every half
  second, no longer every three as a browser does by default (T625).
- CI: the page's end-to-end suite and the others run side by side, and each
  job asks itself whether its commit was tested already, rather than
  waiting on a job that asks (T625).
- The README's pictures and film, and the guides' pictures, show today's
  page, in light and in dark; the film no longer opens on the page's welcome.
  A test names a picture of the README that no script takes (T624).
- The English guide has a section on labels, as the French one does: the
  commands, the chips, a key's colour, renaming everywhere and the filter by
  a chip (T703).

### Fixed

- With several sessions, a long status and changes Claude has not read, the
  bottom bar keeps each thing in its place: what Claude has not read is cut
  to one line, its whole text under the pointer, then the session's name on
  the button; the session's choice no longer covers Send to Claude (T718).
- In the Notes tab, the keyboard on a thread's card title, Reply or Resolve
  stays there when the tab is drawn again, as when Claude writes, rather than
  falling to the page (T711).
- A story map version's name, a column's, a plan's axis words, clicked, no
  longer wear the browser's thick ring flush over their words, which hid part
  of them; reached by the keyboard, they are framed apart from them (T707).
- For contributors: the unit test of a listening that waits out a companion
  out of reach no longer fails under load: its time away is counted by a clock
  that moves only with its pauses, not by the machine's (T675).
- With a card chosen, the cards the label filter leaves out stay as faint as
  the filter has them: the spotlight lit them back to half (T701).
- A card put on a link with `--between` goes in the frame both ends are in,
  in the same gesture, one undo; between two frames, or a frame and none, it
  goes in none and the answer says where each end is (T685).
- The links of an exported page and of the published site read in the dark
  theme: 3.33 to 1 on the background before, the page's own blue now
  (S527, T695).
- A double click on a story map version's name renames it again: since its
  name stays in sight in the headings as the board scrolls, the click went
  through it to the board; a click on a folded version's name opens it
  (S502, T678).
- An export says what it drops: a Mermaid export opens with a `%% lossy:`
  line for the details of the cards it has no room for and for the hints of
  the lanes; an Excalidraw drawing writes a C4 description or a class's
  properties on the card, as the svg does (S524, T681).
- An undo of two piles gathered into one gives the pile taken along its top
  back, as does the undo of an older journal's link taken off a pile (T674).
- A retro's piles, in their order and with their top, come back from a board's
  json file: `sideco export --format json`, then `sideco import`, used to
  give them back loose (S524, T668).
- An undo of a card taken out of its pile puts it back on top when it was
  the top, rather than under the oldest point (T673).
- A story map's version moved to the end stays above To sort, as one added
  there does (T664).
- From the plugin, a hook loads 31 modules instead of the whole command
  line's 212: Claude Code waits for one before and after each tool call,
  and each took about 40 % less, measured on a test companion (T571).
- The companion no longer replays the whole journal at each of Claude's
  tool calls to work out what to tell it: each session's reading is
  kept and goes on from one hook to the next, a few events a call
  (T654).
- A card cannot move to the board that details it, nor come back on it by
  an undo: a board never holds its own card. A copy, a new card, still
  goes (T575).
- `sideco export --format json` keeps the card a board details, with its
  name, and `sideco import` gives it back where a card of that id bears
  that name and opens no other board; otherwise the board comes in
  without it, and import says why (T574).
- `sideco undo` and `redo`, from the command line or the MCP, take back
  the session's own gestures: no longer another session's on the same
  project (T610).
- A story map scrolled down: its lanes' names pass under the columns'
  heading and its corner, no longer over them (T633).
- `⌘↵` / `Ctrl+Enter` hands the turn to Claude from any field of the page: the
  field keeps what was typed first, a title or a label, then the turn goes. The
  detail, where the chord saves, and the dialogs keep it for themselves (T615).
- A long detail being written scrolls with its panel alone: the field grows
  with its words and no longer scrolls inside the panel, a second bar that
  made the text seem hidden (T628).
- A `/go/` link typed in the tab that shows Sideco shows the board and the
  card there, no longer the word meant for another tab (T635).

## [0.6.0] - 2026-12-09

A coffee shop to learn from and the sequence workshop made whole. Start a
project from the filled template, `sideco init --template coffee`, or open the
public demo, which shows the same eight boards; a tutorial walks them one
question at a time. A sequence is reordered and grown from the page and
exported to Mermaid. sideco.dev follows your system in light or dark.

### Added

- sideco.dev and its guides follow the system's setting: a light theme joins
  the dark one, with the same hairlines and one blue, every text at 4.5:1 at
  least (T622, S493). Each capture of the site and of the guides shows in the
  page's theme; the film of the hero stays dark (T623).
- A third template, filled: `sideco init --template coffee`, or « Start with
  Coffee shop » on the empty home page, makes the eight boards of an app to
  order a coffee ahead, from the event storming to what comes next, with their
  cards and links (T605, S473).
- `sideco export --all -o DIR` writes every board of the project as
  a model file, numbered in the project's order: the folder is a template of
  your own, which `sideco init --template DIR` makes again in another project
  (T376). Its cards and links go along; `--empty` keeps only the boards, their
  lanes and their questions. A template folder is now read by the numbers in its file names,
  `10-` after `2-`, and not by their spelling; the images the cards cite stay
  in the project, and each board citing some is said.
- A sequence is reordered in the page (T598): a message dragged above
  another, or moved by Shift and an arrow, takes its row, a participant its
  column, one undo putting it back, and the agent is told;
  `sideco move M2 --before M1` says it too.
- A message is added from the page (T599): a link drawn between two
  participants of a sequence is born a message named « message », its
  editor open on the word to write its name.
- A tutorial, `docs/tutorial.md` and in French `docs/tutorial.fr.md`: that
  coffee shop board by board, the question each answers and the gesture each
  step shows (T606).
- `sideco init --template` ends by saying where the page opens the boards it
  made, and that `sideco open` shows them (T606).
- `sideco export --format mermaid` writes a sequence as a `sequenceDiagram`
  (T586): its participants in the order of their columns, its messages in
  the order of their rows, a return dashed; the design note in Markdown
  carries it. A message without both ends, or a link that is no message's
  end, is named in a `%% lossy:` line.
- A task's `↳ S…` leads to its story: a click on it, or `U` on the card,
  chooses the story and brings it in sight, opening the folded column or pile
  that hides it (T613).

### Changed

- The public demo opens on that coffee shop, a project followed from one
  workshop to the next, a note on each board saying what to try (T604).
- The coffee shop marks cards done on three boards, beside the kanban's Done,
  and two steps of its story map hold several stories, in a release or across
  them: the template, the demo and the tutorial's pictures alike (T617).

### Fixed

- A page opened on a project, its address naming no board, shows the
  project's home, its boards, not the last board made (T616).
- A story map's lane is named on its own line, at its top and across the
  board, its stories under it: a long name no longer runs under the chevron
  and over the next column (T609).
- The spotlight no longer flashes as the pointer crosses the board: a card
  lights its links once the pointer rests on it, about 300 ms, and the rest
  of the board recedes less and in a fade (T611).
- A card shown from its note, its search hit or its detail comes whole into
  sight under Firefox too, no longer under the right panel (T619).
- Each click on a note brings its card back into sight, even after its
  column was scrolled away from it by hand (T621).
- A story map's lane has one ground under its line of name, from the margin
  to its end. A folded lane offers no "+" or "×" over its name: it is opened
  first, or its keys add and remove a lane (T620).

## [0.5.0] - 2026-12-09

The release of 0.5.0, with its pre-releases rc.1 to rc.6 below. Since rc.6:
a sequence workshop begun, a project started from a template, a board opened
from its card, and a page that keeps fluid on a long journal.

> [!NOTE]
> The sequence workshop is partial: a message cannot yet be reordered or
> inserted between two (T598), nor added from the page (T599), and
> `sideco export` does not yet write a sequence as a Mermaid
> `sequenceDiagram` (T586).

### Added

- A sequence workshop, `sideco board new "Title" --format sequence` (S371):
  participants of C4's kinds (`person` P, `system` Y, `container` CT,
  `database` DB, `external` X) in columns with their lifelines, and messages drawn as
  arrows, row by row in the order of the cards. A message is a card `M`
  linked from its sender and to its receiver; a return `RT` is dashed; a
  message's name stays between its two lifelines, on a ground of its own.
  `sideco link P1 CT1 "login"` between two participants adds the message
  and its two links in one gesture, one undo taking them back (T584). In
  the page, a message's arrow is its card: chosen by a click, renamed by a
  double-click, noted and removed as any card (T585).
- A new project starts from a template, its boards made in one batch (T375):
  « Start with Product » or « Start with Design » on the empty home page, or
  `sideco init --template product|design|DIR`. Product is an empty story map,
  kanban and impact / effort board; Design an empty C4 context, event storming
  and flow. A folder of `.model.json` files, as `sideco export --format json`
  writes them, is a template of your own, read in the order of the files'
  names. A board or a card id the project already holds is given anew, links
  and tasks' stories following.
- `sideco board new "Title" --from CONTEXT` starts the container diagram of a
  C4 context: every card and link copied under new ids, the new board
  detailing the system, `--system ID` when there are several (S8).
- A board knows the card it details, and the card the board it opens: one
  card, one board (S13). `sideco board new "Title" --on ID` makes one,
  `sideco origin ID` and `sideco origin --clear` set it on a board, and
  `sideco show` and `sideco boards` say it, as `sideco_boards` does. In the
  page, the card wears ↘, which opens its board, and its panel names it; the
  board's head says ↑ and the card's name, which goes back to it.
  Renumbered, retyped or moved, the card keeps its board; removed, the link
  waits for it to come back.
- In the page, a system of a C4 context makes its containers in one gesture,
  under ⋯ or in its panel, as `sideco board new --from` does; made, the same
  gesture opens them, never a second board (T569).
- `sideco setup cursor` declares Sideco to Cursor in the project's
  `.cursor/mcp.json`, beside the servers already there (T564).
- A card joined to a message by `@` in Claude Code (T563): the companion
  offers the open cards of every board as MCP resources, its id first, and the
  one chosen is joined as `sideco show ID` prints it, with no tool call. The
  relay tells Claude Code when the cards change, and hears the companion again
  after a restart. Claude Code's alone: the tools stay the way all agents share.
- The Session tab shows, under each finished turn, Claude's last words, read
  as a note is (T377).
- A new board from the cards chosen (T366): « A new board… » in
  the bar's Move to… menu, `sideco move ID… --to-new-board "Title"`, or
  sideco_cards' move with `to_new_board`,
  makes a board of the same workshop and moves the cards there under their
  ids, links with them; one Undo, on either board, brings them home and takes
  the new board away.
- `sideco usage on|off|show|purge` keeps, when you turn it on, a local
  journal of which gestures and commands you use, never what they say: one
  file a month under the home of Sideco, off by default, nothing sent
  anywhere (T576).
- `docs/accessibility.md` says how Sideco checks its accessibility, and keeps
  the dated log of its audits (T593).

### Changed

- A kind a workshop has not is refused by naming the kinds it takes, with
  their letters, when a card is added, retyped, copied or moved there:
  « Retrospective has no "action (F)" (types: point (Q), action (T)): F1
  cannot go there » (S472).
- A card copied or moved to another workshop takes there the kind of its
  letter, its concept, and no longer the kind of its name: an event
  storming's external system X1 arrives on a C4 context as an external
  system, no longer as the system we build, and a kanban task T as a retro
  action. A letter the other workshop has not is refused, with the retype to
  run first when both workshops share a kind: « sideco retype T12 story
  first » before a story map, which has no task (S472, D51, D54). A card
  moved under a former letter that stands for another kind there is refused
  too, with `sideco renumber` to run first.
- The companion replays its journal 2.4 times faster at start (T555): each
  event checked every way back of the other authors, cutting their keys apart
  each time; what they write is now worked out once, read without cutting,
  and in one pass. On this project's journal (83,150 events) the replay went
  from 198 to 84 ms, the workspace replayed identical.

### Fixed

- The trace of the sessions, read whole at each start, no longer grows
  without end: past 8 MB, a start drops the tools no page shows, keeping each
  session's start (T570).
- A folder under `~` with no boards of its own is no longer taken for a
  project because `~/.sideco`, the home of every project's boards, sits in
  `~`; a home reached through a link is refused all the same (T573).
- The page no longer stutters on a long journal while a panel slides, the
  board scrolls or an event arrives (T588). At each paint it replayed the
  whole journal to tell what Claude would read, some 850 ms on 92 000 events;
  it now folds what Claude has read once and goes on from there: a paint with
  no new event costs nothing, an event that arrives about 1 ms. An undo of
  a change not yet read goes back to that fold, some 400 ms. The times the
  history and the notes show are formatted without making a formatter each
  time, some 30 ms less a paint (T596). A paint no longer reads where the
  board is scrolled, how tall it is or how long a lane's name is among its
  changes, nor where each card of a group is when one card changes group:
  each reading laid the whole board out again; half the time a paint took
  (T600).
- A turn passed after the machine slept woke Claude again (T568). A turn an
  API error cut, as sleep does, now ends and parks its wake (StopFailure); a
  wake started with no page open parks all the same; one whose first poll
  fails asks again; and `hooks.log`, under the home of Sideco, tells what
  each wake did, never what a message says.
- `sideco mcp` ends the session it made up when its client goes, by stdin
  closed or by a signal: an agent other than Claude Code (agy, Cursor) no
  longer keeps the companion running for 12 h after it left (T567).
- The page, for a screen reader and the keyboard (S471, from the audit of
  T72): the field that cites cards by `#` points at their list only while it
  is shown, and takes no aria-expanded (T556); Escape in the search gives the
  keyboard back where it was, not to nothing (T557); a discussion's line and
  its card's name are targets of 24 px (T558); the palette's region is named
  (T559); a board's page has one h1, its title, heard not seen (T560).

## [0.5.0-rc.6] - 2026-12-07

A pre-release: a card's detail written in its sheet, hand-overs told apart, and the demo's machine its own.

### Added

- A card's detail is written in its reading sheet (T553): `E`, or « Edit the
  detail » under it, opens the field there, as in the panel; Escape leaves the
  detail as it was, ⌘/Ctrl+Enter keeps it, and the words go on in the panel if
  the sheet closes or follows another card meanwhile.

### Fixed

- A hand-over a session made waits for that session's next words: words typed
  in another session's terminal no longer end it (T550).
- With several hand-overs, the « Claude waits » pill says first the one a
  session listens for, else the latest, and its « +N » names the other boards
  (T551).

### Security

- The demo's machine is its loopback (T545): in a container, a request from
  any other address, the host's and the tunnel's included, is a visitor's
  whatever its headers say, so only a command run inside (`docker exec`)
  resets, stops or shares the demo; `/health` still answers the gate.

## [0.5.0-rc.5] - 2026-12-07

A pre-release: notes and a card's detail read at ease, sessions heard right, and the page hardened.

### Added

- The Notes tab reads at a glance (T516): one line per discussion, who it
  waits for, its card and its last words; one open at a time; filtered For
  you, For Claude or All, For you first when one waits.
- A card reads in a sheet beside it (T543): `V`, or « Read in a sheet » in
  its panel, opens its detail and its discussions over the canvas, the card
  still in sight; the sheet follows the card chosen, and `V` or Escape closes
  it.

### Fixed

- A malformed path under `/pub/` answers 400 instead of failing with a 500,
  and the demo's reset lets go of the sessions its space held (T548).
- A session that `cd`s to another repository no longer falls silent on its
  board (T546). Its hooks looked the workspace up from the folder the session
  stood in: from a repository with no workspace, the end of a tool and of the
  turn were lost, and the page said "thinking", then "No word from Claude".
  They now look it up from the folder Claude Code started in.
- `sideco wait`, and the session parked for the human's hand-over, no longer
  stop listening when the companion is restarted for more than two minutes
  (T547). They say once that it is out of reach, wait for it as long as their
  time lasts, and find it again where it runs. When the page sends, it says
  whether the session it sends to listens, and no longer whether any session
  does: another session's listening hid that the one sent to had stopped.
- The notice that Claude waits for you, at the foot of the page and in the
  tab, says whether the session that handed over listens (T549). A turn
  handed to the human now keeps that session; before, the page guessed it
  from the session it showed.
- A note written in a card's reading sheet, or with `N` on a card, is told
  to Claude as a note on that card (T552).

### Security

- What one person writes shows as words to the others, in depth (T544). The
  page, a link's tab, the list of projects and what is published run no
  script but their own, under a Content-Security-Policy by hash; JSON is
  never sniffed as another type; an apostrophe is escaped as the other marks
  are; and a text written from now on loses its control characters and the
  marks that turn its direction.

## [0.5.0-rc.4] - 2026-12-07

A pre-release: folders of boards, and the demo's stream bounded.

### Added

- Folders of boards (T520). `sideco folder "Name"` files a board in a folder
  of the project, one level deep, and `""` takes it out; the page sets it in
  the board's sheet, the folders already used offered as one types. The list
  of boards, the boards' palette and the home page group the boards by
  folder; a folder is there while a board carries it. `sideco archive` files
  an archive with no folder yet in its source's, in the same undo.

### Changed

- The right panel opens on what has something to say: Notes when a note
  waits for an answer, a card's Detail when one is chosen, never Session
  (T539). « ● En direct » reads at about 8:1 in the dark theme.
- On the demo, a page far behind starts again from a snapshot rather than the
  whole journal, and the streams one address and the demo may hold are
  bounded; a stream left unread too long is let go, and the page comes back
  from the event it last had (T542).

## [0.5.0-rc.3] - 2026-12-07

A pre-release: the public demo hardened, and a calmer right panel.

### Added

- A boards' palette on a computer (T536). Clicking the board's title, or
  `B` then `B`, opens a field over the boards of the project, each with its
  workshop's colours, kept as one types; the arrows choose, Enter goes, and
  the other projects follow, one line each. A phone, a touch screen and a
  screen reader keep the native list.

- A folded guide for each workshop (T530): « How it works », under the
  question in the palette, says what the workshop is for, how a session runs
  and what to ask Claude. It is marked **New** until this browser first opens
  it. In English for now; its text lives in the workshop's format.

- A newcomer's welcome (T529). The first session after the install says,
  under Claude Code's banner, what to ask Claude and where the guide is. A
  project's page with no board offers **Try a sample board**, a small event
  storming of ordering a coffee whose notes say what to try. Over the first
  board, a box names three gestures until it is closed. In English for now.

### Changed

- The demo bounds what a visitor sends (T541): a request's size, the changes
  one batch may make, and no session commands; a batch past a bound is
  refused whole, naming it. A visitor's `/go/` link no longer moves the other
  visitors' pages.
- The right panel shows a card's detail before its labels (T537), and takes
  two widths past 1100px, by a button or `P` then `L`, kept by the browser
  (T514).
- An image in a detail or a note grows to the window's size at a click;
  Escape puts it back (T538).
- The board picker shows each board with its workshop's colours, as its home
  tile does (T519).
- sideco.dev is dressed in the board's own forms and offers the demo in its
  hero, "Try it in your browser" (T511, T512, T521).

### Fixed

- A card's `/go/` link no longer leaves the card in a window out of sight
  (T518): when the page already open has been out of sight for a while, behind
  another tab, its window wholly covered or minimised, the link's own tab
  shows the card.

## [0.5.0-rc.2] - 2026-12-07

A pre-release: the public demo bounded, and what landed since rc.1.

### Added

- A code of conduct, a private way to report a vulnerability, and issue and
  pull request templates (S99).

### Changed

- The demo closes to writes past 20,000 events since its last reset: a batch
  is refused, "The demo is full until its next reset", and reads go on. A
  batch on the demo holds 20 commands at most, down from 100 (T533).
- A story map says, for each lane and each activity, how many of its stories
  are done out of all, "5 faites / 8"; a folded lane says it after its name
  (T523, T534).
- The number of an activity's first column carries the whole activity, as
  Shift and an arrow do from its card (T524); a step dragged onto a folded
  activity goes last of its steps, from either side (T525).
- The board picker names a board with its count of open notes (T515).
- The page's bars are redrawn: at the top a path, Sideco / project / board,
  its open notes in a chip apart; at the foot, the count of changes not read
  yet opens the History, and the send button shows its key (T526).
- The guides are caught up with 0.4 and published on sideco.dev/docs, in
  English and French (T527, T528).

### Fixed

- A refusal of the domain, such as `sideco archive --to` a board that is not
  there, is said in one line, never as a stack trace (T522).
- A release's notes pin its image by the registry's name and the digest of
  the index it serves, `ghcr.io/<owner>/sideco@sha256:…` (T532).
- sideco.dev offers the binary of each system a release carries (T508), fits
  its install commands on a phone (T505), and shows its boards and hero at
  the size of the page (T506, T509).

## [0.5.0-rc.1] - 2026-12-06

A pre-release: the first image of Sideco, for a public demo.

### Added

- A public demo mode. `sideco serve --demo HOST`, or `SIDECO_DEMO_HOST`, starts
  the companion as a demo anyone writes in with no identity (T497); `sideco
  share HOST --demo` does the same for a running companion. The agent's routes
  stay on the machine, nobody sends to Claude, and a pasted image is refused.
  Through the public host, a demo holds 12 boards and keeps 50 removed ones,
  each board 150 cards, 300 links and 150 notes, and a batch 100 commands: a
  batch past a limit is refused whole, naming the limit. The machine's own
  writes, the agent's and the reset's, are not bounded.
- `sideco reset SEED` empties the demo and replays a `sideco apply` batch in
  it, the companion running; a bad line leaves the demo whole, and the ids are
  the same at each reset. It is refused on the machine's other spaces, and
  from the public host (T498).
- A seed for the demo, `demo/seed.sideco`, in English: a kanban, an event
  storming, a story map and a C4 container diagram, each with notes that say
  what to try
  (T499).
- An image for linux/amd64, `ghcr.io/bastien-gallay/sideco`, made of the
  Linux binary: distroless, nonroot, everything it writes under the `/data`
  volume, so that `docker run --read-only` runs it, the seed at
  `/app/demo/seed.sideco` (T496, T502). Its tag is the version without the
  `v`.
  A release pushes it and writes its digest in the release notes.
- `/health`, the companion's and each space's, says the running version; it
  answers on the machine only (T495).
- `SIDECO_HOST` sets the address the companion listens on, 127.0.0.1 unless
  set (T497).

### Fixed

- On a kanban, the palette's Folded switch no longer runs into « Keys and
  gestures » (T501).
- sideco.dev shows the current version, read from `package.json` when the site
  is built (T504), and answers a missing page with a 404.

## [0.4.0] - 2026-12-06

### Added

- A C4 system is drawn as a frame round its containers and databases: put a
  card in it with `sideco attach CT1 Y1`, or drop it in the frame in the page
  (T485, T488). The frame is laid out round its cards, one level deep; a link
  that crosses it goes on to the card inside, coming in or climbing back
  (T487, T489); dragging the frame, or Shift and an arrow, carries its cards
  (T488, T492), and an emptied frame stays where it was (T493). Mermaid writes
  it as a C4 boundary (T486, T490). Frames hold on a C4 container diagram
  only.
- `sideco share HOST --team TEAM --aud AUD [--space ID] [--owner EMAIL]` opens
  one space, this project's unless `--space` names another, to trusted people
  through a public host behind Cloudflare Access; `--stop`, or a restart of
  the companion, ends it (T466). The companion believes only Access's signed token
  (T467), and the agent's routes stay closed from outside. Each gesture names
  the person behind it, in the page and in what Claude is told (T315, T469,
  T472, T474); each guest undoes their own (T471, T473), and only the owner
  sends to Claude, and with no `--owner` nobody does through the host (T470).
  Through the public host, a person is named by the part of their e-mail
  before the @, never by the whole address (T477).
- A link without a direction, drawn without a head, on every workshop; a
  captured Mermaid `A --- B` is one (T332, T435).
- A note on a link, by its pair (T333); the notes of a removed link are listed
  (T437).
- On a story map, a lane folds, and an activity's or a lane's stories are
  chosen in one gesture (T400).
- In a retro, points that say the same form a group with no direction (T456);
  `sideco top` puts a card on top of its pile (T460, T482).
- In a kanban viewed folded, a card dropped in a block becomes its story's
  task, and so do several cards chosen and carried into a block of another
  lane; a free card enters an empty story it goes by, and a task dragged out
  of its block leaves its story (T480, T481, T483).
- The MCP tools take the actions of an agent's main path: `sideco_boards`
  gains `new`, `rm`, `retitle`, `url` and `open`, `sideco_cards` gains
  `retype`, `undo` and `redo`, with `dry_run` (T463).
- The images cited in the details and the notes go along in `publish`, in
  the html export, which holds them, in the Markdown export written with `-o`,
  beside it under `files/`, and in the html page exported from the page
  (T395, T440).
- A shut pile of five cards or more is drawn short: its last sheet dotted,
  a token at its foot saying how many cards it holds; open, it shows every
  card (T461).
- A retro's pile opens while its top, or one of its cards, is chosen or
  holds the keyboard: its cards come one under another, a little in, the
  top keeping its count. Another card chosen shuts it. The opening is the
  reader's: the journal and Claude know nothing of it (T459).
- In a retro, the points of a group are drawn as one pile: the oldest on
  top until `sideco top` puts another there, keeping its count, a sheet
  behind it for each other point of its lane, three at most. A point of the
  group in another lane keeps its place there and names the top (T458).
- A kanban viewed folded: each story with its tasks right under it, a
  little in from the left. The Folded switch in the palette, or
  `sideco view folded|plain`; the plain view stays the default, undo takes
  it back, and a task whose story is in another lane keeps its place and
  its ↳ S1 (T457).
- Undo and Redo, from the page and `sideco undo` / `redo` (`--dry-run`
  included), take back a gesture on the notes: a note or a reply added, a
  thread closed or opened again, and an answer that opened a closed thread,
  in one step, as Reply and resolve is (T454). Each takes back their own; a reply taken back leaves its
  thread, the journal keeps it, and Claude is told `− note N5 taken back`.
  When someone else has replied in the thread or closed it since, the page
  asks first, and offers to undo anyway (T453).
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
  page, the ⤓ button of a kanban's done column, « Archive the done cards… »,
  offers the same gesture: it shows what goes and what stays before anything
  moves (T443).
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
- A task's story is its parent, distinct from its links: `sideco attach T1 S1`
  and `sideco detach T1`, the MCP cards tool, Attach to S1 in the page and
  Detach in a card's Detail tab, each taken back by undo. A link from a story
  to its task in an older journal or model file is read as its parent; a
  link laid now stays a relation. `show`, the exports and Claude say the
  parent; `move --to-board` keeps it when the story goes along or is there,
  and says when it falls. The model file is version 4 (T455).

### Changed

- One companion per home: a second start meets the one running, and
  `sideco stop` stops every companion that holds a project (T494).
- A new board prints its `/go/` link, as `sideco url` does, and the guide says
  that `/go/` is the link to share (T462, T465).
- The page says, once per run of the companion, when it runs older code than
  Sideco's own, with the command that starts it again (T430).
- The keys sheet of a kanban and a story map holds on a 1440 by 900 screen
  (T318).
- A C4 diagram, level 1 or 2, draws its own shapes: a person is a
  silhouette, a head rising out of its shoulders, a database a cylinder, and
  an external system stands out in grey; the key under an export draws them
  so too. The other kinds keep their box, and the Mermaid C4 is unchanged
  (T445).
- Cards moved to another board come back with one undo, on either board,
  and go again with one redo: the cards are never on no board between two
  undos. `undo --dry-run` names both boards (T442).

### Fixed

- The keyboard stays where it was through a repaint of the page: a renamed
  label, a link row, a reply, a card, the chosen card through a restart (T444,
  T450, T451, T452).
- A thread closed while its answer was being typed kept the answer out of
  sight: the field stays now, its text and caret too, and says the thread
  was closed meanwhile. What is typed in the Notes tab also outlives a
  reload of the tab (T448).
- `sideco show BOARD --lane L` reads a lane of a story map, its stories with
  the activities and steps of their columns; it said the board had no
  columns (T433).

## [0.3.0] - 2026-12-06

### Added

- Two design workshops, drawn as outlined boxes beside the C4 context:
  - `c4-container`, C4 level 2: the containers (`CT`) and databases (`DB`)
    of a system, with level 1's person and systems under their letters
    (T413). A container and a database share one blue and say which they
    are in brackets; a queue is a container. Copy a context's cards, then
    retype its system as a container. A card says its technology as C4
    does, from a `tech:` label: `[Container: Bun]` (T414). Its Mermaid
    export is `C4Container`, the technology in its place (T415). The system
    detailed has no frame yet.
  - `class-diagram`, classes at their simplest: one kind of card, the
    class (`CL`), its detail its properties, one per line (T409). The card
    lists them under its name, from the left, as written: `- id` keeps its
    sign (T410). Its relations are ordinary links, named freely. Its
    Mermaid export is a `classDiagram` (T411).
- On a story map:
  - a band in each activity's colour spans the columns it owns, from its
    own to the one before the next activity (T370);
  - an activity moves with its steps (Shift and an arrow, or a drag) and
    folds with them (its chevron, or `C` then `Z`), and
    `sideco move-col 4-6 2` moves a run of columns in one command (T416);
    the history (T425) and `sideco changes` (T427) tell such a run in one
    line;
  - the lanes take the page's gestures, as a kanban's columns laid across:
    rename, add, move and remove them from the margin, and carry a story
    into another by a drag or by Shift and an arrow (T363).
- A card cited as `#T12` in a detail or a note is a link to it, on the board
  that holds it (T343); typing `#` offers the project's cards, those of the
  board shown first, filtered as you type (T344). A card its board removed
  stays a link, struck through, that says so (T402).
- An image pasted in a detail, a note, a reply or the message to Claude is
  kept beside the journal as `files/<sha>.png` and shown; Claude reads it at
  its path (T345, T346, T347).
- `sideco copy ID… --to-board B` and the menu of the cards chosen copy cards
  to another board, with their detail, labels and the links between them,
  under new ids (T398); the MCP moves and copies cards to another board too
  (T399).
- A link a reply gives brings the page already open to the card, through
  `/w/<id>/go/BOARD/ID`, instead of opening a new tab (T378).
- A focus set by Claude, or a turn handed over, reaches a hidden page as a
  system notification, once the reader allows it (T379).
- `B` then `N` opens the sheet of a new board (T423).

### Changed

- A story map's slices are lanes, the kanban's laid across its columns (T404):
  `lane add`, `lane rm`, `lane move`, `lane L "Name"` and `move --lane` work
  on it, and its own lane `to-sort` (« To sort », « À trier ») stays under the
  others, holding the stories of no lane. Its lanes are drawn as bands once
  there are two. The slices of a journal read as lanes, `slice-0` as
  `to-sort`; the exports say « Lane » (« Couloir »).
- The JSON export is version 3: a story map says its lanes as a kanban does,
  `to-sort` with them, and each story's lane. A version 2 file still loads,
  its slices read as lanes.
- An id is one or two capitals, its prefix, then a number: `CT12` has the
  prefix `CT`, distinct from `C`, each counted on its own (T412). An id is
  given once per prefix in the whole project; the ids of one letter stay as
  they are, with no migration. No prefix starts with `N`, the notes'.
- In `sideco apply`, `\n` between double quotes is a line break, so a
  detail, a note or a reply goes on several lines; `\\n` keeps the two
  characters (T410). It was read as `n`.
- The button that turns on the system notifications says what it is for:
  "Notify me when Claude needs me" ("Me notifier quand Claude a besoin de
  moi"); its tooltip keeps the detail (T420).

### Deprecated

- `slice add`, `slice rm` and `slice rename` still work, as the lane
  commands, for one version: use `lane add`, `lane rm` and `lane L "Name"`.

### Fixed

- An image an agent read in `sideco show`, at its path under `.sideco/`,
  and wrote back in a detail, a note or a reply stays an image (T422).
- `sideco url`, `sideco show` and the reminder give links that a companion
  started before `/go/` serves (T393).
- `E` in the panel of a card writes its detail, as on the card (T405).
- ⌘↵ in an empty reply hands the turn over at once (T407).
- Clicking in a reply no longer scrolls the notes away (T408).
- A column that scrolls keeps no empty room at its head (T421).
- A discussion closed under the pointer lets its card go: no dashed ring
  left on it (T424).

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

[0.7.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.7.0
[0.6.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.6.0
[0.5.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0
[0.5.0-rc.6]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.6
[0.5.0-rc.5]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.5
[0.5.0-rc.4]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.4
[0.5.0-rc.3]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.3
[0.5.0-rc.2]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.2
[0.5.0-rc.1]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0-rc.1
[0.4.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.4.0
[0.3.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.3.0
[0.2.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.2.0
[0.1.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.1.0
