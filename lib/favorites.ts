/** One-tap transactions: what the user pinned, then what they repeat most. Pure. */
import { normalizeSearch } from '@/lib/search'

export interface FavoriteFields {
  type: 'EXPENSE' | 'INCOME'
  /** Minor units (×100). */
  amount: number
  categoryId: string
  walletId: string
  note: string
}
export interface Favorite extends FavoriteFields { key: string; label: string; pinned: boolean; currency: string }
export interface FavoritePref extends FavoriteFields { key: string; hidden: boolean }

/** A habit: at least this many times in the period looked at. */
export const MIN_REPEATS = 3

export const favoriteKey = (f: FavoriteFields) =>
  [f.type, Math.round(f.amount), f.categoryId, f.walletId, normalizeSearch(f.note).replace(/\s+/g, ' ')].join('|')

export function rankFavorites(
  history: (FavoriteFields & { date: Date })[],
  prefs: FavoritePref[],
  names: { categories: Map<string, string>; wallets: Map<string, string> }, // wallets: id → currency
  limit = 6,
): Favorite[] {
  const usable = (f: FavoriteFields) => names.categories.has(f.categoryId) && names.wallets.has(f.walletId)
  const view = (f: FavoriteFields, key: string, pinned: boolean): Favorite => ({
    key, pinned, type: f.type, amount: f.amount, categoryId: f.categoryId, walletId: f.walletId, note: f.note,
    label: f.note.trim() || names.categories.get(f.categoryId)!,
    currency: names.wallets.get(f.walletId)!,
  })
  const known = new Set(prefs.map(p => p.key))
  const pinned = prefs.filter(p => !p.hidden && usable(p)).map(p => view(p, p.key, true))

  const groups = new Map<string, { f: FavoriteFields; count: number; last: number }>()
  for (const h of history) {
    if (!usable(h)) continue
    const key = favoriteKey(h)
    if (known.has(key)) continue
    const g = groups.get(key)
    if (!g) groups.set(key, { f: h, count: 1, last: h.date.getTime() })
    else {
      g.count++
      if (h.date.getTime() > g.last) { g.last = h.date.getTime(); g.f = h }
    }
  }
  const suggested = [...groups.entries()]
    .filter(([, g]) => g.count >= MIN_REPEATS)
    .sort(([, a], [, b]) => b.count - a.count || b.last - a.last)
    .map(([key, g]) => view(g.f, key, false))
  return [...pinned, ...suggested].slice(0, Math.max(limit, pinned.length))
}
