# Un projet, d'un atelier à l'autre

Un même projet suivi de la première question au modèle de ses données : une appli
pour commander son café d'avance. Chaque tableau répond à la question de son
atelier, et chaque passage au suivant montre un geste de Sideco.
In English: [Tutorial](tutorial.md).

Les tableaux sont la graine de la [démo publique](https://demo.sideco.dev/),
en anglais comme elle. Pour les avoir dans un de tes projets, clique sur
**Start with Coffee shop** dans sa page d'accueil vide, ou lance
`sideco init --template coffee` dans son dossier, puis `sideco open` au même
endroit : init imprime aussi l'adresse, et `sideco url` la redonne. Le modèle
laisse de côté les notes des tableaux.
`sideco apply demo/seed.sideco`, depuis un clone du dépôt, les écrit en
entier.

## 1. Que se passe-t-il quand on commande un café d'avance ?

Un **event storming** : le client commande, la commande est passée, le
service de paiement, Beanbank, l'accepte ou la refuse, une commande payée
rejoint la file du barista, la boisson est prête, le client vient la
chercher. Un point chaud demande ce qui se passe si personne ne vient.

![L'event storming de la commande d'avance](img/coffee/1-coffee-events.svg)

**Le geste** : réponds au point chaud dans son fil, dans l'onglet `Notes`,
puis **Send to Claude**. Claude lit ce que tu as changé, carte par carte.

## 2. Qui s'en sert, et avec quoi ?

Un **contexte C4** : le client et le barista se servent de l'appli, qui
demande chaque paiement à Beanbank.

![Le contexte C4 de l'appli](img/coffee/2-coffee-context.svg)

**Le geste** : le client et Beanbank sont copiés de l'event storming,
`sideco copy P1 X1 --to-board coffee-context`. Sur le contexte, l'acteur
devient une personne et le système extérieur un système externe : sur un
autre atelier, une carte prend la sorte de sa lettre.

## 3. De quoi l'appli est-elle faite ?

Un **diagramme de conteneurs C4** : une appli mobile et un écran du barista
parlent à une API de commandes, qui garde les commandes dans une base et
demande le paiement à Beanbank.

![Les conteneurs de l'appli](img/coffee/3-coffee-containers.svg)

**Le geste** : `sideco board new "What is the app made of?" --from
coffee-context`, ou **Make its containers** sous le ⋯ du système dans la
page, copie le contexte dans un nouveau tableau qui détaille l'appli. Les
conteneurs entrent dans le cadre de l'appli par `sideco attach CT1 Y2`, ou
lâchés dessus ; chacun dit sa technologie par une étiquette `tech:`.

## 4. Par où passe une commande ?

Un **flow** : passer la commande, payer, puis deux décisions, le paiement
est-il accepté, la boisson est-elle prise dans les 15 minutes.

![Le flow d'une commande](img/coffee/4-coffee-flow.svg)

**Le geste** : chaque sortie d'une décision est un lien nommé, `yes` ou
`no`. Glisse une carte : le flow passe en Snap, et ton dessin reste tel
quel.

## 5. Que livrer d'abord ?

Une **story map** : trois activités, choisir, payer, récupérer, chacune avec
ses étapes, et dessous les stories en deux versions, la première et plus
tard.

![La story map de l'appli](img/coffee/5-coffee-map.svg)

**Le geste** : glisse une story d'une version à l'autre. Une version est un
couloir à toi, `sideco lane add "First release"`. Une story livrée est
marquée faite, **Mark done** sous son `⋯`, ou `sideco done S1`, comme la
première action du flow et une action de la rétro.

## 6. Qu'est-ce qui avance ?

Un **kanban** de la première version : ses quatre stories, chacune avec ses
tâches, l'une bloquée par les clés de test de Beanbank.

![Le kanban de la première version](img/coffee/6-coffee-work.svg)

**Le geste** : les stories sont copiées de la story map, `sideco copy S1 S2
S4 S7 --to-board coffee-work`, qui garde la carte entière. Une tâche se crée
sous sa story, `sideco add task "Card form" --from S12`, et le tableau se
montre replié, chaque story avec ses tâches dessous : l'interrupteur
**Folded** de la palette, ou `sideco view folded`.

## 7. Qu'a-t-on appris ?

Une **rétrospective** : ce qui a marché, ce qui n'a pas marché, ce qu'on
garde, et deux actions à essayer.

![La rétrospective](img/coffee/7-coffee-retro.svg)

**Le geste** : deux points qui disent la même chose font une pile.
Choisis-les avec `Shift` et un clic, puis **Gather on …** dans la barre,
ou `sideco gather Q3 Q4`.

## 8. Et ensuite ?

Un tableau **impact / effort** : les idées de la version suivante, placées
selon ce qu'elles apportent et ce qu'elles coûtent.

![Les idées, par impact et effort](img/coffee/8-coffee-next.svg)

**Le geste** : glisse une idée dans un autre quart. `Tab` jusqu'à un axe,
puis `Entrée`, le renomme pour ce tableau.

## 9. Que contient une commande ?

Un **diagramme de classes** : ce que l'appli garde d'une commande, ses
lignes, la boisson de chacune et son paiement. Les propriétés d'une classe
sont son détail, une par ligne, et chaque lien dit combien.

![Les classes d'une commande](img/coffee/9-coffee-classes.svg)

**Le geste** : un double clic sur un lien le renomme : son nom est sa
multiplicité. `sideco detail CL1 "id: OrderId"` écrit les propriétés d'une
classe.

## Et ensuite

| Pour | Lis |
| --- | --- |
| Faire ton premier tableau | [Démarrer](start.fr.md) |
| Connaître chaque geste et commande | [Le guide détaillé](guide.fr.md) |

Les images sont tirées de la graine par `bun scripts/tutorial-images.ts`.
