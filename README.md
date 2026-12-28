# caveats

**Your coding agent told you what it didn't test. You were three sessions away by then.**

`caveats` reads your local Claude Code sessions, pulls out every "not tested", "still hardcoded", "I skipped" and "you'll need to", and matches each one to the files in your diff.

```sh
npx caveats --diff
```

> Not on npm yet. Until then, run it from GitHub: `npx github:Maliplt/caveats --diff`.

![caveats --diff listing four things the agent said it did not do, each with the changed files it concerns](https://raw.githubusercontent.com/Maliplt/caveats/main/docs/demo.svg)

## Why

Agents are fairly honest at the end of a task. The line about what wasn't checked is there, below the summary, in one of the ten sessions you ran this week. Then you merge the branch from another window, and Claude Code removes old transcripts after 30 days by default.

So the moment to see that line again is right before you ship the files it's about.

## Use

```sh
npx caveats                    # this repository (every project, when run outside one)
npx caveats --diff             # only files changed since main, uncommitted ones too
npx caveats --diff v1.4.0      # since a tag, branch or commit
npx caveats src/checkout.ts    # one file or folder
npx caveats --all              # every project

npx caveats show c738a03       # full text, and the command to resume that session
npx caveats done c738a03       # handled, hide it
```

Paste it into a pull request:

```sh
npx caveats --diff --md
```

Stop a push while something is open, in `.git/hooks/pre-push`:

```sh
#!/bin/sh
npx caveats --diff --strict --kind untested,failing,stubbed
```

`--json` is there for everything else. `caveats --help` lists the rest.

## What it finds

| Label | The agent wrote something like |
| --- | --- |
| not tested | "I couldn't verify the webhook", "only tested on Linux" |
| still failing | "2 specs are still failing", "known issue" |
| placeholder | "still hardcoded", "mocked for now" |
| left out | "I skipped", "not implemented yet" |
| assumption | "I assumed", "I'm not sure whether" |
| your step | "you'll need to add the key", "before you deploy" |
| asked you | a question the session ended on, still unanswered |

Lists under headings such as "Not tested" or "Before you deploy" count too. English and Turkish work today. [Another language](#add-a-language) is a few lines.

## How it works

- It takes the agent's last message in each turn. "Not tested yet, running it now" halfway through a turn isn't a caveat.
- It notes the files edited in that turn, by subagents too. A turn with no edits gets the files from the turn before.
- It maps files to their repository, so work done in a git worktree shows up in the main checkout.
- When a later message in the same session says the same thing is now tested or fixed, the caveat is hidden. `--resolved` shows it.

No model is called, so it costs no tokens, and every line you see is a sentence your agent wrote. It has no dependencies, makes no network requests, and only reads your sessions. The one file it writes is `~/.caveats.json`, the list of ids you marked as done.

## What it gets wrong

- It matches wording, so it can misread. In a hand check of 60 hits, drawn at random from public pull requests written with Claude Code, about 8 in 10 were real caveats. Those are descriptions, not sessions, so yours may differ.
- It can't see what the agent didn't admit. No caveats doesn't mean tested.
- Files changed through shell commands aren't tracked, only those changed with the edit tools.
- Claude Code calls its session format internal and changes it between releases. This version was checked against files written by 2.1.357. If a release breaks it, please open an issue.
- Session text can be private. Tokens in common formats are masked, but read `--md` output before you post it.

## Not what you need?

- **Which session is waiting for me right now?** Claude Code's own `claude agents` does that.
- **Answer questions beside the chat you're in?** [loose-ends](https://github.com/RikoAppDev/loose-ends) docks them in a panel, using a small model.
- **Did the agent claim a test it never ran?** [groundtruth](https://github.com/vnmoorthy/groundtruth) checks claims against evidence. `caveats` is the other half: what the agent said openly and nobody read.

## Add a language

The rules are plain patterns in [`src/detect.js`](src/detect.js). Add yours next to the Turkish ones, and a few sentences to `HITS` and `MISSES` in [`test/detect.test.js`](test/detect.test.js). Sentences that must stay quiet matter as much as those that must match.

```sh
npm test
```

Needs Node 18.17 or newer. The tests run on macOS, Linux and Windows for every change.

MIT license. Not affiliated with Anthropic.
