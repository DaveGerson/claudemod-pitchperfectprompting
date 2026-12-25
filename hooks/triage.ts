import type { PromptSubmitInput } from 'claude-code'

const RAW = /^\s*raw:\s*/i
const LONGEST = 40_000
const FEWEST_WORDS = 5

export const isRaw = (text: string): boolean => RAW.test(text)

export const withoutRaw = (text: string): string => text.replace(RAW, '')

/**
 * Whether a prompt is worth a model call at all. `hasHistory` tells a short
 * reply ("yes, the second one") from a short opening request ("fix the build").
 */
export const isWorthReading = (
  e: Pick<PromptSubmitInput, 'text' | 'command' | 'turnId'>,
  hasHistory: boolean,
): boolean => {
  const words = e.text.trim().split(/\s+/).filter(Boolean).length
  const isCommand = e.command !== undefined
  // Typed over a running turn: a nudge that has to land now.
  const isSteering = e.turnId !== undefined
  const isReply = hasHistory && words < FEWEST_WORDS

  return (
    words > 1 &&
    e.text.length <= LONGEST &&
    !isCommand &&
    !isSteering &&
    !isReply
  )
}
