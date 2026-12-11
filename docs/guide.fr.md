# Sideco · guide détaillé

Ce guide détaille Sideco en français. L’accueil, en anglais, est dans le [README](../README.md). Un [guide plus court](guide.md) existe en anglais.

Sideco est le compagnon visuel de Claude Code : une page web locale, ouverte à côté du terminal, où toi et ton agent construisez le même modèle (event storming, flux, kanban, story map, rétrospective, impact / effort) pendant que l'agent travaille.

![Un flow dans Sideco : Claude a mis le focus sur une décision et demande combien de tentatives avant de bloquer la carte ; ta réponse attend dans le fil à droite, et la barre du bas lui rend la main](img/sideco-payment.png)

<sub>Source : `bun scripts/screenshots.ts docs/img`, qui photographie la page actuelle. Qui a posé une carte se lit dans son info-bulle.</sub>

**Complète** le terminal, ne le remplace pas : la conversation reste dans Claude Code.

| Où | Ce qui s'y fait |
| --- | --- |
| Terminal (Claude Code) | Prompts, réponses, permissions, code : inchangé |
| Page Sideco | Modifier le tableau, épingler une note, envoyer à Claude ; suivre la session en lecture seule |
| ❌ Hors périmètre | Saisir un prompt dans la page, piloter le terminal, relire tout le transcript |

## Démarrer

Il faut [Bun](https://bun.sh) 1.4 ou plus récent. Aucune autre dépendance à l'exécution. Claude Code installe le plugin depuis GitHub, sans clone :

```sh
claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Sans Bun, la même ligne l'installe d'abord : `curl -fsSL https://bun.sh/install | bash && …`. S'il manque, `sideco` le dit et donne cette commande, au lieu de `bun: not found`. Installé dans `~/.bun/bin` mais absent du `PATH` du shell d'un hook, il est trouvé quand même.

Pour essayer un clone sans l'installer, dans ton projet :

```sh
cd /chemin/vers/ton-projet
claude --plugin-dir /chemin/vers/sideco
```

Demande ensuite, dans le terminal : « modélisons le passage de commande sur le tableau ». Tu n'as rien d'autre à lancer :

| Étape | Qui | Comment |
| --- | --- | --- |
| Créer l'espace de travail | Claude | `sideco open`, première étape du skill |
| Démarrer le compagnon | Claude, ou le plugin au début de chaque session suivante | `sideco open`, hook `SessionStart` |
| Ouvrir la page dans ton navigateur | Claude | `sideco open` ; une page déjà ouverte est laissée telle quelle, y compris après un redémarrage du compagnon : la commande attend jusqu'à 8 s que l'onglet resté ouvert se reconnecte avant d'en ouvrir un autre |
| Poser les premières cartes | Claude | `sideco apply` |

Tu peux aussi l'ouvrir toi-même, à tout moment : `/chemin/vers/sideco/bin/sideco open`. La variable `BROWSER` choisit le navigateur.

Un clone est aussi sa propre place de marché, pour installer ta version locale :

```sh
claude plugin marketplace add /chemin/vers/sideco
claude plugin install sideco@sideco
```

Claude Code copie alors le plugin dans son cache : après une modification du dépôt, monte la version dans `.claude-plugin/` puis lance `claude plugin marketplace update sideco` et `claude plugin update sideco@sideco`. Pendant que tu développes Sideco, `--plugin-dir` reste le plus direct.

Une page restée ouverte suit la mise à jour : quand le compagnon redémarre avec une autre page que celle de l'onglet, l'onglet se recharge de lui-même. Si tu es en train d'écrire (réponse non envoyée, champ rempli, dialogue ouvert), il attend : il affiche « Sideco was updated. » avec le bouton `Reload`, et se recharge de lui-même dès que plus rien n'est à perdre, par exemple une fois la réponse envoyée.

Pour taper `sideco` sans son chemin dans ton propre terminal, pose un lien : `ln -s /chemin/vers/sideco/bin/sideco ~/.local/bin/sideco`. Dans la session Claude Code, le plugin le met déjà sur le `PATH`.

## La boucle

**Lis** le schéma comme un tour de table : chacun modifie le tableau, puis donne le tour à l'autre.

```mermaid
sequenceDiagram
    autonumber
    actor Toi
    participant Page as Page Sideco
    participant Sideco as Compagnon (serveur local)
    participant Claude as Claude Code (terminal)

    Claude->>Sideco: sideco apply (un lot de cartes)
    Sideco-->>Page: événements (SSE), affichés en ~20 ms
    Claude->>Sideco: sideco pass "Qui réserve le stock ?"
    Toi->>Page: renommer, déplacer, relier, annoter
    Page->>Sideco: commandes (POST)
    Toi->>Page: Send to Claude
    Sideco-->>Claude: tes changements, en résumé
    Claude->>Sideco: sideco show, puis la suite
```

<sub>Source : `src/server/http.ts`, `src/cli/hook.ts` ; latence mesurée par `tests/e2e/companion.test.ts` (22 ms le 2026-11-18, sur cette machine).</sub>

Tes changements reviennent à Claude par quatre canaux, selon ce qu'il fait à ce moment-là :

| Claude… | Canal | État |
| --- | --- | --- |
| attend ta réponse (`sideco wait`) | la commande se débloque et affiche le résumé | ✅ testé |
| reçoit ton prochain message | le résumé est joint au contexte (hook `UserPromptSubmit`) | ✅ testé |
| est en train de travailler | le résumé arrive après son outil en cours (hook `PostToolUse`), si tu as passé la main | ✅ testé |
| est au repos, page ouverte ou non | il est réveillé (hook `Stop` avec `asyncRewake`), jusqu'à 12 h après son dernier tour, ou jusqu'à la fermeture de la session ; une autre session peut aussi lui donner le tour | ✅ mesuré en session réelle, Claude Code 2.1.337 : réveil en 43 ms après 11 h 22 min de repos, par l'écoute du hook `Notification` `idle_prompt`, qui prend le relais du `Stop` une minute après la fin du tour (T205, 2026-12-08) |
| a vu son tour coupé par une erreur d'API, la veille de la machine par exemple | il est réveillé (hook `StopFailure` avec `asyncRewake`) | ✅ mesuré en session réelle, Claude Code 2.1.337, le 2026-12-08 (T568) |
| vient de reprendre (reprise, compact, clear) ou a vu son tour interrompu | il est réveillé (hooks `SessionStart` et `Notification` `idle_prompt` avec `asyncRewake`, environ 60 s après une interruption) | ✅ `idle_prompt` mesuré en session réelle, Claude Code 2.1.337, le 2026-12-08 (T568) ; ⚠️ `SessionStart` pas encore mesuré |

Plusieurs sessions dans le même projet : le passage de main va à une seule : depuis la page, celle choisie au pied de la page, sinon celle à qui est le tableau (la dernière à y avoir écrit, si elle tourne encore) ; le survol du bouton la nomme (`Pour la session dossier · id` en français), et le bouton lui-même dès qu'il y a un choix (`Send to Claude · nom`). Seule celle-là est réveillée. Une autre se vise par `sideco pass --to agent --for SESSION`. `sideco sessions` liste les sessions ouvertes, ce que chacune suit, et marque la tienne ; Une session porte le nom que Claude Code lui donne (`/rename`) ; sinon `sideco session name "atelier"` lui en donne un, à la place du début de son id.

Chacun de tes messages rappelle aussi à Claude l'adresse du compagnon de ce projet, en une ligne que tu ne vois pas, même après un compactage de la conversation. Quand il cite un tableau ou une carte dans sa réponse, il en fait un lien : `[T152](http://127.0.0.1:4747/w/<id>/go/backlog/T152)`. Un clic ouvre la page sur cette carte. `sideco url T152` imprime cette adresse, et `sideco show T152` la donne sous sa première ligne quand le compagnon tourne.

Pour voir toi aussi l'adresse du compagnon, ajoute-la à la ligne d'état de Claude Code. `sideco statusline` lit la session que Claude Code lui passe et affiche `sideco · 127.0.0.1:4747/w/<id>`, cliquable (Cmd+clic) dans les terminaux qui le permettent (iTerm2, Kitty, WezTerm ; pas Terminal.app). Elle n'affiche rien hors d'un projet Sideco et ne démarre jamais le compagnon. Un plugin ne peut pas poser la ligne d'état : elle se règle dans `~/.claude/settings.json`. Demande à Claude de lancer `sideco statusline --install` : sans ligne d'état à toi, la commande pose celle de Sideco, en gardant le reste du fichier (sous `CLAUDE_CONFIG_DIR` s'il est défini). Elle vise le binaire de la place de marché, qui survit aux mises à jour, plutôt que la copie numérotée par version :

```json
{ "statusLine": { "type": "command", "command": "~/.claude/plugins/marketplaces/sideco/bin/sideco statusline" } }
```

Avec un script à toi, elle n'y touche pas et imprime les deux lignes à lui ajouter à la fin : l'adresse vient en dernière ligne de la barre, seulement dans un projet Sideco. Le script reçoit la session sur stdin, et la garde dans `$input` :

```bash
sideco_line=$(printf '%s' "$input" | ~/.claude/plugins/marketplaces/sideco/bin/sideco statusline 2>/dev/null)
[ -z "$sideco_line" ] || printf "%s\n" "$sideco_line"
```

Si l'adresse s'affiche sans réagir au Cmd+clic, Claude Code n'a pas reconnu un terminal à liens : force-le dans ton shell, une fois pour toutes.

```bash
echo 'export FORCE_HYPERLINK=1' >> ~/.zshrc
```

| Où | État |
| --- | --- |
| iTerm2 3.5, `FORCE_HYPERLINK=1`, ajoutée à un script existant | ✅ essayé le 2026-11-21 : cliquable |
| Kitty, WezTerm | ❓ cités par la documentation de Claude Code, pas essayés |
| Terminal.app | ❌ pas de lien, l'adresse reste lisible |
| tmux, SSH | ⚠️ peuvent retirer le lien |

<sub>Source : `src/cli/statusline.ts` ; liens OSC 8 et `FORCE_HYPERLINK` : code.claude.com/docs/en/statusline, lue le 2026-11-21. Le chemin est celui d'une installation depuis GitHub ; `sideco statusline --install` imprime le bon pour la tienne.</sub>

Le résumé est net des allers-retours : une carte ajoutée puis renommée se lit comme un seul ajout. Signes : `+` ajouté, `−` supprimé, `~` modifié, `→` déplacé.

Pour joindre une carte à ton message, tape `@` puis son id ou un mot de son titre dans le prompt de Claude Code : les cartes ouvertes de tous les tableaux sont proposées, et celle que tu choisis part avec le message telle que `sideco show ID` l'imprime, sans commande lancée. Une carte créée depuis apparaît tout de suite ; une carte faite n'est pas proposée. C'est propre à Claude Code : les autres agents lisent une carte par l'outil `sideco_boards`, la voie commune à tous (T563).

## Dans la page

| Geste | Effet |
| --- | --- |
| Cliquer un type dans la palette | Ajoute une carte à la suite (ou reliée à la carte choisie, dans un flux) |
| Survoler une case ou une colonne, cliquer le « + » | Ajoute une carte à cet endroit : du type de la rangée dans une frise, du type choisi (un « + » par type) dans une colonne. Double-cliquer une zone vide fait de même |
| Dans une frise, survoler entre deux numéros de colonne, cliquer le « + » | Insère une colonne à cet endroit : les colonnes suivantes se décalent d'un cran ; Undo la retire. Une colonne vide se retire par le « × » qui apparaît en haut de la colonne quand on la survole, ou par `sideco rm-col N` ; Undo la remet. Glisser l'en-tête d'une colonne, n'importe où sauf tout près d'un bord où s'offre l'insertion, la déplace, ses cartes avec elle (`sideco move-col DE VERS`). ⚠️ Aucun raccourci clavier |
| Double-cliquer une carte | La renomme |
| Menu `⋯`, « Titre, question et dossier… », ou double-cliquer la question dans la palette | Change le titre du tableau, la question qu'il pose et son dossier, ensemble ; une question vidée rend celle de l'atelier, un dossier vidé l'en sort. Claude : `sideco retitle "Titre"`, `sideco purpose "Question ?"`, `sideco folder "Nom"` |
| « How it works », sous la question dans la palette | Déplie le guide de l'atelier : à quoi il sert, comment se déroule une séance, quoi demander à Claude. Marqué **New** tant que ce navigateur ne l'a jamais ouvert. En anglais pour l'instant |
| Kanban et rétro : survoler l'espace entre deux en-têtes, cliquer le « + » | Ajoute une colonne à cet endroit, à nommer. Une colonne vide offre un « × » dans son en-tête ; glisser un en-tête déplace la colonne avec ses cartes. Au clavier, chaque en-tête est un arrêt de Tab : Entrée renomme, `Maj` + `←` `→` déplace, `Suppr` supprime si vide, `+` ou `Alt` + `←` `→` ajoute une colonne, `↓` va aux cartes. Claude : `sideco lane add "Nom" [--before L]`, `lane rm L`, `lane move L [--before L]`. Tout s'annule |
| Rétro : sélectionner un constat, « En faire une action » | Ouvre la saisie d'une action dans Try, reliée au constat. Une action ajoutée sans colonne va aussi dans Try. Claude : `sideco add action "…" --from Q1` |
| Pointer l'en-tête d'une colonne (kanban, rétro), puis son chevron `‹` ; au clavier, `Tab` jusqu'au chevron puis `Entrée` ou `Espace`, ou `C` puis `Z` sur une carte ou le nom de la colonne (le clavier reste sur le chevron, et `C` puis `Z` la rouvre) | Replie la colonne en une bande étroite : son compte, son nom debout, ses cartes rangées. Un clic n'importe où sur la bande, ou son chevron `›`, la rouvre. Le repli est le tien : gardé dans ce navigateur, tableau par tableau, il n'est ni dans le journal ni dit à Claude, et un export dessine toutes les colonnes ouvertes. Une carte choisie dans une colonne repliée (recherche, déplacement au clavier) la rouvre ; une carte lâchée sur la bande va à la fin de la colonne. Les cases d'un plan Impact / Effort ne se replient pas |
| Double-cliquer le nom d'une colonne (kanban, rétro, Impact / Effort) | Renomme la colonne pour ce tableau ; Entrée valide, Échap abandonne. ⚠️ Revenir au nom de l'atelier ne se fait que par Undo |
| Glisser une carte | La change de colonne, ou de place dans sa case ; une ligne montre où elle tombera. La position reste sémantique, jamais en pixels, sauf sur un `flow`, un C4 ou un `class-diagram` : la carte se pose là où on la lâche ; Snap s'active, elle y reste |
| Sur une carte qui a le focus, `Alt` + flèche (`⌥` sur Mac) | Ajoute une carte du même type à côté, du côté de la flèche, et ouvre sa saisie : colonne voisine à gauche et à droite, juste au-dessus ou au-dessous dans la même case ; dans un flux, `→` et `↓` ajoutent la carte suivante, reliée. Un seul Undo la retire. Claude fait de même par `sideco add … --before ID` |
| Carte choisie, touche `F`, ou le bouton `Put in the focus (F)` de l'onglet `Detail` | Vise la carte, comme Claude le fait par `sideco focus` : elle rejoint ce qui est déjà visé, pour la même raison, et les autres cartes s'estompent. Le même geste l'en sort. Avec plusieurs cartes choisies, `F` les vise toutes, ou les en sort toutes quand elles y sont déjà. Sans carte choisie, `F` vise celle où est le clavier. Viser n'est pas repris par `Undo` : le même geste le défait. Le bandeau au-dessus du tableau dit ce qui est visé et porte ses boutons : `Copy the link` copie l'adresse de la carte visée (du tableau quand il y en a plusieurs : il montre son focus), `Put aside` met le focus de côté sur ta page seulement, sans le lever (le tableau se montre entier, Claude et les autres pages gardent le focus, le bandeau le rappelle et `Show it` le ramène ; un focus posé de nouveau se montre toujours), `Clear the focus` le lève pour tous, et Claude en est prévenu (absent quand la page montre le passé). |
| Une lettre de tête, puis une lettre : `G`, `B`, `C`, `P` | Les gestes de la page et du tableau prennent deux touches à la suite ; une lettre seule reste au déplacement et au dessin, les chiffres seuls aux outils de dessin à venir. Après la lettre de tête, un encart au pied de la page dit ce qui peut suivre ; une autre touche, `Échap` ou un clic la lâchent. `G` puis `1` à `9`, sur un tableau à colonnes (`kanban`, `retro`) : le clavier va à cette colonne, sa première carte ou son nom. `B` puis `Z` : le mode zen ; `B` puis `D` : supprimer le tableau, après confirmation ; `B` puis `B` : la liste des tableaux. `C` puis `Z` : replier la colonne, ou l'ouvrir ; `C` puis `A` : choisir toute la colonne. `P` puis `D`, `N`, `H` ou `S` : l'onglet Détail, Notes, Historique ou Session. |
| `C` sur une étiquette de l'onglet `Detail` | Ouvre les couleurs de sa clé, comme son point. |
| `R` sur une carte qui porte une note ouverte | Ouvre l'onglet `Notes`, le clavier dans la réponse à cette note (celle qui t'attend d'abord) ; `Maj` + `R` la résout, ce qui est déjà écrit dans sa réponse étant dit d'abord. |
| `O` sur une carte | Suit ses liens au clavier : le clavier va à une carte liée, dans un sens ou dans l'autre ; `O` de nouveau, sur cette carte, passe au lien suivant de la première, en boucle ; `Maj` + `O` revient à la première. Une carte choisie suit, comme avec les flèches. |
| `U` sur une tâche, ou un clic sur son `↳` | Choisit sa story, la première s'il y en a plusieurs, et la montre, en ouvrant la colonne ou la pile repliée qui la cache. |
| Une carte choisie, puis `Maj` + clic sur une autre ; ou, au clavier, `X` puis une flèche | Choisit plusieurs cartes. `Maj` + clic ajoute une carte à celle choisie, ou l'enlève. Au clavier, `X` garde la carte choisie pendant que la flèche passe à la suivante, choisie à son tour. Sur un `kanban` ou une `retro`, `Maj` + `Espace` choisit toutes les cartes de celle choisie (par `Espace` ou un clic) à celle où est le clavier, dans sa colonne ; `⌘A` ou `Ctrl+A`, ou `C` puis `A`, choisit toute la colonne de la carte, et `⌘A` une seconde fois toutes les cartes du tableau, hors colonnes repliées et cartes estompées par le filtre d'étiquettes (sur un tableau sans colonnes, le premier `⌘A` choisit déjà tout). Un bandeau au-dessus du tableau dit combien de cartes sont choisies et lesquelles, avec `Mark done (D)`, `Remove (Delete)` et `Keep one`. `D` et `Suppr` valent alors pour toutes, en un seul changement : un `Undo` les ramène toutes (son libellé ne nomme qu'une des cartes). Cliquer une carte seule lâche les autres, même l'une des choisies tant qu'elle n'est pas glissée ; `Échap` les lâche toutes. Le champ du bandeau donne une étiquette à toutes les cartes choisies (plusieurs étiquettes séparées par des virgules, `Entrée`), en un changement aussi. Sur un tableau à colonnes (`kanban`, `retro`, `impact-effort`), le menu « Move to… » du bandeau (`M` au clavier) les envoie toutes au bout d'une colonne, dans leur ordre, en un changement ; il propose aussi les autres tableaux du projet, où elles passent sous leurs identifiants (`sideco move ID… --to-board B`), ou dont elles reçoivent une copie sous de nouveaux identifiants (`sideco copy ID… --to-board B`). Glisser l'une d'elles sur une autre colonne les y emmène toutes, en un changement aussi ; sur un diagramme ou entre les cases d'une story map, seule la carte glissée bouge. Le choix de plusieurs cartes n'a pas encore de geste au doigt. |
| Molette sur une colonne (kanban, rétro) plus haute que la fenêtre | La colonne défile seule, comme une page, de la distance dont la molette tourne ; la carte au bord de la fenêtre est coupée par lui. Sous la molette, rien ne se pointe sur le tableau : ni survol, ni barre d'outils, ni « + », jusqu'à ce qu'elle s'arrête ou qu'on presse. Les autres colonnes et l'en-tête ne bougent pas, et le tableau ne défile plus en hauteur. Elle dit ses cartes hors de vue : `↑ 4` sous son en-tête pour celles passées plus haut, `↓ 7` à son pied pour celles plus bas ; le jeton pressé fait défiler de presque une fenêtre, et son infobulle dit le compte et la colonne. Au clavier, la flèche continue sous la dernière carte en vue ; sur toute colonne, `Pg suiv.` et `Pg préc.` passent autant de cartes que la fenêtre en montre, `Début` et `Fin` vont à la première et à la dernière. Une carte choisie hors de vue (recherche, lien, `Detail`) ou mise au focus par Claude y ramène sa colonne. Une carte lâchée au pied de la fenêtre se pose là, avant les cartes cachées dessous, et sa colonne la suit ; il en va de même d'une carte déplacée au clavier. Tant qu'un nom s'écrit sur une carte, sa colonne ne défile pas. Un lien vers une carte hors de vue n'est pas tracé. Où chaque colonne en est reste propre à ta page, le temps qu'elle vit ; l'export pose toutes les cartes. |
| Sélectionner une carte | Sa barre se pose à côté d'elle, plus étroite qu'elle : quatre dessins au plus, un crayon (`Rename`, Entrée), une page (`Detail`, `E`, en couleur quand la carte a un détail), un plus quand la carte mène à une autre (une tâche depuis une story, une action depuis un point de rétro), une bulle (`Note for Claude`, `N`), puis `⋯`. Le survol dit le mot et sa touche ; un lecteur d'écran entend le mot. `A` sur une carte, ou `Add a linked card` sous `⋯`, ajoute une carte liée depuis elle : du type auquel elle mène quand elle mène à un (une story à une tâche), sinon du sien, alors juste sous elle dans sa case (une carte d'un autre type va où le tableau range ce type : la tâche d'une story dans la première colonne, l'action d'un constat de rétro dans « On essaie ») ; sur un diagramme, c'est la carte suivante. `Maj` + `Début` ou `Fin`, ou `Send to top` et `Send to bottom` sous `⋯`, envoient la carte en haut ou en bas de sa case (une colonne, une case d'une grille, ou sur une frise une colonne et un type) ; sous `⋯`, seul le bout où la carte n'est pas est proposé, et un diagramme n'en a pas. |
| Sélectionner une carte, « Mark done » sous le `⋯` de sa barre (avec « Link », « Add a linked card », « Send to top », « Send to bottom » et « Remove »), ou la touche `d` | La marque comme faite : une coche et le libellé barré. Le même geste retire la marque ; Claude le fait par `sideco done ID` et `sideco undone ID`. Sur un kanban, « fait » est la dernière colonne : le geste y envoie la carte, ou la remet dans la colonne d'avant, sans coche |
| Cliquer un lien, puis « Name » ; ou double-cliquer un lien | La barre du lien s'ouvre à côté du trait, là où elle ne cache aucune carte. « Reverse » y retourne le lien : sa source devient sa destination, son nom gardé, et un seul Undo le remet ; Claude le fait par `sideco reverse SRC DST`. Si un lien va déjà dans l'autre sens, le bouton le dit et ne fait rien. « No direction » en fait une simple relation, dessinée sans flèche, son nom gardé ; pressé, il lui rend sa flèche ; Claude : `sideco link SRC DST --undirected`, et `--directed` pour revenir. « Note » y écrit une note sur le lien, qui parle de la relation ; « Notes · n » ouvre ses discussions dans l'onglet `Notes`. Elles suivent le lien retourné ou déplacé ; le lien retiré, elles restent dans l'onglet `Notes`, marquées « (removed) », et repassent sous lui si Undo le rend ; Claude : `sideco note "…" --on 'SRC>DST'`, la paire entre guillemets, sinon le shell lit `>` comme une redirection. Nomme le lien : dans un flux, la branche d'une décision (`oui`, `non`). Le nom se pose à côté de la flèche, juste au-dessus de la carte visée ; s'il y gênerait une carte ou un autre nom, il glisse le long de son lien jusqu'à une place libre, et sans place libre il ne s'écrit pas : il se lit au survol du lien. Vidé, le nom part ; Undo le rend. Claude : `sideco link SRC DST "nom"` sur un lien déjà posé le renomme. Au clavier : la section « Liens » de l'onglet `Detail` (voir plus bas) |
| Cliquer un lien, puis tirer un de ses deux bouts | Le lien choisi porte un point à son départ et un à sa flèche. Tiré jusqu'à une autre carte, le bout s'y rebranche : l'autre bout et le nom du lien sont gardés, et un seul Undo le remet. La carte visée s'entoure ; rien ne se passe sur la carte de l'autre bout, ni là où un lien existe déjà. Claude le fait par `sideco relink SRC DST --to ID` (la flèche) ou `--from ID` (le départ). Au clavier, la page n'a pas ce geste : retire le lien puis repose-le (section « Liens » de l'onglet `Detail`). |
| Carte choisie, tirer le point sur son bord droit jusqu'à une autre carte | Relie les deux cartes : un fil en pointillés suit le pointeur et finit par une flèche, comme le lien qu'il posera, et la carte visée s'entoure. Tenu près d'un bord du tableau, le fil fait défiler le tableau vers les cartes hors de vue, plus vite à mesure qu'il s'approche du bord. Lâché n'importe où sur elle, il pose le lien ; si la carte choisie y pointe déjà, le fil vire au rouge et lâcher retire le lien. Lâché là où il n'y a pas de carte, le fil revient vers le point en s'effaçant. Échap lâche le fil sans rien changer. Le point grossit sous le pointeur, et le doigt le prend dans un cercle de 24 px. Un lecteur d'écran entend le lien posé ou retiré, ou « Aucune carte visée ». Le milieu d'une carte reste à la déplacer ; au clavier, `L`, les flèches jusqu'à l'autre carte, puis `Espace` : tant que le lien se tire ainsi, le pied du tableau dit « Flèches jusqu'à l'autre carte, puis Espace · ou un clic dessus · Échap annule », et le lien posé est dit au lecteur d'écran ; un lien déjà là est laissé tel quel, avec son nom, et dit « existe déjà » |
| Pointer une carte liée, la choisir, ou cliquer un lien | Le phare : ce que tu regardes reste net, ses liens passent en couleur d'accent avec un point à leur départ, et le reste s'estompe en fondu, les autres liens nettement, les autres cartes un peu. Pointée, une carte s'allume quand le pointeur s'y pose, après un court instant : le pointeur qui passe sur le tableau n'allume rien. Le pointeur l'emporte sur le lien cliqué, qui l'emporte sur la carte choisie ; une carte sans lien laisse le phare où il était. Échap ou un clic dans le vide l'éteint |
| Sélecteur de projet, juste après `Sideco`, dès que le compagnon connaît deux projets | Nomme chaque projet par son dossier (le chemin entier au survol) ; en choisir un ouvre sa page, `/w/<id>/`. Un projet pas encore ouvert l'est à la demande. Un ancien lien de carte, sans `/w/<id>/`, mène à la liste des projets, qui le suit jusqu'au seul projet ayant ce tableau, ou le garde sur chaque lien s'il y en a plusieurs |
| Cliquer `Sideco` en haut à gauche, ou `Every board` en tête du sélecteur de tableaux | Ouvre l'accueil (`#/boards`) : une tuile par tableau, avec les couleurs de son atelier, son nom, son atelier, ses cartes, ses notes ouvertes et « Claude waits for you here » là où Claude t'attend ; un clic l'ouvre. Dessous, les ateliers pour en commencer un autre. Un tableau que Claude crée pendant ce temps s'y ajoute sans t'en sortir |
| Onglets `Detail`, `Notes`, `History` et `Session`, à droite | Chaque onglet est un dessin (une page, une bulle, une horloge, un terminal) ; seul l'onglet choisi écrit son nom à côté, les autres le disent au survol et au lecteur d'écran. `Session` montre ce que fait Claude, et sous chaque tour fini sa dernière réponse, mise en forme comme une note. Choisir une carte depuis `Session` ouvre `Detail`, et la laisser rend `Session`. Avec plusieurs cartes choisies, `Detail` lit la première choisie, ou celle dont on demande le détail (`I`, `≡`, `T`, `E`) ; depuis `Notes` ou `History`, tu y restes (le `≡` d'une carte ou `E` ouvrent son détail quand même). Tant qu'elle reste choisie, l'onglet que tu prends reste le tien. Sans carte choisie, `Detail` est grisé et les flèches le passent. Panneau replié, les onglets restent dans le rail : un clic le rouvre sur l'onglet. Sous 1100 px de large, les deux panneaux se replient d'eux-mêmes ; une carte choisie depuis `Session` déplie alors le panneau sur son détail, et le replie quand tu la laisses |
| Carte choisie, onglet `Detail`, section « Liens » | Chaque lien de la carte, ceux qui en partent (→) puis ceux qui y mènent (←), avec la carte à l'autre bout et le nom du lien. `Name` ouvre un champ dans la ligne : Entrée garde le nom, vidé il part, Échap le laisse tel qu'il était, et le clavier revient sur `Name`. `Reverse` retourne le lien, et le clavier reste sur `Reverse`, dans la ligne redite dans l'autre sens. `Remove the link` le retire ; Undo le rend. C'est le chemin du clavier jusqu'à un lien |
| Carte choisie, onglet `Detail` | Le nom de la carte, son type, puis une ligne qui dit qui l'a ajoutée, qui l'a changée en dernier et quand (l'heure pour aujourd'hui, le jour avant), et qu'elle est faite ; enfin son détail en entier. Le détail s'écrit là où il se lit : `Edit the detail` (`Add a detail` s'il n'y en a pas), `Detail` dans la barre de la carte ou la touche `E` ouvrent un champ à sa place, qui grandit avec le texte. Entrée passe à la ligne, `⌘` / `Ctrl` + Entrée enregistre, Échap laisse le détail tel qu'il était ; une autre carte choisie entre-temps attend que tu aies fini. Le détail se lit en markdown simple : `**gras**`, `*italique*`, `` `code` ``, listes en `-` ou `1.`, bloc entre ```` ``` ````, liens `[mots](https://…)` vers le web ou une adresse mail ; un chemin du dépôt (`src/web/markdown.ts:26`, ou le nom seul entre backticks, ou `[mots](docs/guide.md)`) ouvre le fichier avec son application, s'il est suivi par git dans le projet, et le lien dit pourquoi s'il est refusé (hors du dépôt, ou il s'exécuterait) ; une carte citée par `#T12` mène à elle sur son tableau, une carte que son tableau a retirée est un lien barré vers ce tableau, qui le dit au survol, un id qu'aucun tableau ne tient reste du texte, et `T12` sans `#` n'est jamais un lien ; une note citée par `#N253` mène à sa discussion, barrée une fois son tableau retiré ; taper `#` dans le détail ou une note propose les cartes de l'espace, celles du tableau d'abord, puis ses discussions ouvertes, filtrées par id ou titre à mesure qu'on tape : `↑` `↓` choisissent, Entrée ou `Tab` écrit `#ID`, Échap range la liste sans fermer le champ  ; une image collée (`⌘` / `Ctrl` + V) dans le détail en cours d'écriture, une note, une réponse ou le message à Claude, est gardée à côté du journal, dans `.sideco/files/`, citée au curseur par `![](files/…)` puis montrée là où elle se lit, et Claude reçoit son chemin pour la lire : PNG, JPEG, GIF ou WebP de 5 Mo au plus, le reste est refusé sans rien écrire, et Undo reprend la citation, le fichier reste ; le HTML s'affiche tel quel, en mots. Les notes se lisent de la même façon. Au clavier, `I` sur une carte l'ouvre pour lecture : le panneau prend le clavier sans rien ouvrir en écriture, les flèches le font défiler, `Tab` va à ce qu'il offre, `Échap` rend le clavier à la carte, qui reste choisie si elle l'était ; `I` vaut aussi sur le passé, et ne fait rien pendant qu'un lien se tire. `E`, sur la carte, dans son panneau ou dans sa feuille, ouvre son détail en écriture, dans la feuille tant qu'elle lit la carte ; tapé dans un champ, `e` reste une lettre. `V` sur une carte, ou `Read in a sheet` dans son panneau, la lit dans une feuille ancrée à droite au-dessus du tableau, la carte restant visible à côté : son détail à une largeur de lecture, puis ses discussions, une ouverte à la fois, et un champ pour une nouvelle note sur elle. La feuille suit la carte choisie ; `V` de nouveau, `Échap` ou son `×` la ferme et rend le clavier à la carte ; depuis un champ de la feuille, `Échap` rend d'abord le clavier à la carte, la feuille restant ouverte. `E`, ou `Edit the detail` sous lui, écrit le détail dans la feuille, comme dans le panneau ; la feuille fermée entre-temps, les mots continuent dans le panneau. Étiquettes et liens restent dans le panneau. |
| Pastille « Claude waits », au pied de la page, à gauche | À côté de ce que fait Claude, quand Claude t'a passé la main : sur le tableau à l'écran ou sur un autre, qu'elle nomme et ouvre d'un clic. Avec plusieurs passages de main, elle dit d'abord celui qu'une session attend (`sideco wait`), sinon le dernier ; son « +N » nomme les autres tableaux au survol. Son point s'anime doucement, sauf si le système demande moins de mouvement |
| Sélecteur de session, au pied de la page à gauche, avec ce que fait Claude et ce qu'il attend de toi (le haut de la page est au tableau et à sa vue, le pied à Claude) | Dès que deux sessions Claude Code ouvertes sur le projet ont reçu un prompt, il les nomme (nom donné dans Claude Code par `/rename`, sinon `sideco session name "Nom"`, sinon le début de leur id). Un `claude` lancé et laissé sans prompt n'y figure pas. Celle choisie, gardée d'une visite à l'autre, est celle dont parlent l'état de Claude, l'onglet `Session` et le compte de ce qu'il n'a pas lu. Sans choix, la page montre la session du tableau affiché |
| Onglet Notes, à droite | L'onglet compte les fils ouverts, sur fond bleu quand l'un attend ta réponse ; il s'ouvre seul quand Claude écrit une note qui t'attend, et quand tu cliques le compteur d'une carte ou le lien « notes ouvertes sur cette carte » du détail. Chaque note ouvre un fil : la carte concernée en tête, les messages dans l'ordre avec leur auteur et leur identifiant, un champ pour répondre (Entrée envoie, Maj+Entrée passe à la ligne, `⌘↵` / `Ctrl+Entrée` envoie puis donne le tour à Claude, la réponse avec), et qui est attendu. Cliquer l'en-tête du fil montre la carte sans quitter l'onglet ; sélectionner une carte encadre ses fils. `Resolve` ferme le fil entier ; avec une réponse dans le champ, il devient `Reply and resolve` et l'envoie d'abord. Une réponse en cours survit à un rechargement de l'onglet ; un fil fermé pendant ta saisie la garde, avec le texte et le curseur, le dit, et l'envoyer rouvre le fil (`sideco unresolve N1` le rouvre depuis le terminal). Pendant que tu écris une réponse, une note, le détail ou le nom d'une carte, Claude le sait : il ne ferme pas un fil où tu réponds. Avec deux fils ouverts ou plus, `Résoudre les N` les ferme d'un coup, comme sur une archive, et dit combien ; un seul Annuler les rouvre (`sideco resolve --all` depuis le terminal). Depuis la ligne d'un fil ou l'un de ses boutons, le titre de sa carte, Reply ou Resolve : `↓` `↑` vont de fil en fil, `R` répond, `Maj` + `R` résout, Échap donne sa carte ; dans une réponse, `⌥↵` / `Alt` + Entrée répond et résout, comme le disent le nom de Resolve et le champ. Le pied de l'onglet rappelle ces touches. |
| Onglet `History`, à droite | Les événements du tableau affiché, le plus récent en haut, avec l'heure et la phrase qui les dit. Un clic sur un événement montre le tableau tel qu'il l'a laissé, en lecture seule ; `↑` et `↓` passent au moment suivant ou précédent, comme `◄` et `►` en tête de l'onglet. `Everything` parcourt tout le journal (autres tableaux, session), `This board` revient au tableau ; la ligne `Back to live` en haut de la liste, ou le bandeau sur le tableau, revient au présent. 200 événements à la fois, `Earlier…` en montre plus |
| Notifications, en tête de l'onglet `Historique`, à droite | Ce que la page t'a dit en bas, le plus récent en haut, avec l'heure : les trois derniers, et `Tout voir` pour le reste ; la partie n'apparaît qu'une fois quelque chose dit. L'onglet compte ce que tu n'as pas encore vu, en rouge s'il y a une erreur. Une offre (`Undo`, `Reload`) s'y presse encore tant que tu n'as pas fait d'autre changement : après, `Undo` défairait ce changement-là, alors elle part, du toast aussi. Une erreur reste dans sa barre rouge, au-dessus du toast, jusqu'à ce qu'un envoi passe ou que tu cliques `Dismiss` |
| `Undo` / `Redo`, ou `⌘Z` / `⇧⌘Z` (`Ctrl+Z` / `Ctrl+Shift+Z`) | Annule ou rétablit ton dernier changement sur le tableau affiché : ajout, renommage, détail, déplacement, suppression, lien, et une note, une réponse, un fil fermé ou rouvert (une réponse qui rouvre un fil fermé, ou `Reply and resolve`, s'annule d'un seul pas). Jamais un changement de Claude. Un changement que Claude a modifié depuis est refusé, et le refus le dit ; l'Undo suivant prend le changement d'avant. Claude annule les siens par `sideco undo` (`--dry-run` montre le changement sans l'annuler), avec la même règle |
| `B` puis `B`, `S` | Hors d'un texte en cours de frappe, `B` puis `B` ouvre, sur un ordinateur, la palette des tableaux : taper garde ceux dont le titre ou l'atelier correspond, les flèches choisissent, Entrée y va, `Échap` ferme ; les autres projets suivent, une ligne chacun. Un clic sur le titre du tableau l'ouvre aussi. Sur un écran étroit ou au doigt, `B` puis `B` donne le clavier à la liste des tableaux, en haut à gauche, et `S` à celle des sessions de Claude, au pied de la page, quand il y en a plusieurs : c'est la session dont la page parle et à qui va « Send to Claude ». Une flèche ou une lettre ouvre la liste ; ce qui y est pris est le choix, et le clavier revient au tableau : à la carte d'où l'on vient pour une session, à une carte du tableau choisi sinon. `Échap` quitte la liste pour la carte d'où l'on vient, sans rien changer. Avec une seule session, `S` ne fait rien. |
| `?`, ou « Keys and gestures » dans la palette | Les touches et gestes du tableau affiché, par sections (se déplacer, déplacer une carte ou en ajouter une, changer une carte, la page, à la souris ; sur un kanban ou une rétro, ce que prend un en-tête de colonne ; sur une grille, un axe du plan) ; la feuille s'ouvre en haut, sur deux colonnes dans une fenêtre large, chaque touche au-dessus de son texte dans une fenêtre étroite, n'écrit que les touches de ton clavier (`⌘` sur un Mac, `Ctrl` ailleurs), et se referme par `?`, `Échap`, la croix à côté de son titre ou un clic à côté. Puis « On a card » : chaque marque d'une carte dessinée comme sur la carte, avec son sens (`≡` détail, `✓` faite, pastille bleue des notes ouvertes, point ambre pas encore lu par Claude, triangle bleu changée depuis ta visite) |
| `‹` / `›` dans le coin d'un panneau latéral, ou les touches `<` et `>` (`[` et `]` aussi) | Replie le panneau en rail, ou le rouvre. Replié, le rail de gauche garde les types : un clic ajoute encore une carte. Le navigateur garde ce choix ; sous 1 100 px de large, les deux panneaux se replient d'eux-mêmes |
| `B` puis `N` | Hors d'un texte en cours de frappe, ouvre la feuille « Nouveau tableau », comme l'entrée du menu des tableaux : son titre, son dossier (un de ceux du projet, proposés, ou un nouveau ; laissé vide, aucun), puis son atelier. |
| `B` puis `Z`, ou `Zen` en haut à droite | Le mode zen : le tableau seul, pour réfléchir sur un sujet. Les barres et les panneaux latéraux s'effacent : les barres reviennent tant que le clavier y est (`B` puis `B`, `S`, `Tab`), un panneau quand on le demande (`<` et `>`, `E`, `I`, un onglet) jusqu'à ce qu'on le replie ; une carte choisie garde ses liens nets et le reste s'estompe, comme toujours. Ce que fait Claude reste, en un mot dans un coin du bas, et `⌘` / `Ctrl` + Entrée lui passe toujours la main. Tous les gestes marchent. `B` puis `Z` de nouveau, ou `Leave zen` dans l'autre coin, ramène la page ; le navigateur garde ce choix |
| `P` puis `D`, `N`, `H`, `S` | Un onglet du panneau de droite, dans leur ordre : Détail, Notes, Historique, Session ; l'Historique garde les notifications en tête. Le panneau s'ouvre avec, en zen aussi, et le clavier reste où il était. Détail attend une carte choisie |
| Menu `⋯`, à côté du choix du tableau | `New board…` crée un tableau ; `Export` donne le tableau courant en Markdown, HTML, SVG, Mermaid ou modèle JSON, dans la langue de la page ; `Remove this board…`, en dernier, le supprime après confirmation, et `Undo` le fait revenir entier. Échap ou un clic ailleurs referme le menu |
| Pastille au coin d'une carte, `Not read by Claude yet` sous un fil | Rien à faire : c'est un rappel de ce que tu as changé et que Claude n'a pas encore lu. Sont marqués les cartes et les fils que nomme le résumé qu'il recevra, net des allers-retours comme lui ; la marque part dès que le résumé est remis à la session. L'historique n'en montre pas |
| `Send to Claude` | Envoie tes changements, avec un mot facultatif, à la session choisie à sa gauche ; sans choix, à celle du tableau. Avec plusieurs sessions, le bouton dit laquelle ; son survol le dit toujours. `⌘↵` / `Ctrl+Entrée` fait de même de partout, aussi depuis un champ : le champ garde d'abord ce qui y est tapé (un nom, une étiquette), puis le tour part. Le détail, où ce raccourci enregistre, et les dialogues le gardent pour eux |
| Sélecteur `English` / `Français`, en haut à droite | Change la langue de la page ; le choix est gardé par ce navigateur |

### Langue

La page, le dessin et les exports sont en anglais par défaut ; le français est l'autre langue fournie. Ce que tu écris sur une carte n'est jamais traduit.

| Qui lit | Langue | Comment la changer |
| --- | --- | --- |
| Toi, dans la page | anglais | le sélecteur de la page (gardé par le navigateur) ; `SIDECO_LANG=fr` au démarrage du compagnon change la langue d'ouverture |
| Le lecteur d'un export ou du site publié | anglais | `--lang fr` sur `sideco export` et `sideco publish`, ou `SIDECO_LANG=fr` |
| L'agent, dans le terminal (`sideco show`, `sideco changes`, erreurs) | anglais, toujours | ne se change pas : un seul vocabulaire à apprendre pour l'agent |

<sub>Source : `src/domain/i18n.ts`, `src/web/messages.ts`, `src/cli/main.ts` (`language`) ; `tests/unit/i18n.test.ts`, `tests/integration/cli.test.ts`, `tests/e2e/companion.test.ts`, exécutés le 2026-11-18.</sub>

## Les ateliers

Un atelier est une donnée (un fichier par atelier dans `src/domain/formats/`, listés par `src/domain/formats.ts`), pas un moteur de rendu : types de cartes, couleurs, mise en page.

| Atelier | Question posée | Mise en page | Types (préfixe des identifiants) |
| --- | --- | --- | --- |
| `event-storming` | Que se passe-t-il dans le domaine, dans quel ordre ? | frise | `actor` `P`, `command` `C`, `aggregate` `G`, `event` `E`, `policy` `R`, `readmodel` `V`, `system` `X`, `hotspot` `H` |
| `flow` | Par où passe-t-on, où le chemin se sépare-t-il ? | graphe | `action` `F`, `decision` `D`, `outcome` `O` |
| `kanban` | Où en est le travail, qu'est-ce qui le bloque ? | colonnes | `story` `S`, `task` `T`, `blocker` `B` |
| `story-map` | Quel parcours, que livre-t-on d'abord ? | frise | `activity` `A`, `step` `J`, `story` `S` |
| `retro` | Que garde-t-on, qu'arrête-t-on, qu'essaie-t-on ? | colonnes | `point` `Q`, `action` `T` |
| `impact-effort` | Que fait-on d'abord, pour ce que ça rapporte et ce que ça coûte ? | colonnes, en plan 2 × 2 ; `export --format mermaid` écrit un `quadrantChart`, chaque carte dans sa case | `item` `I` |
| `c4-context` | Qui utilise le système, et de quoi dépend-il ? (C4, niveau 1) | graphe | `person` `P`, `system` `Y`, `external` `X` |
| `c4-container` | De quoi le système est-il fait, et qui parle à quoi ? (C4, niveau 2) | graphe | `person` `P`, `container` `CT`, `database` `DB`, `system` `Y`, `external` `X` |
| `class-diagram` | Quels objets, avec quelles propriétés, et comment se tiennent-ils ? | graphe | `class` `CL` |
| `sequence` | Qui appelle qui, et dans quel ordre ? | séquence | `person` `P`, `system` `Y`, `container` `CT`, `database` `DB`, `external` `X`, `message` `M`, `return` `RT` |

Les lettres d'un identifiant valent un seul concept dans tout le projet : `P` est une personne ou un acteur où qu'il soit, `S` une story. Une carte passe dans un autre atelier par sa lettre, et y prend la sorte de cette lettre : le système externe `X` d'un event storming devient le système externe d'un C4, son acteur `P` une personne. Déplacée, elle garde son identifiant ; copiée, elle en prend un nouveau sous la même lettre. Une lettre que l'autre atelier n'a pas est refusée, et le refus nomme les sortes qu'il prend.

Un `flow` trop long pour tenir en hauteur se replie, si la fenêtre est assez large, en colonnes côte à côte : on lit la première de haut en bas, puis la flèche monte par l'allée et reprend en haut de la suivante. Le repli ne coupe qu'à un endroit où une seule flèche passe, jamais sous une boucle qui remonte, et suit la largeur de la fenêtre ; les exports gardent une seule colonne.

Sur ces diagrammes, `sideco add TYPE "Titre" --between A B` pose une carte sur le lien A → B : le lien est coupé, la carte reliée des deux côtés, le nom du lien gardé du côté de A, et `--edge` nomme la moitié vers B ; un seul Undo reprend le tout. En Snap, elle se pose au milieu du lien, à côté si une carte s'y tient déjà.

Un `flow`, un `c4-context`, un `c4-container` ou un `class-diagram` peut aussi passer en **Snap** : ses cartes restent où tu les poses. Glisse une carte, pousse-la avec `Maj` et une flèche, presse le bouton Snap de la palette, ou dis `sideco place ID X Y` : tout le diagramme se fige là où il se tient, avec la hauteur que les liens donnaient aux cartes. Un lien ajouté ensuite ne déplace plus aucune carte, et se trace en courbe. Une carte ajoutée se met sous celle d'où elle part, à la première place libre. Claude apprend la carte posée et le passage en Snap, pas chaque carte restée en place, et `sideco show` lui dit où est chaque carte. Snap relâché, ou `sideco placing auto`, rend le placement aux liens ; les places posées reviennent avec Snap ou `sideco placing hand`.

Un `event-storming` se lit de gauche à droite : une colonne est un moment, et `--col N` y pose une carte. Entre deux numéros de colonne, la page offre un « + » qui insère une colonne, les suivantes se décalant d'un cran (`sideco insert-col N`) ; une colonne vide avant la dernière occupée part par le « × » en haut d'elle, ou par `sideco rm-col N` ; l'en-tête d'une colonne, glissé, la déplace avec ses cartes (`sideco move-col DE VERS`, ou `PREMIÈRE-DERNIÈRE VERS` pour une suite). Undo reprend chacun de ces gestes.

Sur un `c4-context`, le détail d'une carte est sa description : la carte en montre le début sous son nom, en plus petit, trois lignes au plus (`sideco detail Y1 "Catalogue, panier, paiement"`). Comme le dessine C4, aux niveaux 1 et 2, une personne a sa silhouette, une tête qui sort de ses épaules, et un système externe se détache en gris ; au niveau 2, une base de données est un cylindre. La légende dessine chaque sorte de la même façon. Exporté en `svg`, `md` ou `html`, un C4 part avec son titre (« Contexte du système : Boutique ») et sa légende, les trois sortes de cartes nommées, comme le demande la notation.

Un `c4-container` détaille un système en ses conteneurs (`CT`, une application ou un service déployé à part) et ses bases de données (`DB`), qui partagent la couleur du C4 et se distinguent par leur sorte entre crochets, `[Conteneur]` ou `[Base de données]`. Sa technologie s'écrit en étiquette `tech:` (`sideco label CT1 tech:Bun`) et se lit dans les crochets, `[Conteneur : Bun]`, sans puce de plus. Une file (Kafka…) est un conteneur `tech:Kafka`. Pour partir d'un niveau 1 : `sideco board new "Conteneurs" --from contexte` recopie toutes ses cartes et tous ses liens sous de nouveaux ids, et imprime chaque id avec celui de sa copie ; le nouveau tableau détaille le système (voir `sideco origin`), et les liens qui le touchaient l'attendent pour aller ensuite à un conteneur (`sideco relink`). Avec plusieurs systèmes, `--system Y1` dit lequel. Un undo reprend les cartes copiées ; le tableau, vide, s'enlève par `sideco board rm`. Les places d'un niveau 1 en Snap ne suivent pas : le niveau 2 se dessine de lui-même. La commande se lance seule, pas dans un `sideco apply`. Dans la page, la carte d'un système porte le même geste sous ⋯ et dans sa feuille : « Créer ses conteneurs » fait ce tableau, intitulé « Conteneurs de » et le nom du système, puis l'ouvre ; fait, le geste devient « Ouvrir ses conteneurs » et ouvre ce tableau, sans en refaire un. Exporté en `mermaid`, il s'écrit en `C4Container`, la technologie de chaque conteneur à sa place.

Une `sequence` dit un échange entre composants, appel par appel. Ses participants sont les sortes du C4, sous leurs lettres : une personne `P`, un système `Y`, un conteneur `CT`, une base de données `DB`, un externe `X`. Chacun tient une colonne, de gauche à droite dans l'ordre où on les ajoute, qu'un glisser change, avec sa ligne de vie en pointillé. Un message est une carte `M`, liée de son émetteur et vers son destinataire (`sideco link P1 CT1 "login"` ajoute la carte et ses deux liens en un geste, qu'un undo reprend ; `--alias` la nomme dans un lot) ; il se dessine en flèche d'une ligne de vie à l'autre, une rangée par message, dans l'ordre des cartes. Un retour est une sorte à part, `RT`, dessinée en pointillé ; un message à soi revient sur sa ligne en boucle. Le nom d'un message s'écrit entre ses deux lignes de vie, sur un fond, coupé à la largeur de sa flèche, et se lit en entier au survol. Dans la page, la flèche est la carte du message : un clic la choisit, un double-clic la renomme, et ses notes, son détail et Suppr la visent comme toute carte. Glissé au-dessus d'un autre, ou déplacé par Maj et une flèche, un message prend sa rangée, et un undo l'y rend ; `sideco move M2 --before M1` le dit aussi. Dans la page, un lien tiré entre deux participants, au fil ou par L, fait naître un message nommé « message », son éditeur ouvert sur le mot pour écrire son nom ; la palette n'offre pas le message seul, qui n'aurait pas ses deux bouts. Un lien entre deux participants est donc toujours un message : ils se parlent par des messages. `sideco export --format mermaid` l'écrit en `sequenceDiagram`, participants et messages dans leur ordre, un retour en pointillé.

Sur un `c4-container`, le système détaillé est un cadre autour de ses conteneurs et de ses bases de données. `sideco attach CT1 Y1` met un conteneur dans le cadre du système `Y1`, `sideco detach CT1` l'en sort ; dans la page, une carte lâchée avec son centre sur un système y entre, même s'il est encore vide, et tirée hors du cadre, elle en sort. On peut aussi choisir le système et ses conteneurs ensemble, puis « Attach to Y1 » (« Attacher à Y1 ») dans le bandeau. Le cadre se dessine autour de ses cartes, sur un seul niveau : un cadre dans un cadre n'en est pas un. Un lien qui le traverse va jusqu'à la carte du dedans, en entrant par le haut du cadre ou en remontant par son côté. Glisser le cadre, ou le pousser avec `Maj` et une flèche, emmène ses cartes ; le diagramme passe alors en Snap, et un cadre vidé reste où il était. Exporté en `mermaid`, le cadre est une frontière `System_Boundary`. Undo reprend chacun de ces gestes. Seul le `c4-container` a des cadres : sur un `c4-context`, `attach` est refusé.

Sur un `class-diagram`, le détail d'une classe est la liste de ses propriétés, une propriété par ligne (`sideco detail CL1 "id: string"`)  ; la carte les liste sous son nom, une par ligne, alignées à gauche sous un trait, et dit combien restent au-delà de huit (`… +3`). Dans un `sideco apply`, écris `\n` entre les propriétés : `detail CL1 "id: string\nname: string"`. Les liens entre classes sont les liens ordinaires, nommés librement (« contient », « hérite de »). Exporté en `mermaid`, il s'écrit en `classDiagram` : chaque propriété telle qu'elle est écrite, `+`, `-` ou `#` compris, et chaque lien en association nommée.

Sur une `story-map`, une activité possède les colonnes qui vont de la sienne à celle d'avant l'activité suivante : une bande à sa couleur les couvre dans la rangée des activités, et pointer la bande donne son nom. Une colonne avant la première activité n'est à aucune.

Sur une `story-map`, quand le tableau défile vers le bas et que les activités passent sous les numéros de colonne, chaque numéro affiche dessous l'activité et l'étape (`step`) de sa colonne ; l'activité court jusqu'à la colonne qui en a une autre.

Une `story-map` a des couloirs, comme un `kanban`, mais posés à l'horizontale, à travers ses colonnes : les mêmes commandes les ajoutent, les nomment et les rangent. Elle en a un dès le départ, `to-sort`, « À trier » tant qu'on ne le renomme pas : toute story est dans un couloir, et celle qu'on n'a pas rangée est là. `sideco lane add "Décembre" [--before L]` ajoute un couloir, au-dessus de « À trier » par défaut ; dès qu'il y en a deux, la rangée des stories devient une bande par couloir. `sideco move S5 --lane lane-1` range une story dans un couloir sans changer sa colonne, et `sideco add story "…" --col 3 --lane lane-1` l'y pose d'emblée. `sideco lane lane-1 "Janvier"` le renomme, `sideco lane move` le déplace et `sideco lane rm lane-N` retire un couloir vide ; Undo reprend chacun de ces gestes. `sideco show` liste les stories d'une colonne couloir par couloir. Les exports les rendent aussi : une bande par couloir dans le `svg`, une colonne « Couloir » et une section par couloir dans le `md` et le `html`, une boîte par couloir dans chaque étape du `mermaid`. Les commandes `slice` de la 0.2.0 marchent encore, comme commandes de couloir, le temps d'une version. Dans la page, une story glissée dans une autre bande prend son couloir, et `Maj` + `↑` ou `↓` la fait passer au couloir voisin une fois au bout du sien. Le nom d'un couloir, dans la marge, prend les gestes du nom d'une colonne de `kanban`, flèches tournées d'un quart : `Entrée` le renomme, `↑` `↓` vont au couloir voisin, `→` à ses stories, `Maj` + `↑` ou `↓` le déplace, `+` en ajoute un dessous et `Suppr` retire un couloir vide. Sous le pointeur, la marge offre un « + » sous chaque couloir et un « × » sur un couloir vide ; « À trier » reste dernier. Une activité emmène ses étapes et leurs stories : `Maj` + `←` ou `→` la fait passer par-dessus toute l'activité voisine, et glissée, elle se pose avant ou après l'activité visée, jamais en son milieu (`sideco move-col 2-3 5` fait de même côté terminal). Son chevron `‹`, après sa dernière colonne, la replie avec ses étapes en une bande étroite, son nom à la verticale ; `C` puis `Z` sur l'une de ses cartes aussi, et `C` puis `A` choisit ses stories, tous couloirs ; un clic sur la bande la rouvre. Un couloir se replie de même par son chevron `‹`, au bord de la marge, en une bande étroite qui dit son nom et combien de stories il garde ; `H` puis `Z` sur l'une de ses stories aussi ; `H` puis `A` choisit ses stories. `H` est le couloir, en travers, comme `C` est la colonne. Le repli est le tien : Claude, les exports et `publish` voient toute la carte.

`impact-effort` se dessine comme la matrice 2 × 2 : impact fort en haut, effort faible à gauche, les deux axes nommés à côté, avec « faible » et « fort » à leurs deux bouts. Le nom d'une case reste en vue quand le tableau défile, de haut en bas comme de côté. Chaque case dit sous son nom l'impact et l'effort qu'elle représente, et tient deux cartes de front. Pour Claude et pour les exports, les quatre cases restent quatre couloirs (`quick`, `bet`, `fill`, `avoid`).

Sur un `kanban`, une tâche fait partie d'une story : la story est son parent, et ce n'est pas un lien. `sideco add task "Brancher la banque" --from S1` l'y attache d'emblée (avec `--edge "nom"`, il pose un lien à la place), comme « Split into a task » dans la barre de la story. La story porte alors, à côté de son id, le compte de ses tâches faites (`1/2`), et la tâche l'id de sa story (`↳ S1`) ; l'infobulle et l'onglet `Detail` le disent en mots. Un lien, d'une tâche à une tâche ou vers un blocage, reste un lien. `sideco show`, les exports et ce que Claude apprend disent le parent ; le modèle JSON l'écrit dans son champ `parent` (version 4). Un ancien journal, où une story était liée à sa tâche, se relit avec la story pour parent.

Une tâche déjà là s'attache à une story par `sideco attach T2 S1`, ou en les choisissant ensemble (`Maj` + clic, ou `X`) : le bandeau propose « Attach to S1 » (« Attacher à S1 »). `sideco detach T2` l'en détache, comme le bouton `Detach` de la ligne « part of S1 » dans l'onglet `Detail`. Undo reprend chacun de ces gestes. `sideco move --to-board` garde le parent quand la story part avec la tâche ou se trouve déjà sur l'autre tableau, et dit quand il tombe.

Un `kanban` se voit aussi **replié** : chaque story avec ses tâches juste en dessous, un peu en retrait. L'interrupteur « Folded » (« Replié ») de la palette, ou `sideco view folded` et `sideco view plain`, change la vue ; la vue à plat reste celle par défaut, et Undo reprend le changement. Une tâche dont la story est dans une autre colonne garde sa place et son `↳ S1`. Replié, une carte lâchée dans le bloc d'une story devient sa tâche ; une carte libre lâchée juste sous une story sans tâche, ou poussée par `Maj` + `↓`, devient sa première tâche ; une tâche tirée hors de son bloc quitte sa story, et `Maj` + `↓` sur la dernière tâche du dernier bloc d'une colonne la sort au pied de la colonne. Plusieurs cartes choisies, emmenées dans un bloc d'une autre colonne, deviennent toutes ses tâches, en un seul Undo.

Dans une `retro`, des constats qui disent la même chose forment un groupe, sans direction, distinct des liens : `sideco gather Q1 Q2 Q3`, ou, dans la page, choisir plusieurs constats puis « Gather on Q1 » (« Regrouper sur Q1 ») dans le bandeau, en un changement qu'un `Undo` défait. `sideco ungather Q2`, ou « Take out of its pile » (« Sortir de la pile ») dans l'onglet `Detail`, en sort un constat ; quand il n'en reste que deux, les deux sortent, et Undo les regroupe. Le groupe se dessine en une pile : le plus ancien dessus, jusqu'à ce que `sideco top Q2`, ou « Put on top of its pile » (« Mettre sur le dessus de la pile ») dans l'onglet `Detail`, en mette un autre ; le dessus porte le compte des autres (`+2`), et derrière lui une feuille par autre constat de sa colonne, trois au plus. À partir de cinq cartes, la pile fermée se raccourcit : sa dernière feuille en pointillés, un jeton `×5` à son pied. Elle s'ouvre tant que son dessus ou l'une de ses cartes est choisie ou tient le clavier, ses cartes l'une sous l'autre, un peu en retrait, et se referme quand une autre carte est choisie ; l'ouverture est la tienne, ni le journal ni Claude n'en savent rien. Un constat du groupe rangé dans une autre colonne y garde sa place et nomme le dessus (`↳ Q1`).

Un tableau peut dire ses propres mots à la place de ceux de l'atelier : `sideco lane hint quick "Interne · positif"` change le sous-titre d'une case, `sideco axis y "Origine" "Externe" "Interne"` nomme un axe et ses deux bouts (gauche puis droite, bas puis haut). Un bout omis reste ce qu'il était ; un texte vide (`""`) rend les mots de l'atelier. `sideco purpose "Où en est-on face au marché ?"` lui donne sa propre question, montrée dans la palette à la place de celle de l'atelier. C'est ce qui permet de poser un SWOT sur ce plan. Dans la page, un double-clic sur un sous-titre, sur le nom d'un axe ou sur l'un de ses bouts l'ouvre à l'écriture ; vidé, il rend les mots de l'atelier. Une colonne sans sous-titre affiche « Add a subtitle » quand le pointeur passe sur son en-tête ; au clavier, `Maj+Entrée` sur l'en-tête d'une colonne de kanban fait de même. Les mots d'un axe s'atteignent aussi par `Tab` : `Entrée` ou `F2` les ouvre à l'écriture.

| Colonne | `--lane` | Impact | Effort |
| --- | --- | --- | --- |
| Gains rapides | `quick` | fort | faible |
| Gros paris | `bet` | fort | fort |
| Remplissage | `fill` | faible | faible |
| À éviter | `avoid` | faible | fort |

<sub>Source : `sideco formats` ; `src/domain/formats.ts`.</sub>

## La ligne de commande

`sideco help` donne la liste complète. L'essentiel :

```sh
sideco open                       # démarre le compagnon et ouvre la page, si elle ne l'est pas déjà
sideco status                     # tableaux, session, serveur
sideco show                       # le tableau en texte, comme l'agent le lit
sideco export --format md -o docs/design/commande.md   # les images des détails à côté, sous docs/design/files/ ; en html, dans la page
sideco export --format md --lang fr   # le même, en français
sideco export --format json -o commande.json   # le modèle, version 4 ; sideco import commande.json le refait (un fichier sans version se lit en version 1)
sideco export --all -o mon-modele   # tout le projet, un .model.json par tableau, numérotés dans son ordre : sideco init --template mon-modele le refait ailleurs ; --empty n'en garde que les tableaux, leurs colonnes et leurs questions
sideco init --template product   # les tableaux d'un modèle, en un lot : product (story map, kanban, impact / effort, vides), design (contexte C4, event storming, flow, vides), coffee (le café de la démo, neuf tableaux remplis jusqu'à son diagramme de classes, avec les piles de la rétro et le lien des conteneurs à leur système, sans leurs notes), ou un dossier de .model.json lus par ordre de nom ; un id déjà pris est redonné. L'accueil vide les propose aussi
sideco export --format excalidraw -o commande.excalidraw   # à ouvrir et retoucher dans Excalidraw
sideco board rm brouillon         # supprime un tableau ; son histoire reste dans le journal ; board rm A B C en supprime plusieurs, qu'un seul Undo fait revenir
sideco publish                    # tous les tableaux en site statique, sous le dossier site/ de l'espace, l'index groupé par dossier
sideco close                      # ferme ce projet seul ; le compagnon sert encore les autres
sideco stop                       # arrête le compagnon, tous projets ; les journaux restent (il s'arrête aussi seul, 5 min après la dernière page et la dernière session)
```

L'agent, lui, écrit par lots, tout ou rien :

```sh
sideco apply <<'EOF'
board new "Passage de commande" --format event-storming
add command "Passer commande" --col 1 --alias passer
add event "Commande passée" --col 1 --alias passee
link @passer @passee
EOF
```

Sideco attribue les identifiants (`C1`, `E1`) en appliquant le lot : une ligne ne peut pas connaître celui de la ligne d'avant. Elle la nomme.

| Dans un lot | Effet |
| --- | --- |
| `add … --alias NOM`, `note … --alias NOM` | Nomme la carte ou la note créée : minuscules, chiffres et tirets |
| `@NOM` à la place d'un identifiant | Vaut l'identifiant de ce qui porte ce nom, dans les lignes suivantes du même lot |
| ❌ `@NOM` jamais donné plus haut, ou nom donné deux fois | Le lot entier est refusé, l'erreur dit quelle commande |

Un nom ne vit que le temps de son lot : le journal ne garde que les identifiants.

<sub>Source : `src/domain/aliases.ts` ; `tests/unit/aliases.test.ts`, `tests/unit/hub.test.ts`, `tests/integration/cli.test.ts`.</sub>

### Changer un tableau, ses colonnes et ses cartes

| Commande | Effet | Dans la page |
| --- | --- | --- |
| `sideco retitle "Titre"` | Donne au tableau un autre titre ; son identifiant reste | Menu `⋯`, « Titre, question et dossier… » |
| `sideco purpose "Question ?"` | Donne au tableau sa propre question ; `""` rend celle de l'atelier | Double-cliquer la question dans la palette |
| `sideco origin Y2`, `sideco origin --clear` | Fait du tableau le détail de la carte `Y2`, d'un autre tableau ; `--clear` l'en détache. Une carte n'ouvre qu'un tableau, et un tableau ne détaille qu'une carte : une carte déjà prise est refusée, avec le nom de son tableau. `sideco board new "Titre" --on Y2` crée un tableau qui détaille déjà `Y2`. `sideco show` le dit (`details: Y2`), et `sideco show Y2` donne le tableau qu'elle ouvre. Renumérotée, retypée ou déplacée, la carte garde son tableau ; retirée, le lien attend son retour | La carte porte ↘ dans son coin bas droit : un clic ouvre son tableau, que sa feuille nomme aussi (« Détaillée dans… »). En tête du tableau, « ↑ » et le nom de la carte ramènent à elle |
| `sideco folder "Nom"` | Range le tableau dans un dossier du projet, sur un seul niveau ; `""` l'en sort. `--board A,B,C` range ces tableaux à la fois, un seul changement qu'un seul Undo reprend. `sideco board new "Titre" --folder "Nom"` crée un tableau dans un dossier ; sans `--folder`, un tableau qui détaille une carte (`--on`) ou qui est fait de cartes (`move --to-new-board`) prend le dossier du tableau d'où il vient, comme une archive ; `--folder ""` le laisse hors de tout dossier. `sideco folder "Ancien" --rename "Nouveau"` renomme un dossier, chacun de ses tableaux à la fois ; `--rename ""` le vide. Un seul Undo, sur n'importe lequel de ses tableaux, reprend le tout, et la réponse dit quels tableaux ont bougé. Renommé du nom d'un autre dossier, les deux n'en font plus qu'un. Un dossier nouveau dont le nom ne diffère d'un existant que par la casse, les espaces ou les accents est accepté, avec un avertissement qui nomme celui qui existe, dans le terminal et pour Claude. La liste des tableaux, la palette et l'accueil les groupent par dossier ; un dossier existe tant qu'un tableau le porte. Sur l'accueil, un double-clic sur le nom d'un dossier, ou son `✎`, le renomme sur place : le vider ou le réunir à un autre est dit sous le champ et attend Entrée, Échap le laisse tel quel, et Undo est proposé à côté de ce que dit la page. Sur l'accueil encore, on choisit des tableaux à ranger d'un coup : la case dans le coin d'une tuile, un clic avec Cmd ou Ctrl, Maj et un clic pour une plage, ou Espace sur une tuile ; Échap les relâche. La barre au-dessus des tuiles les compte et propose « Ranger dans un dossier… » et « Supprimer… », qui demande d'abord, les titres et leurs cartes dits ; un seul Undo, à côté de ce que dit la page, reprend l'un comme l'autre, les tableaux supprimés avec leurs cartes. range une archive sans dossier dans celui de sa source | Menu `⋯`, « Titre, question et dossier… », champ « Dossier » ; à la création, champ « Dossier » de la feuille « Nouveau tableau » ; le renommer : sur l'accueil, double-clic sur son nom ou `✎` ; plusieurs tableaux : les choisir sur l'accueil, puis « Ranger dans un dossier… » |
| `sideco insert-col N`, `rm-col N`, `move-col DE VERS`, `move-col PREMIÈRE-DERNIÈRE VERS` | Insère une colonne, retire une colonne vide, déplace une colonne avec ses cartes, ou une suite de colonnes dans leur ordre, comme une activité et ses étapes | « + » entre deux colonnes, « × » d'une colonne vide, glisser un en-tête de colonne |
| `sideco move ID… --to-board B [--lane L]` | Fait passer les cartes à un autre tableau du projet sous leurs identifiants, avec leur détail, leurs étiquettes et les liens entre elles : les cartes faites vers une archive, par exemple. Un seul Undo, sur l'un ou l'autre tableau, le défait sur les deux | Menu « Move to… » du bandeau, plusieurs cartes choisies |
| `sideco move ID… --to-new-board "Titre"` | La même chose vers un tableau fait pour elles, du même atelier, son id tiré de son titre. Un seul Undo, sur l'un ou l'autre tableau, ramène les cartes et retire le nouveau tableau ; un Redo le refait | Menu « Move to… » du bandeau, « Un nouveau tableau… » : son titre est demandé, celui de la première carte par défaut |
| `sideco archive [--board B] --to ARCHIVE [--dry-run]` | Fait passer d'un geste les cartes faites du tableau à son archive, comme `move --to-board`. Une carte faite qu'un lien relie à une carte encore ouverte du tableau reste, une tâche de story ouverte comme une carte liée ; un `#ID` cité ne compte pas. La commande nomme celles qui restent et pourquoi ; un seul Undo défait tout | Bouton ⤓ de l'en-tête de la colonne Done, « Archive… » : il montre ce qui part et ce qui reste avant que rien ne bouge |
| `sideco copy ID… --to-board B [--lane L]` | Copie les cartes vers un autre tableau du projet : chaque copie est une carte neuve, sous un nouvel identifiant, avec le détail, les étiquettes et les liens entre les cartes copiées. Le terminal donne chaque carte avec sa copie, et le nombre de liens laissés vers des cartes non copiées. Les cartes restent, avec leurs notes. Un Undo sur le tableau qui les a reçues reprend les copies | Menu « Move to… » du bandeau, sous « Une copie sur un autre tableau, ids neufs » |
| `sideco renumber ID [NOUVEAU]` | Donne à une carte un autre identifiant, `NOUVEAU` ou le suivant de son préfixe (une ou deux lettres, `C12` ou `CT12`) ; ses liens, ses notes et le focus suivent | ⛔ Aucun geste : Claude seul |
| `sideco renumber --all [--dry-run]` | Fait de même pour toutes les cartes sous une ancienne lettre, ou dont un autre tableau garde l'identifiant | ⛔ Claude seul |
| `sideco retype ID TYPE [NOUVEAU]` | Change le type d'une carte, qui prend l'identifiant suivant de sa nouvelle lettre, ou `NOUVEAU` | ⛔ Claude seul |
| `sideco follow TABLEAU…`, `sideco unfollow TABLEAU…` | Prend ou lâche des tableaux : Claude apprend ce que tu changes sur ceux qu'il suit (ceux où il a écrit, ou qu'il a lus par `sideco show`) | Sans objet : c'est le suivi de Claude |

`@NOM` vaut un identifiant dans un lot partout où la commande en attend un, `label`, `unlabel` et `place` compris.

<sub>Source : `sideco help` sur main le 2026-11-25 ; `src/web/board-sheet.ts` ; `tests/unit/aliases.test.ts`.</sub>

### Les étiquettes

Une étiquette est un mot libre posé sur une carte. Elle n'appartient à aucun tableau : `type:bug` sur le backlog et sur un flow est la même étiquette. Elles servent là où un tableau simple ne suffit pas : à qui est la carte, quel genre de travail, quelle version, quel environnement.

```sh
sideco label T3 type:bug @bastien release:0.4   # @bastien vaut assignee:bastien
sideco unlabel T3 release:0.4
sideco labels                                    # chaque étiquette et ses cartes, tous tableaux confondus
sideco labels type                               # tous les type:…
sideco colour type teal                          # tous les type:… en sarcelle, sur tous les tableaux
sideco colour type auto                          # la couleur de type: rendue au hasard
sideco relabel type:bug type:issue               # l'étiquette renommée sur toutes les cartes, tous tableaux
```

La casse ne compte pas (`Type:Bug` est `type:bug`). `sideco show` met les étiquettes en fin de ligne de chaque carte. Elles s'annulent, reviennent avec une carte restaurée et se gardent à l'export du modèle.

Dans la page, une carte porte ses étiquettes en puces à son pied, autant qu'il en tient, puis « +N » ; toutes les étiquettes d'une même clé ont la même couleur, et la puce n'en dit que la valeur (`bug` pour `type:bug`, `@bastien` pour `assignee:bastien`). L'infobulle, le nom lu et l'onglet `Detail` les disent en entier. L'onglet `Detail` de la carte choisie les montre toutes : × en retire une, le champ « Add a label » en ajoute (plusieurs à la fois, séparés par des virgules ; Entrée valide) et propose celles que le projet utilise déjà. Depuis une carte, `T` y mène tout droit : la carte est choisie, son onglet `Detail` ouvert, le clavier dans le champ. Échap vide le champ ; vide, il rend le clavier à la carte. Échap sort aussi d'une note ou d'une réponse, en gardant les mots commencés : le clavier revient sur le tableau, à la carte choisie, sinon à la première. Du détail, Échap sort sans enregistrer et rend le clavier là d'où il venait, la carte ou le bouton du panneau.

La couleur d'une étiquette vient de sa clé, ce qui précède `:` (`type`, `epic`, `assignee` pour `@nom`), ou de ses mots quand elle n'a pas de clé. Sans choix, le hasard la donne, et deux clés sans rapport peuvent tomber sur la même. Pour la choisir : dans l'onglet `Detail`, le point au début d'une puce ouvre les huit couleurs de sa clé (`blue`, `green`, `purple`, `orange`, `teal`, `pink`, `olive`, `grey`) et `Auto`, qui la rend au hasard ; Échap les range. Le choix vaut pour toutes les étiquettes de la clé, sur tous les tableaux du projet, dans la page comme dans les exports. Il est gardé dans `boards.jsonl` avec l'histoire des tableaux, et `sideco labels` le rappelle en dernière ligne. ⚠️ Il ne s'annule pas par `Undo` : il se rechoisit. Il n'est pas dit à Claude parmi tes changements, et l'historique le montre quand il porte sur tout le projet, pas sur un seul tableau. Le passé se regarde avec les couleurs qu'il avait.

Une étiquette se renomme partout d'un coup : `sideco relabel type:bug type:issue` au terminal, ou, dans la page, le point au début de sa puce (onglet `Detail`), puis le champ sous les couleurs et `Rename everywhere`. Toutes les cartes qui la portent, sur tous les tableaux, prennent le nouveau nom. Renommer vers un nom déjà porté réunit les deux étiquettes. `Undo` le défait tableau par tableau : un seul `Undo` pour toutes les cartes d'un tableau. L'étiquette renommée passe en dernier sur la carte, et `Undo` ne lui rend pas sa place d'avant.

Une puce pressée, sur la carte ou dans l'onglet `Detail`, filtre le tableau sur son étiquette : les cartes qui ne la portent pas s'effacent sans bouger, les liens vers elles aussi, et une barre posée sur le coin du tableau dit les étiquettes du filtre et combien de cartes il garde (« 2 cartes sur 3 »). `@bastien` donne ainsi « mes cartes ». Une autre puce pressée s'ajoute au filtre : entre étiquettes d'une même clé, l'une ou l'autre suffit (`type:bug` ou `type:feature`) ; entre clés, il faut une de chaque (`type:bug` et `@bastien`). La barre montre chaque étiquette du filtre : pressée, elle en sort, les autres restent. La même puce pressée à nouveau la retire aussi ; « Tout montrer » les retire toutes d'un coup et rend toutes les cartes. Le filtre suit d'un tableau à l'autre, et ne dure que le temps de la page.

<sub>Source : `src/domain/workspace.ts` (`normalLabel`), `src/domain/digest.ts` (`describeLabels`) ; `tests/unit/labels.test.ts`.</sub>

### Retrouver une carte

`sideco find` cherche dans tous les tableaux les cartes qui portent chacun des mots, dans leur nom, leurs étiquettes, leur détail ou leurs notes. Une ligne par carte, le tableau et l'id d'abord, pour enchaîner sur `sideco show ID`.

```sh
sideco find paiement                  # toutes les cartes qui en parlent
sideco find stock reserver            # les deux mots, dans n'importe quel ordre ; ni casse ni accents
sideco find T100 --board backlog      # la carte T100 et celles qui la citent, jamais T1000
```

Quand le mot n'est pas dans le nom, la ligne dit où il est : `[labels]`, `— detail: …les mots autour…` ou `— note N3: …`.

Dans la page, `/` ou `⌘K` (`Ctrl+K` hors Mac) ouvre la même recherche au-dessus du tableau. Les cartes trouvées se listent au fil de la frappe : celles du tableau affiché d'abord, la carte de cet id en tête, puis celles des autres tableaux, chacune avec le nom de son tableau et, si le mot n'est pas dans son nom, l'endroit où il est. Les flèches choisissent ; une carte du tableau affiché est pointée sur le tableau. Entrée, ou un clic, va à la carte : la page ouvre son tableau s'il le faut, et le clavier se pose sur elle. Échap referme.

Chaque carte a son adresse, `#/b/TABLEAU/ID` (par exemple `http://127.0.0.1:4747/w/sideco-1a2b3c/#/b/backlog/T182`) : l'adresse de la page suit la carte choisie, et l'ouvrir, collée ailleurs ou après un rechargement, ouvre son tableau, centre la carte, la choisit et la surligne un instant. `#/b/TABLEAU` seul ouvre le tableau. Un id est unique dans tout le projet ; le lien porte quand même le tableau, qu'il ouvre. Une note a aussi la sienne, `#/b/TABLEAU/N253` : elle ouvre l'onglet Notes sur sa discussion et choisit sa carte ; une discussion close s'ouvre dans la liste des closes ; une note qui n'est plus là ouvre le tableau et le dit. Le lien à partager est celui que `sideco url T182` ou `sideco url N253` imprime, `/go/TABLEAU/ID` (par exemple `http://127.0.0.1:4747/w/sideco-1a2b3c/go/backlog/T182`) : il ouvre la même chose, et mène la page déjà ouverte à la carte plutôt que d'en ouvrir une autre ; une page hors de vue depuis un moment, derrière un autre onglet, sa fenêtre entièrement couverte ou réduite, reste telle quelle et l'onglet du lien montre la carte ; la page, elle, garde `#/b/` dans sa propre adresse.

<sub>Source : `src/domain/find.ts` (`findInWorkspace`), `src/domain/digest.ts` (`describeFind`), `src/web/view.ts` (`findHits`) ; `tests/unit/find.test.ts`, `tests/unit/find-hits.test.ts`.</sub>

## Les données

Tout est un événement dans un journal en ajout seul ; le tableau, l'historique et les exports en sont des projections.

```mermaid
flowchart LR
    J[("journal<br/>.sideco/*.jsonl")] --> R[rejeu] --> B[tableau] --> S[scène<br/>mise en page calculée] --> V[SVG]
    V --> P[page en direct]
    V --> E[exports et site publié]
```

<sub>Source : `src/domain/` (`workspace.ts`, sa fonction `replay` ; `layout/`, `render/svg.ts`). Le même peintre SVG sert la page et les exports.</sub>

Les fichiers d'un projet sont rangés dans `~/.sideco/<id>/` (`$SIDECO_HOME` pour un autre dossier), sous un id que le registre `~/.sideco/workspaces.json` donne au projet ; tous les worktrees d'un clone partagent le sien. `sideco data` liste les projets, leur poids et ceux dont le dossier a disparu ; `sideco data --relink ID DOSSIER` rend son id, et ses tableaux, à un projet déplacé. Un projet qui a un dossier `.sideco/` y garde ses fichiers : créer ce dossier avant le premier tableau permet de versionner le journal. `sideco data --move` range les tableaux du projet dans son `.sideco/`, ou les en sort vers `~/.sideco` ; le compagnon lâche d'abord le projet, et git voit le dossier apparaître ou disparaître.

| Fichier | Contenu | Git, dans `.sideco/` |
| --- | --- | --- |
| `boards.jsonl` | L'histoire des tableaux | ✅ à versionner |
| `sessions.jsonl` | La trace des sessions : prompts, outils lancés, tâches | ❌ ignoré (local) |
| `~/.sideco/usage/` | Le journal d'usage, si `sideco usage on` l'a allumé : le nom des gestes et des commandes, jamais leur texte, un fichier par mois ; `sideco usage show` les compte, `purge` les efface | ❌ hors du projet |
| `server.json` | L'adresse du compagnon en cours | ❌ ignoré |
| `site/` | Le site publié | ❌ ignoré |

Un seul compagnon sert tous les projets de la machine, chacun sous `/w/<id>/` avec son propre journal ; `http://127.0.0.1:4747` mène au seul projet ouvert, ou les liste. Deux commandes qui le démarrent au même moment obtiennent le même. `sideco stop` arrête le compagnon, quels que soient les projets qu'il sert, et tout autre qu'un Sideco plus ancien aurait laissé tenir un projet ; `sideco close` ferme seulement le projet où il est lancé, et le compagnon s'arrête avec le dernier. Une ligne de commande refuse un compagnon d'un autre protocole.

Le compagnon n'écoute que sur `127.0.0.1` et refuse les requêtes d'une autre origine. La page et ce qui est publié n'exécutent aucun script que le leur, et un texte écrit depuis la 0.5.0 perd ses caractères de contrôle et les marques qui inversent son sens : ce qu'une personne écrit s'affiche en mots chez les autres.

`sideco share HOST --team ÉQUIPE --aud AUD` ouvre ce projet, ou un autre avec `--space ID`, à un hôte public : celui d'un tunnel (Cloudflare Tunnel) vers le compagnon, derrière Cloudflare Access, qui décide qui entre. `ÉQUIPE` est le nom de l'équipe Access (`ÉQUIPE.cloudflareaccess.com`), `AUD` l'étiquette de l'application. Par cet hôte, en https seulement, on lit et on écrit les tableaux de ce projet. Le reste demeure sur la machine : le MCP, les routes de l'agent (`changes`, `wait`), l'ouverture du navigateur et des fichiers, l'arrêt, l'accueil et les autres projets. Chaque requête doit porter le jeton `Cf-Access-Jwt-Assertion` qu'Access signe : le compagnon en vérifie la signature par les clés de l'équipe, l'application et l'expiration, sinon il répond 401. Toute requête qui porte un en-tête `Cf-*` est traitée comme publique, même si le tunnel la présente sous l'adresse locale. Par cet hôte, seul le propriétaire donne le tour à Claude : `--owner EMAIL` le nomme par l'e-mail qu'Access atteste, et la page cache « Envoyer à Claude » aux autres, à qui le compagnon répond 403 ; sans `--owner`, personne ne donne le tour par l'hôte public. `sideco share --stop` referme le projet ; un redémarrage du compagnon aussi.

`sideco share HOST --demo` ouvre le projet à tous, sans porte : c'est la démo publique. Le visiteur écrit sans identité, la page lui cache « Envoyer à Claude », et le compagnon refuse les images collées (403). Les routes de l'agent restent sur la machine, comme pour un partage. L'espace a des limites : 12 tableaux, 50 tableaux retirés, et par tableau 150 cartes, 300 liens et 150 notes. Un lot compte au plus 20 commandes et ajoute au plus 200 changements, et une requête pèse au plus 1 048 576 octets ; le visiteur n'envoie aucune commande de session, et un lien `/go/` ne mène que son propre onglet. Une adresse suit la démo dans 8 pages au plus, et la démo est suivie dans 200 pages au plus ; une page trop en retard repart d'un instantané, et une page qui ne lit plus est lâchée, puis revient d'elle-même. Au-delà de 20 000 événements depuis la dernière remise à zéro, la démo refuse toute écriture (« The demo is full until its next reset ») ; elle se lit toujours. Un lot qui dépasse une limite est refusé en entier, et la réponse nomme la limite. La machine, c'est sa boucle locale : dans un conteneur, une requête venue d'une autre adresse est celle d'un visiteur, quels que soient ses en-têtes ; seule une commande lancée à l'intérieur (`docker exec … sideco reset`) remet la démo à zéro ou l'arrête, et `GET /health` répond sur le port publié du conteneur, pas par l'hôte public. Seuls les tableaux que le lot change sont mesurés : un tableau plein laisse retirer des cartes et n'empêche pas d'écrire sur les autres. Le débit se limite en amont, chez Cloudflare. Un redémarrage oublie ce partage. `sideco serve --demo HOST`, ou `SIDECO_DEMO_HOST`, démarre donc le compagnon directement en démo du projet qu'il sert : c'est ce qu'utilise un conteneur. `sideco reset GRAINE` vide l'espace de la démo et y applique la graine, un lot au format de `sideco apply`, écrit par l'agent (ou `--as human`). Le compagnon continue de tourner, et les pages ouvertes repartent du nouveau journal. Les ids sont les mêmes à chaque remise à zéro. Une ligne fausse refuse la remise à zéro et laisse la démo telle quelle. La commande refuse tout espace qui n'est pas la démo.

### Venir de Vico

Sideco s'appelait Vico jusqu'au 2026-11-19.

| Ancien | Nouveau | Transition |
| --- | --- | --- |
| `.vico/` | `.sideco/` | ✅ un projet qui n'a que `.vico/` continue de le lire |
| `VICO_SESSION`, `VICO_BOARD`… | `SIDECO_SESSION`, `SIDECO_BOARD`… | ✅ l'ancienne variable compte quand la nouvelle est absente |
| commande `vico` | commande `sideco` | ✅ `bin/vico` renvoie à `sideco`, pour les sessions ouvertes avant le renommage |
| plugin `vico@vico` | plugin `sideco@sideco` | ❌ à réinstaller |

Pour passer un projet à `.sideco/`, arrête le compagnon puis renomme le dossier :

```sh
sideco stop
mv .vico .sideco
```

Pour le plugin et le lien de commande :

```sh
claude plugin uninstall vico@vico
claude plugin marketplace remove vico
claude plugin marketplace add /chemin/vers/sideco
claude plugin install sideco@sideco
rm ~/.local/bin/vico
ln -s /chemin/vers/sideco/bin/sideco ~/.local/bin/sideco
```

## Avec le bac à sable de Claude Code

Par défaut, le bac à sable de Bash bloque les connexions locales, et il interdit toujours d'ouvrir un navigateur. Les hooks du plugin n'y sont pas soumis ; les commandes `sideco` de l'agent, si.

| Commande de l'agent | Bac à sable par défaut | Avec `allowLocalBinding` |
| --- | --- | --- |
| `sideco boards`, `sideco show`, `sideco status`, `sideco export` | ✅ elles lisent le journal | ✅ |
| `sideco apply`, `sideco add`, `sideco pass`, `sideco wait`… | ❌ `this shell may not connect to the companion` | ✅ |
| `sideco open`, compagnon démarré par le plugin (hors bac à sable) | ❌ même message | ✅ le compagnon ouvre la page à la place du shell |
| `sideco open`, compagnon démarré par ce shell (premier usage dans un projet) | ❌ refusé ; ⚠️ le message `this shell may not start the companion` n'est vérifié qu'en test unitaire | ⚠️ observé le 2026-11-18 dans un projet sans `.sideco/` : l'espace de travail est créé, le compagnon démarre et son adresse s'affiche, les écritures passent ; la page ne s'ouvre pas (`could not open the browser`, code de sortie 1). Relancer `sideco open` hors bac à sable, ou ouvrir l'adresse |

<sub>Source : essais du 2026-11-18 dans une session Claude Code 2.1.326 sous bac à sable, `allowLocalBinding` activé ; colonne « par défaut » constatée le 2026-11-17.</sub>

Sur un ❌ ou un ⚠️, l'agent relance la commande hors du bac à sable (le skill le lui dit), ce qui peut demander ton accord. Le réglage qui l'évite presque toujours, dans `settings.json` :

```json
{
  "sandbox": {
    "network": { "allowLocalBinding": true }
  }
}
```

⚠️ Non essayé : `"excludedCommands": ["sideco *"]`, qui d'après la documentation de Claude Code ([sandboxing](https://code.claude.com/docs/en/sandboxing), lue le 2026-11-17) sort `sideco` du bac à sable et lèverait aussi le dernier cas.

## Avec agy

agy (Antigravity) se sert des mêmes tableaux par les outils MCP de Sideco.
Dans le projet, une fois :

```sh
sideco setup agy
```

La commande déclare le relais `sideco mcp` dans `.agents/mcp_config.json`, à
côté de tes propres serveurs, et lie le skill en `.agents/skills/sideco`. Un
fichier qu'elle ne sait pas lire, ou un dossier de skill à toi, reste tel
quel. `sideco open` rappelle la commande tant qu'agy est installé et que le
projet ne l'a pas.

agy demande avant d'appeler un outil. Avec `agy -p`, qui ne peut pas
demander, autorise les outils pour cette session :
`--settings '{"permissions":{"allow":["mcp(sideco/sideco_boards)"]}}'`, une
entrée par outil.

<sub>Source : essai d'agy du 2026-12-03 (T349). ⚠️ Non essayé : un projet
sans git, et un `*` à la place du nom de l'outil.</sub>

## Avec Cursor

Cursor se sert des mêmes tableaux par les outils MCP de Sideco. Dans le
projet, une fois :

```sh
sideco setup cursor
```

La commande déclare le relais `sideco mcp` dans `.cursor/mcp.json`, à côté de
tes propres serveurs ; un fichier qu'elle ne sait pas lire reste tel quel.
Redémarre ensuite Cursor, ou active le serveur sideco dans Cursor Settings >
MCP. Elle ne lie aucun skill.

<sub>Source : la forme de `.cursor/mcp.json`, telle que plusieurs sources la
donnent (T564). ⚠️ Non essayé dans Cursor, dont la documentation n'a pas été
lue.</sub>

## Développer

```sh
bun test tests/unit          # domaine, serveur, CLI, hooks, vues : sans réseau
bun test tests/integration   # le vrai binaire, un vrai port
bun test tests/e2e           # la page dans Chrome (playwright-core, Chrome installé)
SIDECO_SLOW=6 bun test tests/e2e  # la même, la page six fois plus lente : une course qui casse la CI se montre ici
bun run typecheck && bun run lint
```

| Niveau | Ce qu'il prouve | Tests | Hors bac à sable |
| --- | --- | --- | --- |
| Unitaire | Règles du domaine, mise en page, exports, hooks, contrat du plugin, textes des deux langues, annulation, fils de discussion, hauteur des cartes, écoute longue, « + » au survol, commande sans effet, fin de session, noms dans un lot, arrêts de l'historique, marque « non lu », empreinte de la page | 643 | non |
| Intégration | `bin/sideco` de bout en bout : serveur, lots, attente, hooks par stdin, publication, suppression, ouverture de la page, langue des exports et de la page servie, réponse à une note, fin de session, noms dans un lot | 45 | oui (port local) |
| Bout en bout | La page dans Chrome : ajout, glisser, renommer, notes, historique, passage de main, suppression (par Claude et depuis la page), redémarrage, bascule de langue, annuler / rétablir, fils de discussion, passage de main sans écoute, « + » au survol, carte rouverte sans changement, fil clos avec une réponse en cours, historique du tableau affiché, marque « non lu », page rechargée après une mise à jour | 66 | oui (navigateur) |

<sub>Source : exécution du 2026-11-19 (Bun 1.4.4, macOS) ; la CI GitHub Actions les relance à chaque push.</sub>

Le code suit le découpage du domaine :

| Dossier | Rôle |
| --- | --- |
| `src/domain/` | Événements, commandes, règles, ateliers, mise en page, rendu SVG, exports. Pur, sans entrée-sortie |
| `src/server/` | Journal, diffusion des événements, HTTP et SSE |
| `src/cli/` | La commande `sideco` et le traitement des hooks |
| `src/web/` | La page : TypeScript sans framework, assemblée en un seul fichier HTML |
| `hooks/`, `skills/`, `.claude-plugin/` | Le plugin Claude Code |

Le pourquoi des choix est dans [PRD.md](PRD.md).

## Limites connues

- ⚠️ Le contenu de `TodoWrite` n'est pas documenté côté hooks : les tâches sont lues prudemment, et peuvent manquer dans le panneau de session.
- La page ne reçoit les outils lancés par Claude que pour les quatre derniers tours de chaque session, ceux que montre l'onglet `Session` : c'est les quatre cinquièmes du journal en moins à l'ouverture. En remontant l'historique, un tour plus ancien montre sa demande, sans ses outils. Le journal, lui, les garde tous.
- ⚠️ Deux personnes qui modifient `boards.jsonl` chacune de leur côté auront un conflit de fusion : le multi-utilisateur n'est pas traité. Sideco nomme alors la ligne du conflit et s'arrête jusqu'à ce qu'un côté soit gardé.
- Le compagnon s'arrête seul 5 minutes après que la dernière page et la dernière session l'ont quitté. Une session tuée sans se terminer le garde en marche jusqu'à 12 h. `SIDECO_IDLE_MS` règle le délai ; `SIDECO_IDLE_MS=off` le garde en marche jusqu'à `sideco stop`.
- Le compagnon écoute sur `127.0.0.1`. `SIDECO_HOST` choisit une autre adresse : `0.0.0.0` dans un conteneur, dont le port est publié sur la boucle locale de la machine (`-p 127.0.0.1:PORT:4747`). La garde ne change pas : un en-tête Host ou Origin étranger reste refusé.
- Une session sans interface (`claude -p`) n'est jamais réveillée par un passage de main : elle doit pouvoir se terminer.
- Claude au repos depuis plus de 12 h n'est plus réveillé par un passage de main : la page le dit, et il lit tes changements à ton prochain message dans le terminal.
- Mac en veille, capot fermé : un passage de main n'atteint Claude qu'au prochain réveil de maintenance du Mac, environ toutes les 16 minutes, et aussitôt le capot ouvert. Aucun passage n'est perdu : le hook qui l'attend perd le compagnon pendant la veille et le retrouve à un réveil. Mesuré le 2026-12-09 (T205) : en une nuit, 6 passages sur 6 ont réveillé Claude, dont deux après 939 s et 1 016 s capot fermé ; 214 ms une fois le capot ouvert.
- La durée d'écoute se lit dans `hooks/hooks.json` au démarrage de la session : après une mise à jour du plugin, relance Claude Code. ⚠️ Une compaction de la conversation (`/compact`) ne relance pas l'écoute si elle était déjà close. ✅ Elle la laisse ouverte : réveil en 47 ms juste après un `/compact`, machine éveillée (T205, 2026-12-08).
- Une personne par espace de travail sur la machine. Plusieurs sessions de Claude Code peuvent s'y partager les tableaux : chacune suit ceux qu'elle écrit ou lit. Pour inviter d'autres personnes, `sideco share` ouvre un espace par un hôte public derrière Cloudflare Access (voir plus haut) ; un seul partage à la fois.
