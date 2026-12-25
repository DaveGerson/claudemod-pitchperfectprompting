import { atom, read, update } from 'claude-code'
import type {
  EngineInterface,
  PromptSubmitInput,
  PromptSubmitResult,
  Register,
} from 'claude-code'

import type { Heard, Mode, Outcome } from '../types'
import {
  canAsk,
  checkHandoff,
  earlierRows,
  ends,
  isFromPerson,
  isMode,
  listen,
  saying,
  settingsFrom,
} from './listen'
import { isRaw, isWorthReading, withoutRaw } from './triage'

const PANE = 'pitch-perfect'
const TITLE = 'What Claude heard'
const SEND = 'Yes, send it'
const BARE = 'Send only my words'
const EDIT = 'Let me edit it'

const mode = atom({ plugin: 'pitch-perfect', key: 'mode' } as const, null)
const said = atom({ plugin: 'pitch-perfect', key: 'said' } as const, [], {
  shape: 'said-1',
})
const heard = atom({ plugin: 'pitch-perfect', key: 'heard' } as const, null, {
  shape: 'heard-2',
})
const handoffs = atom(
  { plugin: 'pitch-perfect', key: 'handoffs' } as const,
  [],
  { shape: 'handoffs-1' },
)

const OUTCOMES: Record<Outcome, string> = {
  held: 'Not sent yet.',
  unread: 'Sent as you typed it. The reader was not asked.',
  clear: 'Sent as you typed it. The reader added nothing.',
  unanswered: 'Sent as you typed it. The reader gave no answer.',
  noted: 'Sent with this note:',
  bare: 'Sent as you typed it. You left this note out:',
  corrected: 'Sent with your correction in place of this note:',
  returned: 'Not sent. This was the note:',
  blocked: 'Something else stopped it before Claude saw it.',
  misheard: 'You stopped this one. It went with this note:',
}

// The mode /pitch set. Kept here as well because /clear empties session values.
let chosen: Mode | undefined

async function modeNow($: EngineInterface, usual: Mode): Promise<Mode> {
  return (await read($, mode)) ?? chosen ?? usual
}

/** Sends the prompt on, then records what really became of it. */
async function send(
  $: EngineInterface,
  next: (e: PromptSubmitInput) => Promise<PromptSubmitResult>,
  e: PromptSubmitInput,
  record: Heard,
): Promise<PromptSubmitResult> {
  const sent = await next(e)
  const isIn = sent.drop === undefined
  await update($, heard, () => (isIn ? record : { ...record, outcome: 'blocked' as const }))

  if (isIn) {
    // What subagents' tasks are later checked against.
    await update($, said, list => [...list, ends(e.text)].slice(-8))
  }

  return sent
}

/** Puts a prompt back in the box, ahead of anything typed there since. */
async function giveBack($: EngineInterface, prompt: string): Promise<void> {
  const { text: draft } = await $.prompt.read()

  // The terminal puts a prompt that was not sent back by itself.
  if (draft.includes(prompt)) {
    return
  }

  const { isFilled } = await $.prompt.fill({
    text: draft.trim() === '' ? prompt : `${prompt}\n\n${draft}`,
  })

  if (!isFilled) {
    $.ui.toast("Couldn't put your prompt back in the box. /pitch shows it.")
  }
}

export const register: Register = (on, options) => {
  const settings = settingsFrom(options)
  let runningTurn: string | undefined

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pitch',
      description: 'Show what Claude heard, or set the mode for this session',
      argumentHint: '[auto|review|off]',
      immediate: true,
    })

    return next(e)
  })

  on('session.end', ($, e, next) => {
    // /clear goes on in the same window; a resume is another conversation.
    chosen = e.reason === 'clear' ? chosen : undefined

    return next(e)
  })

  on('command.run', { command: 'pitch' }, async ($, e) => {
    const wanted = e.args.trim().toLowerCase()

    if (isMode(wanted)) {
      chosen = wanted
      await update($, mode, () => wanted, { lasts: 'transcript' })

      return {
        text: `Mode for this session: ${wanted}. The default for every session is in /config.`,
        isTextDisplayOnly: true,
      }
    }

    if (wanted !== '') {
      return {
        text: `"${wanted}" isn't a mode. Use /pitch auto, /pitch review or /pitch off.`,
        isTextDisplayOnly: true,
      }
    }

    await $.ui.open({ id: PANE, title: TITLE })
    const now = await modeNow($, settings.mode)

    return { text: `Mode: ${now}.`, isTextDisplayOnly: true }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!(await isFromPerson($, e, settings))) {
      return next(e)
    }

    const now = await modeNow($, settings.mode)
    const isAsTyped =
      now !== 'off' && isRaw(e.text) && e.command === undefined
    const text = isAsTyped ? withoutRaw(e.text) : e.text
    const record: Heard = {
      said: text,
      outcome: 'held',
      hasAttachments: (e.attachments ?? []).length > 0,
      goal: '',
      note: '',
      guesses: 0,
      ms: 0,
    }
    await update($, heard, () => record)

    const isRead = !isAsTyped && now !== 'off'
    const earlier = isRead ? await earlierRows($) : []

    if (!isRead || !isWorthReading(e, earlier.length > 0)) {
      return send($, next, { ...e, text }, { ...record, outcome: 'unread' })
    }

    const { isAnswered, note, ms } = await saying(
      $,
      'still reading your prompt',
      listen($, settings, e, earlier),
    )

    if (note === undefined) {
      const outcome = isAnswered ? 'clear' : 'unanswered'

      return send($, next, e, { ...record, outcome })
    }

    const { goal, guesses } = note
    const noted: Heard = { ...record, goal, note: note.note, guesses, ms }

    if (now === 'review') {
      // With nobody to approve it, a note is not sent.
      const answer = (await canAsk($))
        ? await $.ui
            .ask(`Did I hear this right?\n\n${note.body}`, {
              header: 'Heard',
              options: [SEND, BARE, EDIT],
            })
            .catch(() => EDIT)
        : BARE

      if (answer === EDIT) {
        await update($, heard, () => ({ ...noted, outcome: 'returned' as const }))
        // The box takes text again once this prompt has settled.
        $.clock.after(300, () => void giveBack($, text))

        return { drop: 'Not sent. Your prompt goes back in the box.' }
      }

      if (answer === BARE) {
        return send($, next, e, { ...noted, outcome: 'bare' })
      }

      if (answer !== SEND) {
        // Typed under "Other": a correction, in the person's own words.
        const corrected = { ...e, text: `${text}\n\n${answer}` }

        return send($, next, corrected, { ...noted, outcome: 'corrected' })
      }
    }

    const context = [...(e.context ?? []), note.note]

    return send($, next, { ...e, context }, { ...noted, outcome: 'noted' })
  })

  on('agent.spawn', async ($, e, next) => {
    // A fork already has the conversation; a resumed agent's task can't change.
    const isFresh = !e.fork && e.resume === undefined
    // Another mod's agents, a workflow's and a subagent's own were not written
    // from what the person just said.
    const isFromMain =
      next.origin.plugin === 'engine' &&
      e.workflow === undefined &&
      e.parentAgentId === undefined

    if (!settings.isCheckingHandoffs || !isFresh || !isFromMain) {
      return next(e)
    }

    const words = await read($, said)
    const now = await modeNow($, settings.mode)

    if (words.length === 0 || now === 'off') {
      return next(e)
    }

    const handoff = await saying(
      $,
      'still checking a subagent task',
      checkHandoff($, settings, words, {
        agent: e.subagentType,
        description: e.description,
        prompt: e.prompt,
      }),
    )
    await update($, handoffs, list => [...list, handoff].slice(-20))

    return next(
      handoff.note ? { ...e, prompt: `${e.prompt}\n\n${handoff.note}` } : e,
    )
  })

  on('turn.start', ($, e, next) => {
    runningTurn = e.agentId === undefined ? e.turnId : runningTurn

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    runningTurn = e.agentId === undefined ? undefined : runningTurn

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const last = await read($, heard)

    if (e.props.hasSurvey || last?.outcome !== 'noted') {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const guesses = `${last.guesses} ${last.guesses === 1 ? 'guess' : 'guesses'}`

    return (
      <Box flexDirection="column">
        <Text maxLines={2}>
          <Text dimColor>Heard: </Text>
          {last.goal}
        </Text>
        <Box gap="sm">
          <Button
            key="show"
            label={last.guesses > 0 ? `Show note (${guesses})` : 'Show note'}
            dimColor
            onPress={async () => {
              await $.ui.open({ id: PANE, title: TITLE })
            }}
          />
          <Button
            key="redo"
            label="Not what I meant"
            dimColor
            onPress={async () => {
              if (runningTurn !== undefined) {
                // It can end between the press and here; then there is
                // nothing left to stop.
                await $.turn
                  .abort({ turnId: runningTurn })
                  .catch(() => undefined)
              }

              await update($, heard, () => ({
                ...last,
                outcome: 'misheard' as const,
              }))
              await update($, said, list => list.slice(0, -1))
              await giveBack($, last.said)

              if (last.hasAttachments) {
                $.ui.toast('Add your image or file again before you send it.')
              }
            }}
          />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const last = await read($, heard)
    const tasks = await read($, handoffs)
    const now = await modeNow($, settings.mode)
    const isChecking = settings.isCheckingHandoffs && now !== 'off'

    return (
      <Box flexDirection="column" gap="md">
        <Text dimColor>
          Mode: {now}. Change it with /pitch auto, /pitch review or /pitch off.
        </Text>
        <Box flexDirection="column">
          <Text bold>Your last prompt</Text>
          <Text>{last?.said ?? 'None yet in this conversation.'}</Text>
        </Box>
        {last !== null && (
          <Box flexDirection="column">
            <Text bold>{OUTCOMES[last.outcome]}</Text>
            {last.note !== '' && <Text>{last.note}</Text>}
            {last.note !== '' && (
              <Text dimColor>
                Read by {settings.model} in {(last.ms / 1000).toFixed(1)}s
              </Text>
            )}
          </Box>
        )}
        <Box flexDirection="column" gap="sm">
          <Text bold>Subagent tasks</Text>
          {!isChecking && <Text>Not being checked.</Text>}
          {isChecking && tasks.length === 0 && <Text>None checked yet.</Text>}
          {[...tasks].reverse().map(one => (
            <Box flexDirection="column">
              <Text>
                {one.agent}: {one.task}
              </Text>
              <Text dimColor>{one.note || 'Nothing added.'}</Text>
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
