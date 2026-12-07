# Install Sideco

Enough to install Sideco, check it works, keep it up to date and take it
away. To make a first board once it is in, read [Start](start.md). En
français : [Installer](install.fr.md).

## What you need

| You need | Check it with |
| --- | --- |
| Claude Code | `claude --version` |
| [Bun](https://bun.sh) 1.4 or later | `bun --version` |
| macOS or Linux; Windows is untried | |

## Install

Run this in your terminal, not inside a Claude Code session:

```sh
claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Without Bun yet, install it in the same line:

```sh
curl -fsSL https://bun.sh/install | bash && claude plugin marketplace add bastien-gallay/sideco && claude plugin install sideco@sideco
```

Without Bun, one binary holds the command line and the companion: the [README](../README.md#without-bun-one-binary) says where to take it and what macOS asks of an unsigned binary. The plugin itself still runs on Bun.

## Check it works

1. `claude plugin list` shows `sideco`.
2. Start Claude Code in a project and ask for a board: *"Let's model the
   checkout flow on the Sideco board"*. The board opens in your browser, at
   `http://127.0.0.1:4747/w/<id>`.

If no board opens, see [If something goes wrong](../README.md#if-something-goes-wrong).

## Keep it up to date

```sh
claude plugin marketplace update sideco && claude plugin update sideco@sideco
```

The server keeps the code it started with: ask Claude to run `sideco stop`,
then `sideco url`. A page left open reloads by itself.

## Options

| To | Do |
| --- | --- |
| See the board's address in Claude Code's status line | Ask Claude to run `sideco statusline --install` |
| Try a clone without installing it | `git clone https://github.com/bastien-gallay/sideco.git ~/sideco`, then `claude --plugin-dir ~/sideco` |
| Use Claude Code's sandbox | Read [With Claude Code's sandbox](guide.md#with-claude-codes-sandbox) |
| Use the boards from agy | `sideco setup agy` in the project; read [With agy](guide.md#with-agy) |
| Use the boards from Cursor | `sideco setup cursor` in the project; read [With Cursor](guide.md#with-cursor) |

## Take it away

```sh
claude plugin uninstall sideco@sideco
```

Your boards stay: `~/.sideco`, and the `.sideco/` folder of a project that
has one, are yours to keep or delete. What the plugin adds to your machine
is listed in [On your machine](../README.md#on-your-machine).
