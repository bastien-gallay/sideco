# ADR 0001 : serveur MCP servi par le démon, relais stdio

| Champ | Valeur |
| --- | --- |
| Statut | Accepté |
| Date | 2026-12-01 |
| Carte | T312 (L6), tranches T349, T350, T351 |
| Décidé par | Bastien, en séance grill-me avec Claude |

## Contexte

Sideco se pilote par la CLI `sideco` et les hooks de Claude Code (PRD, D3).
Un agent sans hooks ni shell ne peut pas s'en servir. La version en ligne
(L9b) n'aura pas de shell. Le démon unique sert déjà un espace par dépôt
sous `/w/<id>/` (L1 à L3, livrés).

Faits relevés le 2026-12-01 :

- Claude Code lance un serveur MCP stdio hors du sandbox Bash, lui donne
  `CLAUDE_CODE_SESSION_ID`, répond à `roots/list`
  (code.claude.com/docs/en/mcp.md, env-vars.md, sandboxing.md).
- agy (Antigravity) lit `.agents/mcp_config.json` et coupe un appel
  d'outil à 180 s (antigravity.google/docs/mcp).
- Anthropic conseille peu d'outils, regroupés par un paramètre `action`
  (anthropic.com/engineering/writing-tools-for-agents ;
  platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools).

## Options

| # | Option | Pour | Contre |
| --- | --- | --- | --- |
| O1 | Protocole MCP dans le processus stdio `sideco mcp` | Démon inchangé | La version en ligne réécrit tout |
| O2 | ⭐ Protocole servi par le démon à `/w/<id>/mcp`, `sideco mcp` simple relais | Une seule implémentation pour le local et l'en ligne | Le démon porte un protocole de plus |
| O3 | Streamable HTTP seul, sans relais | Aucun processus de plus | Pas de session ni de réveil du démon ; adresse fixe dans la configuration |

## Décision

O2, avec :

- six outils typés à paramètre `action` : `sideco_boards`, `sideco_cards`,
  `sideco_links`, `sideco_notes`, `sideco_turn`, `sideco_batch` ;
- des réponses dans le texte de la CLI, produit par le même code ;
- une session par processus de relais ;
- `wait` borné à 150 s ;
- un seul skill, outils MCP d'abord, CLI en repli.

## Conséquences

- ✅ Claude Code, agy et la future version en ligne parlent au même code.
- ✅ Plus de refus du sandbox pour un agent qui passe par le MCP.
- ⚠️ Après `/clear`, Claude Code garde l'ancien identifiant de session dans
  le relais.
- ⚠️ Le contrôle d'accès de `/w/<id>/mcp` attend L8 et L9a, comme les
  autres routes.
- 🔁 À revoir si l'essai d'agy (T349) montre qu'il ne donne ni `roots` ni
  dossier courant utilisable.
