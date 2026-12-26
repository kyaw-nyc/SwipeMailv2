import { Archive, MailOpen, Star, type LucideIcon } from 'lucide-react'
import type { SwipeAction } from './types'

interface ActionMeta {
  label: string
  /** Past tense, for history rows and screen-reader announcements. */
  done: string
  direction: 'left' | 'right' | 'up'
  key: string
  keyLabel: string
  icon: LucideIcon
  /** CSS colour token. */
  color: string
}

export const ACTIONS: Record<SwipeAction, ActionMeta> = {
  read: {
    label: 'Mark read',
    done: 'Marked read',
    direction: 'left',
    key: 'ArrowLeft',
    keyLabel: '←',
    icon: MailOpen,
    color: 'var(--read)',
  },
  star: {
    label: 'Star',
    done: 'Starred',
    direction: 'up',
    key: 'ArrowUp',
    keyLabel: '↑',
    icon: Star,
    color: 'var(--star)',
  },
  archive: {
    label: 'Archive',
    done: 'Archived',
    direction: 'right',
    key: 'ArrowRight',
    keyLabel: '→',
    icon: Archive,
    color: 'var(--archive)',
  },
}

/** Left-to-right order of the action buttons, matching the swipe directions. */
export const ACTION_ORDER: SwipeAction[] = ['read', 'star', 'archive']
