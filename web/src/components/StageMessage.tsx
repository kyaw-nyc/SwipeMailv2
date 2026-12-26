import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, X } from 'lucide-react'

/** Placeholder with the same footprint as a card, shown while the queue loads. */
export function LoadingCard() {
  return (
    <div
      role="status"
      aria-label="Loading your unread mail"
      className="mx-auto h-full max-h-[640px] w-full max-w-[440px] pb-8"
    >
      <div className="flex h-full animate-pulse flex-col rounded-[28px] border border-line bg-surface p-6 shadow-card sm:p-7">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-full bg-line" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-32 rounded-full bg-line" />
            <div className="h-3 w-44 rounded-full bg-line" />
          </div>
        </div>
        <div className="mt-8 h-6 w-4/5 rounded-full bg-line" />
        <div className="mt-6 space-y-3">
          <div className="h-3.5 rounded-full bg-line" />
          <div className="h-3.5 rounded-full bg-line" />
          <div className="h-3.5 w-2/3 rounded-full bg-line" />
        </div>
      </div>
    </div>
  )
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section
      role="alert"
      className="mx-auto flex h-full w-full max-w-[440px] flex-col items-center justify-center text-center"
    >
      <span className="grid size-16 place-items-center rounded-full bg-surface text-ink-2 ring-1 ring-line">
        <CircleAlert size={28} />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">Couldn’t load your mail</h1>
      <p className="mt-2 max-w-xs text-[15px] text-ink-2">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-6 h-12 rounded-full bg-ink px-8 text-[15px] font-semibold text-bg hover:opacity-90"
      >
        Try again
      </button>
    </section>
  )
}

const NOTICE_MS = 7000

/** A short-lived message for a swipe or undo that Gmail rejected. */
export function Notice({
  notice,
  onDismiss,
}: {
  notice: { id: number; text: string } | null
  onDismiss: (id: number) => void
}) {
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => onDismiss(notice.id), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, onDismiss])

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4" aria-live="assertive">
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice.id}
            role="alert"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl bg-ink py-3 pr-2 pl-4 text-sm text-bg shadow-pop"
          >
            <p className="flex-1 leading-snug">{notice.text}</p>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => onDismiss(notice.id)}
              className="grid size-7 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
