import Skeleton from '@/components/ui/Skeleton'

// Generic shell shown instantly while a server-rendered (app) page streams in.
// Matches the common `max-w-2xl mx-auto p-5` page container.
export default function AppLoading() {
  return (
    <div className="p-5 max-w-2xl mx-auto space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-28 w-full rounded-[var(--radius-lg)]" />
      <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] overflow-hidden divide-y divide-[var(--color-border-hairline)]">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="w-10 h-10 shrink-0" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  )
}
