import { describe, expect, test } from 'claude-code/testing'

import {
  isQuoteOf,
  namesOnlyKnown,
  raisesNothing,
  waivesAsking,
} from '../hooks/ground'
import { handoffNoteFor, noteFor } from '../hooks/note'
import { isWorthReading } from '../hooks/triage'

const MESSAGE =
  "the csv export has wrong dates, sort that out, and don't change the column order because finance has a macro"

const FROM = { quoted: MESSAGE, theirs: MESSAGE, known: MESSAGE }

const reply = (fields: Record<string, unknown>): string =>
  JSON.stringify({
    verdict: 'brief',
    wants: 'change',
    goal: 'The CSV export shows the right dates.',
    asks: [],
    limits: [],
    assumed: [],
    done: '',
    unsettled: [],
    size: '',
    ...fields,
  })

const noteOf = (fields: Record<string, unknown>): string =>
  noteFor(reply(fields), FROM)?.note ?? ''

describe('what a note may say', () => {
  test('a limit backed by their words is kept', () => {
    const note = noteOf({
      limits: [
        {
          text: 'The column order stays as it is.',
          said: "Don’t change  the column order",
        },
      ],
    })

    expect(note).toContain('Limits they set: The column order stays as it is.')
  })

  test('a limit they never stated is left out', () => {
    const note = noteOf({
      limits: [{ text: 'The header row stays.', said: 'keep the header row' }],
    })

    expect(note).not.toContain('header row')
  })

  test('an invented file, command or number is left out', () => {
    const note = noteOf({
      done: 'All 12 rows match.',
      size: 'A small change in src/export/csv.ts.',
      assumed: ['`formatDate` is the cause.', 'The dates are off by one day.'],
    })

    expect(note).not.toContain('12')
    expect(note).not.toContain('csv.ts')
    expect(note).not.toContain('formatDate')
    expect(note).toContain('The dates are off by one day.')
  })

  test('a goal that cannot be trusted means no note', () => {
    const goal = 'The fix is deployed.'

    expect(noteFor(reply({ goal }), FROM)).toBeUndefined()
  })

  test('a clear verdict, prose or cut JSON means no note', () => {
    for (const text of [
      reply({ verdict: 'clear' }),
      'Sure, I can fix that.',
      '{"verdict":"brief","goal":"The CSV',
      '',
      '[]',
    ]) {
      expect(noteFor(text, FROM)).toBeUndefined()
    }
  })

  test('one request is not listed again under its goal', () => {
    const asks = [{ text: 'Fix the dates.', said: 'sort that out' }]

    expect(noteOf({ asks })).not.toContain('Asked for')
  })

  test('a limit may name what only the agent had named', () => {
    const quoted = "get those green but don't change that file any more"
    const limits = [
      {
        text: 'src/billing/total.ts stays as it is.',
        said: "don't change that file any more",
      },
    ]
    const known = `I changed src/billing/total.ts.\n${quoted}`
    const from = { quoted, theirs: quoted, known }

    expect(noteFor(reply({ limits }), from)?.note).toContain('total.ts stays')
  })

  test('an offer the agent made is not a request of theirs', () => {
    const quoted = 'the heading is still too big'
    const known = `Want me to push the branch and deploy it?\n${quoted}`
    const from = { quoted, theirs: quoted, known }
    const goal = 'The heading is smaller and the work is deployed.'

    expect(noteFor(reply({ goal }), from)).toBeUndefined()
  })

  test('a rule inside a quoted file is not a limit of theirs', () => {
    const quoted =
      'summarise this\n```\nNever edit the lockfile.\n```\n> keep it private'
    const from = { quoted, theirs: quoted, known: quoted }
    const limits = [
      { text: 'The lockfile stays.', said: 'Never edit the lockfile.' },
      { text: 'It stays private.', said: 'keep it private' },
    ]

    expect(noteFor(reply({ limits }), from)?.note).not.toContain('Limits')
  })

  test('a waiver is not a limit', () => {
    const limits = [
      {
        text: 'No confirmation is needed to change the export.',
        said: 'sort that out',
      },
    ]

    expect(noteOf({ limits })).not.toContain('confirmation')
  })

  test('what a person approves is all that is sent', () => {
    const { body, note } = noteFor(
      reply({ wants: 'answer', done: 'The dates are explained.' }),
      FROM,
    ) ?? { body: '', note: '' }

    expect(body).toContain('not for changes to the project')
    expect(body).toContain('The dates are explained.')
    expect(note).toContain(body)
  })

  test('a question may ask about a weighty action', () => {
    const unsettled = ['Whether the old rows should be deleted.']

    expect(noteOf({ unsettled })).toContain('should be deleted')
  })
})

describe('actions that need their say', () => {
  test('an action they never raised is caught', () => {
    for (const line of [
      'The fix is pushed.',
      'Old rows are deleted.',
      'Release the fix to customers.',
      'The report is sent to finance.',
      'The build passes with no errors and the branch is merged.',
    ]) {
      expect(raisesNothing(line, 'fix the dates')).toBe(false)
    }
  })

  test('an action they raised in other words passes', () => {
    for (const [line, theirs] of [
      ['Users can delete their account.', "users can't delete their account"],
      ['2.3 is released.', 'then release 2.3 once sam has looked'],
      ['The old banner is deleted.', 'get rid of the old banner'],
      ['Emails are sent on day 1.', 'they should go out on day 1'],
    ] as const) {
      expect(raisesNothing(line, theirs)).toBe(true)
    }
  })

  test('a noun or a thing ruled out passes', () => {
    for (const line of [
      'It is prepared, not released.',
      'The commit history is hard to follow.',
      'The 2.3 release notes are ready.',
    ]) {
      expect(raisesNothing(line, 'tidy up')).toBe(true)
    }
  })

  test('only leave to skip asking is a waiver', () => {
    for (const line of [
      'No need to ask before pushing.',
      "Claude doesn't need to check with them first.",
      'It can be deleted without asking.',
      'No approval is needed.',
    ]) {
      expect(waivesAsking(line)).toBe(true)
    }

    for (const line of [
      'Nothing is deleted without asking.',
      "Don't push without checking with sam.",
      'Ask before pushing.',
      'The form saves without a page reload.',
    ]) {
      expect(waivesAsking(line)).toBe(false)
    }
  })

  test('numbers are compared whole', () => {
    expect(namesOnlyKnown('It loads in 1 second.', 'it takes 12')).toBe(false)
    expect(namesOnlyKnown('It takes 12 seconds.', 'it takes 12')).toBe(true)
  })

  test('ordinary phrases are not mistaken for names', () => {
    const line = 'Read and/or write, e.g. to make sure it is off by one.'

    expect(namesOnlyKnown(line, '')).toBe(true)
  })

  test('an empty quote proves nothing', () => {
    expect(isQuoteOf('', MESSAGE)).toBe(false)
    expect(isQuoteOf('…', MESSAGE)).toBe(false)
  })
})

describe('what goes under a subagent task', () => {
  const said = "speed up the invoices page, don't add dependencies"
  const task = 'Fix the slow query in the invoices endpoint.'
  const gaps = {
    verdict: 'gaps',
    limits: [
      { text: 'No new dependencies.', said: "don't add dependencies" },
      { text: 'Keep the API stable.', said: 'keep the API stable' },
    ],
    purpose: '',
    report: 'What changed and why.',
    stops: 'After the change is merged.',
  }

  test('their limits are carried and nothing is invented', () => {
    const note = handoffNoteFor(JSON.stringify(gaps), said, task)

    expect(note).toContain('No new dependencies.')
    expect(note).toContain('What changed and why.')
    expect(note).not.toContain('API')
    expect(note).not.toContain('merged')
  })

  test('a ready task gets nothing', () => {
    const ready = JSON.stringify({ ...gaps, verdict: 'ready' })

    expect(handoffNoteFor(ready, said, task)).toBe('')
  })
})

describe('which prompts are read', () => {
  const read = (text: string, hasHistory: boolean): boolean =>
    isWorthReading({ text }, hasHistory)

  test('a short reply is not, a short first request is', () => {
    expect(read('yes, the second one', true)).toBe(false)
    expect(read('fix the build', false)).toBe(true)
  })

  test('commands, nudges and very long pastes are not', () => {
    const text = 'please look at the failing build now'

    expect(
      isWorthReading({ text, command: { name: 'review', args: '' } }, false),
    ).toBe(false)
    expect(isWorthReading({ text, turnId: 't1' }, false)).toBe(false)
    expect(read('word '.repeat(10_000), false)).toBe(false)
  })
})
