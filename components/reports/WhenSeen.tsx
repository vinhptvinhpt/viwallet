'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Mounts its children (and so their code and data) only when scrolled near. */
export function WhenSeen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '300px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return <div ref={ref} className="min-h-80">{seen && children}</div>
}
