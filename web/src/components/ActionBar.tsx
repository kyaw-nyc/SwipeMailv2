import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { Maximize2, Undo2 } from 'lucide-react'
import { ACTIONS, ACTION_ORDER } from '../lib/actions'
import type { SwipeAction } from '../lib/types'

interface ActionBarProps {
  /** The action the card is currently dragged far enough to trigger. */
  intent: SwipeAction | null
  canUndo: boolean
  onAction: (action: SwipeAction) => void
  onUndo: () => void
  onOpen: () => void
}

export function ActionBar({ intent, canUndo, onAction, onUndo, onOpen }: ActionBarProps) {
  return (
    <nav
      aria-label="Triage actions"
      className="pb-safe flex items-start justify-center gap-3 px-4 pt-1 sm:gap-5"
    >
      <RoundButton label="Undo" hint="Z" small disabled={!canUndo} onClick={onUndo}>
        <Undo2 size={20} />
      </RoundButton>

      {ACTION_ORDER.map((action) => {
        const meta = ACTIONS[action]
        const Icon = meta.icon
        return (
          <RoundButton
            key={action}
            label={meta.label}
            hint={meta.keyLabel}
            color={meta.color}
            active={intent === action}
            onClick={() => onAction(action)}
          >
            <Icon size={24} strokeWidth={2.1} />
          </RoundButton>
        )
      })}

      <RoundButton label="Open" hint="Space" small onClick={onOpen}>
        <Maximize2 size={19} />
      </RoundButton>
    </nav>
  )
}

interface RoundButtonProps {
  label: string
  hint: string
  color?: string
  active?: boolean
  small?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}

function RoundButton({ label, hint, color, active, small, disabled, onClick, children }: RoundButtonProps) {
  return (
    <div className={`flex w-16 flex-col items-center gap-1.5 ${small ? 'pt-2' : ''}`}>
      <motion.button
        type="button"
        aria-label={label}
        aria-keyshortcuts={hint}
        disabled={disabled}
        onClick={onClick}
        whileTap={{ scale: 0.9 }}
        animate={{ scale: active ? 1.14 : 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 26 }}
        className={`grid place-items-center rounded-full border bg-surface shadow-card transition-colors duration-150 disabled:cursor-default disabled:opacity-35 ${
          small ? 'size-12 text-ink-2' : 'size-[60px]'
        } ${active ? '' : 'border-line hover:border-line-strong'}`}
        style={
          active
            ? { background: color, borderColor: color, color: 'var(--surface)' }
            : { color: color }
        }
      >
        {children}
      </motion.button>
      <span className="flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-ink-3">
        {label}
        {/* Key hints only where there is likely to be a keyboard. */}
        <kbd className="hidden font-sans text-ink-3/70 [@media(hover:hover)]:inline">{hint}</kbd>
      </span>
    </div>
  )
}
