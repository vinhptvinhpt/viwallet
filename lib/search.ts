export function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
}

export function matchesSearch(text: string, query: string): boolean {
  const q = normalizeSearch(query)
  if (!q) return true
  const t = normalizeSearch(text)
  return q.split(/\s+/).every((word) => t.includes(word))
}
