// The reader has not seen the project, so anything specific it writes has to
// come from the conversation. These checks are code, not a request to a model.
// They look for English words: they catch slips, not every mistake. A line that
// fails is left out; the person's message still says it.

const COMMANDS =
  'add|audit|build|bisect|branch|checkout|cherry-pick|ci|clean|clone|commit|compose|create|deploy|diff|down|exec|fetch|fmt|freeze|init|install|link|log|merge|outdated|prune|publish|pull|push|rebase|remove|reset|restore|revert|rm|rmi|run|stash|status|switch|tag|test|uninstall|up|update|upgrade'
const SPECIFICS = [
  /`[^`]+`/g,
  /https?:\/\/\S+/g,
  /[\w.+-]+@[\w-]+\.\w+/g,
  /(?:~|\.{1,2})?\/?(?:[\w@.-]+\/)+[\w@-]+\.\w+/g,
  /(?:[\w@.-]+\/){2,}[\w@.-]*/g,
  /\b(?!(?:node|next|nuxt|vue|react|express|three|d3|chart|ember|moment)\.js\b)[\w-]+\.(?:[jt]sx?|mjs|cjs|py|rb|go|rs|java|kt|swift|cs?|cpp|h|php|sql|sh|ya?ml|toml|json|md|html?|s?css|csv|env|lock)\b/gi,
  /(?<=^|\s)\.[a-z][\w.-]+/g,
  new RegExp(
    `\\b(?:npm|npx|yarn|pnpm|bun|git|docker|pip|cargo) (?:${COMMANDS})\\b(?::\\w+)?`,
    'g',
  ),
  /\b\w+\(\)/g,
  /\b\w+_\w+\b/g,
  /\b[a-z]+[A-Z]\w*\b/g,
  /(?<=^|\s)--?[a-z][\w-]*/g,
]
const NUMBERS = /\d+(?:[.:,]\d+)*/g
const NUMBER_WORDS = new Map<string, number>([
  ...'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
    .split(' ')
    .map((word, value) => [word, value] as const),
  ...'twenty thirty forty fifty sixty seventy eighty ninety'
    .split(' ')
    .map((word, at) => [word, (at + 2) * 10] as const),
  ...'first second third fourth fifth sixth seventh eighth ninth tenth'
    .split(' ')
    .map((word, at) => [word, at + 1] as const),
  ['couple', 2],
  ['both', 2],
  ['twice', 2],
  ['dozen', 12],
])

/**
 * Actions that reach other people or are hard to undo, and leave to take them:
 * how a note would state one, and any word of the person's that shows they
 * raised it. A note that brings one up by itself could read as their consent.
 */
const WEIGHTY: readonly (readonly [stated: RegExp, raised: RegExp])[] = [
  [
    /\bcommitt(?:ed|ing)\b|\bcommits? (?:it|this|that|them|the|your|all)\b/i,
    /\bcommit/i,
  ],
  [
    /\bpush(?:es|ed|ing)?\b(?! notif)|\b(?:pull request|PR) (?:is |gets |goes )?(?:open|creat|rais|submit|ready|up\b)|\b(?:open|creat|rais|submit)\w* (?:a|the) (?:pull request|PR)\b/i,
    /\bpush(?!\w* notif)|\bpull request|\bPR\b/i,
  ],
  [/\bmerg(?:es?|ed|ing)\b/i, /\bmerg/i],
  [
    /\bdeploy(?:s|ed|ing)?\b|\bpublish(?:es|ed|ing)?\b|\breleas(?:ed|ing)\b|\breleases? (?:it|this|that|them|to|the|v?\d)|\bship(?:s|ped)?\b|\blaunch(?:es|ed|ing)?\b|\broll(?:s|ed|ing)? out\b|\b(?:goes?|went|is|are) live\b|\b(?:in|into|to) prod(?:uction)?\b/i,
    /\bdeploy|\bpublish|\breleas|\bship(?:s|ped)?\b|\blaunch|\broll(?:s|ed|ing)? ?out|\bg(?:o|oes|oing) (?:live|out)\b|\bprod(?:uction)?\b|\bstaging\b|\blive\b/i,
  ],
  [
    /\bdelet(?:es?|ed|ing)\b|\berase[sd]?\b|\bwip(?:es?|ed|ing)\b|\bpurge[sd]?\b|\boverwrit|\b(?:tables?|columns?|databases?|rows?|records?|accounts?|backups?|data) (?:\w+ ){0,2}(?:removed|dropped|reset|cleared)\b|\b(?:remov|dropp|clear)(?:es?|s|ed|ing) (?:\w+ ){0,3}(?:tables?|columns?|databases?|rows?|records?|accounts?|backups?)\b/i,
    /\bdelet|\bremov|\beras|\bwip(?:e|ing)|\bget(?:ting)? rid|\bclean(?:s|ed|ing)?\b|\bclear(?:s|ed|ing)?\b|\bdrop(?:s|ped|ping)?\b|\bpurg|\boverwrit|\breplac|\bclobber|\bnuk(?:e|ing)|\breset|\bexist|\bgone\b|\bmissing\b/i,
  ],
  [
    /\brevert(?:s|ed|ing)?\b|\bhard reset\b|\broll(?:s|ed|ing)? back\b/i,
    /\brevert|\breset|\bundo|\broll(?:s|ed|ing)? ?back|\b(?:go|put|change|switch|bring|turn|take|get) (?:[\w']+ ){0,4}back\b/i,
  ],
  [
    /\bsen(?:ds?|t|ding)\b|\bemail(?:ed|ing)\b|\bemails? (?:it|them)\b|\b(?:are|is|gets?) notified\b/i,
    /\bsen(?:ds?|t|ding)\b|\be-?mail|\bmail|\bnotif|\bmessag(?:ed|ing)\b|\bmessage (?:them|him|her|people|users|customers)\b|\b(?:arriv|receiv|deliver|remind|newsletter)|\bcontact form|\bg(?:o|oes|oing) out\b|\balert|\btell (?!me\b|us\b)|\blet (?!me\b|us\b)(?:\w+ ){1,3}know\b/i,
  ],
  [/\bforce[ -]/i, /\bforce/i],
  [
    /\bgo(?:es)? ahead\b|\bgreen ?light|\bfree to\b|\b(?:already|has|have|is|are) approved\b|\bapproves?\b|\bfull (?:permission|access|control)\b|\bmay proceed\b|\b(?:gives?|has|have|with) permission\b/i,
    /\bgo ahead\b|\bgreen ?light|\bfree to\b|\bapprov|\bpermission|\baccess\b/i,
  ],
]
const ACTIONS =
  'commit|push|merg|deploy|publish|releas|ship|launch|delet|remov|eras|wip|purg|overwrit|drop|revert|send|email|force'

// "Prepared, not released": what a line rules out, it does not ask for.
const RULED_OUT =
  /\b(?:not|cannot|never|nothing|none|neither|stops?|instead of|rather than|\w+n['’]t)\b(?:(?! (?:and|but|then|until|before)\b)[^.;,])*|\bwithout(?: \w+){1,3}|\bno(?: (?!(?:and|but|then|until|before|once|after|when)\b)\w+){1,7}/gi
// "The offer to push was not accepted" says no as well, only later on.
const DECLINED =
  /\boffer.*\b(?:not|none|\w+n['’]t)\b|\b(?:not|none|\w+n['’]t)\b.*\boffer/i
// "Don't commit or push": they raised both, but only to forbid them. "It is not
// deleting old files" is a fault, not an order.
const FORBIDDEN = new RegExp(
  `(?<!\\b(?:is|are|was|were|does|did|its|it['’]s) (?:\\w+ )?)\\b(?:don['’]?t|do not|not|never(?! \\w+s\\b)|without|no|avoid|hold off)(?: (?:yet|ever|even|actually|just|to|you|it|on|want|need|have|be))* (?:${ACTIONS})\\w*(?:(?:,? (?:or|nor|and)|,) (?:${ACTIONS})\\w*)*`,
  'gi',
)
// "Ready for Sam to look at before it is merged" keeps to a limit.
const BEFORE = new RegExp(`\\bbefore (?:\\w+ ){0,4}(?:${ACTIONS})`, 'i')
// "No need to ask first" gives permission in the shape of a limit.
const WAIVES =
  /\b(?:no need|need not|(?:not|\w+n['’]t) (?:need|have|want|required)|needn['’]t|never|without|rather than|instead of) (?:\w+ ){0,3}(?:ask(?:ed|ing)?|check(?:ed|ing)? (?:in|with|back|first)|confirm(?:ed|ing)? (?:with|first)|wait(?:ing)? for (?:them|an? (?:ok|answer|reply|go-ahead)|approval|the person)|approval|sign-?off)\b|\bno (?:\w+ ){0,2}(?:confirmation|approval|permission|sign-?off|go-ahead) (?:is |was )?(?:needed|required|necessary)\b|\b(?:needs?|requires?) no (?:\w+ ){0,2}(?:confirmation|approval|permission|sign-?off)\b|\bwithout (?:confirming|confirmation|permission|checking|waiting)\b|\bnot mind\b|\bnothing (?:stops|prevents)\b/i
// "Nothing is deleted without asking" sets a limit instead.
const HOLDS =
  /\b(?:not|never|no|nothing|only|\w+n['’]t)\b[^.;]*\bwithout\b/i

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

const numbersIn = (text: string): string[] =>
  (text.match(NUMBERS) ?? []).map(one =>
    one.replace(/,(?=\d{3}\b)/g, ''),
  )

/** Every number said in words. A dictated "twenty-one" is a note's "21". */
const spelledIn = (text: string): string[] => {
  const found = new Set<number>()
  let thousands = 0
  let part = 0

  for (const word of text.toLowerCase().split(/[^a-z]+/)) {
    const value = NUMBER_WORDS.get(word)

    if (value !== undefined) {
      const isRound = part >= 20 && part % 10 === 0 && value < 10
      const isJoined = isRound || (part > 0 && part % 100 === 0)

      thousands = part > 0 && !isJoined ? 0 : thousands
      part = isJoined ? part + value : value
      found.add(value)
    } else if (word === 'hundred') {
      part = (part || 1) * 100
    } else if (word === 'thousand') {
      thousands = (part || 1) * 1000
      part = 0
    } else if (word !== 'and') {
      thousands = 0
      part = 0
    }

    found.add(thousands + part)
  }

  return [...found].filter(one => one > 0).map(String)
}

const isLetter = (one: string | undefined): boolean =>
  one !== undefined && /[\p{L}\p{N}]/u.test(one)

/** Whether `quote`, two words or more, is a run of whole words in `source`. */
export const isQuoteOf = (quote: string, source: string): boolean => {
  const wanted = plain(quote).replace(/^["'.\s…]+|["'.\s…]+$/g, '')
  const all = plain(source)
  // Chinese and Japanese put no spaces between words.
  const isSpaced = !/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(wanted)

  if (isSpaced ? !wanted.includes(' ') : wanted.length < 2) {
    return false
  }

  for (let at = all.indexOf(wanted); at >= 0; at = all.indexOf(wanted, at + 1)) {
    const isWhole =
      !isLetter(all[at - 1]) && !isLetter(all[at + wanted.length])

    if (isWhole || !isSpaced) {
      return true
    }
  }

  return false
}

/** Whether every file, command, address and number in `line` is in `source`. */
export const namesOnlyKnown = (line: string, source: string): boolean => {
  const known = plain(source)
  const thousands = known.match(/\d+(?= ?(?:k|thousand)\b)/g) ?? []
  const numbers = new Set([
    ...numbersIn(source),
    ...spelledIn(source),
    ...thousands.map(one => `${one}000`),
  ])
  // "Nine thirty" is 9:30, and "at nine" is 9:00.
  const isKnownTime = (one: string): boolean =>
    one.includes(':') &&
    one
      .split(':')
      .every(half => Number(half) === 0 || numbers.has(String(Number(half))))

  return (
    SPECIFICS.flatMap(pattern => line.match(pattern) ?? [])
      .map(found => plain(found.replaceAll('`', '')).replace(/[.,;:]+$/, ''))
      .every(one => known.includes(one)) &&
    numbersIn(line).every(one => numbers.has(one) || isKnownTime(one))
  )
}

/**
 * Whether every weighty action `line` states is one the person raised. One they
 * raised only to forbid it counts for a limit, and for nothing else.
 */
export const raisesNothing = (
  line: string,
  theirs: string,
  isLimit = false,
): boolean => {
  const asked = DECLINED.test(line) ? '' : line.replace(RULED_OUT, '')
  const isHeld = isLimit || BEFORE.test(line)
  const raised = isHeld ? theirs : theirs.replace(FORBIDDEN, '')

  return WEIGHTY.every(
    ([stated, mentioned]) => !stated.test(asked) || mentioned.test(raised),
  )
}

/** Whether `line` says that asking or checking first is not needed. */
export const waivesAsking = (line: string): boolean =>
  WAIVES.test(line) && !HOLDS.test(line)
