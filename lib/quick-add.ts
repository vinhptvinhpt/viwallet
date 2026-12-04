// One-line quick add: extracts amount, category, wallet and date from free-form
// text such as "35k cafe" or "1.2tr xăng mbbank hôm qua". The category comes
// from a typed name, the user's own history (ctx.history), the built-in
// keyword table, or the fallback — in that order.
// Pure module — no React, no fetch. All money values are integer minor units
// (this app scales every currency ×100, see lib/currency.ts formatAmount).
// Input may be NFC or NFD (macOS/iOS keyboards); it is normalized once here.

import { addDays, format } from 'date-fns'
import { suggestCategory, type HistoryModel } from '@/lib/quick-add-history'

export interface QuickAddWallet {
  id: string
  name: string
  type: string
  purpose: string
}

export interface QuickAddCategory {
  id: string
  name: string
  type: 'EXPENSE' | 'INCOME'
  /** Set for the user's own categories; keyword ties prefer it over seeded ones. */
  userId?: string | null
}

export interface QuickAddContext {
  wallets: QuickAddWallet[]
  categories: QuickAddCategory[]
  /** Category suggestion model learned from the user's own notes. */
  history?: HistoryModel
  /** Injectable for tests; defaults to now. */
  now?: Date
}

export interface QuickAddResult {
  /** Integer minor units (cents); 0 when the text has no amount. */
  amount: number
  type: 'EXPENSE' | 'INCOME'
  categoryId: string | null
  walletId: string | null
  /** Local calendar day, yyyy-MM-dd. */
  date: string
  note: string
  walletMatched: boolean
  categoryMatched: boolean
}

// ─── Text helpers ────────────────────────────────────────────────────────────

const COMBINING_MARKS = /[\u0300-\u036f]/g

function stripMarks(s: string): string {
  return s.normalize('NFD').replace(COMBINING_MARKS, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
}

/** lowercase, diacritics removed — for wallet/category NAME comparisons. */
function deaccent(s: string): string {
  return stripMarks(s).toLowerCase()
}

/** lowercase, diacritics removed, punctuation dropped — structural match key. */
function wordKey(s: string): string {
  return deaccent(s).replace(/[^a-z0-9]/g, '')
}

/** lowercase, punctuation dropped, diacritics KEPT — for the keyword rule. */
function cleanWord(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[^0-9a-zà-ỹ]/g, '')
}

function hasDiacritics(word: string): boolean {
  return word !== deaccent(word)
}

/**
 * Diacritic rule for keywords: a typed word WITH diacritics must equal the
 * keyword exactly ("bán" ≠ "bàn", "ăn" ≠ "an"); a typed word WITHOUT diacritics
 * may match the keyword stripped of its diacritics ("an" → "ăn").
 */
function wordMatchesKeyword(typed: string, keyword: string): boolean {
  const t = cleanWord(typed)
  const k = cleanWord(keyword)
  if (!t || !k) return false
  return hasDiacritics(t) ? t === k : deaccent(t) === deaccent(k)
}

function phraseMatchesKeywords(typedWords: string[], keywordPhrase: string): boolean {
  const kw = keywordPhrase.split(/\s+/).map(cleanWord)
  if (kw.length !== typedWords.length) return false
  return kw.every((k, i) => wordMatchesKeyword(typedWords[i], k))
}

/** Category/wallet name key: diacritics-insensitive, spaces collapsed. */
function nameKey(name: string): string {
  return name.trim().split(/\s+/).map(wordKey).filter(Boolean).join(' ')
}

// ─── Date ────────────────────────────────────────────────────────────────────

interface SpanMatch {
  start: number
  end: number // exclusive
}

const DATE_TOKEN_RE = /^(\d{1,2})([-/])(\d{1,2})(?:\2(\d{2,4}))?$/

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

function findDate(tokens: string[], now: Date): (SpanMatch & { day: string }) | null {
  for (let i = 0; i < tokens.length; i++) {
    // Relative phrases: hôm nay / hôm qua / hôm kia, with or without diacritics.
    if (wordKey(tokens[i]) === 'hom' && i + 1 < tokens.length) {
      const next = wordKey(tokens[i + 1])
      if (next === 'nay' || next === 'qua' || next === 'kia') {
        const back = next === 'nay' ? 0 : next === 'qua' ? 1 : 2
        return { start: i, end: i + 2, day: format(addDays(now, -back), 'yyyy-MM-dd') }
      }
    }
    // dd/mm, dd/mm/yyyy (also dd-mm-yyyy). Invalid dates are left alone.
    // Trailing sentence punctuation never disqualifies the token.
    const m = DATE_TOKEN_RE.exec(stripTrailingPunct(tokens[i]))
    if (!m) continue
    const day = parseInt(m[1], 10)
    const month = parseInt(m[3], 10)
    const typedYear = m[4]
    const build = (year: number): string | null => {
      if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null
      return format(new Date(year, month - 1, day), 'yyyy-MM-dd')
    }
    let year = typedYear
      ? typedYear.length === 2 ? 2000 + parseInt(typedYear, 10) : parseInt(typedYear, 10)
      : now.getFullYear()
    let built = build(year)
    if (built === null) continue // e.g. 31/2 — invalid, stays in the note
    if (!typedYear) {
      // dd/mm without a year that lands in the future means last year.
      const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999)
      if (endOfDay.getTime() > now.getTime()) {
        year -= 1
        built = build(year)
        if (built === null) continue
      }
    }
    return { start: i, end: i + 1, day: built }
  }
  return null
}

// ─── Amount ───────────────────────────────────────────────────────────────────

const UNIT_K = 1000
const UNIT_TR = 1_000_000

const PLAIN_NUMBER_RE = /^\d+(?:[.,]\d+)*$/
const NUM_TR_FRAC_RE = /^(\d+(?:[.,]\d+)*)tr(\d+)$/i // 1tr2 / 1tr25
const NUM_UNIT_RE = /^(\d+(?:[.,]\d+)*)(k|tr)$/i // 35k / 1.2tr
const NUM_LETTERS_RE = /^(\d+(?:[.,]\d+)*)(\D+)$/ // 35nghìn (guarded against 5kg, 3trà)
const TRAILING_PUNCT_RE = /[,.;!?]+$/
const CURRENCY_SUFFIX_RE = /^(\d+(?:[.,]\d+)*)(vnd|đ|d)$/ // 35.000đ / 35000d / 35000vnd
const CURRENCY_WORDS = new Set(['vnd', 'đ', 'd'])

function stripTrailingPunct(token: string): string {
  return token.replace(TRAILING_PUNCT_RE, '')
}

const UNIT_WORDS: { word: string; multiplier: number }[] = [
  { word: 'nghìn', multiplier: UNIT_K },
  { word: 'ngàn', multiplier: UNIT_K },
  { word: 'triệu', multiplier: UNIT_TR },
]

/**
 * "35000" → 35000; "35.000"/"35,000"/"1.200.000" are thousand groups;
 * "1.2"/"1,25" are decimals (the final separator is the decimal point).
 */
function parseNumberToken(s: string): number {
  const parts = s.split(/[.,]/)
  const rest = parts.slice(1)
  if (rest.length === 0) return parseInt(parts[0], 10)
  const last = rest[rest.length - 1]
  if (last.length === 3 && rest.every((g) => g.length === 3)) {
    return parseInt(parts[0] + rest.join(''), 10)
  }
  const wholeEnd = rest.slice(0, -1).every((g) => g.length === 3) ? rest.length - 1 : 0
  const whole = parseInt(parts[0] + rest.slice(0, wholeEnd).join(''), 10)
  return whole + parseInt(last, 10) / 10 ** last.length
}

/** A whole token like "35k", "1.2tr", "1tr25" or "35nghìn". The suffix must be exactly the unit. */
function parseUnitAmount(token: string): number | null {
  const frac = NUM_TR_FRAC_RE.exec(token)
  if (frac) {
    const digits = frac[2]
    return (parseNumberToken(frac[1]) + parseInt(digits, 10) / 10 ** digits.length) * UNIT_TR
  }
  const unit = NUM_UNIT_RE.exec(token)
  if (unit) return parseNumberToken(unit[1]) * (unit[2].toLowerCase() === 'k' ? UNIT_K : UNIT_TR)
  const letters = NUM_LETTERS_RE.exec(token)
  if (letters) {
    for (const u of UNIT_WORDS) {
      if (wordMatchesKeyword(letters[2], u.word)) return parseNumberToken(letters[1]) * u.multiplier
    }
  }
  return null
}

function findAmount(tokens: string[], skip: Set<number>): (SpanMatch & { value: number }) | null {
  // A number with a unit beats any plain number; the first such match wins.
  // Trailing sentence punctuation (",", ".", "!", …) never disqualifies a token.
  for (let i = 0; i < tokens.length; i++) {
    if (skip.has(i)) continue
    const t = stripTrailingPunct(tokens[i])
    const glued = parseUnitAmount(t)
    if (glued !== null) return { start: i, end: i + 1, value: glued }
    if (i + 1 < tokens.length && !skip.has(i + 1) && PLAIN_NUMBER_RE.test(t)) {
      const next = cleanWord(tokens[i + 1])
      if (next === 'k' || next === 'tr') {
        return { start: i, end: i + 2, value: parseNumberToken(t) * (next === 'k' ? UNIT_K : UNIT_TR) }
      }
      for (const u of UNIT_WORDS) {
        if (wordMatchesKeyword(tokens[i + 1], u.word)) {
          return { start: i, end: i + 2, value: parseNumberToken(t) * u.multiplier }
        }
      }
    }
  }
  // No unit anywhere: the largest plain number wins. A currency mark glued to
  // the number or as the next word (đ/d/vnd) belongs to the amount and is
  // removed from the note with it.
  let best: (SpanMatch & { value: number }) | null = null
  for (let i = 0; i < tokens.length; i++) {
    if (skip.has(i)) continue
    const t = stripTrailingPunct(tokens[i])
    const cur = CURRENCY_SUFFIX_RE.exec(t.toLowerCase())
    const digits = cur ? cur[1] : PLAIN_NUMBER_RE.test(t) ? t : null
    if (digits === null) continue
    let end = i + 1
    if (!cur && i + 1 < tokens.length && !skip.has(i + 1) && CURRENCY_WORDS.has(cleanWord(tokens[i + 1]).toLowerCase())) {
      end = i + 2
    }
    const value = parseNumberToken(digits)
    if (!best || value > best.value) best = { start: i, end, value }
  }
  return best
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

// "ví", "bank", "tiền"… match inside names but never identify a wallet alone.
const GENERIC_WALLET_WORDS = new Set(['vi', 'bank', 'tien', 'mat', 'tai', 'khoan', 'card', 'the'])
// A preposition left dangling right before a removed wallet is dropped too.
const WALLET_PREPOSITIONS = new Set(['bang', 'tu', 'qua', 'vi'])

/** First position where a consecutive run of list words matches the typed span. */
function runPosition(typedWords: string[], list: string[]): number {
  if (typedWords.length > list.length) return -1
  for (let p = 0; p + typedWords.length <= list.length; p++) {
    if (typedWords.every((t, k) => wordMatchesKeyword(t, list[p + k]))) return p
  }
  return -1
}

function findWallet(tokens: string[], skip: Set<number>, wallets: QuickAddWallet[]): SpanMatch & { walletId: string } | null {
  if (wallets.length === 0) return null
  const fullKeys = wallets.map((w) => wordKey(w.name))
  const nfcWords = wallets.map((w) => w.name.trim().split(/\s+/).map(cleanWord))
  const cash = wallets.find((w) => w.type === 'CASH')

  // rank 0 = full wallet name, 1 = cash alias, 2 = unique run of name words.
  type Candidate = { start: number; end: number; walletId: string; rank: number }
  const better = (a: Candidate | null, b: Candidate): Candidate => {
    if (!a) return b
    const spanA = a.end - a.start
    const spanB = b.end - b.start
    if (spanB > spanA || (spanB === spanA && (b.rank < a.rank || (b.rank === a.rank && b.start < a.start)))) {
      return b
    }
    return a
  }
  let best: Candidate | null = null

  for (let start = 0; start < tokens.length; start++) {
    if (skip.has(start)) continue
    for (let len = 1; start + len - 1 < tokens.length; len++) {
      if (skip.has(start + len - 1)) break // span must be consecutive free tokens
      const keys: string[] = []
      for (let k = 0; k < len; k++) keys.push(wordKey(tokens[start + k]))
      if (keys.some((key) => !key)) break
      const joined = keys.join('') // wallet names match ignoring spaces
      const exact = wallets.findIndex((_w, wi) => fullKeys[wi] === joined)
      if (exact !== -1) {
        best = better(best, { start, end: start + len, walletId: wallets[exact].id, rank: 0 })
        continue
      }
      if (cash && ((len === 1 && keys[0] === 'cash') || (len === 2 && keys[0] === 'tien' && keys[1] === 'mat'))) {
        best = better(best, { start, end: start + len, walletId: cash.id, rank: 1 })
        continue
      }
      // A consecutive run of one wallet's name words — unique across wallets,
      // not made only of generic words ("tiết kiệm" → "Tiết kiệm VCB").
      const typed = tokens.slice(start, start + len)
      const owners: { wi: number; runStart: number }[] = []
      for (let wi = 0; wi < wallets.length; wi++) {
        const p = runPosition(typed, nfcWords[wi])
        if (p !== -1) owners.push({ wi, runStart: p })
      }
      if (owners.length === 1) {
        const { wi, runStart } = owners[0]
        const runWords = nfcWords[wi].slice(runStart, runStart + len)
        if (!runWords.every((w) => GENERIC_WALLET_WORDS.has(wordKey(w)))) {
          best = better(best, { start, end: start + len, walletId: wallets[wi].id, rank: 2 })
        }
      }
    }
  }
  return best ? { start: best.start, end: best.end, walletId: best.walletId } : null
}

// ─── Category ─────────────────────────────────────────────────────────────────

interface KeywordEntry {
  phrase: string
  /** Ordered candidate category names; the first one the user has wins. */
  categories: string[]
  type: 'EXPENSE' | 'INCOME'
  /** Weak keywords ("mua") only apply when no stronger keyword matched. */
  weak?: boolean
}

// Built-in Vietnamese/English keywords → likely category names (seeded names
// plus common alternatives, so users with custom category sets are covered).
// Matching always prefers the longest phrase, so entry order only breaks ties.
const KEYWORDS: KeywordEntry[] = [
  { phrase: 'điện thoại', categories: ['Telephony, mobile phone', 'Bills & Utilities'], type: 'EXPENSE' },
  { phrase: 'vé máy bay', categories: ['Holiday, trips, hotels', 'Travel'], type: 'EXPENSE' },
  { phrase: 'trà sữa', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'bánh mì', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'gửi xe', categories: ['Parking', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'đỗ xe', categories: ['Parking', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'vé xe', categories: ['Public transport', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'sửa xe', categories: ['Vehicle maintenance', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'thuê nhà', categories: ['Housing'], type: 'EXPENSE' },
  { phrase: 'tiền nhà', categories: ['Housing'], type: 'EXPENSE' },
  { phrase: 'khách sạn', categories: ['Holiday, trips, hotels', 'Travel'], type: 'EXPENSE' },
  { phrase: 'du lịch', categories: ['Holiday, trips, hotels', 'Travel'], type: 'EXPENSE' },
  { phrase: 'khoá học', categories: ['Education, development', 'Education'], type: 'EXPENSE' },
  { phrase: 'cắt tóc', categories: ['Wellness, beauty', 'Personal Care'], type: 'EXPENSE' },
  { phrase: 'mỹ phẩm', categories: ['Wellness, beauty', 'Personal Care'], type: 'EXPENSE' },
  { phrase: 'bệnh viện', categories: ['Health care, doctor', 'Health'], type: 'EXPENSE' },
  { phrase: 'được tặng', categories: ['Gift', 'Gifts', 'Income'], type: 'INCOME' },
  { phrase: 'lì xì', categories: ['Gift', 'Gifts', 'Income'], type: 'INCOME' },
  { phrase: 'cà phê', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'cafe', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'coffee', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'ăn', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'cơm', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'phở', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'bún', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'nhậu', categories: ['Food & Drinks', 'Food & Dining'], type: 'EXPENSE' },
  { phrase: 'xăng', categories: ['Fuel', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'grab', categories: ['Taxi', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'taxi', categories: ['Taxi', 'Transportation'], type: 'EXPENSE' },
  { phrase: 'mua', categories: ['Shopping'], type: 'EXPENSE', weak: true },
  { phrase: 'quần', categories: ['Clothes & shoes', 'Shopping'], type: 'EXPENSE' },
  { phrase: 'áo', categories: ['Clothes & shoes', 'Shopping'], type: 'EXPENSE' },
  { phrase: 'giày', categories: ['Clothes & shoes', 'Shopping'], type: 'EXPENSE' },
  { phrase: 'shopee', categories: ['Shopping'], type: 'EXPENSE' },
  { phrase: 'lazada', categories: ['Shopping'], type: 'EXPENSE' },
  { phrase: 'phim', categories: ['Culture, sport events', 'Life & Entertainment', 'Entertainment'], type: 'EXPENSE' },
  { phrase: 'game', categories: ['Software, apps, games', 'Life & Entertainment', 'Entertainment'], type: 'EXPENSE' },
  { phrase: 'netflix', categories: ['Software, apps, games', 'Life & Entertainment', 'Entertainment'], type: 'EXPENSE' },
  { phrase: 'spotify', categories: ['Software, apps, games', 'Life & Entertainment', 'Entertainment'], type: 'EXPENSE' },
  { phrase: 'thuốc', categories: ['Drug-store, chemist', 'Health'], type: 'EXPENSE' },
  { phrase: 'khám', categories: ['Health care, doctor', 'Health'], type: 'EXPENSE' },
  { phrase: 'điện', categories: ['Energy, utilities', 'Bills & Utilities'], type: 'EXPENSE' },
  { phrase: 'nước', categories: ['Energy, utilities', 'Bills & Utilities'], type: 'EXPENSE' },
  { phrase: 'internet', categories: ['Internet', 'Bills & Utilities'], type: 'EXPENSE' },
  { phrase: 'wifi', categories: ['Internet', 'Bills & Utilities'], type: 'EXPENSE' },
  { phrase: 'học', categories: ['Education, development', 'Education'], type: 'EXPENSE' },
  { phrase: 'sách', categories: ['Books, audio, subscriptions', 'Education'], type: 'EXPENSE' },
  { phrase: 'spa', categories: ['Wellness, beauty', 'Personal Care'], type: 'EXPENSE' },
  { phrase: 'lương', categories: ['Salary', 'Income'], type: 'INCOME' },
  { phrase: 'salary', categories: ['Salary', 'Income'], type: 'INCOME' },
  { phrase: 'freelance', categories: ['Freelance', 'Income'], type: 'INCOME' },
  { phrase: 'cổ tức', categories: ['Investment', 'Income'], type: 'INCOME' },
  { phrase: 'lãi', categories: ['Investment', 'Income'], type: 'INCOME' },
  { phrase: 'thưởng', categories: ['Other Income', 'Income'], type: 'INCOME' },
]

/** The user's own category names: whole phrase, diacritics-insensitive, longest wins. */
function findCategoryName(
  tokens: string[],
  skip: Set<number>,
  categories: QuickAddCategory[],
  incomeOnly: boolean
): (SpanMatch & { category: QuickAddCategory }) | null {
  const pool = incomeOnly ? categories.filter((c) => c.type === 'INCOME') : categories
  let best: (SpanMatch & { category: QuickAddCategory }) | null = null
  for (let start = 0; start < tokens.length; start++) {
    if (skip.has(start)) continue
    for (let len = 1; start + len - 1 < tokens.length; len++) {
      if (skip.has(start + len - 1)) break
      const keys: string[] = []
      for (let k = 0; k < len; k++) keys.push(wordKey(tokens[start + k]))
      if (keys.some((key) => !key)) break
      const joined = keys.join(' ')
      const hit = pool.find((c) => nameKey(c.name) === joined)
      if (hit && (!best || len > best.end - best.start)) {
        best = { start, end: start + len, category: hit }
      }
    }
  }
  return best
}

function findKeyword(
  tokens: string[],
  skip: Set<number>,
  incomeOnly: boolean
): (SpanMatch & { entry: KeywordEntry }) | null {
  type Hit = SpanMatch & { entry: KeywordEntry }
  const take = (best: Hit | null, len: number, start: number): boolean =>
    !best || len > best.end - best.start || (len === best.end - best.start && start < best.start)
  let strong: Hit | null = null
  let weak: Hit | null = null
  for (const entry of KEYWORDS) {
    if (incomeOnly && entry.type !== 'INCOME') continue
    const len = entry.phrase.split(/\s+/).length
    for (let start = 0; start + len - 1 < tokens.length; start++) {
      if (skip.has(start)) continue
      const spanWords: string[] = []
      let ok = true
      for (let k = 0; k < len; k++) {
        if (skip.has(start + k)) {
          ok = false
          break
        }
        spanWords.push(tokens[start + k])
      }
      if (!ok) continue
      if (!phraseMatchesKeywords(spanWords, entry.phrase)) continue
      // "mua xăng" is Transportation, not Shopping: weak keywords lose to any other match.
      if (entry.weak) {
        if (take(weak, len, start)) weak = { start, end: start + len, entry }
      } else if (take(strong, len, start)) {
        strong = { start, end: start + len, entry }
      }
    }
  }
  return strong ?? weak
}

/**
 * First candidate category name the user actually has (with the keyword's
 * type); a user-owned category beats a seeded one that shares the name.
 */
function resolveKeywordCategory(
  categories: QuickAddCategory[],
  entry: KeywordEntry
): QuickAddCategory | null {
  for (const name of entry.categories) {
    const key = nameKey(name)
    const matches = categories.filter((c) => c.type === entry.type && nameKey(c.name) === key)
    const own = matches.find((c) => c.userId != null)
    if (own) return own
    if (matches.length > 0) return matches[0]
  }
  return null
}

/** "Other Expense"/"Others", "Other Income"/"Income", else the first of that type. */
function fallbackCategory(categories: QuickAddCategory[], type: 'EXPENSE' | 'INCOME'): QuickAddCategory | null {
  const preferred = type === 'EXPENSE' ? ['Other Expense', 'Others'] : ['Other Income', 'Income']
  for (const name of preferred) {
    const hit = categories.find((c) => c.type === type && nameKey(c.name) === nameKey(name))
    if (hit) return hit
  }
  return categories.find((c) => c.type === type) ?? null
}

// ─── Entry point ──────────────────────────────────────────────────────────────

export function parseQuickAdd(input: string, ctx: QuickAddContext): QuickAddResult {
  const now = ctx.now ?? new Date()
  const text = input.normalize('NFC')
  const forceIncome = text.trimStart().startsWith('+')
  const tokens = (forceIncome ? text.trimStart().slice(1) : text).split(/\s+/).filter(Boolean)
  const removed = new Set<number>()

  // Date — matched words are removed from the note.
  const dateMatch = findDate(tokens, now)
  const day = dateMatch ? dateMatch.day : format(now, 'yyyy-MM-dd')
  if (dateMatch) for (let i = dateMatch.start; i < dateMatch.end; i++) removed.add(i)

  // Amount — the matched number/unit words are removed from the note.
  const amountMatch = findAmount(tokens, removed)
  const amount = amountMatch ? Math.round(amountMatch.value * 100) : 0
  if (amountMatch) for (let i = amountMatch.start; i < amountMatch.end; i++) removed.add(i)

  // Wallet.
  let walletId: string | null = null
  let walletMatched = false
  if (ctx.wallets.length > 0) {
    const walletMatch = findWallet(tokens, removed, ctx.wallets)
    if (walletMatch) {
      walletId = walletMatch.walletId
      walletMatched = true
      for (let i = walletMatch.start; i < walletMatch.end; i++) removed.add(i)
      // Drop a dangling preposition left right before the removed wallet.
      const before = walletMatch.start - 1
      if (before >= 0 && !removed.has(before) && WALLET_PREPOSITIONS.has(wordKey(tokens[before]))) {
        removed.add(before)
      }
    } else {
      walletId = (ctx.wallets.find((w) => w.purpose !== 'SAVINGS') ?? ctx.wallets[0]).id
    }
  }

  // Category + type, by priority: a typed category name, the user's own
  // history, the built-in keywords, then the fallback. A leading "+" forces
  // INCOME: only income categories and income keywords are eligible, and a
  // missed match falls back to Other Income.
  const note = tokens
    .filter((_t, i) => !removed.has(i))
    .join(' ')
    .slice(0, 500)

  let type: 'EXPENSE' | 'INCOME' = forceIncome ? 'INCOME' : 'EXPENSE'
  let categoryId: string | null = null
  let categoryMatched = false
  const nameHit = findCategoryName(tokens, removed, ctx.categories, forceIncome)
  if (nameHit) {
    categoryId = nameHit.category.id
    categoryMatched = true
    type = nameHit.category.type
  } else {
    // What the user usually chose for notes like this one.
    if (ctx.history) {
      const allowed = (id: string): boolean => {
        const cat = ctx.categories.find((c) => c.id === id)
        return !!cat && (!forceIncome || cat.type === 'INCOME')
      }
      const suggested = suggestCategory(ctx.history, note, allowed)
      const cat = suggested === null ? undefined : ctx.categories.find((c) => c.id === suggested)
      if (cat) {
        categoryId = cat.id
        categoryMatched = true
        type = cat.type
      }
    }
    if (!categoryMatched) {
      const kwHit = findKeyword(tokens, removed, forceIncome)
      if (kwHit) {
        const target = resolveKeywordCategory(ctx.categories, kwHit.entry)
        if (target) {
          categoryId = target.id
          categoryMatched = true
          type = target.type
        } else {
          // Keyword matched but none of its candidate categories exist for this user.
          const fb = fallbackCategory(ctx.categories, kwHit.entry.type)
          categoryId = fb ? fb.id : null
          type = kwHit.entry.type
        }
      } else {
        const fb = fallbackCategory(ctx.categories, type)
        categoryId = fb ? fb.id : null
      }
    }
  }

  return { amount, type, categoryId, walletId, date: day, note, walletMatched, categoryMatched }
}

// Today keeps the current time so same-day entries stay in order;
// other days use local noon. Shared with TransactionModal.
export function dateToIso(day: string): string {
  const now = new Date()
  return day === format(now, 'yyyy-MM-dd')
    ? now.toISOString()
    : new Date(`${day}T12:00:00`).toISOString()
}
