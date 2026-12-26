export type { Attachment, Email, LabelInfo, SwipeAction, User } from '../../shared/api'
import type { Email, SwipeAction } from '../../shared/api'

export interface HistoryEntry {
  email: Email
  action: SwipeAction
  at: number
  /** The label queue the card was swiped from; null is the whole inbox. */
  queue: string | null
}
