import Skeleton from '@/components/ui/Skeleton'

// Mirrors DashboardView: quick add card, wallet tile grid, balance card, hero card, recent list.
export default function DashboardLoading() {
  return (
    <div className="p-5 max-w-3xl mx-auto space-y-5" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading dashboard…</span>

      {/* Quick add card */}
      <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-3 space-y-1.5">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-9 w-full" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {[...Array(3)].map((_, i) => (
          <Skeleton key={i} className="h-[60px]" />
        ))}
      </div>

      <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-48 mt-2" />
        <div className="grid grid-cols-2 gap-3 mt-3">
          <Skeleton className="h-[52px]" />
          <Skeleton className="h-[52px]" />
        </div>
      </div>

      <div className="bg-hero rounded-[var(--radius-lg)] p-5">
        <Skeleton className="h-3 w-20 mb-4 bg-white/10" />
        <Skeleton className="h-48 w-full rounded-[var(--radius-lg)] bg-white/10" />
        <div className="grid grid-cols-2 gap-3 mt-5">
          <Skeleton className="h-[60px] bg-white/10" />
          <Skeleton className="h-[60px] bg-white/10" />
        </div>
      </div>

      <div>
        <Skeleton className="h-4 w-36 mb-3 mx-1" />
        <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] overflow-hidden divide-y divide-[var(--color-border-hairline)]">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="w-10 h-10 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
