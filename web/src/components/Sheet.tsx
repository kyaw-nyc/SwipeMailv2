import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'

interface SheetProps {
  open: boolean
  label: string
  onClose: () => void
  /** Take the full available height instead of shrinking to fit the content. */
  fill?: boolean
  children: ReactNode
}

/** Bottom sheet on phones, centred dialog on wider screens. */
export function Sheet({ open, label, onClose, fill = false, children }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    panelRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div className="absolute inset-0 bg-black/45" onClick={onClose} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className={`relative flex w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-pop outline-none sm:max-w-2xl sm:rounded-[28px] ${
              fill ? 'h-[92dvh] sm:h-[86dvh]' : 'max-h-[92dvh] sm:max-h-[86dvh]'
            }`}
            initial={{ y: 56 }}
            animate={{ y: 0 }}
            exit={{ y: 56 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
