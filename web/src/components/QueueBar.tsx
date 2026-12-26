import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, ChevronDown } from 'lucide-react'
import type { LabelOption } from '../hooks/useTriage'

interface QueueBarProps {
  labels: LabelOption[]
  label: string | null
  done: number
  total: number
  /** `total` is a floor: there are more than the server counted. */
  totalCapped: boolean
  onLabel: (option: LabelOption) => void
  /** The label menu was opened; a good moment to refresh its counts. */
  onOpenMenu: () => void
}

export function QueueBar({ labels, label, done, total, totalCapped, onLabel, onOpenMenu }: QueueBarProps) {
  const current = labels.find((option) => option.id === label) ?? labels[0]
  const percent = total === 0 ? 100 : Math.round((done / total) * 100)

  return (
    <div className="mx-auto w-full max-w-[440px] px-1">
      <div className="flex items-center justify-between">
        <LabelMenu labels={labels} current={current} onLabel={onLabel} onOpen={onOpenMenu} />
        <p className="text-[13px] text-ink-2 tabular-nums">
          <span className="font-semibold text-ink">{done.toLocaleString()}</span> of {total.toLocaleString()}
          {totalCapped && '+'}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Triage progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="mt-2 h-1 overflow-hidden rounded-full bg-line"
      >
        <motion.div
          className="h-full rounded-full bg-ink"
          initial={false}
          animate={{ width: `${percent}%` }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        />
      </div>
    </div>
  )
}

function LabelMenu({
  labels,
  current,
  onLabel,
  onOpen,
}: {
  labels: LabelOption[]
  current: LabelOption
  onLabel: (option: LabelOption) => void
  onOpen: () => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpen()
          setOpen(!open)
        }}
        className="-ml-2 flex items-center gap-1 rounded-full px-2 py-1 text-[15px] font-semibold hover:bg-line"
      >
        {current.name}
        <ChevronDown size={16} className={`text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <motion.ul
          role="menu"
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.12 }}
          className="absolute top-full left-0 z-30 mt-1 max-h-[60dvh] w-60 origin-top-left overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
        >
          {labels.map((option) => {
            const selected = option.id === current.id
            return (
              <li key={option.id ?? 'all'} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onLabel(option)
                    setOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <Check size={15} className={selected ? '' : 'invisible'} />
                  <span className={`min-w-0 flex-1 truncate ${selected ? 'font-semibold' : ''}`}>{option.name}</span>
                  <span className="text-ink-3 tabular-nums">{option.remaining.toLocaleString()}
                    {option.capped && '+'}
                  </span>
                </button>
              </li>
            )
          })}
        </motion.ul>
      )}
    </div>
  )
}
