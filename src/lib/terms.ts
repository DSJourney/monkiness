// The offline comparison of a job description with a CV. It is deliberately simple: it
// picks out the words and two-word phrases of a posting that look like skills, tools or
// recurring themes, and checks whether each appears in the CV. It knows nothing about
// meaning; that is what the optional model-based check is for.

import { STOP_WORDS } from './stopwords'

export type Term = {
  /** The term as the posting writes it. */
  text: string
  /** Its normalised form, used for comparison and for remembering dismissals. */
  key: string
  /** How often the posting mentions it. */
  count: number
  found: boolean
}

type Token = { raw: string; key: string; startsSentence: boolean; joinsPrevious: boolean }

// A word, keeping the punctuation that is part of names like C++, C#, Node.js, CI/CD, T-SQL.
const WORD = /[\p{L}\p{N}]+(?:[.+#/&'’-][\p{L}\p{N}]+)*[+#]*/gu

/** Lower case, no accents, no plural "s": "Análisis", "analisis" and "Dashboards" all compare. */
export function normalise(word: string): string {
  const base = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/['’]s$/, '')
  return base.length > 3 && base.endsWith('s') && !base.endsWith('ss') ? base.slice(0, -1) : base
}

function tokenise(text: string): Token[] {
  const tokens: Token[] = []
  for (const line of text.split('\n')) {
    // Formatting marks are not content.
    const clean = line.replace(/^\s*(#{1,6}|[-•·▪◦–]|\d{1,3}[.)])\s+/, '').replace(/\\?\*/g, '')
    let end = 0
    for (const match of clean.matchAll(WORD)) {
      const gap = clean.slice(end, match.index)
      tokens.push({
        raw: match[0],
        key: normalise(match[0]),
        startsSentence: end === 0 || /[.!?:;]\s*$/.test(gap),
        joinsPrevious: end > 0 && /^\s+$/.test(gap),
      })
      end = match.index + match[0].length
    }
  }
  return tokens
}

const isNumber = (raw: string) => /^[\d.,+%-]+$/.test(raw)
const isWord = ({ raw, key }: Token) =>
  !isNumber(raw) && !STOP_WORDS.has(key) && (key.length > 1 || raw === 'R')
/**
 * SQL, PowerBI, B2B, s3, C++, Node.js: written in a way ordinary words are not. A digit only
 * counts in something that reads as a name, which "30-minute" and "24/7" do not.
 */
const looksTechnical = (raw: string) =>
  /^\d/.test(raw) ? /\p{Lu}/u.test(raw) : /\p{Lu}.*\p{Lu}|\d|[+#./&]/u.test(raw)
const isCapitalised = (raw: string) => /^\p{Lu}/u.test(raw)
/** A name: technical-looking, or capitalised somewhere other than the start of a sentence. */
const isName = (token: Token) =>
  looksTechnical(token.raw) || (isCapitalised(token.raw) && !token.startsSentence)

type Candidate = { text: string; count: number; named: boolean }

function tally(into: Map<string, Candidate>, key: string, text: string, named: boolean) {
  const entry = into.get(key) ?? { text, count: 0, named: false }
  entry.count += 1
  entry.named ||= named
  into.set(key, entry)
}

/** Every word and adjacent pair of a text, normalised, for looking terms up in. */
function vocabulary(text: string): Set<string> {
  const tokens = tokenise(text)
  const seen = new Set<string>()
  tokens.forEach((token, i) => {
    seen.add(token.key)
    const next = tokens[i + 1]
    if (!next) return
    seen.add(`${token.key} ${next.key}`)
    seen.add(token.key + next.key) // "Power BI" also answers to "PowerBI"
  })
  return seen
}

/**
 * The terms of a posting worth checking, most mentioned first, each marked as found in the CV
 * or not. A term is kept when it is a name (SQL, Python, Power BI) or when the posting says
 * it more than once. Terms the user has dismissed are left out.
 */
export function matchTerms(
  description: string,
  cv: string,
  dismissed: ReadonlySet<string> = new Set(),
): Term[] {
  const tokens = tokenise(description)
  const words = new Map<string, Candidate>()
  const phrases = new Map<string, Candidate>()

  tokens.forEach((token, i) => {
    if (!isWord(token)) return
    tally(words, token.key, token.raw, isName(token))
    const previous = tokens[i - 1]
    if (token.joinsPrevious && previous && isWord(previous)) {
      const named = isName(token) && (isName(previous) || isCapitalised(previous.raw))
      tally(phrases, `${previous.key} ${token.key}`, `${previous.raw} ${token.raw}`, named)
    }
  })

  const keep = ({ named, count }: Candidate) => named || count > 1
  const kept = new Map([...phrases].filter(([, phrase]) => keep(phrase)))
  // A word that only ever appears inside a kept phrase is covered by that phrase.
  for (const [key, phrase] of kept) {
    for (const part of key.split(' ')) {
      if ((words.get(part)?.count ?? 0) <= phrase.count) words.delete(part)
    }
  }
  for (const [key, word] of words) if (keep(word)) kept.set(key, word)

  const inCv = vocabulary(cv)
  return [...kept]
    .filter(([key]) => !dismissed.has(key))
    .map(([key, { text, count }]) => ({
      text,
      key,
      count,
      found: inCv.has(key) || inCv.has(key.replace(' ', '')),
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
}
