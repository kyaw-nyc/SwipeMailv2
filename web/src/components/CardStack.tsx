import { AnimatePresence } from 'motion/react'
import type { Email, SwipeAction } from '../lib/types'
import { SwipeCard } from './SwipeCard'

const VISIBLE_CARDS = 3

interface CardStackProps {
  queue: Email[]
  lastAction: SwipeAction | null
  restored: { id: string; action: SwipeAction } | null
  onSwipe: (action: SwipeAction) => void
  onIntent: (action: SwipeAction | null) => void
  onOpen: (id: string) => void
}

export function CardStack({ queue, lastAction, restored, onSwipe, onIntent, onOpen }: CardStackProps) {
  return (
    <div className="relative mx-auto h-full max-h-[640px] w-full max-w-[440px]">
      {/* `custom` reaches the card that is leaving, so it knows which way to fly. */}
      <AnimatePresence custom={lastAction}>
        {queue.slice(0, VISIBLE_CARDS).map((email, depth) => (
          <SwipeCard
            key={email.id}
            email={email}
            depth={depth}
            enterFrom={restored?.id === email.id ? restored.action : null}
            onSwipe={onSwipe}
            onIntent={onIntent}
            onOpen={() => onOpen(email.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  )
}
