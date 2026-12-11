/** What `sideco help` prints: every verb of the terminal, by what it is for. */
export const HELP = `sideco — a visual companion for Claude Code

  sideco open                         start the companion if needed and show the page (a page already open is left alone)
  sideco url [BOARD | ID]             print its address, or a board's, a card's or a note's in the page
  sideco statusline                   its address for Claude Code's status line (the session's JSON on stdin)
  sideco statusline --install         put it in Claude Code's status line (~/.claude/settings.json)
  sideco mcp                          the MCP server, on stdio, for Claude Code and agy (the plugin's manifest starts it)
  sideco setup agy                    let agy use the boards: .agents/mcp_config.json and the skill
  sideco setup cursor                 let Cursor use the boards: .cursor/mcp.json
  sideco serve [--port N] [--lang L]  run it in the foreground; it listens on 127.0.0.1, or on $SIDECO_HOST
                                      (0.0.0.0 in a container whose port is published on the machine's loopback);
                                      --demo HOST, or $SIDECO_DEMO_HOST: start as the demo of share --demo
  sideco reset SEED [--as human]      empty the demo's space and apply SEED there, a batch as apply reads it:
                                      the ids are the same at each reset, the open pages start over
  sideco --version                    the version of this Sideco
  sideco stop                         stop the companion, whichever projects it serves; the journals stay.
                                      It also stops by itself 5 min after the last page and session leave
                                      ($SIDECO_IDLE_MS, or off)
  sideco close                        close this project alone; the companion goes on with the others
  sideco share HOST --team T --aud A  open this project (or --space ID) to a tunnel's public host, behind
                                      Cloudflare Access (team T, application aud A): its page and boards only;
                                      --owner EMAIL alone sends to Claude through it; \`sideco share --stop\` ends it
  sideco share HOST --demo            open it to anyone at that host, with no door: a public demo that writes
                                      as nobody, hands nothing to Claude, keeps no image and stays within limits
  sideco init                         create a workspace here: its boards go under ~/.sideco ($SIDECO_HOME),
                                    or in the project's .sideco/ when it has one
  sideco init --template NAME|DIR     and make there the boards of a template: product (story map, kanban,
                                    impact / effort) or design (C4 context, event storming, flow), all empty;
                                    coffee, a project filled in from one workshop to the next; or a
                                    folder of .model.json files as export --format json writes them; one batch, ids taken given anew
  sideco data                         the projects whose boards are under ~/.sideco, their weight, a folder gone
  sideco data --relink ID FOLDER      a project whose folder is gone, found again where it moved
  sideco data --move                  this project's boards from its .sideco/ to ~/.sideco, or back
  sideco usage on|off|show|purge      note which gestures and commands you use, never their text, on this machine only
  sideco status                       boards, sessions, server

Model (BOARD defaults to the only board, or --board ID, or $SIDECO_BOARD)
  sideco formats                      the workshops and their card types
  sideco board new "Title" [--format F] [--id ID] [--on ID] [--folder F]   --on: the card it details (S13); no
                                    --folder, it takes the folder of that card's board, or of the cards it is made of; --folder "" none
  sideco board new "Title" --from CONTEXT [--system ID]   the container diagram of a C4 context: all of it copied
  sideco board rm ID [ID...]          remove a board, or several at once, one undo bringing them back; its history stays
  sideco retitle "Title"              give the board a new title; its id stays
  sideco boards
  sideco show [BOARD]                 a board as text, each detail by its first line: whole with --details, none with
                                    --brief; a part with --lane L, --col N, --notes (the open notes only). The first line names the part.
  sideco show ID [--resolved]         one card: its detail, where it is, its links, its open threads; closed ones whole with --resolved
  sideco add TYPE "Title" [--col N | --lane L] [--before ID] [--id E1] [--from ID [--edge "label"]] [--detail "…"]
  sideco add TYPE "Title" --between A B [--edge "label"]   on a diagram: cut the link A → B through the new card, its name kept from A
  sideco rename ID "Title"            sideco detail ID "Text"
  sideco move ID... --col N | --lane L [--before ID]   (--before alone: before that card, in its cell; on a sequence, a message's row or a participant's column)
  sideco move ID... --to-board B [--lane L]   the cards go to board B under their ids, with the links between them
  sideco move ID... --to-new-board "Title"   the same, to a new board of this board's workshop; one undo takes it all back
  sideco archive [--board B] --to ARCHIVE [--dry-run]   the done cards go to the archive, but those linked to a card still open
  sideco copy ID... --to-board B [--lane L]   a copy of the cards on board B under new ids, with the links between them
  sideco place ID X Y                 on a flow, a C4 or a class diagram: the card goes to that point, and the whole diagram is
                                    placed by hand, its other cards where they stand; links then move nothing
  sideco placing hand|auto            a diagram placed by hand, or by its links again; the places are kept
  sideco view folded|plain            a kanban's tasks shown under their story, or where they are
  sideco done ID                      sideco undone ID
  sideco attach T1 S1                 a task becomes a part of its story, a C4 container goes in its system (not a link); sideco detach T1 lets it go
  sideco gather Q1 Q2                 points of a retro that say the same, one group; sideco ungather Q2 takes one out
  sideco top Q2                       Q2 goes on top of its pile, the card seen for the group
  sideco undo [--dry-run]             take back your own last gesture, named; sideco redo puts it back.
                                    Never the human's, nor another session's: one they changed since is refused, and says why
  sideco rm ID                        sideco rm-col N (an empty column)
  sideco insert-col N                 an empty column N on a timeline, the columns from N on one further right
  sideco move-col FROM TO             a column takes the number TO, its cards with it
  sideco move-col FIRST-LAST TO       a run of columns, in order, starts at TO (an activity with its steps)
  sideco renumber ID [NEW]            a card takes a new id, NEW or the next of its letter; its links, notes and
                                    focus follow, and show and find still name the old one
  sideco renumber --all [--dry-run]   so do the cards under a former letter, or whose id another board keeps
  sideco retype ID TYPE [NEW]         a card takes another kind, and the next id of its letter, or NEW
  sideco lane LANE "Name"             call a column of this board your own way
  sideco label ID type:bug @name ...  put labels on a card, shared by every board; unlabel ID LABEL... takes them off
  sideco labels [LABEL|KEY]           every label of the project and its cards, across boards (labels type: every type:…)
  sideco relabel OLD NEW              a label renamed on every card, on every board (a name in use: the two
                                      become one); one undo a board takes it back
  sideco colour KEY COLOUR|auto       the colour of every label of a key (type, epic, @), on every board:
                                      blue, green, purple, orange, teal, pink, olive or grey; auto leaves it to chance
  sideco find WORDS [--board B]       the cards holding every word, in name, labels, detail or notes, across boards
  sideco sessions                     the sessions open on this project, and what each follows
  sideco session name "Name"          name this session, so the page can tell it from another
  sideco purpose "Question?"          ask this board its own question; "" gives the workshop's back
  sideco folder "Name"                file this board in a folder of the project, one level deep; "" takes it out
                                    --board A,B,C: those boards at once, one gesture, one undo (S533)
  sideco folder "Old" --rename "New"  rename a folder, every board of it, one undo; --rename "" empties it
  sideco origin ID | --clear          this board details card ID, of another board: one card, one board (S13)
  sideco lane hint LANE "What for"     say what a column stands for on this board, or a story map's version
                                       (its goal, its measure: show and the exports say it); "" gives the workshop's back
  sideco axis x|y "Name" [Low] [High] name an axis of a plan and its ends (left/bottom, right/top); "" gives it back
  sideco lane add "Name" [--before L] a kanban column, or a story map's lane across, of this board's own; lane rm L (empty) · lane move L [--before L]
  sideco link SRC DST ["label"] [--undirected | --directed]   no direction: a plain relation, no arrow; sideco unlink SRC DST
                                      on a sequence, between two participants: adds the message M, its two links [--alias NAME]
  sideco reverse SRC DST              turn the link round, its name kept
  sideco relink SRC DST --from ID | --to ID   move one end of the link to another card, its name kept
  sideco focus [ID…] [--why "…"]      no id clears the focus
  sideco note "Text" [--on ID | --on SRC>DST]   open a discussion, on the board, one card or one link
  sideco reply N1 "Text"              answer in the thread of a note
  sideco resolve N1                   close the thread
  sideco resolve --all                close every open thread of the board, as on an archive
  sideco unresolve N1                 open it again (a reply in the page does so too)
  sideco apply [FILE]                 run a batch of the commands above, all or nothing (stdin by default)
                                    in a batch, \`add … --alias NAME\` (or \`note … --alias NAME\`) names what the line
                                    creates, and @NAME is its id on the lines after it: \`link @NAME E1\`

Work with the human
  sideco changes                      what the human changed since you last asked
  sideco pass ["message"]             hand the turn to the human (--to agent [--for SESSION]: to one session)
  sideco follow BOARD…                take these boards: you are told what the human changes on the boards you
                                    follow (those you wrote on or read with \`sideco show\`), not on another session's
  sideco unfollow BOARD…              let go of boards, until you write on one again
  sideco wait [--timeout SECONDS]     block until the human hands it back, then print their changes

Share
  sideco export [BOARD] --format md|html|svg|mermaid|json|excalidraw [-o FILE] [--lang L]
  sideco export --all [--empty] -o DIR  every board as a model file: a template, for init --template DIR;
                                    --empty keeps the boards, their lanes and questions, not their cards
  sideco import FILE [--id ID]        a model.json, as export --format json writes it
  sideco publish [--out DIR] [--lang L]  every board as a static site

Options: --as human|agent   --session ID   --board ID

Language: this terminal speaks English. The page and the exports are in English too,
or in French with --lang fr or SIDECO_LANG=fr; in the page, each reader picks their own.
`;
