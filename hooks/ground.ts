// The reader has not seen the project, so anything specific it writes has to
// come from the conversation. These checks are code, not a request to a model.
// A line that fails is left out; the person's message still says it.

const SPECIFICS = [
  /`[^`]+`/g,
  /https?:\/\/\S+/g,
  /[\w.+-]+@[\w-]+\.\w+/g,
  /(?:~|\.{1,2})?\/?(?:[\w@.-]+\/)+[\w@-]+\.\w+/g,
  /(?:[\w@.-]+\/){2,}[\w@.-]*/g,
  /\b[\w-]+\.(?:[jt]sx?|mjs|cjs|py|rb|go|rs|java|kt|swift|cs?|cpp|h|php|sql|sh|ya?ml|toml|json|md|html?|s?css|csv|env|lock)\b/gi,
  /(?<=^|\s)\.[a-z][\w.-]+/g,
  /\b(?:npm|npx|yarn|pnpm|bun|git|docker|pip|cargo) [a-z][\w:-]*/g,
  /\b\w+\(\)/g,
  /\b\w+_\w+\b/g,
  /\b[a-z]+[A-Z]\w*\b/g,
  /(?<=^|\s)--?[a-z][\w-]*/g,
]
const NUMBERS = /\d+(?:[.:,]\d+)*/g

/**
 * Actions that reach other people or are hard to undo: how a note would state
 * one, and any word of the person's that shows they raised it. A note that
 * brings one up by itself could read as their consent.
 */
const WEIGHTY: readonly (readonly [stated: RegExp, raised: RegExp])[] = [
  [/\bcommit(?:s|ted|ting)?\b(?! (?:history|messages?|log))/i, /commit/i],
  [/\bpush(?:es|ed|ing)?\b/i, /push/i],
  [/\bmerg(?:es?|ed|ing)\b/i, /merg/i],
  [
    /\bdeploy(?:s|ed|ing)?\b|\bpublish(?:es|ed|ing)?\b|\breleas(?:ed|ing)\b|\brelease (?:it|this|that|them|to|the|v?\d)|\bship(?:s|ped|ping)?\b|\b(?:go(?:es)?|goes|went|is) live\b/i,
    /deploy|publish|releas|\bship|launch|roll(?:ed|ing)? ?out|\bg(?:o|oes|oing) (?:live|out)\b/i,
  ],
  [
    /\bdelet(?:es?|ed|ing)\b|\berase[sd]?\b|\bwip(?:es?|ed|ing)\b|\bpurge[sd]?\b|\boverwrit|\bremov(?:es?|ed|ing) (?:\w+ ){0,3}(?:tables?|databases?|rows?|records?|accounts?|backups?)\b/i,
    /delet|remov|eras|\bwip(?:e|ing)|get(?:ting)? rid|clea[nr]|\bdrop|purge|overwrit|replac/i,
  ],
  [
    /\brevert(?:s|ed|ing)?\b|\bhard reset\b|\broll(?:s|ed|ing)? back\b/i,
    /revert|reset|undo|\broll|\bback\b/i,
  ],
  [
    /\bsen(?:ds?|t|ding)\b|\bemail(?:ed|ing)\b|\bemails? (?:it|them)\b/i,
    /\bsen(?:d|t)|e-?mail|notif|messag|\bg(?:o|oes|oing) out\b/i,
  ],
  [/\bforce[ -]/i, /\bforce/i],
]

// "Prepared, not released": what a line rules out, it does not ask for.
const RULED_OUT =
  /\b(?:not|no|nothing|never|without|until|before|instead of)\b(?:(?! (?:and|but|then)\b)[^.;,])*/gi

// "No need to ask first" gives permission in the shape of a limit.
const WAIVES =
  /\b(?:never|no need to|need not|needn['’]t|(?:do|does)(?: not|n['’]t)(?: need to)?) (?:ask|check|confirm|double-check)\b|(?<!\b(?:not|no|nothing|never|only|\w+n['’]t)\b[^.;]*)\bwithout (?:asking|checking|confirm)|\b(?:no|not|without) (?:\w+ ){0,2}(?:confirmation|approval|permission|sign-?off)\b(?! (?:to|for) (?:view|see|read))|\bnot mind\b|\bnothing (?:stops|prevents)\b/i

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

/** Whether `quote` is a run of words in `source`. */
export const isQuoteOf = (quote: string, source: string): boolean => {
  const wanted = plain(quote).replace(/^["'.\s…]+|["'.\s…]+$/g, '')

  return wanted.length > 1 && plain(source).includes(wanted)
}

/** Whether every file, command, address and number in `line` is in `source`. */
export const namesOnlyKnown = (line: string, source: string): boolean => {
  const known = plain(source)
  const numbers = new Set(source.match(NUMBERS))

  return (
    SPECIFICS.flatMap(pattern => line.match(pattern) ?? [])
      .map(found => plain(found.replaceAll('`', '')).replace(/[.,;:]+$/, ''))
      .every(one => known.includes(one)) &&
    (line.match(NUMBERS) ?? []).every(one => numbers.has(one))
  )
}

/** Whether every weighty action `line` states is one the person raised. */
export const raisesNothing = (line: string, theirs: string): boolean => {
  const asked = line.replace(RULED_OUT, '')

  return WEIGHTY.every(
    ([stated, raised]) => !stated.test(asked) || raised.test(theirs),
  )
}

/** Whether `line` says that asking or checking first is not needed. */
export const waivesAsking = (line: string): boolean => WAIVES.test(line)
