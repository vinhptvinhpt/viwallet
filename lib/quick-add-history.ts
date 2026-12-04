// Category suggestions learned from the user's own transaction notes.
// Pure module — no React, no fetch. The API route
// app/api/transactions/note-history supplies the raw rows; this module turns
// them into a feature → category tally and scores a new note against it.

import { normalizeSearch } from '@/lib/search'

/** One row of GET /api/transactions/note-history. */
export interface NoteHistoryRow {
  note: string
  categoryId: string
  count: number
}

/** feature → categoryId → how often that category was used with that feature. */
export type HistoryModel = Record<string, Record<string, number>>

/** A suggestion must score at least this much to be used at all. */
export const MIN_SCORE = 0.3

/**
 * Features of a note: the exact note, every word and every adjacent word pair.
 * `'=' + words.join(' ')` is the exact-match key, so it can never collide with
 * a single word or a pair. Words containing digits ("70k") carry no signal and
 * are dropped, as are empty tokens. Features are unique per note.
 */
export function noteFeatures(note: string): string[] {
  const words = normalizeSearch(note)
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !/[0-9]/.test(word))
  if (words.length === 0) return []
  const features: string[] = [`=${words.join(' ')}`]
  const seen = new Set(features)
  const add = (feature: string): void => {
    if (!seen.has(feature)) {
      seen.add(feature)
      features.push(feature)
    }
  }
  for (const word of words) add(word)
  for (let i = 0; i + 1 < words.length; i++) add(`${words[i]} ${words[i + 1]}`)
  return features
}

/** Tallies every row's count under each of its note's features. */
export function buildHistoryModel(rows: NoteHistoryRow[]): HistoryModel {
  // No prototype: a note word like "constructor" must not hit Object.prototype.
  const model: HistoryModel = Object.create(null)
  for (const { note, categoryId, count } of rows) {
    for (const feature of noteFeatures(note)) {
      let counts: Record<string, number> | undefined = model[feature]
      if (!counts) {
        counts = {}
        model[feature] = counts
      }
      counts[categoryId] = (counts[categoryId] ?? 0) + count
    }
  }
  return model
}

/**
 * Suggests the category the user usually chose for notes like this one.
 * Each feature votes for its categories: a category gains
 * `weight * (share ** 3) * min(1, total / 3)` where `share` is its fraction of
 * the feature's total count over ALL categories (allowed or not — disallowed
 * votes still dilute). The exact note weighs 10, a word pair 2, a single word 1.
 * The best category wins only if it reaches MIN_SCORE.
 */
export function suggestCategory(
  model: HistoryModel,
  note: string,
  isAllowed: (categoryId: string) => boolean
): string | null {
  const scores = new Map<string, number>()
  for (const feature of noteFeatures(note)) {
    const counts = model[feature]
    if (!counts) continue
    let total = 0
    for (const count of Object.values(counts)) total += count
    if (total <= 0) continue
    const weight = feature.startsWith('=') ? 10 : feature.includes(' ') ? 2 : 1
    const trust = Math.min(1, total / 3)
    for (const [categoryId, count] of Object.entries(counts)) {
      if (!isAllowed(categoryId)) continue
      scores.set(categoryId, (scores.get(categoryId) ?? 0) + weight * (count / total) ** 3 * trust)
    }
  }
  let best: string | null = null
  let bestScore = 0
  for (const [categoryId, score] of scores) {
    if (score > bestScore) {
      best = categoryId
      bestScore = score
    }
  }
  return bestScore >= MIN_SCORE ? best : null
}
