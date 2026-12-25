# Where the rules come from

Each choice in the mod, the source behind it in its own words, and a link. Every quote was matched against the live page on 25 December 2026. Pages change, so check before you rely on one.

## Your words stay yours

**The note goes beside your message and never replaces it.** A small model that rewrites your prompt can drop a detail without you noticing. It could also write in a permission you never gave, because auto mode treats your message as evidence of what you agreed to:

> "Explicit user intent overrides the remaining soft blocks: if the user's message directly and specifically describes the exact action Claude is about to take, the classifier allows it even when a `soft_deny` rule matches."
> — [Configure auto mode](https://code.claude.com/docs/en/auto-mode-config)

Ordinary Claude Code hooks have the same limit by design:

> "`UserPromptSubmit`: can't replace the prompt; it only injects `additionalContext` alongside it"
> — [Hooks reference](https://code.claude.com/docs/en/hooks)

That a rewrite could forge consent is an inference from these rules. No page says so directly.

**The note says it is a reading, and code checks what it can.** Assumptions have a heading of their own. A limit is kept only if the reader can quote the words of yours it came from. A line is dropped when it names a file path, a number, or a git, package manager or Docker command found nowhere in the conversation. So is a line that states a weighty action you never mentioned (a commit, a deploy, a deletion) or says there is no need to ask you first. These checks look for English words, so they catch slips, not every mistake. An earlier prompt rewriter for Claude Code reached the same rule:

> "A fabricated assumption is worse than a vague prompt. When unsure, leave it out."
> — [prompt-preflight](https://raw.githubusercontent.com/SamitMohnot/prompt-preflight/main/prompt_enhancer/system_prompt.py)

**The note states facts and gives no orders.**

> "Text framed as out-of-band system commands can trigger Claude's prompt-injection defenses, which causes Claude to surface the text to you instead of treating it as context."
> — [Hooks reference](https://code.claude.com/docs/en/hooks)

## Mostly, it stays quiet

**A clear prompt goes through with nothing added.**

> "Claude Code is built in a way that, in most cases, your first plain prompt in a fresh session already does the right thing, without any setup on your part."
> — [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)

> "And when you're exploring rather than fixing something specific, a vague prompt like `what would you improve in this file?` is completely fine."
> — [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)

**When there is a note, it is short.**

> "Moreover, simply specifying all requirements does not consistently help, as models have limited instruction-following ability and requirements can conflict. Standard prompt optimizers likewise provide little benefit."
> — *What Prompts Don't Say: Understanding and Managing Underspecification in LLM Prompts*, Findings of ACL 2026, from the abstract as listed in the [ACL Anthology data](https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/2026.findings.xml)

## What a note holds

**The outcome, not the steps.**

> "**Describe the outcome, not the steps.** Say what you want and let Claude find the files."
> — [Prompt library](https://code.claude.com/docs/en/prompt-library)

**Whether you want an answer or a change.**

> "When the user is describing a problem, asking a question, or thinking out loud rather than requesting a change, the deliverable is your assessment. Report your findings and stop."
> — [Prompting Claude Fable 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5.md), sample prompt text

The mod parts from this in one place. A definite fault ("it takes the discount off twice") counts as a request to fix it, because that is what people mean when they type it here.

**What done looks like.**

> "If you name the file, describe the symptom, and say what "fixed" looks like up front, you usually save yourself a round of corrections later."
> — [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)

It is one end state and never an extra checking step. On Claude Opus 5, instructions to add verification backfire:

> "instructions like these cause over-verification on Claude Opus 5, and removing them reduces wasted tokens with no loss in quality."
> — [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5.md)

**A question only when the answer changes the work.** The project often answers it, so Claude looks there first.

> "Make routine judgment calls yourself, and check in only when different readings of the request would lead to materially different work."
> — [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5.md), sample prompt text

## Tasks for subagents

**A subagent never hears you.**

> "It doesn't see your conversation history, the skills you've already invoked, or the files Claude has already read. Claude composes a delegation message that summarizes the task, and the subagent works from there."
> — [Subagents](https://code.claude.com/docs/en/sub-agents)

**So the mod looks for what a task leaves out:** a limit you set, what the result is for, what to report back, and where to stop.

> "Each subagent needs an objective, an output format, guidance on the tools and sources to use, and clear task boundaries. Without detailed task descriptions, agents duplicate work, leave gaps, or fail to find necessary information."
> — [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)

**It knows what each type starts without.**

> "Explore and Plan start without your CLAUDE.md files and the git status snapshot to keep research fast and inexpensive."
> — [Subagents](https://code.claude.com/docs/en/sub-agents)

**It checks at the handoff, not when you type.** Another prompt mod tried to steer subagents from the typed prompt and gave up:

> "Subagent decisions involve information the hook can't see."
> — [claude-code-prompt-improver, issue 33](https://github.com/severity1/claude-code-prompt-improver/issues/33)

**The reader is told never to widen a task,** and what it adds says the task decides. Inside a subagent, the task counts as the user's own message:

> "Inside the subagent, the orchestrator's instruction is the user message, so tasks look fully authorized."
> — [Claude Code auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode)

## What no source answers

None of these pages test the idea behind this mod: a small model that notes what you meant before a larger one reads it. The [README](../README.md) has the measurements made for it.
