# Installer Sideco

De quoi installer Sideco, vérifier qu'il marche, le tenir à jour et le
retirer. Pour un premier tableau une fois installé, lis [Démarrer](start.fr.md).
In English: [Install](install.md).

## Ce qu'il te faut

| Il te faut | Pour le vérifier |
| --- | --- |
| Claude Code | `claude --version` |
| [Bun](https://bun.sh) 1.4 ou plus récent | `bun --version` |
| macOS ou Linux ; Windows n'est pas essayé | |

## Installer

Lance ceci dans ton terminal, pas dans une session Claude Code :

```sh
claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Sans Bun encore, installe-le sur la même ligne :

```sh
curl -fsSL https://bun.sh/install | bash && claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Sans Bun, un seul binaire porte la ligne de commande et le compagnon : le [README](../README.md#without-bun-one-binary) dit où le prendre et ce que macOS demande pour un binaire non signé (clic droit, Ouvrir). Le plugin, lui, tourne toujours sur Bun.

## Vérifier qu'il marche

1. `claude plugin list` montre `sideco`.
2. Lance Claude Code dans un projet et demande un tableau : *« modélisons le
   passage de commande sur le tableau Sideco »*. Le tableau s'ouvre dans ton
   navigateur, à `http://127.0.0.1:4747/w/<id>`.

Si aucun tableau ne s'ouvre, vois [If something goes wrong](../README.md#if-something-goes-wrong) (en anglais).

## Le tenir à jour

```sh
claude plugin marketplace update sideco && claude plugin update sideco@sideco
```

Le serveur garde le code avec lequel il a démarré : demande à Claude de lancer
`sideco stop`, puis `sideco url`. Une page restée ouverte se recharge d'elle-même.

## Options

| Pour | Fais |
| --- | --- |
| Voir l'adresse du tableau dans la ligne d'état de Claude Code | Demande à Claude de lancer `sideco statusline --install` |
| Essayer un clone sans l'installer | `git clone https://github.com/bastien-gallay/sideco.git ~/sideco`, puis `claude --plugin-dir ~/sideco` |
| Travailler avec le bac à sable de Claude Code | Lis [Avec le bac à sable de Claude Code](guide.fr.md#avec-le-bac-à-sable-de-claude-code) |
| Te servir des tableaux depuis agy | `sideco setup agy` dans le projet ; lis [Avec agy](guide.fr.md#avec-agy) |
| Te servir des tableaux depuis Cursor | `sideco setup cursor` dans le projet ; lis [Avec Cursor](guide.fr.md#avec-cursor) |

## Le retirer

```sh
claude plugin uninstall sideco@sideco
```

Tes tableaux restent : `~/.sideco`, et le dossier `.sideco/` d'un projet qui
en a un, sont à toi de garder ou d'effacer. Ce que le plugin ajoute à ta
machine est listé dans [On your machine](../README.md#on-your-machine) (en anglais).
