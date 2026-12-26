import { Undo2, X } from 'lucide-react'
import { ACTIONS } from '../lib/actions'
import { relativeTime } from '../lib/format'
import type { HistoryEntry } from '../lib/types'
import { Sheet } from './Sheet'

interface HistorySheetProps {
  open: boolean
  history: HistoryEntry[]
  onClose: () => void
  onUndo: (id: string) => void
}

/** Everything swiped this session, newest first, each one undoable. */
export function HistorySheet({ open, history, onClose, onUndo }: HistorySheetProps) {
  const newestFirst = [...history].reverse()

  return (
    <Sheet open={open} label="Swiped this session" onClose={onClose}>
      <header className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-7">
        <h2 className="flex-1 text-lg font-semibold tracking-tight">Swiped this session</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="-mr-2 grid size-10 place-items-center rounded-full text-ink-2 hover:bg-line hover:text-ink"
        >
          <X size={20} />
        </button>
      </header>

      {newestFirst.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-ink-2 sm:px-7">
          Nothing yet. Emails you swipe show up here, and you can undo any of them.
        </p>
      ) : (
        <ul className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 sm:px-4">
          {newestFirst.map(({ email, action, at }) => {
            const meta = ACTIONS[action]
            const Icon = meta.icon
            return (
              <li key={email.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-full"
                  style={{
                    color: meta.color,
                    background: `color-mix(in srgb, ${meta.color} 14%, transparent)`,
                  }}
                >
                  <Icon size={17} strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{email.subject}</p>
                  <p className="truncate text-[13px] text-ink-3">
                    {meta.done} · {email.from.name} · {relativeTime(at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUndo(email.id)}
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold hover:bg-surface-2"
                >
                  <Undo2 size={15} />
                  Undo
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
