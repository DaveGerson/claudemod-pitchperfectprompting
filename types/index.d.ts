export type Mode = 'auto' | 'review' | 'off'

/**
 * What became of the last prompt: still held, never read, read with nothing to
 * add, no answer from the reader, sent with a note, sent without it, sent with
 * the person's correction instead, put back unsent, stopped by something else,
 * or stopped as misheard.
 */
export type Outcome =
  | 'held'
  | 'unread'
  | 'clear'
  | 'unanswered'
  | 'noted'
  | 'bare'
  | 'corrected'
  | 'returned'
  | 'blocked'
  | 'misheard'

/** The last prompt and the note written for it, empty when there was none. */
export type Heard = {
  said: string
  outcome: Outcome
  hasAttachments: boolean
  goal: string
  note: string
  guesses: number
  ms: number
}

/** One task handed to a subagent; `note` is what was added, empty for nothing. */
export type Handoff = { agent: string; task: string; note: string; ms: number }

declare module 'claude-code' {
  interface PluginState {
    'pitch-perfect': {
      mode: Mode | null
      said: Shaped<string[]>
      heard: Shaped<Heard | null>
      handoffs: Shaped<Handoff[]>
    }
  }
}
