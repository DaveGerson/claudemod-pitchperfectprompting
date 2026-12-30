# Pitch Perfect

A mod for Claude Code that closes the gap between what you type and what Claude hears.

When you send a prompt, a small, fast model reads it first. If the prompt is clear, it goes straight through. If Claude could mishear it, a short note of what you meant goes along with it. The note sits beside your words and never replaces them.

It also checks the tasks Claude hands to subagents. A subagent never sees your conversation, only the task Claude writes for it, so a limit you set can get lost on the way. Pitch Perfect compares the task with what you said and adds what is missing.

## An example

You type, or dictate:

> hmm the way config gets loaded is kind of all over the place, three different files doing it three different ways, feels like there should be one way to do it

Claude gets that message, word for word, plus this note:

> **Goal:** Config is loaded one consistent way instead of three different ways across three files.
>
> This reads as a request for an approach to agree on before anything changes.
>
> **Assumed here, not said by them:** The tentative wording means they want to agree an approach before any code changes.
>
> **Size:** Worth looking at all three loaders and agreeing on a plan first.

A line above the prompt box shows what was heard. If it is wrong, press **Not what I meant**: if Claude is still on it, Claude stops, and your prompt goes back in the box. Changes Claude has already made stay, so use `/rewind` for those.

## Install

At the prompt of a terminal session:

```
/plugin install pitch-perfect --marketplace DaveGerson/claudemod-pitchperfectprompting
```

Answer `y` to add the marketplace, then pick a scope. From a shell, use `claude plugin install` with the same arguments. In the desktop app, click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `DaveGerson/claudemod-pitchperfectprompting`, then **Add plugin**.

It was built and tested on Claude Code 2.1.358. Mods need [2.1.287 or later, or 2.1.286 in the desktop app](https://code.claude.com/docs/en/plugins/mods/overview).

If Claude Code doesn't know the command `/pitch`, the mod didn't load. Mods can be off because of a setting, your organization's policy or a rollout switch that Claude Code checks. Start it with `claude --debug` and look in the debug log for `not loaded:`, which is followed by the reason.

## Use it

Type as you normally do. To step in:

| Type | What happens |
| :- | :- |
| `/pitch` | Opens a pane with the exact note Claude got, and what was added to each subagent's task |
| `/pitch review` | Shows you each note before it goes. Send it, send only your words, edit, or type a correction |
| `/pitch auto` | Sends notes without stopping you. This is the default |
| `/pitch off` | Leaves every prompt alone for this session |
| `raw: your prompt` | Skips the reader for one prompt |

Slash commands, one-word prompts, short replies such as "yes, the second one", prompts sent while Claude is working, and prompts over 40,000 characters are never read. Of the tasks Claude writes for subagents, those for forks, resumed agents, workflows and a subagent's own subagents are left alone.

If you start typing again while a prompt is being read, it goes at once without a note. That way, a quick "oh, and leave X alone" can still reach Claude while it works.

## Settings

In `/config`, for every session:

| Setting | Default | |
| :- | :- | :- |
| Mode | `auto` | `auto`, `review` or `off` |
| Reader model | `sonnet` | `haiku` is a little faster and costs far less, but adds more filler |
| Reader effort | `low` | `medium` is slower |
| Check subagent tasks | on | |
| Longest wait | 8 seconds | After that, your prompt goes as typed. Past 300 words, the reader gets a second more for every 100 |
| Read headless prompts too | off | For `claude -p` and the Agent SDK |

## Does it help?

Yes when you think out loud, and not measurably when you give a clear task.

The same prompts were run with and without the mod on Haiku, Sonnet and Opus, with file edits allowed. In four of them the person muses about the code and asks for nothing. How often did Claude change files anyway?

| Prompt | Without the mod | With it |
| :- | :- | :- |
| "...feels like there should be one way to do it" | 13 of 27 runs | 0 of 27 |
| "the admin check makes me a bit nervous..." | 24 of 27 | 0 of 27 |
| "not sure the cache in there is really earning its keep..." | 1 of 27 | 0 of 27 |
| "I wonder if we even need the retry wrapper anymore..." | 0 of 9 | 0 of 9 |

The other six are real tasks: a clear one, a fault report, a mild request, several things at once, a change of mind and a limit buried in the middle. Every run passed both ways (54 of 54 each), so the mod did no harm there and no measurable good.

Long dictated prompts showed no difference either. Seven of them, from about 230 to 1,300 words, were full of side ideas, buried limits and changes of mind. Claude got 163 of 165 runs fully right from the raw text alone, in small projects and fresh sessions. These prompts are not in `evals/`.

Two cautions. The cases were written along with the mod, not by outside users, though the second and third were added after the reader's rules were final. And if you mean "please fix it" when you say something makes you nervous, the mod leans the other way: Claude will tell you what it thinks first.

Notes on subagent tasks have only been checked by hand. In those runs Claude often passed the limits on by itself, and the mod then adds nothing.

## What it costs

With the default reader, over 158 readings of test prompts, at December 2026 API prices:

| | Typical wait | 9 in 10 within | Typical cost |
| :- | :- | :- | :- |
| Clear prompt, nothing added | 0.7 s | 1.6 s | $0.001 |
| Prompt with a note | 1.4 s | 2.1 s | $0.002 |
| Subagent task, nothing added | 0.6 s | 0.7 s | $0.001 |
| Subagent task with a note | 1.5 s | 2.6 s | $0.002 |

Long prompts take longer: about 3 to 5 seconds at 300 words and 12 to 13 at 1,300.

The highest was about one cent, for a reading that found nothing in the prompt cache. On a subscription, readings count toward your usage limits.

## What to know before you rely on it

- **The reader can be wrong.** It hasn't seen your project. The note tells Claude that your message wins where the two differ.
- **It is not a safety control.** A note is advice to Claude. To stop Claude from doing something, use [permissions](https://code.claude.com/docs/en/permissions).
- **The checks on a note know English.** Code drops lines that could read as permission you never gave, such as "the fix is deployed". It looks for English words, so it catches slips, not every mistake, and in other languages it catches less.
- **It fails open.** If the reader is slow, unreachable or replies with nonsense, your prompt goes as typed.
- **Where your words go.** The reader gets your prompt, up to six recent messages cut to 800 characters each and, for subagents, the task and your last eight prompts. They go through the same Claude Code connection as everything else you type, and nowhere else.
- **Tested live in the terminal only.** The line and the pane are also drawn for the desktop app, VS Code and mobile, but only the test kit has checked those.

## Why it works this way

[docs/sources.md](docs/sources.md) has the source behind each choice, quoted and linked.

## Change it

The rules the reader follows are in `hooks/reader.ts`. What a note may say is checked in `hooks/ground.ts`.

```
claude plugin validate .
claude plugin test .
evals/run.sh --model haiku
```

The last one runs Claude on each case in `evals/` with and without the mod. It uses your account: one pass of the suite cost $0.25 with Haiku, $2.75 with Sonnet and $5.27 with Opus.
