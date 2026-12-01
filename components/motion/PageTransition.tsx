import React from 'react'

/**
 * Fades each (app) page in on navigation (the parent template remounts per route).
 *
 * Implemented as a pure CSS animation (`.page-enter` in globals.css) rather than
 * motion/react on purpose:
 *  - it plays from the server-rendered HTML, so content is never held at
 *    opacity 0 waiting for hydration;
 *  - it animates opacity only: a transform (even mid-animation) would turn the
 *    wrapper into the containing block for `position: fixed` descendants (the
 *    transactions FAB, modals, sheets) and make them jump. The wrapper's
 *    computed transform is always `none`, and with `animation-fill-mode:
 *    backwards` nothing lingers after the animation ends;
 *  - prefers-reduced-motion disables it in CSS.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>
}
