# How Sideco checks its accessibility

Every gesture of the page has a keyboard equivalent, and no information is
carried by colour alone ([PRD](PRD.md), Q7). This page says how that is
checked, and keeps the dated log of the audits with the cards they led to.

| Layer | What it catches | Who | How often |
| --- | --- | --- | --- |
| [Tests](#tests) | A role, a name or a focus removed by mistake | The end-to-end suite, in CI | Each change |
| [Automated audit](#automated-audit) | WCAG 2.x A and AA failures, best practices | A session, on a test companion | Each minor version |
| [Keyboard walk](#keyboard-walk) | A gesture the keyboard cannot reach, a lost focus | A session, keyboard only | Each minor version |
| [VoiceOver pass](#voiceover-pass) | What a screen reader really says | A person, in Safari | When the page changes what it announces |

## Tests

The end-to-end tests in Chrome (`tests/e2e/companion.test.ts`, about 200
checks) reach the page by roles and accessible names, and read its `aria-*`
attributes: a role, a name or a focus removed by mistake fails them. They
prove that an attribute is there, not what a screen reader makes of it:
that is the [VoiceOver pass](#voiceover-pass). The unit tests of the keys
sheet (`tests/unit/keys-sheet.test.ts`) hold what the sheet (`?`) tells.

## Automated audit

1. Start a test companion, never the one in use: its own home and port.

   ```bash
   SIDECO_HOME="$(mktemp -d)" sideco serve --port 4797
   ```

2. Open the page and bring it to each state worth auditing: an empty board,
   a full kanban, the reading sheet, the Notes tab, the board palette, a
   dialog, the list of cards to cite (`#`).
3. Run [axe-core](https://github.com/dequelabs/axe-core) 4 in each state,
   with the WCAG 2.x A and AA rules and the best practices.
4. A real defect gets a card, one each, under a story of the version. A rule
   set aside, or accepted as it is, is written in that story with its reason.

⚠️ How axe was put into the page in 0.5 was not recorded; any way that runs
it in the page's own document will do (a browser extension, or a script
injected by the browser driver).

Lighthouse is not needed: its accessibility score runs axe.

## Keyboard walk

With the mouse put aside, take each gesture the version delivered: reach it
by Tab or by its key, do it, then leave it with Escape. Check that the focus
is always visible and comes back where it was. The keys are those of the
sheet (`?`); a key missing from the sheet is a defect too.

## VoiceOver pass

Done by a person, in Safari, the browser Apple pairs with VoiceOver.
The steps and the points to listen to are in the detail of the card T72 of
the backlog, so the next pass starts from there.

- Start and stop: ⌘F5 (fn⌘F5 on a laptop). VO is ⌃⌥.
- Tab and ⇧Tab follow the keyboard; VO → and VO ← read the next or previous
  element; VO U opens the rotor (headings, links, landmarks).
- A screenshot of the caption panel (VoiceOver Utility › Visuals) is enough
  as a report.

## Audit log

| Date | Version | Code | Layers | Found | Cards | Delivered |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-07 | 0.5 | `c50d65e` | Automated audit (8 states), keyboard walk | 5 defects | S471: T556 to T560 | `5503915` |
| ⚠️ to do | 0.5 | | VoiceOver pass | | T72 | |

**0.5, set aside:** axe's `label-content-name-mismatch` on the cards. Each
word visible on a card is in its accessible name, which begins with its
title.

**0.5, accepted as it is:** axe's best-practice rule `region`, raised only
while the list of cards to cite is open: that list is added to the body,
outside the landmarks.

<sub>Source: the audit of 2026-12-07 (eng-ui, notes N535 to N537 on T72), the
story S471 and its tasks, `git log` for the commits.</sub>
