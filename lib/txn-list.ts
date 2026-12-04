// Keeps the loaded transaction list in date order (newest first) after a row is
// added or edited. The list is grouped by consecutive days, so a row left out of
// order splits a day into two groups.
export function placeTransaction<T extends { id: string; date: string | Date }>(list: T[], tx: T, hasMore: boolean): T[] {
  const time = (t: T) => new Date(t.date).getTime()
  const current = list.find((t) => t.id === tx.id)
  // Same moment: keep the position, so rows sharing a timestamp don't reshuffle.
  if (current && time(current) === time(tx)) return list.map((t) => (t.id === tx.id ? tx : t))

  const rest = current ? list.filter((t) => t.id !== tx.id) : list
  const at = rest.findIndex((t) => time(t) < time(tx))
  // Older than every loaded row while more pages exist: appending would shift
  // loadMore's offset, so leave the row for Load more to fetch.
  if (at === -1) return hasMore ? rest : [...rest, tx]
  return [...rest.slice(0, at), tx, ...rest.slice(at)]
}
