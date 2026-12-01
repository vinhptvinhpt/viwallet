import { formatAmount } from '@/lib/currency'

export const REPORT_CURRENCY = 'VND'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

/** Minor units → "1.2M", "-350K". */
export const compactAmount = (minor: number) => compact.format(Math.round(Number(minor) / 100))

export const fullAmount = (minor: number) => formatAmount(Number(minor), REPORT_CURRENCY)
