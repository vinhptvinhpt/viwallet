/** Fixed order; past the 8 checked colours, sources share a neutral grey. */
export const seriesColor = (i: number) => (i < 8 ? `var(--series-${i + 1})` : 'var(--color-text-secondary)')
