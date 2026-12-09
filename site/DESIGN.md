---
name: sideco.dev
description: The website of Sideco, a live board beside your coding agent. Dark graphite or light paper, hairlines, one blue.
colors:
  primary: "#6cb6ee"
  primary-strong: "#8fc8f3"
  primary-ink: "#06121c"
  graphite: "#0b0c0e"
  graphite-raised: "#111317"
  graphite-sunk: "#08090b"
  hairline: "#1e2228"
  hairline-strong: "#2b3038"
  text: "#e9ebee"
  text-muted: "#a0a7b2"
  text-faint: "#7d8591"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.1rem, 4.4vw, 3.4rem)"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 3.4vw, 2.6rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 600
    letterSpacing: "-0.015em"
  lede:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.05rem, 1.5vw, 1.2rem)"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "\"ss01\", \"cv11\""
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
  mono:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.8
rounded:
  xs: "4px"
  inset: "7px"
  sm: "8px"
  md: "10px"
  lg: "12px"
spacing:
  xs: "0.5rem"
  sm: "1rem"
  md: "1.75rem"
  lg: "2.5rem"
  xl: "4rem"
  gutter: "clamp(1.25rem, 4vw, 2.5rem)"
  section: "clamp(5rem, 10vw, 8rem)"
components:
  button-copy:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.inset}"
    padding: "0.55rem 0.9rem"
  button-copy-hover:
    backgroundColor: "{colors.primary-strong}"
  button-ghost:
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.45rem 0.85rem"
  button-ghost-hover:
    backgroundColor: "{colors.graphite-raised}"
  command-bar:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0.4rem 0.4rem 0.4rem 1rem"
  terminal-block:
    backgroundColor: "{colors.graphite-sunk}"
    textColor: "{colors.text}"
    typography: "{typography.mono}"
    rounded: "{rounded.md}"
  window:
    backgroundColor: "{colors.graphite-sunk}"
    rounded: "{rounded.lg}"
  window-bar:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.text-faint}"
    height: "2.4rem"
  workshop-tab:
    textColor: "{colors.text-muted}"
    rounded: "{rounded.sm}"
    padding: "0.8rem 1rem"
  workshop-tab-selected:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.text}"
  panel:
    backgroundColor: "{colors.graphite-raised}"
    rounded: "{rounded.lg}"
    padding: "1.75rem"
---

<!-- markdownlint-disable-next-line MD025 -->
# Design System: sideco.dev

This file documents the website **sideco.dev** only: the static page built
from `site/` by `scripts/build-site.sh`. It does not describe Sideco's own
page (the board app in `src/web`), which keeps its own look and must not
inherit these tokens or rules.

## Overview

<!-- markdownlint-disable-next-line MD036 -->
**Creative North Star: "The Instrument Beside the Terminal"**

The site belongs to the canon of developer agent tools: a near-black
graphite ground, hairline borders, a single sans with a mono reserved for
what you type, and one accent, Sideco's blue. The chrome stays grey and
quiet so that the real captures, framed as windows, carry the page. The
board is shown working, never illustrated, and the page borrows its forms
rather than a generic tool's: the Sideco mark on every window bar, the
blue outline of what Claude just changed, the turn bar where words for
Claude sit beside a blue button.

Density is calm: one column of reading width for prose, wide frames for
captures, long vertical breaths between sections. Structure comes from
1px lines rather than filled boxes; most sections have no container at
all, only a heading block, then content ruled by hairlines.

**Key Characteristics:**

- Dark or light, as the system says: graphite or paper ground, three surface steps, two hairline weights.
- One accent, blue, for the primary action, prompts, the selected state and focus.
- Geist for words, Geist Mono only for commands, prompts and step numbers.
- Real captures inside window chrome: the Sideco mark, a title, no other colour. Each is taken in both themes and shown in the page's.
- Flat by default; shadow only under the hero window and the command bar.

## Colors

A graphite scale with a faint cool cast, lit by a single sky blue. The
site follows the system's setting (`prefers-color-scheme`, S493): in
light, the same roles take a paper scale and a deeper blue, below. The
names keep the dark take's words; each role is the same in both.

| Role | Dark | Light |
| --- | --- | --- |
| `primary` | `#6cb6ee` | `#1d6aab` |
| `primary-strong` | `#8fc8f3` | `#15568d` |
| `primary-ink` | `#06121c` | `#ffffff` |
| `graphite` (ground) | `#0b0c0e` | `#f7f8fa` |
| `graphite-raised` | `#111317` | `#ffffff` |
| `graphite-sunk` | `#08090b` | `#eef0f3` |
| `hairline` | `#1e2228` | `#e1e4e9` |
| `hairline-strong` | `#2b3038` | `#c9ced6` |
| `text` | `#e9ebee` | `#14171c` |
| `text-muted` | `#a0a7b2` | `#4b5260` |
| `text-faint` | `#7d8591` | `#646b78` |

Every text colour reads at 4.5:1 at least on the three grounds of its
take. The hero film is dark in both: it is a capture, inside its window.

### Primary

- **Sideco Blue** (`primary`): the only accent. Fills the one primary
  action (the copy button of the install command); colours the `$` and
  `>` prompts, links, step numerals, the selected workshop name, the
  active tab underline and the focus ring. It also starts the line that
  joins the three steps of the loop.
- **Sideco Blue, lit** (`primary-strong`): hover state of the primary
  action and of links.
- **Blue Ink** (`primary-ink`): text on a blue fill. Never used as a surface.

### Neutral

- **Graphite** (`graphite`): the page ground, also the `theme-color` of each take.
- **Graphite, raised** (`graphite-raised`): one step up. Window bars,
  captions, the command bar, the selected workshop tab, inline code, the
  first-board panel, ghost button hover.
- **Graphite, sunk** (`graphite-sunk`): one step down. Inside of windows
  and terminal blocks, where captures and commands sit.
- **Hairline** (`hairline`): section rules, table rows, the nav border,
  window bar dividers.
- **Hairline, strong** (`hairline-strong`): the edge of anything you can
  act on or look into: command bar, ghost button, windows, terminal
  blocks, the turn bar's field.
- **Text** (`text`), **Muted** (`text-muted`), **Faint** (`text-faint`):
  headings and emphasis; body copy and descriptions; captions, metadata,
  table headers, window titles. Faint holds about 5:1 on the ground.

### Named Rules

**The One Blue Rule.** Blue is the only hue in the chrome. A second
accent, a gradient wash or a coloured section band breaks the world;
colour beyond the blue lives only inside the captures and the brand mark.

**The Board's Forms Rule.** When the page needs a motif, it takes one
from the board it shows, with the meaning it has there: the blue outline
says Claude just changed something, so it lands on the hero film and
nowhere a visitor's own gesture changed things. No squared paper, no
window dots, no device chrome.

**The Mark Is Not the Palette Rule.** The Sideco mark (a dark blue square
with orange and pale yellow tiles, drawn in the SVG sprite) is an identity
asset. Its orange and yellow never leave the mark.

## Typography

**Display Font:** Geist (with ui-sans-serif, system-ui)
**Body Font:** Geist, with stylistic set `ss01` and `cv11` on
**Label/Mono Font:** Geist Mono (with ui-monospace, SF Mono, Menlo), ligatures off

**Character:** one neo-grotesque doing all the talking, tightened as it
grows; the mono appears only where the reader would type or read output.

### Hierarchy

- **Display** (`display`): the hero headline only, at most 21ch wide,
  balanced wrap.
- **Headline** (`headline`): one per section, inside a 44rem head block,
  followed by a muted paragraph at 1.075rem.
- **Title** (`title`): step names, the "first board" panel, the send
  table title; fact terms use the same weight at 1.05rem.
- **Lede** (`lede`): the one line under the hero headline, muted, 40rem wide.
- **Body** (`body`): muted by default; text colour for emphasis and quotes.
  Step text is held to 34ch, facts to 34rem.
- **Label** (`label`): buttons, tabs, nav links (0.9rem, muted). Captions
  and metadata drop to 0.8 to 0.85rem in faint.
- **Mono** (`mono`): terminal blocks at 0.825rem, line height 1.8; the
  command bar and prompt at 0.85rem; inline code at 0.875em in a hairline
  chip; step numerals at 0.8rem.

### Named Rules

**The Typed Text Rule.** Mono marks what the reader types, pastes or
reads from a machine: commands, prompts, file names, numerals of the
loop. Prose, labels and headings are never mono.

**The Tight Display Rule.** Letter-spacing tightens with size: -0.035em
display, -0.03em headline, -0.015em title, 0 below.

## Layout

One centred wrap, 72rem of content plus a fluid gutter (`gutter`) on each
side. Everything is left-aligned, the hero included. Sections open with
`section` space above them and no divider; the last section closes with
the same space before the footer rule.

Recurring grids:

- The loop: three equal columns, 2.5rem apart, joined by a 1px line
  running from blue into the strong hairline.
- Label and content: a fixed left column (18rem for the send table, 20rem
  for the workshop list) beside a fluid one, 2.5rem apart.
  The send table's condition, which the eye runs down, is in the text
  colour; what follows from it is muted.
- Facts: two columns ruled by hairlines, a vertical rule between them,
  no boxes.
- Install: commands in 1.35fr beside the first-board panel in 1fr, 4rem apart.

The workshop window is sticky (5.5rem from the top) while its list scrolls.
The nav is sticky, 3.75rem tall, graphite at 86% with a 12px blur.

Responsive: at 60rem the nav tightens its gaps and every two-column grid stacks;
the workshop list turns into a horizontal row of bordered pills, its
questions hide and the window shows the question as a caption. At 40rem
the nav's links take a row of their own under the brand, at 0.8rem,
spread across, the loop becomes a vertical line with numerals on it, facts stack, the
command bar goes full width and drops its "Copy" label, and the hero
window runs edge to edge without radius or side borders.

## Elevation & Depth

Flat, with depth carried by surface steps (sunk, ground, raised) and
hairlines. Two shadows exist, both on objects that sit above the page.

### Shadow Vocabulary

- **Hero lift** (`0 2px 4px rgb(0 0 0 / 0.4), 0 40px 80px -32px rgb(0 0 0 / 0.9)`):
  the hero window only.
- **Command lift** (`0 1px 0 rgb(255 255 255 / 0.04) inset, 0 12px 32px -16px rgb(0 0 0 / 0.8)`):
  the install command bar, a top light edge and a short drop.

### Named Rules

**The Hairline Before Shadow Rule.** Separate with a 1px line or a
surface step first. A shadow is reserved for the single object the
first viewport points at.

## Shapes

Gently rounded rectangles in three tiers, nested concentrically:
controls at `sm`, command surfaces (command bar, terminal block) at `md`,
windows and panels at `lg`. A control set inside a command surface uses
`inset`; inline code and the focus ring take `xs`. The stylesheet names
each as `--radius-<tier>` and writes no other radius. Circles appear only
for step numerals.

The hero stands on the plain ground: no grid, no pattern.

## Components

### Buttons

- **Primary (copy):** blue fill, blue ink, label weight 600, `inset`
  radius. Hover lifts to `primary-strong`; press scales to 0.96. On
  copy, the icon swaps to a check and the label reads "Copied" for
  1.6s. There is one filled button per viewport: the hero's, and the turn bar's at the end.
- **Ghost:** strong-hairline border, text colour, `sm` radius, GitHub
  icon at 1rem. Hover: border to faint, fill to raised.
- **Arrow link:** text-colour label, then an arrow that slides 3px on hover. The secondary action of the hero:
  "Try it in your browser", to the demo's root (`https://demo.sideco.dev/`,
  never a `/w/` address, which can change), so the loop can be tried
  before anything is installed.
- **Icon copy (terminal):** 2rem square, raised, strong hairline;
  turns blue once copied.

### Command bar

The install command as a surface: raised fill, strong hairline, `md`
radius, a blue `$`, the command in mono scrolling horizontally without a
scrollbar, the primary copy button flush right.

### Window

Every capture sits in a window: `lg` radius, strong hairline, sunk
inside, a 2.4rem raised bar with the Sideco mark at 1rem and a faint title, and
an optional raised caption under a hairline. A moving capture carries a
Pause / Play control at the right of the bar: a small hairline control
(`inset` radius, 0.75rem, muted) that holds the film where it is. A flat variant uses the
lighter hairline for supporting strips. The hero window rises 24px out of
a 6px blur over 1.1s on load, then, once settled, takes the board's fresh outline: 3px
blue, 2px out, fading over 2.4s, as a card does when Claude changes it.

A capture is shown 1:1, never shrunk: a card reads as it does in the
page. Each is cut from the board at twice its size, to at most the
740×440 stage, without cutting a card (`scripts/site-pictures.ts`). A
window narrower than its capture pans it. The hero is a film, WebM and
MP4 at twice its 1150px, its first picture as poster
(`bun scripts/loop.ts --site`). On a phone it shows a still of one card,
its thread and Send to Claude instead, with no Pause control, and
fetches neither film nor poster.

### Workshop tabs

A vertical tablist: each item is a name over its question. At rest,
muted with no border; hover raises it; selected, it gains the raised fill
and strong hairline, and its name turns blue. Switching cross-fades the
capture through an 8px blur at 0.35s.

### Turn bar

The board's own bar for handing the turn back, under "Your first board":
a sunk field with a strong hairline and `inset` radius holding the prompt
in mono after a blue `>`, and beside it the filled blue copy button of the
command bar. The button copies the prompt; it is the page's last filled
control, a viewport away from the hero's.

### Underline tabs

Install methods: label buttons on a hairline; the selected tab takes a
1px blue underline and text colour.

### Terminal block

Sunk surface, strong hairline, `md` radius, mono at 1.8 line height,
non-selectable blue `$` prompts, icon copy button at the top right.

### Navigation

Sticky bar: brand mark and lowercase "sideco" wordmark, muted links that
turn text-colour on hover, the GitHub ghost button on the right.

### Motion

One easing everywhere, `cubic-bezier(0.16, 1, 0.3, 1)`, at 0.2s for
state changes and 0.25 to 0.35s for movement; the hero's fresh outline
alone fades with the board's ease-out over 2.4s. Under reduced motion every
animation and transition stops and the hero film waits on its first
picture until Play.

## Do's and Don'ts

### Do

- **Do** frame every product capture in the window component, with a
  title naming what it shows.
- **Do** show a capture at the size of the page: crop it, never scale it
  down.
- **Do** keep a single filled blue control per viewport; everything else
  is ghost, link or tab.
- **Do** separate content with 1px hairlines and surface steps before
  reaching for a box or a shadow.
- **Do** set commands in Geist Mono with a blue `$` prompt and a copy button.
- **Do** keep prose in muted and reserve text colour for headings,
  emphasis and quoted prompts.
- **Do** keep the focus ring: 2px blue outline, 3px offset.

### Don't

- **Don't** introduce a second accent; terracotta in particular is
  excluded by the owner.
- **Don't** use Geist Mono for headings, labels or body prose.
- **Don't** centre the hero or set the headline over a row of feature cards.
- **Don't** draw the board as an illustration or mock-up; show a real capture.
- **Don't** bring back window dots, a hero grid or any chrome the board
  itself does not have.
