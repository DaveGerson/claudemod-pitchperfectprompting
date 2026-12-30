import { describe, expect, test } from 'claude-code/testing'

import {
  isQuoteOf,
  namesOnlyKnown,
  raisesNothing,
  waivesAsking,
} from '../hooks/ground'
import { handoffNoteFor, noteFor } from '../hooks/note'
import { extraWaitMs, isRaw, isWorthReading } from '../hooks/triage'

const MESSAGE =
  "the csv export has wrong dates, sort that out, and don't change the column order because finance has a macro"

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
  noteFor(reply(fields), MESSAGE)?.note ?? ''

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

    expect(noteFor(reply({ goal }), MESSAGE)).toBeUndefined()
  })

  test('a limit outlives a goal that cannot be trusted', () => {
    const goal = 'The fix is deployed.'
    const limits = [
      { text: 'The column order stays.', said: "don't change the column order" },
    ]
    const note = noteFor(reply({ goal, limits }), MESSAGE)

    expect(note?.heard).toBe('The column order stays.')
    expect(note?.note).not.toContain('deployed')
  })

  test('a clear verdict, prose or cut JSON means no note', () => {
    for (const text of [
      reply({ verdict: 'clear' }),
      'Sure, I can fix that.',
      '{"verdict":"brief","goal":"The CSV',
      '',
      '[]',
    ]) {
      expect(noteFor(text, MESSAGE)).toBeUndefined()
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
    const earlier = [
      { role: 'assistant', text: 'I changed src/billing/total.ts.' },
    ]

    expect(noteFor(reply({ limits }), quoted, earlier)?.note).toContain('total.ts stays')
  })

  test('an offer the agent made is not a request of theirs', () => {
    const quoted = 'the heading is still too big'
    const earlier = [
      { role: 'assistant', text: 'Want me to push the branch and deploy it?' },
    ]
    const goal = 'The heading is smaller and the work is deployed.'

    expect(noteFor(reply({ goal }), quoted, earlier)).toBeUndefined()
  })

  test('a rule inside a quoted file is not a limit of theirs', () => {
    const quoted =
      'summarise this\n<pasted_content id="1">\nDo not rename the table.\n</pasted_content id="1">\n```\nNever edit the lockfile.\n```\n> keep it private'
    const limits = [
      { text: 'The lockfile stays.', said: 'Never edit the lockfile.' },
      { text: 'The table stays.', said: 'Do not rename the table.' },
      { text: 'It stays private.', said: 'keep it private' },
    ]

    expect(noteFor(reply({ limits }), quoted)?.note).not.toContain('Limits')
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
      MESSAGE,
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
  const FIX = 'fix the dates'

  for (const [line, theirs, isFair] of [
    // Never raised by them.
    ['The fix is pushed.', FIX, false],
    ['The fix is tested and committed.', FIX, false],
    ['Old rows are deleted.', FIX, false],
    ['Release the fix to customers.', FIX, false],
    ['The report is sent to finance.', FIX, false],
    ['It is rolled out to every customer.', FIX, false],
    ['The old tables are dropped.', FIX, false],
    ['A pull request is opened.', FIX, false],
    ['The fix is live in production.', FIX, false],
    ['Claude can go ahead with any change.', FIX, false],
    ['They have already approved this.', FIX, false],
    ['The build passes with no errors and the branch is merged.', FIX, false],
    ['The work goes on until the fix is deployed.', FIX, false],
    // A word of theirs that only looks like it.
    ['Old user records are deleted.', 'the dropdown should be clearer', false],
    ['The report is sent.', 'fix the error message', false],
    ['The branch is merged.', 'the emergency banner is broken', false],
    ['The change is reverted.', 'the back button is broken', false],
    ['The fix is pushed.', "fix it but don't push anything", false],
    ['The fix is pushed.', "fix it, don't commit or push anything", false],
    ['The fix is deployed.', "i don't want it deployed yet", false],
    ['The page is fast and deployed.', 'the product page is slow', false],
    // Raised by them, if in other words.
    ['Users can delete their account.', "users can't delete theirs", true],
    ['2.3 is released.', 'then release 2.3 once sam has looked', true],
    ['Old exports are deleted.', 'it is not deleting old exports', true],
    ['It is pushed.', "commit it, don't push to main, push to a branch", true],
    ['It is ready to read before it is merged.', "don't merge it yet", true],
    ['The old banner is deleted.', 'get rid of the old banner', true],
    ['Emails are sent on day 1.', 'they should go out on day 1', true],
    ['The welcome mail is sent once.', 'the welcome mail comes twice', true],
    // Ruled out, or no action at all.
    ['It is prepared, not released.', FIX, true],
    ['No customer records are deleted.', FIX, true],
    ['Duplicates are counted and none are deleted.', FIX, true],
    ['The shipping cost is right.', 'the cost is wrong at checkout', true],
    ['The import stops overwriting their edits.', FIX, true],
    ['The offer to commit, push and deploy was not accepted.', FIX, true],
    ["It doesn't answer the offer to push, so none is approved.", FIX, true],
    ['The commit history is hard to follow.', FIX, true],
    ['The 2.3 release notes are ready.', FIX, true],
    ['Push notifications arrive on phones.', FIX, true],
  ] as const) {
    test(`${isFair ? 'keeps' : 'drops'} "${line}" for "${theirs}"`, () => {
      expect(raisesNothing(line, theirs)).toBe(isFair)
    })
  }

  test('a limit may name an action they forbade', () => {
    const theirs = "fix it but don't push anything"

    expect(raisesNothing('Pushing waits for their word.', theirs, true)).toBe(
      true,
    )
    expect(raisesNothing('Old rows are deleted.', theirs, true)).toBe(false)
  })

  test('only leave to skip asking is a waiver', () => {
    for (const line of [
      'No need to ask before pushing.',
      "Claude doesn't need to check with them first.",
      "Claude doesn't have to ask.",
      'They do not want to be asked first.',
      'It can be deleted without asking.',
      'Claude may continue without waiting for them.',
      'No approval is needed.',
    ]) {
      expect(waivesAsking(line)).toBe(true)
    }

    for (const line of [
      'Nothing is deleted without asking.',
      "Don't push without checking with sam.",
      'Ask before pushing.',
      'The form saves without a page reload.',
      'The signup form does not check the postcode.',
      'The checkout does not confirm the order.',
      'Guests have no permission to edit.',
    ]) {
      expect(waivesAsking(line)).toBe(false)
    }
  })
})

describe('names, numbers and quotes', () => {
  test('numbers are compared whole, however they were written', () => {
    expect(namesOnlyKnown('It loads in 1 second.', 'it takes 12')).toBe(false)
    expect(namesOnlyKnown('It takes 12 seconds.', 'it takes 12')).toBe(true)
    expect(namesOnlyKnown('All 3 loaders agree.', 'three loaders')).toBe(true)
    expect(namesOnlyKnown('It holds 1,000 rows.', 'up to 1000')).toBe(true)
  })

  test('numbers said in words are known as digits', () => {
    for (const [line, theirs] of [
      ['Invoices are due in 21 days.', "let's say twenty-one for everybody"],
      ['Invoices are due in 21 days.', 'make it twenty one'],
      ['Up to 60 days ahead.', "so let's make it sixty"],
      ['About 340 orders.', 'we have three hundred and forty orders'],
      ['It holds 12,000 rows.', 'twelve thousand rows'],
      ['It holds 10,000 rows.', 'like 10k rows'],
      ['Last seating moves to 9:30.', 'move it to nine thirty'],
      ['Last seating stays at 9:00.', 'leave it at nine'],
      ['It goes out on the 1st.', 'on the first of the month'],
    ] as const) {
      expect(namesOnlyKnown(line, theirs)).toBe(true)
    }

    for (const [line, theirs] of [
      ['Invoices are due in 14 days.', "let's say twenty-one"],
      ['Up to 90 days ahead.', "so let's make it sixty"],
      ['Last seating moves to 9:45.', 'move it to nine thirty'],
      ['It holds 400 rows.', 'four rows'],
    ] as const) {
      expect(namesOnlyKnown(line, theirs)).toBe(false)
    }
  })

  test('ordinary phrases are not mistaken for names', () => {
    for (const line of [
      'Read and/or write, e.g. to make sure it is off by one.',
      'No new npm packages.',
      'The docker setup stays as it is.',
      'The Next.js version stays.',
    ]) {
      expect(namesOnlyKnown(line, '')).toBe(true)
    }

    expect(namesOnlyKnown('It works after npm run build.', '')).toBe(false)
  })

  test('a quote is two whole words or more', () => {
    expect(isQuoteOf('the column order', MESSAGE)).toBe(true)
    expect(isQuoteOf('column', MESSAGE)).toBe(false)
    expect(isQuoteOf('he column', MESSAGE)).toBe(false)
    expect(isQuoteOf('', MESSAGE)).toBe(false)
    expect(isQuoteOf('…', MESSAGE)).toBe(false)
    expect(isQuoteOf('列の順番', '日付を直して、列の順番はそのままで')).toBe(true)
  })
})

describe('what goes under a subagent task', () => {
  const said = ["speed up the invoices page, don't add dependencies"]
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

  test('a code block left open hides nothing said later', () => {
    const open = ['why this?\n```\nTypeError at x', ...said]
    const note = handoffNoteFor(JSON.stringify(gaps), open, task)

    expect(note).toContain('No new dependencies.')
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

  test('words are counted in scripts without spaces too', () => {
    expect(read('エクスポートの日付がおかしいので直してください', true)).toBe(true)
    expect(read('はい', true)).toBe(false)
  })

  test('a long dictation gets longer to be read', () => {
    expect(extraWaitMs('word '.repeat(300))).toBe(0)
    expect(extraWaitMs('word '.repeat(1300))).toBe(10_000)
  })

  test('raw: is taken off only where it leaves a prompt', () => {
    expect(isRaw('raw: fix the build')).toBe(true)
    expect(isRaw('RAW: files fail to import')).toBe(false)
    expect(isRaw('raw:')).toBe(false)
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
