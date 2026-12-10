# A project, one workshop after another

One project followed from the first question to the model of its data: an app to
order a coffee ahead. Each board answers its workshop's question, and each
step to the next shows a gesture of Sideco.
En français : [Tutoriel](tutorial.fr.md).

The boards are the seed of the [public demo](https://demo.sideco.dev/). To
have them in a project of yours, click **Start with Coffee shop** on its empty
home page, or run `sideco init --template coffee` in its folder, then
`sideco open` there: init prints the address too, and `sideco url` says it
again. The template leaves out the boards' notes.
`sideco apply demo/seed.sideco`, from a clone of the repository, writes them
whole.

## 1. What happens when a coffee is ordered ahead?

An **event storming**: a customer orders ahead, the order is placed, the
payment service, Beanbank, accepts or refuses it, a paid order joins the
barista's queue, the drink is ready, the customer picks it up. A hotspot asks
what happens when nobody does.

![The event storming of ordering ahead](img/coffee/1-coffee-events.svg)

**The gesture**: answer the hotspot in its thread, in the `Notes` tab, then
**Send to Claude**. Claude reads what you changed, card by card.

## 2. Who uses it, and with what?

A **C4 context**: the customer and the barista use the order-ahead app, which
asks Beanbank for each payment.

![The C4 context of the app](img/coffee/2-coffee-context.svg)

**The gesture**: the customer and Beanbank are copied from the event storming,
`sideco copy P1 X1 --to-board coffee-context`. On the context, the actor is a
person and the outside system an external one: a card takes, on another
workshop, the kind of its letter.

## 3. What is the app made of?

A **C4 container diagram**: a mobile app and a barista screen talk to an order
API, which keeps the orders in a database and asks Beanbank for the payment.

![The containers of the app](img/coffee/3-coffee-containers.svg)

**The gesture**: `sideco board new "What is the app made of?" --from
coffee-context`, or **Make its containers** under the system's ⋯ in the page,
copies the context into a new board that details the app. The containers go
in the app's frame by `sideco attach CT1 Y2`, or dropped on it; each says its
technology with a `tech:` label.

## 4. Which way does an order go?

A **flow**: place the order, pay, then two decisions, whether the payment is
accepted and whether the drink is picked up within 15 minutes.

![The flow of an order](img/coffee/4-coffee-flow.svg)

**The gesture**: each way out of a decision is a link with a name, `yes` or
`no`. Drag a card: the flow goes Snap, and your drawing stays as it is.

## 5. What ships first?

A **story map**: three activities, choose, pay and pick up, each with its
steps, and under them the stories in two releases, the first and later.

![The story map of the app](img/coffee/5-coffee-map.svg)

**The gesture**: drag a story from one release to the other. A release is a
lane of your own, `sideco lane add "First release"`. A story shipped is marked
done, **Mark done** under its `⋯`, or `sideco done S1`, as the flow's first
action and a retro's action are.

## 6. What is moving?

A **kanban** of the first release: its four stories, each with its tasks, one
of them blocked by Beanbank's sandbox keys.

![The kanban of the first release](img/coffee/6-coffee-work.svg)

**The gesture**: the stories are copied from the story map, `sideco copy S1 S2
S4 S7 --to-board coffee-work`, which keeps the map whole. A task is made under
its story, `sideco add task "Card form" --from S12`, and the board shows
folded, each story with its tasks under it: the **Folded** switch of the
palette, or `sideco view folded`.

## 7. What did we learn?

A **retrospective**: what went well, what did not, what to keep, and two
actions to try.

![The retrospective](img/coffee/7-coffee-retro.svg)

**The gesture**: two points that say the same make one pile. Choose them with
`Shift` and a click, then **Gather on …** in the bar, or `sideco gather Q3
Q4`.

## 8. What next?

An **impact / effort** board: the ideas of the later release, placed by what
they bring and what they cost.

![The ideas, by impact and effort](img/coffee/8-coffee-next.svg)

**The gesture**: drag an idea to another quarter. `Tab` to an axis, then
`Enter`, renames it for this board.

## 9. What does an order hold?

A **class diagram**: what the app keeps of an order, its lines, the drink of
each, and its payment. A class's properties are its detail, one a line, and
each link says how many.

![The classes of an order](img/coffee/9-coffee-classes.svg)

**The gesture**: a double click on a link renames it: its name is its
multiplicity. `sideco detail CL1 "id: OrderId"` writes a class's properties.

## Where next

| To | Read |
| --- | --- |
| Make your first board | [Start](start.md) |
| Know every gesture and command | [The guide](guide.md) |

The pictures are drawn from the seed by `bun scripts/tutorial-images.ts`.
