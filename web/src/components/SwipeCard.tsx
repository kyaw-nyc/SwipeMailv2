import { useEffect } from 'react'
import {
  animate,
  motion,
  useIsPresent,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
  type PanInfo,
} from 'motion/react'
import { Maximize2, MessagesSquare, Paperclip } from 'lucide-react'
import { ACTIONS, ACTION_ORDER } from '../lib/actions'
import { relativeTime } from '../lib/format'
import type { Email, SwipeAction } from '../lib/types'
import { Avatar } from './Avatar'

/** Movement ignored before a drag counts as pointing anywhere. */
const DEAD_ZONE = 14
/** Drag distance that commits a swipe on release. */
const COMMIT_X = 110
const COMMIT_Y = 90
/** A flick faster than this (px/s) commits even if it was short. */
const FLICK_SPEED = 650
const FLICK_MIN_DISTANCE = 28

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const

function offscreen(action: SwipeAction): { x: number; y: number } {
  if (action === 'star') return { x: 0, y: -(window.innerHeight / 2 + 420) }
  const side = action === 'archive' ? 1 : -1
  return { x: side * (window.innerWidth / 2 + 360), y: 0 }
}

/** Which action a drag offset points at, and how close it is to committing (0 to 1). */
function readDrag(x: number, y: number): { action: SwipeAction | null; progress: number } {
  const across = Math.abs(x)
  const up = -y
  if (up > across && up > DEAD_ZONE) {
    return { action: 'star', progress: Math.min(1, (up - DEAD_ZONE) / (COMMIT_Y - DEAD_ZONE)) }
  }
  if (across > DEAD_ZONE) {
    return {
      action: x > 0 ? 'archive' : 'read',
      progress: Math.min(1, (across - DEAD_ZONE) / (COMMIT_X - DEAD_ZONE)),
    }
  }
  return { action: null, progress: 0 }
}

function releasedAction({ offset, velocity }: PanInfo): SwipeAction | null {
  const across = Math.abs(offset.x)
  const up = -offset.y
  if (up > across) {
    const flicked = velocity.y < -FLICK_SPEED && up > FLICK_MIN_DISTANCE
    return up > COMMIT_Y || flicked ? 'star' : null
  }
  const flicked =
    Math.abs(velocity.x) > FLICK_SPEED &&
    velocity.x * offset.x > 0 &&
    across > FLICK_MIN_DISTANCE
  if (across > COMMIT_X || flicked) return offset.x > 0 ? 'archive' : 'read'
  return null
}

interface SwipeCardProps {
  email: Email
  /** 0 is the top card; higher numbers sit further back in the stack. */
  depth: number
  /** Set when an undo brought this card back: it flies in from where it left. */
  enterFrom: SwipeAction | null
  onSwipe: (action: SwipeAction) => void
  onIntent: (action: SwipeAction | null) => void
  onOpen: () => void
}

export function SwipeCard({ email, depth, enterFrom, onSwipe, onIntent, onOpen }: SwipeCardProps) {
  const isPresent = useIsPresent()
  const isTop = depth === 0 && isPresent

  const start = enterFrom ? offscreen(enterFrom) : { x: 0, y: 0 }
  const x = useMotionValue(start.x)
  const y = useMotionValue(start.y)
  const rotate = useTransform(x, [-360, 360], [-13, 13])

  useEffect(() => {
    if (!enterFrom) return
    animate(x, 0, SPRING)
    animate(y, 0, SPRING)
    // Only on mount: enterFrom describes how this card arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Tell the action bar which button a release would trigger right now.
  const reportIntent = () => {
    if (!isTop) return
    const drag = readDrag(x.get(), y.get())
    onIntent(drag.progress >= 1 ? drag.action : null)
  }
  useMotionValueEvent(x, 'change', reportIntent)
  useMotionValueEvent(y, 'change', reportIntent)

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    const action = releasedAction(info)
    if (action) {
      onSwipe(action)
    } else {
      animate(x, 0, SPRING)
      animate(y, 0, SPRING)
    }
  }

  return (
    <motion.div
      className="absolute inset-x-0 top-0 bottom-8 touch-none"
      style={{
        x,
        y,
        rotate,
        zIndex: isPresent ? 10 - depth : 20,
        pointerEvents: isTop ? 'auto' : 'none',
        cursor: isTop ? 'grab' : 'default',
      }}
      drag={isTop}
      dragMomentum={false}
      whileDrag={{ cursor: 'grabbing' }}
      onDragEnd={handleDragEnd}
      onTap={() => isTop && onOpen()}
      variants={{
        exit: (action: SwipeAction | null) =>
          depth === 0
            ? {
                ...offscreen(action ?? 'archive'),
                opacity: 0,
                transition: { duration: 0.34, ease: [0.3, 0.6, 0.4, 1] },
              }
            : // Not swiped: an undo pushed this card off the back of the stack. Just fade.
              { opacity: 0, transition: { duration: 0.15 } },
      }}
      exit="exit"
    >
      <motion.article
        aria-hidden={!isTop}
        className="relative h-full overflow-hidden rounded-[28px] border border-line bg-surface shadow-card select-none"
        style={{ transformOrigin: '50% 100%' }}
        initial={enterFrom ? false : { scale: 0.86, y: 40, opacity: 0 }}
        animate={{ scale: 1 - depth * 0.05, y: depth * 16, opacity: 1 }}
        transition={SPRING}
      >
        <CardContent email={email} />
        {ACTION_ORDER.map((action) => (
          <Veil key={action} action={action} x={x} y={y} />
        ))}
      </motion.article>
    </motion.div>
  )
}

function CardContent({ email }: { email: Email }) {
  const [firstAttachment, ...otherAttachments] = email.attachments

  return (
    <div className="flex h-full flex-col p-6 sm:p-7">
      <header className="flex items-center gap-3">
        <Avatar name={email.from.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{email.from.name}</p>
          <p className="truncate text-[13px] text-ink-3">{email.from.email}</p>
        </div>
        <time className="shrink-0 self-start pt-0.5 text-[13px] text-ink-3 tabular-nums">
          {relativeTime(email.receivedAt)}
        </time>
      </header>

      <div className="mt-6 flex items-center gap-2 text-xs font-medium text-ink-2">
        <span className="rounded-full bg-surface-2 px-2.5 py-1 ring-1 ring-line">{email.label}</span>
        {email.threadCount > 1 && (
          <span className="flex items-center gap-1 text-ink-3">
            <MessagesSquare size={13} />
            {email.threadCount} in thread
          </span>
        )}
      </div>

      <h2 className="mt-3 line-clamp-3 text-[22px] leading-[1.2] font-semibold tracking-tight text-balance sm:text-2xl">
        {email.subject}
      </h2>

      <div className="fade-bottom mt-4 min-h-0 flex-1 space-y-3 overflow-hidden text-[15px] leading-relaxed whitespace-pre-line text-ink-2">
        {email.body.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>

      <footer className="mt-4 flex items-center gap-2 text-[13px] text-ink-3">
        {firstAttachment && (
          <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 ring-1 ring-line">
            <Paperclip size={13} className="shrink-0" />
            <span className="truncate">{firstAttachment.name}</span>
            {otherAttachments.length > 0 && <span className="shrink-0">+{otherAttachments.length}</span>}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          Tap to read
          <Maximize2 size={13} />
        </span>
      </footer>
    </div>
  )
}

/** The coloured wash and icon that fade in over the card as it is dragged towards an action. */
function Veil({
  action,
  x,
  y,
}: {
  action: SwipeAction
  x: MotionValue<number>
  y: MotionValue<number>
}) {
  const meta = ACTIONS[action]
  const Icon = meta.icon

  const progress = useTransform(() => {
    const drag = readDrag(x.get(), y.get())
    return drag.action === action ? drag.progress : 0
  })
  const badgeScale = useTransform(progress, [0, 1], [0.6, 1])

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute inset-0 grid place-items-center rounded-[inherit]"
      style={{
        opacity: progress,
        background: `color-mix(in srgb, ${meta.color} 14%, color-mix(in srgb, var(--surface) 88%, transparent))`,
        boxShadow: `inset 0 0 0 2px ${meta.color}`,
      }}
    >
      <motion.div className="flex flex-col items-center gap-3" style={{ scale: badgeScale }}>
        <span
          className="grid size-20 place-items-center rounded-full text-surface"
          style={{ background: meta.color }}
        >
          <Icon size={34} strokeWidth={2.2} />
        </span>
        <span className="text-lg font-semibold tracking-tight" style={{ color: meta.color }}>
          {meta.label}
        </span>
      </motion.div>
    </motion.div>
  )
}
