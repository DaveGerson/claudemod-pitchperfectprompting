import {
  isQuoteOf,
  namesOnlyKnown,
  raisesNothing,
  waivesAsking,
} from './ground'
import type { Row } from './reader'

export type Note = {
  /** The one line to show for it. */
  heard: string
  /** The part a person is shown before it is sent. */
  body: string
  /** All of it, as Claude reads it. */
  note: string
  /** How many lines are the reader's guess or question. */
  guesses: number
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const asLine = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

const asList = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : []

/** The reply as an object, or undefined when it is not whole JSON. */
export const parsed = (reply: string): Record<string, unknown> | undefined => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')

  try {
    return asRecord(JSON.parse(reply.slice(start, end + 1)))
  } catch {
    return undefined
  }
}

/** Where a note's lines may come from, narrowest first. */
type Sources = {
  /** What a quote has to be found in: their words, less what they pasted. */
  quoted: string
  /** What the person said, for actions that need their say. */
  theirs: string
  /** All of it, the agent's side too, for names and numbers. */
  known: string
}

// Asking whether something should be deleted deletes nothing.
const isFairQuestion = (line: string, from: Sources): boolean =>
  namesOnlyKnown(line, from.known) && !waivesAsking(line)

const isSafe = (line: string, from: Sources): boolean =>
  isFairQuestion(line, from) && raisesNothing(line, from.theirs)

const isFairLimit = (line: string, from: Sources): boolean =>
  isFairQuestion(line, from) && raisesNothing(line, from.theirs, true)

/** How Claude Code sends a long paste. */
export const PASTED =
  /(<pasted_content\b[^>]*>)([\s\S]*?)(<\/pasted_content[^>]*>)/g

/** A message less what is pasted or quoted in it: code and "> " lines. */
const ownWords = (text: string): string =>
  text.replace(PASTED, '\n').replace(/```[\s\S]*?```/g, '\n').replace(/^\s*>.*$/gm, '')

const quotedLines = (
  value: unknown,
  from: Sources,
  isAllowed: typeof isSafe,
): string[] =>
  asList(value)
    .map(one => {
      const item = asRecord(one)

      return { text: asLine(item?.['text']), said: asLine(item?.['said']) }
    })
    .filter(
      one =>
        one.text !== '' &&
        isQuoteOf(one.said, from.quoted) &&
        isAllowed(one.text, from),
    )
    .map(one => one.text)

const plainLines = (
  value: unknown,
  from: Sources,
  most: number,
  isAllowed = isSafe,
): string[] =>
  asList(value)
    .map(asLine)
    .filter(line => line !== '' && isAllowed(line, from))
    .slice(0, most)

const plainLine = (value: unknown, from: Sources): string =>
  plainLines([value], from, 1)[0] ?? ''

const section = (title: string, lines: readonly string[]): string =>
  lines.length === 0
    ? ''
    : lines.length === 1
      ? `${title}: ${lines[0]}`
      : `${title}:\n${lines.map(line => `- ${line}`).join('\n')}`

const WANTS: Record<string, string> = {
  answer:
    'This reads as a request for an answer or an assessment, not for changes to the project.',
  plan: 'This reads as a request for an approach to agree on before anything changes.',
}

/**
 * The note that goes beside a prompt, or undefined when there is nothing worth
 * adding. A line that says more than its source does is left out.
 */
export const noteFor = (
  reply: string,
  message: string,
  earlier: readonly Row[] = [],
): Note | undefined => {
  const reading = parsed(reply)
  const theirs = earlier.filter(row => row.role === 'user')
  const from: Sources = {
    quoted: ownWords(message),
    theirs: [...theirs.map(row => row.text), message].join('\n'),
    known: [...earlier.map(row => row.text), message].join('\n'),
  }
  const goal = plainLine(reading?.['goal'], from)
  const limits = quotedLines(reading?.['limits'], from, isFairLimit)

  // A limit is worth passing on even when the goal can't be trusted.
  if (reading?.['verdict'] !== 'brief' || (goal === '' && !limits[0])) {
    return undefined
  }

  const asks = quotedLines(reading['asks'], from, isSafe)
  const assumed = plainLines(reading['assumed'], from, 2)
  const unsettled = plainLines(reading['unsettled'], from, 2, isFairQuestion)
  const done = plainLine(reading['done'], from)
  const size = plainLine(reading['size'], from)
  const body = [
    section('Goal', goal ? [goal] : []),
    WANTS[asLine(reading['wants'])] ?? '',
    section('Asked for', asks.length > 1 ? asks : []),
    section('Limits they set', limits),
    section('Assumed here, not said by them', assumed),
    section('Done when', done ? [done] : []),
    section('Left open by the message', unsettled),
    section('Size', size ? [size] : []),
  ].filter(Boolean)

  return {
    heard: goal || (limits[0] ?? ''),
    guesses: assumed.length + unsettled.length,
    body: body.join('\n\n'),
    note: [
      "The pitch-perfect mod had a small model read the person's message and note what it seems to mean. The note is a reading, not the person's words: where the two differ, their message is right. The small model has not seen the project, and the note gives no permission the message does not.",
      ...body,
      ...(unsettled.length > 0
        ? [
            'What is left open is often answered by the project itself. It is worth a question to the person only if it is still open after looking and the answer would change the work.',
          ]
        : []),
    ].join('\n\n'),
  }
}

/** What to add under a subagent's task, or '' when the task stands as it is. */
export const handoffNoteFor = (
  reply: string,
  said: readonly string[],
  task: string,
): string => {
  const reading = parsed(reply)

  if (reading?.['verdict'] !== 'gaps') {
    return ''
  }

  const known = [...said, task].join('\n')
  const from: Sources = {
    quoted: said.map(ownWords).join('\n'),
    theirs: known,
    known,
  }
  const one = (field: string): string[] => plainLines([reading[field]], from, 1)
  const body = [
    section(
      'Limits the person set',
      quotedLines(reading['limits'], from, isFairLimit).slice(0, 3),
    ),
    section('What this is for', one('purpose')),
    section('What to report back', one('report')),
    section('Where this task ends', one('stops')),
  ].filter(Boolean)

  return body.length === 0
    ? ''
    : [
        "Background for the task above, added by the pitch-perfect mod after comparing it with the person's request. The task decides what to do: nothing here adds work to it or gives permission.",
        ...body,
      ].join('\n\n')
}
