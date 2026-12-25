import type { PromptEditInput } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

type On = Parameters<TestBody>[1]
type Asked = { prompt: string; system?: string; model: string }

const TYPED =
  "sort out the export dates, they're off, and leave the column order alone"
const NOTE = {
  verdict: 'brief',
  wants: 'change',
  goal: 'The export shows the right dates.',
  asks: [],
  limits: [
    { text: 'The column order stays.', said: 'leave the column order alone' },
  ],
  assumed: ['"Off" means a day early or late.'],
  done: '',
  unsettled: [],
  size: '',
}
const usage = {
  input_tokens: 1,
  output_tokens: 1,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
}

/** Stands for the engine: records what reached it and answers the reader. */
const engine = (
  on: On,
  answer: unknown,
  {
    surfaces = ['terminal'] as const,
    choice = 'Yes, send it',
    draft = '',
    isBlocked = false,
    isRefused = false,
    isSlow = false,
    rows = [],
  }: {
    surfaces?: readonly ('terminal' | 'desktop')[]
    choice?: string
    draft?: string
    isBlocked?: boolean
    isRefused?: boolean
    isSlow?: boolean
    rows?: readonly { role: 'user' | 'assistant'; text: string }[]
  } = {},
) => {
  const clock = mock.clock(on)
  const seen = {
    asked: [] as Asked[],
    sent: [] as { text: string; context: readonly string[] }[],
    spawned: [] as string[],
    filled: [] as string[],
    questions: [] as string[],
    toasts: [] as string[],
    clock,
  }
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)

    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.messages', () => ({
    value: rows.map(row => ({ ...row, toolUses: [] })),
  }))
  on('prompt.read', () => ({ value: { text: draft, cursor: 0 } }))
  on('model.complete', async (_, e) => {
    seen.asked.push(e)

    if (isSlow) {
      await new Promise(() => undefined)
    }

    if (answer instanceof Error) {
      return { deny: answer.message }
    }

    return {
      value:
        answer === undefined
          ? { isAnswered: false, reason: 'aborted', usage }
          : {
              isAnswered: true,
              text: typeof answer === 'string' ? answer : JSON.stringify(answer),
              usage,
            },
    }
  })
  on('prompt.submit', (_, e) => {
    if (isBlocked) {
      return { drop: 'blocked by another hook' }
    }

    seen.sent.push({ text: e.text, context: e.context ?? [] })

    return { text: e.text }
  })
  on('prompt.fill', (_, e) => {
    seen.filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: 0 }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, async (_, e) => {
    const question = e.questions[0]?.question ?? ''
    seen.questions.push(question)

    if (choice === 'Escape') {
      await clock.advance(1000)
    }

    if (isRefused || choice === 'Escape') {
      return { deny: 'no answer' }
    }

    return { result: { questions: e.questions, answers: { [question]: choice } } }
  })
  on('agent.spawn', (_, e) => {
    seen.spawned.push(e.prompt)

    return { model: 'haiku', agentId: 'a1' }
  })

  return seen
}

const typed = (text: string) =>
  ({ text, wait: false, origin: { kind: 'composer' } }) as const

const task = {
  tool_use_id: 't1',
  prompt: 'Find where the export builds its dates.',
  description: 'Find date code',
  subagentType: 'Explore',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'opus',
  background: false,
  fork: false,
} as const

const BAND = {
  plugin: 'pitch-perfect',
  component: 'AbovePrompt',
  requestId: 'band',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const
const PANE = {
  plugin: 'pitch-perfect',
  component: 'Pane',
  requestId: 'pitch-perfect',
  props: {
    title: 'What Claude heard',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('their words arrive untouched, with the note beside them', async ($, on) => {
  const seen = engine(on, NOTE)
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent[0]?.text).toBe(TYPED)
  expect(seen.sent[0]?.context.length).toBe(1)
  expect(seen.sent[0]?.context[0]).toContain('The column order stays.')
  expect(seen.asked[0]?.model).toBe('sonnet')
})

test('a clear prompt gets nothing added', async ($, on) => {
  const seen = engine(on, { ...NOTE, verdict: 'clear' })
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent[0]).toEqual({ text: TYPED, context: [] })
})

test('a reader that times out never holds the prompt', async ($, on) => {
  const seen = engine(on, undefined)
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent[0]).toEqual({ text: TYPED, context: [] })
})

test('a garbled reply adds nothing', async ($, on) => {
  const seen = engine(on, 'Happy to help with that!')
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent[0]).toEqual({ text: TYPED, context: [] })
})

test('raw: skips the reader and is taken off', async ($, on) => {
  const seen = engine(on, NOTE)
  await $.prompt.submit(typed(`raw: ${TYPED}`))

  expect(seen.asked.length).toBe(0)
  expect(seen.sent[0]).toEqual({ text: TYPED, context: [] })
})

test('a notification is not taken for a person', async ($, on) => {
  const seen = engine(on, NOTE)
  await $.prompt.submit({
    ...typed(TYPED),
    origin: { kind: 'task-notification' },
  })

  expect(seen.asked.length).toBe(0)
})

test('a script is left alone', async ($, on) => {
  const seen = engine(on, NOTE, { surfaces: [] })
  await $.prompt.submit({ ...typed(TYPED), origin: { kind: 'sdk' } })

  expect(seen.asked.length).toBe(0)
})

test('an app that sends as an SDK host does is read', async ($, on) => {
  const seen = engine(on, NOTE, { surfaces: ['desktop'] })
  await $.prompt.submit({ ...typed(TYPED), origin: { kind: 'sdk' } })

  expect(seen.asked.length).toBe(1)
})

test('off reads nothing, not even handoffs', { options: { mode: 'off' } }, async ($, on) => {
  const seen = engine(on, NOTE)
  await $.prompt.submit(typed(TYPED))
  await $.agent.spawn(task)

  expect(seen.asked.length).toBe(0)
  expect(seen.spawned[0]).toBe(task.prompt)
})

test('/pitch off holds for the session', async ($, on) => {
  const seen = engine(on, NOTE)
  await $.command.run({
    command: 'pitch',
    args: 'off',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await $.prompt.submit(typed(TYPED))

  expect(seen.asked.length).toBe(0)
})

for (const [choice, sent] of [
  ['Yes, send it', [{ text: TYPED, notes: 1 }]],
  ['Send only my words', [{ text: TYPED, notes: 0 }]],
  ['yes, send it.', [{ text: TYPED, notes: 1 }]],
  ['Looks good to me', [{ text: TYPED, notes: 1 }]],
  ['no', []],
  ['Let me edit it', []],
  ['Escape', []],
  [
    'No, two days off',
    [{ text: `${TYPED}\n\nNo, two days off`, notes: 0 }],
  ],
] as const) {
  test(`review, answered "${choice}"`, { options: { mode: 'review' } }, async ($, on) => {
    const seen = engine(on, NOTE, { choice })
    await $.prompt.submit(typed(TYPED))

    await seen.clock.advance(1000)

    expect(seen.questions[0]).toContain('The export shows the right dates.')
    expect(seen.questions[0]).toContain('The column order stays.')
    expect(seen.questions[0]).toContain('"Off" means a day early or late.')
    expect(
      seen.sent.map(one => ({ text: one.text, notes: one.context.length })),
    ).toEqual([...sent])
    expect(seen.filled).toEqual(sent.length === 0 ? [TYPED] : [])
  })
}

const REVIEW = { options: { mode: 'review' } } as const

test('a prompt the terminal already put back is not put back twice', REVIEW, async ($, on) => {
  const seen = engine(on, NOTE, { choice: 'Let me edit it', draft: TYPED })
  await $.prompt.submit(typed(TYPED))
  await seen.clock.advance(1000)

  expect(seen.sent).toEqual([])
  expect(seen.filled).toEqual([])
})

test(
  'review with nobody to ask sends the prompt as typed',
  { options: { mode: 'review', headless: true } },
  async ($, on) => {
    const seen = engine(on, NOTE, { surfaces: [] })
    await $.prompt.submit({ ...typed(TYPED), origin: { kind: 'sdk' } })

    expect(seen.questions).toEqual([])
    expect(seen.sent).toEqual([{ text: TYPED, context: [] }])
  },
)

test('a long paste the terminal folded up is not put back twice', REVIEW, async ($, on) => {
  const seen = engine(on, NOTE, {
    choice: 'Let me edit it',
    draft: `[Pasted text #1 +25 lines] ${TYPED}`,
  })
  await $.prompt.submit(
    typed(`<pasted_content id="1">\nlog\n</pasted_content id="1"> ${TYPED}`),
  )
  await seen.clock.advance(1000)

  expect(seen.filled).toEqual([])
})

test('typing on sends the held prompt at once', async ($, on) => {
  const seen = engine(on, NOTE, { isSlow: true })
  on('prompt.edit', (_, e) => ({ text: e.inputText, cursor: 1 }))
  const sending = $.prompt.submit(typed(TYPED))
  await seen.clock.advance(500)
  expect(seen.asked.length).toBe(1)
  expect(seen.sent).toEqual([])

  // The kit raises edits, though its types leave them out.
  const box = $.prompt as unknown as {
    edit: (e: PromptEditInput) => Promise<unknown>
  }
  await box.edit({
    origin: { kind: 'composer' },
    text: '',
    cursor: 0,
    start: 0,
    end: 0,
    inputText: 'o',
  })
  await sending

  expect(seen.sent).toEqual([{ text: TYPED, context: [] }])
})

test('review whose question is refused sends the prompt as typed', REVIEW, async ($, on) => {
  const seen = engine(on, NOTE, { isRefused: true })
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent).toEqual([{ text: TYPED, context: [] }])
})

test('a reader the organization blocks never costs the prompt', async ($, on) => {
  const seen = engine(on, new Error('model "sonnet" is not in the allowlist'))
  await $.prompt.submit(typed(TYPED))

  expect(seen.sent).toEqual([{ text: TYPED, context: [] }])
  expect(seen.toasts[0]).toContain('allowlist')
  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(
    await pane.find({ type: 'Text', text: /The reader gave no answer/ }),
  ).toBeDefined()
  await pane.unmount()
})

test('off leaves even a leading "raw:"', { options: { mode: 'off' } }, async ($, on) => {
  const seen = engine(on, NOTE)
  await $.prompt.submit(typed('raw: files from the camera fail'))

  expect(seen.sent[0]?.text).toBe('raw: files from the camera fail')
})

test('command output is not read as something they said', async ($, on) => {
  const seen = engine(on, NOTE, {
    rows: [
      { role: 'user', text: 'look at the export' },
      { role: 'user', text: '<bash-stdout>git push to prod</bash-stdout>' },
      { role: 'user', text: '<\\task-notification>\nall done' },
      { role: 'assistant', text: 'It builds dates in one place.' },
    ],
  })
  await $.prompt.submit(typed(TYPED))

  expect(seen.asked[0]?.prompt).toContain('look at the export')
  expect(seen.asked[0]?.prompt).toContain('It builds dates in one place.')
  expect(seen.asked[0]?.prompt).not.toContain('git push')
  expect(seen.asked[0]?.prompt).not.toContain('all done')
})

const GAPS = {
  verdict: 'gaps',
  limits: NOTE.limits,
  purpose: '',
  report: 'File and line of each place.',
  stops: '',
}

test('a subagent gets its task whole, then what was left out', async ($, on) => {
  const seen = engine(on, GAPS)
  await $.prompt.submit(typed(TYPED))
  await $.agent.spawn(task)

  expect(seen.spawned[0]?.startsWith(`${task.prompt}\n\n`)).toBe(true)
  expect(seen.spawned[0]).toContain('The column order stays.')
  expect(seen.spawned[0]).toContain('File and line of each place.')
})

test('forks, resumed agents, workflows and nested agents are left alone', async ($, on) => {
  const seen = engine(on, GAPS)
  await $.prompt.submit(typed(TYPED))
  await $.agent.spawn({ ...task, fork: true, subagentType: 'fork' })
  await $.agent.spawn({ ...task, resume: { agentId: 'a1' } })
  await $.agent.spawn({ ...task, workflow: { runId: 'wf_1', agentIndex: 1 } })
  await $.agent.spawn({ ...task, parentAgentId: 'a1' })

  expect(seen.asked.length).toBe(1)
  expect(seen.spawned.every(prompt => prompt === task.prompt)).toBe(true)
})

test('a prompt that never went is not held against a subagent', async ($, on) => {
  const seen = engine(on, GAPS, { isBlocked: true })
  await $.prompt.submit(typed(TYPED))
  await $.agent.spawn(task)

  expect(seen.asked.length).toBe(1)
  expect(seen.spawned[0]).toBe(task.prompt)
})

test('a typed correction counts as something they said', REVIEW, async ($, on) => {
  const seen = engine(on, NOTE, { choice: 'No, two days off' })
  await $.prompt.submit(typed(TYPED))
  await $.agent.spawn(task)

  expect(seen.asked[1]?.prompt).toContain('No, two days off')
})

test('the band and the pane show what was heard, on every surface', async ($, on) => {
  engine(on, NOTE)
  await $.prompt.submit(typed(TYPED))

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const band = await $.ui.mount({ ...BAND, surface })
    expect(
      await band.find({ type: 'Text', text: /The export shows/ }),
    ).toBeDefined()
    expect((await band.find({ key: 'show' }))?.text).toContain('(1 guess)')
    await band.unmount()

    const pane = await $.ui.mount({ ...PANE, surface })
    expect(
      await pane.find({ type: 'Text', text: /The column order stays/ }),
    ).toBeDefined()
    await pane.unmount()
  }
})

for (const [name, options, given, line] of [
  ['before any prompt', {}, undefined, /None yet in this conversation/],
  ['with a note', {}, {}, /Sent with this note/],
  ['when blocked', {}, { isBlocked: true }, /Something else stopped it/],
  ['when corrected', REVIEW, { choice: 'No, two days off' }, /Sent with your correction/],
  ['when taken back', REVIEW, { choice: 'Let me edit it' }, /^Not sent/],
] as const) {
  test(`the pane tells the truth ${name}`, options, async ($, on) => {
    engine(on, NOTE, given)

    if (given !== undefined) {
      await $.prompt.submit(typed(TYPED))
    }

    const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await pane.find({ type: 'Text', text: line })).toBeDefined()
    await pane.unmount()

    const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const isShown = (await band.find({ key: 'redo' })) !== undefined
    expect(isShown).toBe(name === 'with a note')
    await band.unmount()
  })
}

test('a draft is kept, and a lost image is mentioned', async ($, on) => {
  const seen = engine(on, NOTE, { draft: 'and also the footer' })
  await $.prompt.submit({
    ...typed(TYPED),
    attachments: [{ type: 'image', mediaType: 'image/png' }],
  })

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'redo' })

  expect(seen.filled).toEqual([`${TYPED}\n\nand also the footer`])
  expect(seen.toasts[0]).toContain('Add your image or file again')
  await band.unmount()
})

test('"Not what I meant" leaves an unrelated turn running', async ($, on) => {
  engine(on, NOTE)
  const stopped: string[] = []
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.abort', (_, e) => {
    stopped.push(e.turnId)

    return { value: undefined }
  })
  await $.prompt.submit(typed(TYPED))
  await $.turn.start({ text: 'a background task finished', turnId: 'turn-2' })

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'redo' })
  await band.unmount()

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(stopped).toEqual([])
  expect(
    await pane.find({ type: 'Text', text: /You called this one misheard/ }),
  ).toBeDefined()
  await pane.unmount()
})

test('"Not what I meant" stops the turn and gives the prompt back', async ($, on) => {
  const seen = engine(on, NOTE)
  const stopped: string[] = []
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.abort', (_, e) => {
    stopped.push(e.turnId)

    return { value: undefined }
  })
  await $.prompt.submit(typed(TYPED))
  await $.turn.start({ text: TYPED, turnId: 'turn-1' })

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'redo' })

  expect(stopped).toEqual(['turn-1'])
  expect(seen.filled).toEqual([TYPED])
  expect(await band.find({ key: 'redo' })).toBeUndefined()
  await band.unmount()

  await $.agent.spawn(task)
  expect(seen.asked.length).toBe(1)
})
