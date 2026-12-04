# Sideco commands

Every `sideco` command and its flags, for the [skill](SKILL.md). An MCP tool's
`action` takes the name of the command it stands for.

```text
sideco boards      sideco show [BOARD] [--lane L | --col N] [--brief] [--notes]   (a part: its first line says so)
sideco show ID                      (one card: where it is, its links, its threads)
sideco board new "Title" [--format F] [--id ID]   sideco board rm ID (removes the board; its history stays)   sideco retitle "Title" (its id stays)
sideco add TYPE "Title" [--col N | --lane L] [--before ID] [--from ID [--edge "label"]] [--detail "…"]
sideco rename ID "Title"            sideco detail ID "Text"
sideco move ID --col N | --lane L [--before ID] (--before alone: before that card, in its cell)   sideco move ID… --to-board B [--lane L] (to another board under their ids, as done cards to an archive)   sideco archive [--board B] --to ARCHIVE [--dry-run] (the done cards in one gesture; one linked to a card still open stays, named with why)   sideco copy ID… --to-board B [--lane L] (a copy there under new ids, printed with the ids copied, and the links between them; the cards and their notes stay)   sideco place ID X Y   sideco placing hand|auto   # flow, C4: the card at that point, the whole diagram Snap (by hand, links move nothing); auto gives it back to its links, places kept
sideco rm ID   sideco insert-col N   sideco rm-col N (empty)   sideco move-col FROM TO (with its cards; FIRST-LAST TO moves a run, as an activity with its steps)   sideco renumber ID [NEW] (a new id for a card, the next of its prefix by default, one or two capitals; its links and notes follow)   sideco renumber --all [--dry-run] (every card under a former letter, or whose id another board keeps)   sideco retype ID TYPE [NEW] (a card takes another kind, and the next id of its letter) · renumber and retype are yours: the page has no gesture for them
sideco lane L "Name" (names it here) · lane hint L "What it stands for" · purpose "Its own question?" · plan: axis x|y "Name" [Low] [High] ("" gives the workshop's back) · kanban, retro: lane add "Name" [--before L] · lane rm L · lane move L [--before L] · story map: the same lane commands, lanes across its columns (lane add "Lot 1" above to-sort, « To sort », where a story of no lane is) · move ID --lane L / add story … --lane L (a story to a lane, its column kept)
sideco done ID   sideco undone ID   sideco undo|redo [--dry-run] (your own last gesture, named; never the human's)
sideco attach ID PARENT (a task to its story: its parent, not a link)   sideco detach ID   sideco view folded|plain (a kanban: each story with its tasks under it, or the cards in their order)
sideco link SRC DST ["label"] [--undirected | --directed] (no direction: a plain relation, no arrow)   sideco unlink SRC DST   (link again: renames the link, its direction kept)   sideco reverse SRC DST (turns the link round, its name kept)   sideco relink SRC DST --from ID | --to ID (moves one end of the link to another card, its name kept)
sideco focus [ID…] [--why "…"]      (no id clears the focus) · the user points too, by F in the page: `sideco changes` tells you `focus on E3: …`, or `focus lifted`
sideco note "Text" [--on ID | --on SRC>DST] (opens a thread, on the board, one card or one link; a link's notes follow it) · reply N1 "Text" · resolve N1
sideco apply [FILE]   (a batch of the lines above, stdin by default; add … --alias NAME, then @NAME below; in "double quotes", \n is a line break, \\n the two characters)
sideco changes                      sideco pass ["question"] [--to agent [--for SESSION]] (to another session)      sideco wait [--timeout SECONDS]
sideco label ID type:bug @name · unlabel ID L (labels shared by every board; `sideco labels [KEY]` lists them) · sideco relabel OLD NEW (a label renamed on every card of every board) · sideco colour KEY blue|green|purple|orange|teal|pink|olive|grey|auto (the colour of every label of a key, on every board) · sideco find WORDS (cards holding every word, all boards) · sideco follow BOARD…                sideco unfollow BOARD…        (the boards whose changes you are told) · sideco sessions · sideco session name "Name" (with another session on the project, so the page tells you apart)
sideco export [BOARD] --format md|html|svg|mermaid|json|excalidraw [-o FILE] [--lang L]   sideco import FILE [--id ID] (a model.json, as export --format json writes it)
sideco publish [--out DIR] [--lang L]     sideco status     sideco url [BOARD | ID]   sideco open     sideco stop (the companion, every project)   sideco close (this project alone)   sideco statusline [--install] (its address in Claude Code's status line)
```

With several boards, add `--board ID` to a command, or start a batch with
the `board new` line that creates it.
