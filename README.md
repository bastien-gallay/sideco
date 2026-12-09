# Sideco

[![CI](https://github.com/bastien-gallay/sideco/actions/workflows/ci.yml/badge.svg)](https://github.com/bastien-gallay/sideco/actions/workflows/ci.yml)

**Turn your coding agent's walls of text into a conversation you can see and reshape.**

A live, structured board beside the terminal: the agent lays out a flow, a backlog or an event storming; you answer right on the card in question; one click hands the turn back, and the agent reads what you changed. Local and MIT. Claude Code, and other agents through MCP (agy: `sideco setup agy`; Cursor: `sideco setup cursor`).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/sideco-loop-dark.gif">
  <img alt="A terminal, with its prompt field, beside the board. Claude has written four cards of an event storming; it adds two, asks who reserves the stock, and waits. In the page, one card is renamed and Send to Claude is clicked: the terminal shows the rename, and Claude adds a hotspot. A second prompt, typed in the terminal, asks for the work as a kanban: Claude creates the board and fills its three columns" src="docs/img/sideco-loop.gif">
</picture>

<sub>Filmed: you prompt in the terminal as before and answer on the board. The page and the commands are the real ones; the terminal is redrawn from what Claude receives.</sub>

> [!NOTE]
> Early: version 0.5.0-rc.6, for one person per workspace, with one or more Claude Code sessions. [Tell me what breaks](https://github.com/bastien-gallay/sideco/issues).

## Install

You need Claude Code and [Bun](https://bun.sh) 1.4 or later, on macOS or Linux (Windows is untried). Claude Code installs the plugin straight from GitHub, no clone needed:

```sh
claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Run it in your terminal, not inside a session. `claude plugin list` then shows `sideco`. [What it adds to your machine](#on-your-machine) is listed below.

### Without Bun: one binary

Each release carries Sideco as one file a system runs on its own: `sideco-darwin-arm64` (a Mac with an Apple chip), `sideco-darwin-x64`, `sideco-linux-x64`, `sideco-linux-arm64` and `sideco-windows-x64.exe`, with their `SHA256SUMS`. Take yours from the [releases](https://github.com/bastien-gallay/sideco/releases), make it executable, and put it on your `PATH`:

```sh
curl -fsSL -o sideco https://github.com/bastien-gallay/sideco/releases/latest/download/sideco-darwin-arm64
chmod +x sideco && mv sideco ~/.local/bin/ && sideco --version
```

It holds the command line and the companion, the page included: `sideco open` in a project shows its board. The plugin for Claude Code, its skill, hooks and MCP server, still runs on Bun.

The binary is not signed yet. Downloaded by a browser on macOS, Gatekeeper refuses it the first time: in the Finder, Control-click it (or right-click), choose Open, then Open again; or run `xattr -d com.apple.quarantine sideco`. Downloaded with `curl`, as above, it is not held back.

## Your first board

In any project, start Claude Code and ask:

```text
Let's model the checkout flow on the Sideco board
```

Claude creates the workspace (its folder under `~/.sideco`, nothing in the project), starts a local server and opens the board in your browser, at `http://127.0.0.1:4747/w/<id>`: one companion serves every project, each under its own address, and `http://127.0.0.1:4747` lists them. The cards appear as Claude writes them. There is nothing else to launch. Claude runs the `sideco` commands this page names; ask for one in plain words, or [type it yourself](docs/guide.md#the-commands).

## One turn of the loop

You edit the board yourself: add, rename, drag, link, answer in a card's thread, undo. One click on **Send to Claude** hands the turn back. Each card shows what waits on it, and what Claude just changed:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/sideco-marks-dark.png">
  <img alt="Three cards, enlarged. A number in the corner: notes to answer. Three lines in the corner: a detail to read. A blue outline: Claude just changed it" src="docs/img/sideco-marks.png">
</picture>

| When you send, Claude | It reads your changes |
| --- | --- |
| waits for you | At once: the click wakes it |
| is working | After its current action |
| had stopped before the page was open | At your next message in the terminal |

## Workshops

Ask for one by its name, or let Claude choose from your question.

| Workshop | The question it asks |
| --- | --- |
| Event storming | What happens in the domain, in what order? |
| Flow | Which way do we go, and where does the path split? |
| Kanban | Where is the work, and what blocks it? |
| Story map | Which journey, and what do we ship first? |
| Retrospective | What do we keep, stop and try? |
| Impact / Effort | What do we do first, for what it brings and what it costs? |
| C4 context | Who uses the system, and what does it depend on? |
| C4 containers | What is the system made of, and who talks to what? |
| Classes | Which objects, with which properties, and how do they hold together? |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/sideco-two-workshops-dark.png">
  <img alt="Two boards in Sideco, cut by an oblique line. On the left an event storming of an ordering domain: Claude waits for you to send, and the two cards it just changed are outlined. On the right a flow: Claude asked on a decision how many attempts before blocking the card, and your answer sits in the thread with a field to reply" src="docs/img/sideco-two-workshops.png">
</picture>

<sub>An event storming and a flow, cut side by side. On the flow, Claude asked a question on a card and the answer sits in its thread.</sub>

To show a board to your team, export it to Markdown, HTML, SVG, Mermaid, JSON or an Excalidraw drawing, or let `sideco publish` turn every board into a static site. To let them write on it, [share it](docs/guide.md#share-a-board) behind Cloudflare Access. [Each workshop has its picture in the guide](docs/guide.md#workshops), and [how a task joins its story, a container its system and a point its pile](docs/guide.md#tasks-frames-and-piles).

## On your machine

- **What is installed.** A skill, an MCP server (`sideco mcp`) that Claude Code starts, and hooks that run a local command on the events of a session: that is how the board shows what Claude does and how your edits reach it. Outside a Sideco workspace they exit at once.
- **What keeps running.** A server on `127.0.0.1` only, which refuses requests from another origin and stops by itself 5 minutes after the last page and session leave. At the end of a turn, even one cut short by an API error (the machine going to sleep, say), at a session's start, and once Claude Code says it is idle, one hook stays parked for 12 hours at most, to wake Claude when you send, whether the page is open or not. With the lid closed, a send reaches Claude at the Mac's next maintenance wake, about every 16 minutes, and at once when the lid opens.
- **Where your data goes.** Sideco sends nothing anywhere and has no telemetry. What Claude reads of a board goes where the rest of your Claude Code session goes.
- **Where it is kept.** Every change is an event in an append-only log, `boards.jsonl`, kept under `~/.sideco` in a folder of the project's own (`sideco data` lists them, `--relink` finds a moved project again); undo, redo and the board's history come from it. To commit it with the code, make a `.sideco/` folder in the project before its first board, or run `sideco data --move`: a project that has one keeps its log there. One writer at a time: two people who edit it each on their side get a merge conflict, which Sideco names by its line until one side is kept. A git worktree of the project shares its boards, wherever it is placed.

## If something goes wrong

Ask Claude in plain words, or name the command.

| What you see | What to do |
| --- | --- |
| Claude answers in the terminal and no board opens | Name it: *"on the Sideco board"*. If nothing changes, start Claude Code again and check that `claude plugin list` shows `sideco` |
| The page did not open | Ask Claude to run `sideco url`: it prints the address to open, `http://127.0.0.1:4747/w/<id>` unless that port was taken |
| Claude reports `this shell may not connect to the companion` | Claude Code's sandbox blocks local connections: let Claude run the command outside it, or [allow them once](docs/guide.md#with-claude-codes-sandbox) |
| `sideco: Sideco runs on Bun 1.4 or later, not found` | Install [Bun](https://bun.sh), then start Claude Code again. An older Bun is not detected: check with `bun --version` |
| The board is stuck or out of date | Ask Claude to run `sideco stop`, then `sideco url`: the server starts again from the same log |
| You want it gone | `claude plugin uninstall sideco@sideco`; `~/.sideco`, and the `.sideco/` folder of a project that has one, are yours to keep or delete |

Anything else: [open an issue](https://github.com/bastien-gallay/sideco/issues), with the output of `sideco status`.

## Learn more

| Document | What is in it |
| --- | --- |
| [Start](docs/start.md), [en français](docs/start.fr.md) | Your first board, step by step |
| [Install](docs/install.md), [en français](docs/install.fr.md) | Install, check, update and remove Sideco |
| [Guide](docs/guide.md) | Other ways to install, the gestures of the page, every workshop, the commands, the sandbox, known limits |
| [Guide détaillé](docs/guide.fr.md), in French | The same and more: the full CLI, labels, search, the data format |
| [Contributing](CONTRIBUTING.md) | How to work on Sideco, with links to the coding standards and the PRD |

The code is under the [MIT](LICENSE) license.
