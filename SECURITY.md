# Security

## Report a vulnerability

Please report it privately, not in a public issue: open the repository's
**Security** tab and choose
[**Report a vulnerability**](https://github.com/bastien-gallay/sideco/security/advisories/new).
Only the maintainer sees the report.

Say what an attacker can do, with the steps to reproduce it, the Sideco
version (`sideco --version`) and your system. A fix ships in a release, and the advisory is published with it, with
your name if you wish.

## Supported versions

Sideco is early: only the latest release gets security fixes. Update with
`claude plugin marketplace update sideco && claude plugin update sideco@sideco`, or download the latest binary from the
[releases](https://github.com/bastien-gallay/sideco/releases).

## What Sideco exposes

These are the boundaries a report would most likely cross:

- **The local server.** It listens on `127.0.0.1` only and refuses requests
  from another origin. A web page that can reach it, read a board or write
  to one is a vulnerability.
- **The hooks.** Claude Code runs them on the events of a session; outside a
  Sideco workspace they exit at once. A way to make them run something else,
  or to act outside the project, is a vulnerability.
- **The log.** Every change is an event in `boards.jsonl`. Text written on a
  board is shown to the agent as data: a board that makes Sideco itself run
  a command is a vulnerability.
- **The public demo**, `demo.sideco.dev` once it is online, is anonymous
  and reset on a schedule. A way out of its limits, or into the machine that hosts it, is a
  vulnerability.

Sideco sends nothing anywhere and has no telemetry. What Claude reads of a
board goes where the rest of the Claude Code session goes: that is Claude
Code's boundary, not Sideco's.
