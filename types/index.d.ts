export type Mode = 'auto' | 'review' | 'off'

/**
 * What became of the last prompt: still held, never read, read with nothing to
 * add, no answer from the reader, sent because they typed on, sent with a note, sent without it, sent with
 * the person's correction instead, put back unsent, stopped by something else,
 * or called misheard, with Claude stopped or already done.
 */
export type Outcome =
  | 'held'
  | 'unread'
  | 'clear'
  | 'unanswered'
  | 'overtaken'
  | 'noted'
  | 'bare'
  | 'corrected'
  | 'returned'
  | 'blocked'
  | 'stopped'
  | 'misheard'

/** The last prompt and the note written for it, empty when there was none. */
export type Heard = {
  said: string
  outcome: Outcome
  hasAttachments: boolean
  /** The one line shown for it above the prompt box. */
  line: string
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
