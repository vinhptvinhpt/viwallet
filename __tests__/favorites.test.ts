import { favoriteKey, rankFavorites, type FavoriteFields } from '@/lib/favorites'

const names = { categories: new Map([['food', 'Food'], ['park', 'Parking']]), wallets: new Map([['w', 'VND']]) }
const f = (note: string, amount: number, extra: Partial<FavoriteFields> = {}): FavoriteFields =>
  ({ type: 'EXPENSE', amount, categoryId: 'food', walletId: 'w', note, ...extra })
const times = (x: FavoriteFields, n: number, day = 1) =>
  Array.from({ length: n }, (_, i) => ({ ...x, date: new Date(Date.UTC(2026, 0, day + i)) }))

test('suggests habits by count, ignoring case and accents; two times is not a habit', () => {
  const out = rankFavorites([...times(f('Cà phê', 3500000), 2), ...times(f('ca phe', 3500000), 2, 5), ...times(f('Gửi xe', 500000), 3), ...times(f('Phở', 5000000), 2)], [], names)
  expect(out.map(x => x.label)).toEqual(['ca phe', 'Gửi xe'])
})

test('pins come first and survive without history; hidden and dead ones are gone', () => {
  const pin = f('', 1000, { categoryId: 'park' })
  const hide = f('Cafe', 3500000)
  const dead = f('Old', 1000, { walletId: 'archived' })
  const out = rankFavorites(times(hide, 9), [
    { ...pin, key: favoriteKey(pin), hidden: false },
    { ...hide, key: favoriteKey(hide), hidden: true },
    { ...dead, key: favoriteKey(dead), hidden: false },
  ], names)
  expect(out).toMatchObject([{ label: 'Parking', pinned: true, currency: 'VND' }])
})
