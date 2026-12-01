import Skeleton from '@/components/ui/Skeleton'

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="w-10 h-10 shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
      <Skeleton className="h-4 w-16" />
    </div>
  )
}

// Mirrors TransactionsView: 280px filter aside on lg + header, search, month bar, day groups.
export default function TransactionsLoading() {
  return (
    <div
      className="max-w-6xl mx-auto px-4 lg:px-6 pt-6 pb-32 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading transactions…</span>

      <aside className="hidden lg:block self-start bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-4 space-y-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <div className="flex flex-wrap gap-1.5">
              <Skeleton className="h-7 w-16 rounded-full" />
              <Skeleton className="h-7 w-20 rounded-full" />
              <Skeleton className="h-7 w-14 rounded-full" />
            </div>
          </div>
        ))}
      </aside>

      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-text-primary mb-4">Transactions</h1>

        <div className="flex gap-2 mb-3">
          <Skeleton className="h-9 flex-1 rounded-full" />
          <Skeleton className="lg:hidden h-9 w-24 rounded-full" />
        </div>

        <div className="flex items-center justify-between gap-2 mb-3">
          <Skeleton className="h-9 w-52 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>

        {[3, 2].map((rows, g) => (
          <div key={g}>
            <div className="flex items-center justify-between px-1 py-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-16" />
            </div>
            <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] mb-3 overflow-hidden divide-y divide-[var(--color-border-hairline)]">
              {[...Array(rows)].map((_, i) => <RowSkeleton key={i} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
