# Tenir le backlog

Le tableau `backlog` reste court : To do et Next ont une limite tirée du
rythme réel, et ce qui déborde remonte vers la story map. Cette note dit
le calcul, les règles et la routine de nettoyage. Décidé par Bastien le
2026-12-02.

```mermaid
flowchart LR
  SM["Story map<br/>maturity:*"] -->|maturity:ready| Next
  Next -->|"≤ N × M"| Todo["To do<br/>≤ N"]
  Todo --> Doing --> Done --> Archive["backlog-archive"]
  Next -.->|débordement| SM
  Todo -.->|débordement| Next
```

## Les limites

| Repère | Définition |
| --- | --- |
| Jour actif | Un jour avec un commit sur `origin/main`, en heure locale |
| T | Médiane, sur les 10 derniers jours actifs, du nombre de tâches entrées dans To do ce jour-là |
| N | `floor(T / 2) + 1` : la limite de To do |
| M | Nombre de jours actifs parmi les 10 derniers jours calendaires, arrondi à l'entier inférieur |
| Next | `N × M` cartes au plus |

Le script fait le calcul depuis le clone principal :

```sh
bun scripts/wip-limits.ts
```

Il compte les tâches seules (pas les stories), entrées dans To do par un
ajout, un retour ou un déplacement. ⚠️ M est un seul compte sur dix jours :
sa médiane se confond avec lui. Si une médiane glissante devient utile, la
définir ici avant de changer le script.

## Le nettoyage

À faire au premier jour actif de la semaine, ou quand une colonne
dépasse sa limite.

1. Lancer `bun scripts/wip-limits.ts` et lire N et `N × M`.
2. Archiver Done : `sideco move ID… --board backlog --to-board backlog-archive --lane done`.
   Une story ne part que si toutes ses tâches sont faites. Une carte dont
   une note attend Bastien reste.
3. To do au-delà de N : les dernières cartes, dans l'ordre de la colonne,
   passent en tête de Next, ordre gardé.
4. Next au-delà de `N × M` : les dernières cartes partent dans la story
   map (`types-de-boards`), avec un label `maturity:*`.
5. Next en dessous de sa limite : tirer de la story map les stories
   `maturity:ready`.

## La maturité d'une story

La famille `maturity:` dit où en est une story de la story map, depuis
l'idée vague.

| Label | La story a… | Pour monter d'un cran |
| --- | --- | --- |
| `maturity:idea` | un titre, au plus une phrase | la raffiner : qui, quand, pourquoi |
| `maturity:framed` | un besoin écrit, son déclencheur et son résultat | la passer en feature-torture ou en grill |
| `maturity:shaped` | un verdict, un découpage, des décisions ; des questions restent | les faire valider par Bastien |
| `maturity:ready` | des tâches découpées, sans question bloquante | la tirer dans Next |

« À raffiner », « à passer en feature torture » et « à valider » ne sont
pas des stades : ce sont les gestes qui font passer d'un stade au
suivant, dans la dernière colonne.

Premier passage du 2026-12-02, à corriger à la main : une story sans
détail ou « Proposé par Claude » est `idea`, une story au détail écrit
est `framed`, S363 à S366 (passées en feature-torture, tâches créées)
sont `ready`.
