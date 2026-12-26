import { motion } from 'motion/react'
import { Check } from 'lucide-react'
import { ACTIONS, ACTION_ORDER } from '../lib/actions'
import { duration } from '../lib/format'
import type { HistoryEntry } from '../lib/types'

interface DoneScreenProps {
  history: HistoryEntry[]
  startedAt: number
  /** Name of the label that was just cleared, or null for the whole inbox. */
  labelName: string | null
  isDemo: boolean
  /** Back to all unread (from a label), check for new mail, or restart the demo. */
  onContinue: () => void
  onReview: () => void
  onUndo: () => void
}

export function DoneScreen({ history, startedAt, labelName, isDemo, onContinue, onReview, onUndo }: DoneScreenProps) {
  const last = history[history.length - 1]
  const elapsed = last ? duration(last.at - startedAt) : null

  let continueLabel = 'Check for new mail'
  if (labelName) continueLabel = 'Back to all unread'
  else if (isDemo) continueLabel = 'Start over with a fresh demo inbox'

  return (
    <motion.section
      className="mx-auto flex min-h-full w-full max-w-[440px] flex-col items-center justify-center text-center"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.18, duration: 0.3 }}
    >
      <motion.div
        className="grid size-20 place-items-center rounded-full bg-archive text-surface"
        initial={{ scale: 0.5 }}
        animate={{ scale: 1 }}
        transition={{ delay: 0.2, type: 'spring', stiffness: 380, damping: 16 }}
      >
        <Check size={38} strokeWidth={2.6} />
      </motion.div>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight">
        {labelName ? `${labelName} is clear` : 'Inbox cleared'}
      </h1>
      <p className="mt-2 text-[15px] text-ink-2">
        {history.length === 0
          ? 'Nothing unread here.'
          : `${history.length} ${history.length === 1 ? 'email' : 'emails'} triaged${elapsed ? ` in ${elapsed}` : ''}.`}
      </p>

      {history.length > 0 && (
        <dl className="mt-8 grid w-full grid-cols-3 gap-2">
          {ACTION_ORDER.map((action) => {
            const meta = ACTIONS[action]
            const Icon = meta.icon
            const count = history.filter((entry) => entry.action === action).length
            return (
              <div key={action} className="rounded-2xl border border-line bg-surface px-3 py-4">
                <dd className="text-2xl font-semibold tabular-nums">{count}</dd>
                <dt
                  className="mt-1 flex items-center justify-center gap-1.5 text-xs font-medium"
                  style={{ color: meta.color }}
                >
                  <Icon size={13} strokeWidth={2.2} />
                  {meta.done}
                </dt>
              </div>
            )
          })}
        </dl>
      )}

      <div className="mt-8 flex w-full flex-col gap-2">
        <button
          type="button"
          onClick={onContinue}
          className="h-12 rounded-full bg-ink text-[15px] font-semibold text-bg hover:opacity-90"
        >
          {continueLabel}
        </button>
        {history.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onUndo}
              className="h-12 flex-1 rounded-full border border-line-strong text-[15px] font-semibold hover:bg-surface"
            >
              Undo last
            </button>
            <button
              type="button"
              onClick={onReview}
              className="h-12 flex-1 rounded-full border border-line-strong text-[15px] font-semibold hover:bg-surface"
            >
              Review swipes
            </button>
          </div>
        )}
      </div>
    </motion.section>
  )
}
