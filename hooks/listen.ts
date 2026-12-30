import type { EngineInterface, PluginOptions, PromptSubmitInput } from 'claude-code'

import type { Handoff, Mode } from '../types'
import { handoffNoteFor, noteFor, PASTED } from './note'
import type { Note } from './note'
import {
  HANDOFF,
  HANDOFF_SCHEMA,
  handoffPrompt,
  LISTENER,
  LISTENER_SCHEMA,
  listenerPrompt,
} from './reader'
import type { Row } from './reader'
import { extraWaitMs } from './triage'

export type Settings = {
  mode: Mode
  model: string
  effort: 'low' | 'medium'
  timeoutMs: number
  isCheckingHandoffs: boolean
  isReadingHeadless: boolean
}

const MODES: readonly string[] = ['auto', 'review', 'off']

export const isMode = (value: unknown): value is Mode =>
  typeof value === 'string' && MODES.includes(value)

export const settingsFrom = (options: PluginOptions): Settings => ({
  mode: isMode(options['mode']) ? options['mode'] : 'auto',
  model: String(options['model'] ?? 'sonnet'),
  effort: options['effort'] === 'medium' ? 'medium' : 'low',
  timeoutMs: Math.round(Number(options['patience_seconds'] ?? 8) * 1000),
  isCheckingHandoffs: options['handoffs'] !== false,
  isReadingHeadless: options['headless'] === true,
})

const start = (text: string, most: number): string =>
  text.length > most ? `${text.slice(0, most)}…` : text

const bothEnds = (text: string, most: number): string =>
  text.length > most
    ? `${text.slice(0, most / 2)}\n[…]\n${text.slice(-most / 2)}`
    : text

/**
 * A long message cut short: pastes first, then both ends of the whole, since a
 * limit is often typed after the paste.
 */
export const ends = (text: string): string =>
  bothEnds(
    text.replace(
      PASTED,
      (_, open: string, body: string, close: string) =>
        open + bothEnds(body, 1000) + close,
    ),
    4000,
  )

/** The end of a reply is where its question or offer stands. */
const ending = (text: string, most: number): string =>
  text.length > most ? `…${text.slice(-most)}` : text

// Each said once per load: what fails on one prompt tends to fail on the next.
let hasWarned = false
let timesLate = 0

/** A prompt a person sent, by keyboard, phone, web page or app. */
export async function isFromPerson(
  $: EngineInterface,
  e: PromptSubmitInput,
  settings: Settings,
): Promise<boolean> {
  const kind = e.origin.kind

  if (e.isMeta === true) {
    return false
  }

  // The desktop app and cloud sessions send prompts as an SDK host does. What
  // tells them from a script is that something draws the session.
  return (
    kind === 'composer' ||
    kind === 'bridge' ||
    (kind === 'sdk' &&
      (settings.isReadingHeadless || (await $.session.surfaces()).length > 0))
  )
}

// Command output, notifications and summaries come as rows of the person's.
const BY_ENGINE =
  /^(?:<\\?[a-z]+(?:-[a-z]+)+[\s>]|This session is being continued from)/

/** The last few things said, without tool calls or anything injected. */
export async function earlierRows($: EngineInterface): Promise<Row[]> {
  const rows = await $.session.messages({ last: 30 })

  return (Array.isArray(rows) ? rows : [])
    .map(row => ({
      role: row.role,
      text: row.text
        .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
        .trim(),
    }))
    .filter(
      row =>
        row.text !== '' && !(row.role === 'user' && BY_ENGINE.test(row.text)),
    )
    .slice(-6)
    .map(row => ({
      role: row.role,
      text: row.role === 'user' ? start(row.text, 800) : ending(row.text, 800),
    }))
}

async function ask(
  $: EngineInterface,
  settings: Settings,
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
): Promise<{ reply: string | undefined; ms: number }> {
  const from = await $.clock.now()
  const timeoutMs = settings.timeoutMs + extraWaitMs(prompt)
  const result = await $.model
    .complete({
      model: settings.model,
      effort: settings.effort,
      system: [{ text: system, cache: true }],
      prompt,
      schema,
      maxTokens: 6000,
      timeoutMs,
    })
    // A model the organization blocks is refused, not answered.
    .catch(
      (error: unknown) =>
        ({
          isAnswered: false,
          reason: 'api-error',
          error: error instanceof Error ? error.message : String(error),
        }) as const,
    )
  const ms = (await $.clock.now()) - from

  if (result.isAnswered) {
    timesLate = 0

    return { reply: result.text, ms }
  }

  $.ui.log(`no reading after ${ms} ms: ${result.reason}`, { to: 'debug' })

  if (result.reason === 'api-error' && !hasWarned) {
    hasWarned = true
    $.ui.toast(
      `Couldn't reach the ${settings.model} reader (${result.error}). Prompts go as typed.`,
    )
  }

  // One the person stopped ends early and is not a late one.
  if (result.reason === 'aborted' && ms >= timeoutMs) {
    timesLate += 1

    if (timesLate === 2) {
      $.ui.toast(
        'The reader ran out of time twice, so nothing was added. "Longest wait" in /config gives it more.',
      )
    }
  }

  return { reply: undefined, ms }
}

/** Says what is being waited for, once it has taken long enough to wonder. */
export async function saying<T>(
  $: EngineInterface,
  text: string,
  work: Promise<T>,
): Promise<T> {
  const slow = $.clock.after(2000, () => $.ui.status(text))

  return work.finally(() => {
    slow.cancel()
    $.ui.status(undefined)
  })
}

// Nobody reads a question and closes it faster than this.
const FASTEST_NO_MS = 300

/**
 * What the person answered, 'closed' when they closed the question, or
 * undefined when it could not be put to them at all.
 */
export async function askPerson(
  $: EngineInterface,
  question: string,
  options: readonly string[],
): Promise<string | undefined> {
  const surfaces = await $.session.surfaces()

  if (surfaces.length === 0) {
    return undefined
  }

  const from = await $.clock.now()

  try {
    return await $.ui.ask(question, { header: 'Heard', options })
  } catch {
    // Another mod's refusal looks the same but comes at once.
    const isClosed = (await $.clock.now()) - from >= FASTEST_NO_MS

    return isClosed ? 'closed' : undefined
  }
}

export type Reading = {
  isAnswered: boolean
  note: Note | undefined
  ms: number
}

export async function listen(
  $: EngineInterface,
  settings: Settings,
  e: PromptSubmitInput,
  earlier: readonly Row[],
): Promise<Reading> {
  const attached = (e.attachments ?? []).map(one => one.type)
  const { reply, ms } = await ask(
    $,
    settings,
    LISTENER,
    listenerPrompt(e.text, earlier, attached),
    LISTENER_SCHEMA,
  )
  const note =
    reply === undefined ? undefined : noteFor(reply, e.text, earlier)

  return { isAnswered: reply !== undefined, note, ms }
}

export async function checkHandoff(
  $: EngineInterface,
  settings: Settings,
  said: readonly string[],
  task: { agent: string; description: string; prompt: string },
): Promise<Handoff> {
  const { reply, ms } = await ask(
    $,
    settings,
    HANDOFF,
    handoffPrompt(said, task.agent, task.prompt),
    HANDOFF_SCHEMA,
  )

  return {
    agent: task.agent,
    task: task.description,
    note:
      reply === undefined
        ? ''
        : handoffNoteFor(reply, said, task.prompt),
    ms,
  }
}
