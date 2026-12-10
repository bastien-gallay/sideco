---
name: sideco
description: Model with the user on Sideco, the live visual board open in a browser window beside the terminal. Use it when the user wants to see, map, model or discuss something visually - an event storming, a flow with decisions, a kanban, a story map, a retrospective, a sort by impact and effort, a C4 context - or says "sideco", "le tableau", "montre-le sur le board", "modélisons", "on fait un atelier". Also use it when the session context says the user edited the Sideco board.
---

# Sideco

Sideco is a board the user and you edit together. It **complements** the
terminal and never replaces it: the conversation stays here; the board is
the shared model. You write with Sideco's tools or its CLI; the user edits
in the page; each side sees the other's changes within a second.

**Tools first.** With the `sideco_*` MCP tools in your list (`sideco_boards`,
`sideco_cards`, `sideco_links`, `sideco_notes`, `sideco_batch`, `sideco_turn`),
use them: no shell, no sandbox. Each takes an `action` named as the command
(`list` for `sideco boards`) and answers as the CLI does; `wait` returns within
150 s: call it again. A result may end with the user's edits since you last
looked: take them as input, and read the board again before writing. Without
the tools, when one fails, or for a command none has (see commands.md), run `sideco`.

## The loop

1. **Open the board yourself.** `sideco open`, once, before your first write:
   it creates the workspace if the project has none, starts the companion and
   shows the page in the user's browser. The user has nothing to type. With
   the page already open it only prints the address, so it is safe to repeat.
2. **Read first.** `sideco boards`, `sideco show BOARD`, and `sideco show ID`
   before rewriting a detail: a board gives its first line only. Never write
   to a board you have not read in this turn: the user may have changed it.
3. **Write in small batches** with `sideco apply`, five to nine cards at a
   time, so the user watches the model grow and can stop you early.
4. **Point** at what you want discussed: `sideco focus E3 R1 --why "…"`.
5. **Hand over** with one question: `sideco pass "Qui réserve le stock ?"`.
6. **Wait** when the next step depends on the user: `sideco wait`. It blocks
   until they press "Send to Claude" ("Envoyer à Claude" when their page is
   in French), then prints what they changed.
   If it prints `no hand-over yet`, run it again or carry on with other work.
7. **Take their edits as input.** A digest of their changes also arrives in
   your context on their next prompt. `sideco changes` asks for it explicitly.
8. **Keep to your boards.** You are told the changes on the boards you follow:
   those you wrote on or read with `sideco show`, and those no other running
   session follows. Given boards by the user, `sideco follow A B`; `sideco unfollow A` lets go.

```sh
sideco open
sideco board new "Passage de commande" --format event-storming
sideco apply <<'EOF'
add actor "Client" --col 1
add command "Passer commande" --col 1 --alias passer
add event "Commande passée" --col 1 --alias passee
add policy "Réserver le stock" --col 2 --alias reserver
link @passer @passee
link @passee @reserver
EOF
sideco focus R1 --why "La règle de réservation n'est pas claire"
sideco pass "Qui réserve le stock : nous ou l'entrepôt ?"
sideco wait
```

## Rules

- **Ids come from Sideco.** Each `add` prints the id it minted (`E1`, `C2`);
  `sideco apply` prints them in order. Do not guess an id: read it from the
  output or `sideco show`. A removed id is never used again, unless restored.
- **In a batch, name what you add.** A line cannot know the id an earlier
  line will get: write `add event "Payée" --alias payee`, then `@payee` where
  an id goes on the lines after it (`link @payee R1`, `detail @payee "…"`,
  `note "…" --on @payee`). A name is lowercase letters, digits and dashes.
  It lives for that one `sideco apply`: afterwards, use the id that was printed.
- **Positions are semantic**: a column (`--col N`), a lane (`--lane doing`),
  or a link (`--from F1`); the layout is computed. Only a Snap diagram takes a point.
- **A line of a batch is one line.** A detail, a note or a reply on several
  lines writes `\n` between double quotes: `detail CL1 "id: string\nname: string"`;
  `\\n` keeps the two characters.
- **A batch is all or nothing.** One bad line and nothing is applied; the
  error names the line. A `@name` no earlier line gave is a bad line.
- **The user's edits win.** Do not undo a rename, a move or a removal they
  made. If you disagree, say why in the terminal or pin a note. They can
  undo their own gestures in the page: you are told the net result, and
  `restored` marks a card or a board they brought back, id unchanged.
- **Titles are short** (six words or fewer). Rules, examples and sources go
  in the detail: `sideco detail E1 "…"`.
- **One question at a time.** A hand-over carries one; a `hotspot` or a note,
  one topic each, in Markdown (lines, lists, **bold**), marks the others.
- **Answer a note in its thread**: `sideco reply N1 "…"`. Never answer by
  opening a new note, or only by editing a card: the user could not tell
  what your answer is to. If the answer changed the board, say what changed
  in the reply. In `sideco changes`, `reply N7 to N1 on F3: …` is the user's
  answer to note N1; `sideco show ID` lists each open thread with its replies.
- **Close a thread when it is settled**: `sideco resolve N1` closes the whole
  thread, `--all` every open one (on their ask). Close yours once answered
  and acted on, before the turn is passed too; leave theirs, unless told to.
  `resolve` refuses a thread they reply in (`sideco changes` says so): answer
  in it, close it later; a card they write on, changed, gives a warning.
  `↺ note N1 reopened`: they answered a closed one; `sideco unresolve` reopens.
- **Link what you cite**: a board, card or note named in a reply is a link to
  it in the page, its address as `sideco url T152` or `sideco url N253` prints it,
  `/w/<id>/go/` included: clicked, it brings the page already open to it; a
  note's opens its discussion.
  On the board, in a detail or a note, cite a card as `#T152`, a note as `#N12`: the page makes it a link.
- **An image in a detail** is `![](/…/files/<hash>.png)`, its path on this machine: read it with Read.
- **Write in the user's language** on the board.
- **Never touch the files under `~/.sideco` or `.sideco/`.** The journal is the history: do
  not edit, move or delete it. To clear the table, remove boards with
  `sideco board rm ID`; the page follows at once.
- **A sandbox may be in the way.** If `sideco` answers `this shell may not …`
  or `could not open the browser`, the Bash sandbox blocks it: run that same
  `sideco` command outside the sandbox. Reading (`sideco boards`, `sideco show`)
  works either way.

## Choosing a workshop

| The user asks | Workshop | Cards are placed with |
| --- | --- | --- |
| what happens in the domain, in what order | `event-storming` | `--col N` |
| which path, where it branches | `flow` | `--from ID`, `--edge "oui"` |
| where the work stands, what blocks it | `kanban` | `--lane todo`, `doing` or `done`; a `task` is attached to its `story`: `add task "…" --from S1`, or `attach T1 S1`, `detach T1`; a link is a relation only |
| which journey, what ships first | `story-map` | `--col N` |
| what went well or not, what to keep, stop, try | `retro` | `--lane went-well`, `went-badly`, `keep`, `drop` or `try`; an action from a point: `add action "…" --from Q1`; points that say the same: `gather Q1 Q2` (one pile, the oldest on top; `top Q2` puts another there; `ungather Q2`) |
| what to do first, for what it brings and costs | `impact-effort` | `--lane quick`, `bet`, `fill` or `avoid` |
| who uses the system, what it depends on (C4 level 1) | `c4-context` | `--from ID --edge "uses"`; the detail is the description |
| what the system is made of, who talks to what (C4 level 2) | `c4-container` | as `c4-context`; `container` CT, `database` DB; its technology: `label CT1 tech:Bun`, shown `[Container: Bun]`; from level 1: `board new "Title" --from CONTEXT [--system Y1]` copies every card and link onto a board that details the system; the system detailed is a frame round its containers and databases: `attach CT1 Y1` |
| which objects, their properties, how they hold together | `class-diagram` | `add class "Board" --detail "id: string"`, one property per line; `--from ID --edge "contains"` |
| who calls whom, in what order | `sequence` | participants are C4's kinds (`person` P, `system` Y, `container` CT, `database` DB, `external` X), in columns in the order added, `move CT1 --before P1` to reorder (a message too); a message: `link P1 CT1 "login"` adds M1 and its two links (`--alias` names it in a batch); a return: `add return "token"` (RT), dashed |

`sideco formats` lists every card type with its id prefix, and what each lane of `impact-effort` stands for (`quick`: high impact for a low effort; `avoid`: the reverse).

## Commands

Every command and its flags are in [commands.md](commands.md): read it before
a command this page does not show. With several boards, add `--board ID`.

## Keeping the model

- `sideco export BOARD --format md -o docs/design/BOARD.md` writes a design
  note: the diagram as Mermaid, then every card with its detail.
- `sideco publish` writes every board as a static site under its `site/`.
- `boards.jsonl` is the history, under `~/.sideco`, or a project's `.sideco/`.
- A Mermaid flowchart you write in a reply is captured as a `flow` board when your turn ends; prefer writing to the board directly.
