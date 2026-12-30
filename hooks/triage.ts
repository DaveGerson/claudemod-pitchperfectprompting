import type { PromptSubmitInput } from 'claude-code'

const RAW = /^\s*raw:\s+(?=\S)/
const LONGEST = 40_000
const FEWEST_WORDS = 5
// Written without spaces; two characters make about one word.
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/gu

export const isRaw = (text: string): boolean => RAW.test(text)

export const withoutRaw = (text: string): string => text.replace(RAW, '')

const wordsIn = (text: string): number => {
  const unspaced = text.match(UNSPACED)?.length ?? 0
  const spaced = text.replace(UNSPACED, ' ').match(/\S+/g)?.length ?? 0

  return spaced + unspaced / 2
}

/** How much longer than usual a long text may take to read: 1 s per 100 words. */
export const extraWaitMs = (text: string): number =>
  Math.round(Math.max(0, wordsIn(text) - 300) * 10)

/**
 * Whether a prompt is worth a model call at all. `hasHistory` tells a short
 * reply ("yes, the second one") from a short opening request ("fix the build").
 */
export const isWorthReading = (
  e: Pick<PromptSubmitInput, 'text' | 'command' | 'turnId'>,
  hasHistory: boolean,
): boolean => {
  const words = wordsIn(e.text)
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

const YES =
  /^(?:(?:to me|what i (?:meant|mean|want)|i did|you did|heard (?:it |me )?(?:right|correctly)|yup|lgtm|exactly|sounds|you|y|yes|yep|yeah|ok|okay|sure|correct|right|good|great|perfect|fine|send|it|that's|thats|that|this|is|looks|go|ahead|please|thanks)[\s,.!]*)+$/i

/** Whether what they typed under a question just says yes to it. */
export const isYes = (answer: string): boolean => YES.test(answer.trim())

/** Whether it just says no, which tells Claude nothing by itself. */
export const isNo = (answer: string): boolean =>
  /^(?:no|nope|nah|wrong|not quite)[\s.!]*$/i.test(answer.trim())
