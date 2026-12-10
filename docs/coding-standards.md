# Coding standards

How sideco's code is written. The development cycle that produces it is in
[CONTRIBUTING.md](../CONTRIBUTING.md).

In one line: **a functional core shaped by its domain, an imperative shell of
small objects around it, and the discipline of object calisthenics applied to
both.**

| Part | Rule of thumb |
| --- | --- |
| [CUPID](#cupid) | The properties every change is read against |
| [Paradigm](#paradigm-functional-core-calisthenics-discipline) | Data as types, behaviour as functions, state in a few shell objects |
| [Architecture](#architecture-onion) | Dependencies point inward, to a domain that does no I/O |
| [Domain](#domain-driven-design) | The code speaks the words of the workshops |
| [Event sourcing](#event-sourcing) | Facts are appended once, never rewritten |
| [TypeScript](#typescript) | The compiler proves what it can |
| [Known gaps](#known-gaps) | Where the code is not there yet |

## CUPID

Properties, not rules: a change makes the code more or less of each.

| Property | In sideco |
| --- | --- |
| **Composable** | Small functions with few inputs and no hidden state, so they can be used elsewhere: `apply` folds the journal on the server and on the page; `layoutBoard` draws for the page and for the HTML export; `decide` serves the hub, the CLI and the tests. |
| **Unix philosophy** | One module, one job, said in its header comment. `decide.ts` decides; it never records, draws or sends. |
| **Predictable** | Same input, same output. The domain reads no randomness and no file, and takes time and ids as arguments. Tests are fast and never flaky because of it. |
| **Idiomatic** | Plain TypeScript as its community writes it, run by Bun. No framework, no library that re-implements the language (no fp-ts, no Effect, no classes for data). |
| **Domain-based** | Names come from the workshops, not from the technique: `Board`, `Lane`, `Gesture`, `Turn`, not `Entity`, `Manager`, `Helper`, `Util`. |

## Paradigm: functional core, calisthenics discipline

Two schools pull on a TypeScript codebase:

- **A. Functional first.** Make impossible states impossible, compose
  fallible steps on a railway of `Result`s.
- **B. Object-oriented.** Well-structured objects, kept small by object
  calisthenics.

sideco takes the model from A and the discipline from B. Each concern goes to
the school that serves it best:

| Concern | Choice | Why |
| --- | --- | --- |
| Data | **A**: types (interfaces, discriminated unions), never classes | Events are serialised, replayed and sent to the page: plain data crosses every boundary unchanged. |
| Behaviour on data | **A**: functions, grouped by module | A module is the unit of cohesion; a function that takes the board is as encapsulated as a method on it, and composes better. |
| Expected failure | **A**: a value (`Decision.refused`, `Result`), with one exception inside `decide` | A refused command is a normal outcome the caller must handle; the type says so. |
| Bug | `throw` | An invariant broken is not a path to compose, it is a stop. |
| State with a lifecycle | **B**: a small class in the shell | The hub, the relay and the idle watch own mutable state, listeners and timers: an object hides them behind a few verbs. |
| Size and shape | **B**: object calisthenics, adapted | Short functions, flat control flow and named concepts read the same in either paradigm. |

### Make impossible states impossible

- A value that has kinds is a **discriminated union** on `type` or `kind`, or `event` for an event,
  never a bag of optional fields: an `ElementAdded` cannot lack its element.
- A `switch` on a union handles every kind, so that a new kind breaks the
  build where it is not handled. When each case returns a value, the
  function's return type already checks it; when the cases do things, the
  switch ends with `default: handledAll(value)`
  ([src/domain/handled-all.ts](../src/domain/handled-all.ts)).
- **Parse, don't validate**: input from outside (argv, HTTP, the journal) is
  turned into domain types once, at the edge. Inside, no function re-checks
  what the type already says.
- An identifier that has rules (board id, element id) is a **branded type**
  made by the function that checks those rules. A plain `string` is accepted
  only where any string is.
- `readonly` on what a function receives. Optional fields only when absence
  means something, and that meaning is said in a comment.

### The railway, kept short

A chain of fallible steps returns a `Result` rather than throwing:

```ts
type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };
```

- Use it where **three or more fallible steps** follow one another (parse,
  then resolve, then decide). For one step, an early `return` is clearer.
- The helpers (`ok`, `fail`, `andThen`, `map`) will live in one small module
  of the domain, written with the first code that needs them. No library.
- The error side is domain language: a reason the user can read, not an
  exception class.
- At the shell, the `Result` becomes an HTTP status, an exit code or a message
  on the page. It is never turned back into an exception.

**The exception: `decide` throws its refusals.** Inside `decide`, a rule that
refuses a command throws a `CommandError`. `atCommand` (`src/server/hub.ts`)
tags it with the index of its command in the batch, and the adapter turns it
into the refusal: an HTTP 400 in `src/server/http.ts`, a message in the CLI.
That is a railway with one exit per adapter: no refusal can be forgotten, and the rules read as a list of guards. It stays as it is. New
code at the edges, where a failure has several callers (argv, HTTP), returns
a `Result`.

### Object calisthenics, adapted

Jeff Bay's nine rules, read for a functional core:

| Rule | In sideco |
| --- | --- |
| One level of indentation per function | A guide, not a gate. Early returns and small named functions instead of nesting; a loop over geometry may nest once more rather than be cut into pieces with no name in the domain. |
| No `else` | Kept: return early. A `switch` on a union replaces an `if` chain. |
| Wrap primitives | Kept, as branded types and named unions (`Actor`, `AgentStatus`), not as wrapper classes. |
| First-class collections | Kept: a collection with rules gets its type and its functions (`lanesOf`, `threads`). |
| One dot per line | Read as *don't reach through*: a function takes what it needs, not the workspace to dig into. |
| Don't abbreviate | Kept. `element`, not `el`, outside a one-line lambda. |
| Keep entities small | **A module stays under 400 lines** and does one job: a firm limit, since a reader who sees a large file in pieces misses the function that already does what they add. A function fits on a screen (about 40 lines), with a cognitive complexity of 15 at most: a guide. Biome checks both: the module limit is an error, the function ones are infos, and the number of functions over them in each module may only come down ([tests/function-limits.ts](../tests/function-limits.ts)). |
| Two instance variables at most | Replaced: three parameters at most, beyond that one named object. |
| No getters or setters | For shell objects: *tell, don't ask*, they expose verbs, not their state. For data: not applicable, data is read directly. |

## Architecture: onion

```mermaid
flowchart LR
  subgraph Shell[Adapters]
    CLI[src/cli]
    HTTP[src/server/http.ts]
    File[src/server/journal.ts]
    Web[src/web]
  end
  subgraph App[Application]
    Hub[src/server/hub.ts]
  end
  subgraph Core[Domain]
    Decide[decide, apply, layout, export]
  end
  CLI --> HTTP
  HTTP --> Hub
  Hub --> Decide
  File -. implements Journal .-> Hub
  Web --> Decide
```

| Layer | Holds | May import | Never |
| --- | --- | --- | --- |
| **Domain** `src/domain` | Events, commands, `decide`, the `apply` projection, layout, render, export | Only the domain | `node:`, `bun:`, the DOM, the clock, randomness, I/O |
| **Application** `src/server/hub.ts` | The use case: load, decide, append, notify, all or nothing | Domain, ports | A file path, HTTP, a socket |
| **Adapters** `src/server`, `src/cli`, `src/web` | HTTP, the journal file, the CLI, the page | Application, domain | Each other's insides |

- **Ports are declared by who needs them**, as an interface or a function
  type. The hub takes a `Journal` and a `now: () => Date`; the file adapter
  and the in-memory one used by tests implement `Journal`.
- **The page is an adapter with its own projection.** It imports the pure
  domain to fold the same events (`apply`), never the server.
- **A new dependency points inward or it does not go in.** The rule is data
  in [tests/layers.ts](../tests/layers.ts), and a unit test holds every module
  of `src/` to it.
- **The command line enters the server by two doors.** `src/server/start.ts`,
  which starts it, and `src/server/where.ts`, which only finds where a
  project's boards and companion are. A hook goes through the second alone:
  Claude Code waits for it at each tool call, so it loads no more than it
  needs (T571).

## Domain-driven design

### Ubiquitous language

One concept, one word, in the page, the CLI, the docs and the skill. The
French column is the word of the French interface. Where the code still
uses an older name, the last column says so: the code follows the word when
a card touches it, never the other way round.

| Word | French | Meaning | Older name in the code |
| --- | --- | --- | --- |
| Board | Tableau | One surface that follows a workshop: a kanban, a flow, a story map… | |
| Workshop | Atelier | The model a board follows, as a document follows a template: its card types, their letters, its layout. A board names its workshop; it neither is one nor extends one. | `format`, `board new --format` |
| Grid | Grille | The family of workshops laid out in wide rows and columns that hold the cards: kanban, story map, retro, event storming, impact-effort. | layouts `columns`, `timeline` |
| Diagram | Diagramme | The family of workshops whose cards are placed by their links, until Snap keeps them where they are put: flow, C4. | layout `graph` |
| Snap | Snap | The mode of a Diagram placed by hand: one card dragged, or `sideco place`, and the whole diagram keeps its cards where they are; a link drawn then moves no card. The same word in both languages. | `placing` `hand`, `byHand` |
| Snap Canvas | Snap Canvas | The family, still to come, whose cards are placed freely and held by magnets, as in Figma: the future C4. The same words in both languages. | |
| Card | Carte | What sits on a board; its type comes from the workshop. « Post-it » is an image in the guide, not a term. | `Element`, `ElementAdded` |
| Title | Titre | The words a card shows. | `label` on `ElementAdded`, `ElementRenamed` |
| Detail | Détail | The longer text of a card, under its title. | `ElementAnnotated` |
| Label | Étiquette | A word shared by cards of a project, to sort and find them. | `ElementLabeled` |
| Prefix | Préfixe | The capitals an id starts with, one or two (`C`, `CT`): its kind's. An id is given once per prefix in the whole project; no prefix starts with `N`, the notes'. | `prefix`, `idParts` (T412) |
| Column | Colonne | Where a card sits in a kanban, a retro or a timeline workshop. | `lane`; `col` on a timeline |
| Lane | Couloir | A band across the columns of a story map, holding stories; the story map's own, To sort / À trier, stays under the others. A kanban's column laid the other way: the same commands. A lane that holds a version (v0.6.0) is what a story map calls a slice, « Tranche »: it holds what follows it, as a lane holds its cards, and it is a lane in the page and in the commands, not a concept of its own (Bastien, S485). | `lane`, `LaneAdded`; `SliceAdded` before T404 |
| Link | Lien | A link between two cards; « Relier » is the verb. | `Edge`, `EdgeAdded` |
| Note, thread | Note, fil | A remark on a board or a card, and its replies. | |
| Task | Tâche | A kanban card for work to do. | type `task`, letter `T` |
| Step | Étape | A story map card for a moment of the user's journey, under an activity. | type `task`, letter `T`, before a2c1718 |
| Action | Action | A card for something done: in a flow, a move along the path (letter `F`); in a retro, what the team will try (letter `T`). | flow type `step`, still read and taken by `add` |
| Gesture | Geste | What someone does with the pointer or the keyboard. | |
| Change | Changement | What one command did; Undo takes back a whole change. | `Gesture` in `undo.ts` |
| Session | Session | An agent's conversation, known to the companion. | |
| Turn | Tour | The board handed over between the user and an agent. The button says « Send to Claude / Envoyer à Claude »; it will name more than Claude when other agents come. | `TurnPassed`, `sideco pass` |
| Author | Auteur | Who did it: `human`, `agent` or `system`. « Actor » is only the event storming card type. | `actor` |

Words with two senses, kept apart on purpose: `export --format` is the
format of an export, not a workshop; the letter `T` is shared by the kanban
task and the retro action, one concept under two names: a task moved to a
retro is an action there (S472, D51).

Verbs whose command or event still says something else. The verb is the
word of the CLI, the MCP tools and the page; the code follows it when a card
touches it (S485, from the R4 study of the domain).

| Verb | What it does | Command | Event |
| --- | --- | --- | --- |
| `ungather` | Takes a card out of its group | `ungather` | `ElementScattered` |
| `unresolve` | Opens a resolved note again | `unresolve` | `NoteReopened` |
| `done`, `undone` | Marks a card done, or no longer done | `mark` | `ElementMarked` |
| `retype` | Gives a card another kind, and the next id of its letter | `renumber` | `ElementRenumbered` |
| `rename` (a card), `retitle` (a board) | Changes the title of a card, or of a board: the same word, Title, for both | `rename`, `retitle` | `ElementRenamed`, `BoardRetitled` |

A new concept gets its word here before it gets a type in the code.

### Settled rules

Where two sources disagreed, these won (Bastien, 2026-11-24).

| Rule | What holds | Source |
| --- | --- | --- |
| Ids | An id is unique in the project, one letter per concept, and stable unless a renumbering is asked for (`sideco renumber`). | `tests/unit/formats.test.ts` |
| Letters | A new workshop reuses the kinds that exist first, under their letters, as `c4-container` takes the person, the system and the external of `c4-context`. A single letter only goes to a kind cited often in a sentence and handled in number, as a message or an event; any other kind takes two capitals, its initial first where it can (`CT`, `DB`, `CL`); three for the rarest kinds, once two no longer suffice (`src/domain/ids.ts` takes two until then, D47). A card crosses to another workshop by its letter, the concept, and takes there the kind of that letter, whatever its name: an event storming's `system` X is a C4's `external` (D51). A move keeps its id, a copy takes a new one under the same letter; a letter the other workshop has not is refused, the kinds it takes named. A kind's name is not its concept: `system` is X in an event storming and Y on a C4, `action` F in a flow and T in a retro. A letter a kind gave up stays with its old cards and is never given to another kind. The single letters still free are listed in the test, so that taking one is a decision (S472, D43). | `tests/unit/formats.test.ts` |
| Undo | A column inserted is undone like any other change. A change is never overwritten without saying so: only the human may force it, after a warning. | `src/domain/undo.ts` |

### Aggregates and contexts

- **Board** and **Session** are the aggregates: a command touches one, and
  `decide` checks every rule of that one before any event is emitted.
- **Modelling** (boards, elements, notes, undo) is the core domain. **Agent
  presence** (sessions, turns, tools) is the second. **Layout**, **render**
  and **export** are supporting: pure functions from a board to a scene, an
  SVG or a text, which never decide anything.

## Event sourcing

- **Commands are verbs, events are facts**: `add`, `move` become
  `ElementAdded`, `ElementMoved`, in the past tense.
- **`decide` decides, `apply` folds.** `decide(workspace, command, context)`
  returns events or a refusal and changes nothing; `apply(workspace, event)`
  is the only place a projection changes.
- **Appended once, never rewritten.** The journal is the truth; boards and
  sessions are projections of it, rebuilt at boot. One exception: past 8 MB,
  a start drops from `sessions.jsonl` the tools of the turns no page shows
  (T570, `forTheTrace`).
- **Schema evolution is additive.** A reader ignores what it does not know.
  `upcast` in `journal.ts` is the single point where an old line becomes a
  current event: today it drops what it does not know, and a renamed event
  will be migrated there.
- **Undo is recorded as ordinary events**, each carrying in `undoes` the seq
  of the gesture it takes back.
- **Mutation stays local.** For speed, `apply` folds into the workspace it is
  given; only the owner of a projection calls it: the hub, the page
  store, or a function on a copy of its own, as `digest.ts` does. Nothing
  else holds that object.

## TypeScript

- `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noFallthroughCasesInSwitch`: see [tsconfig.json](../tsconfig.json).
- Biome's recommended rules, plus no `any` and no non-null assertion `!`: a
  value that may be missing is handled, not asserted.
- `import type` for types (`verbatimModuleSyntax`).
- A module starts with a comment saying its job, in a sentence. A function's
  comment says why, or what the type cannot say; never what the code says.
- **Names you can grep.** One concept, one name, defined in one place. No
  `index.ts` that only re-exports: a search for a name lands where it is
  written.
- **No type gymnastics.** No clever conditional, mapped or recursive types
  where a plain union or interface says it: neither the reviewer nor the
  compiler's error message should need a puzzle solved.
- Tests sit in `tests/unit`, `tests/integration` and `tests/e2e`, and are
  named after the behaviour they show, as a sentence.

## Known gaps

The code was not written to this page from its first line. Each gap closes
when a card touches the code around it: the tidying goes in a commit of its
own, just before that card's change (*Tidy first?* in
[CONTRIBUTING.md](../CONTRIBUTING.md)), never in a commit that serves no card.

| Gap | Where | Target |
| --- | --- | --- |
| Ids are branded where they are parsed, still plain `string` in the commands, events and boards | `BoardId`, `ElementId` in `src/domain/ids.ts`, made by `parseCommand` and `slugify`; `Command`, `Recorded`, `Board` take `string` | The same types on those fields, a card at a time; the page builds commands too |
| Switches that do things, not all checked yet | `src/domain/undo.ts`, `src/domain/digest.ts`, `src/web/view.ts`; `apply` and the page's stream are | `handledAll`, or a comment saying the switch is partial on purpose |
| No `Result` type yet | Domain | The small module above, with the first code that needs it |
| Five modules over 400 lines, each capped at its size by an override in `biome.json` | `src/web/main.ts`, `src/web/board-view.ts`, `src/web/messages.ts`, `src/domain/digest.ts`, `src/web/view.ts` | Split by job; a commit that shrinks one lowers its cap, and drops it under 400 |
| Nested `else` chains | `src/web/board-view.ts`, `src/domain/digest.ts`, `src/cli/argv.ts`, `src/web/main.ts` | Early returns |
| One default clock in the domain | `describeSessions` in `src/domain/project-digest.ts` (`now = Date.now()`) | `now` passed by the caller |
