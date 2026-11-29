export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

// Formats what the user typed with thousand separators, keeping an in-progress decimal part.
export function formatTypedAmount(raw: string, decimals: number): string {
  const clean = raw.replace(/[^0-9.]/g, '')
  const dot = clean.indexOf('.')
  const intPart = (dot === -1 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, '')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  if (decimals === 0 || dot === -1) return grouped
  const frac = clean.slice(dot + 1).replace(/\./g, '').slice(0, decimals)
  return `${grouped || '0'}.${frac}`
}

export function typedAmountToCents(formatted: string): number {
  const n = parseFloat(formatted.replace(/,/g, ''))
  return isNaN(n) ? 0 : Math.round(n * 100)
}

export function centsToTypedAmount(cents: number, decimals: number): string {
  if (!cents) return ''
  const value = cents / 100
  return formatTypedAmount(decimals === 0 ? Math.round(value).toString() : value.toString(), decimals)
}
