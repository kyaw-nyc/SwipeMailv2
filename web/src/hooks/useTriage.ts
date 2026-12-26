import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import type { QueueResponse } from '../../shared/api'
import { ACTIONS } from '../lib/actions'
import { ApiError, isSignedOut } from '../lib/api'
import type { MailSource } from '../lib/source'
import type { Email, HistoryEntry, LabelInfo, SwipeAction } from '../lib/types'

/** Top up the deck once this few cards are left. */
const LOW_WATER = 4
/** A top-up can come back with nothing new while swipes are still landing in Gmail. */
const EMPTY_TOP_UP_WAIT_MS = 1500
const MAX_EMPTY_TOP_UPS = 5

interface Outgoing {
  seq: number
  kind: 'act' | 'undo'
  email: Email
  action: SwipeAction
}

interface State {
  status: 'loading' | 'ready' | 'error'
  loadError: string | null
  /** Cards loaded for the current queue, in the order they are dealt. */
  emails: Email[]
  /** Swiped emails this session, oldest first. */
  history: HistoryEntry[]
  label: string | null
  labelName: string
  labels: LabelInfo[]
  /** Gmail has unread threads beyond the ones loaded so far. */
  hasMore: boolean
  loadingMore: boolean
  /** Top-ups in a row that brought nothing new. */
  emptyTopUps: number
  /** Waiting a moment before the next top-up. */
  cooling: boolean
  /** Topping up failed; stop retrying until the user asks. */
  stalled: boolean
  /** Size of the current queue when it was loaded, counting what was already swiped. */
  baseTotal: number
  /** baseTotal is a floor: the server stopped counting there. */
  totalCapped: boolean
  startedAt: number
  /** How the most recent card left, so its exit animation knows which way to fly. */
  lastAction: SwipeAction | null
  /** The card an undo (or a failed swipe) just brought back. */
  restored: { id: string; action: SwipeAction } | null
  /** Calls waiting to be sent. The reducer decides what happens; an effect does the I/O. */
  outbox: Outgoing[]
  seq: number
  notice: { id: number; text: string } | null
}

type Event =
  | { type: 'load'; label: string | null; labelName: string }
  | { type: 'loaded'; page: QueueResponse; labels: LabelInfo[] }
  | { type: 'loadFailed'; message: string }
  | { type: 'labelsLoaded'; labels: LabelInfo[] }
  | { type: 'more' }
  | { type: 'moreLoaded'; page: QueueResponse }
  | { type: 'moreFailed' }
  | { type: 'cooled' }
  | { type: 'swipe'; action: SwipeAction; at: number }
  | { type: 'undo'; id?: string }
  | { type: 'flushed'; upto: number }
  | { type: 'sendFailed'; item: Outgoing; message: string; at: number }
  | { type: 'dismissNotice'; id: number }

const ALL_UNREAD = 'All unread'

function queueOf(state: Pick<State, 'emails' | 'history'>): Email[] {
  const swiped = new Set(state.history.map((entry) => entry.email.id))
  return state.emails.filter((email) => !swiped.has(email.id))
}

const doneIn = (history: HistoryEntry[], label: string | null) =>
  history.filter((entry) => entry.queue === label).length

function merge(existing: Email[], incoming: Email[]): Email[] {
  const seen = new Set(existing.map((email) => email.id))
  return [...existing, ...incoming.filter((email) => !seen.has(email.id))]
}

function initialState(at: number): State {
  return {
    status: 'loading',
    loadError: null,
    emails: [],
    history: [],
    label: null,
    labelName: ALL_UNREAD,
    labels: [],
    hasMore: false,
    loadingMore: false,
    emptyTopUps: 0,
    cooling: false,
    stalled: false,
    baseTotal: 0,
    totalCapped: false,
    startedAt: at,
    lastAction: null,
    restored: null,
    outbox: [],
    seq: 0,
    notice: null,
  }
}

function reducer(state: State, event: Event): State {
  switch (event.type) {
    case 'load':
      return {
        ...state,
        status: 'loading',
        loadError: null,
        emails: [],
        label: event.label,
        labelName: event.labelName,
        hasMore: false,
        loadingMore: false,
        emptyTopUps: 0,
        cooling: false,
        stalled: false,
        restored: null,
      }
    case 'loaded': {
      // A swipe may not have reached Gmail yet, so the server can still list it.
      const swiped = new Set(state.history.map((entry) => entry.email.id))
      const fresh = event.page.emails.filter((email) => !swiped.has(email.id))
      return {
        ...state,
        status: 'ready',
        emails: fresh,
        labels: event.labels,
        hasMore: event.page.hasMore,
        baseTotal: Math.max(event.page.total, fresh.length) + doneIn(state.history, state.label),
        totalCapped: event.page.totalCapped,
      }
    }
    case 'loadFailed':
      return { ...state, status: 'error', loadError: event.message }
    case 'labelsLoaded':
      return { ...state, labels: event.labels }
    case 'more':
      return { ...state, loadingMore: true }
    case 'moreLoaded': {
      // The server sends the top of the unread list again; keep only what is new here.
      const swiped = new Set(state.history.map((entry) => entry.email.id))
      const emails = merge(state.emails, event.page.emails.filter((email) => !swiped.has(email.id)))
      const nothingNew = emails.length === state.emails.length && event.page.hasMore
      const emptyTopUps = nothingNew ? state.emptyTopUps + 1 : 0
      return {
        ...state,
        loadingMore: false,
        emails,
        hasMore: event.page.hasMore,
        emptyTopUps,
        cooling: nothingNew,
        stalled: emptyTopUps >= MAX_EMPTY_TOP_UPS,
      }
    }
    case 'moreFailed':
      return { ...state, loadingMore: false, stalled: true }
    case 'cooled':
      return { ...state, cooling: false }
    case 'swipe': {
      const top = queueOf(state)[0]
      if (!top) return state
      const seq = state.seq + 1
      return {
        ...state,
        history: [...state.history, { email: top, action: event.action, at: event.at, queue: state.label }],
        lastAction: event.action,
        restored: null,
        seq,
        outbox: [...state.outbox, { seq, kind: 'act', email: top, action: event.action }],
      }
    }
    case 'undo': {
      const entry = event.id
        ? state.history.find((item) => item.email.id === event.id)
        : state.history[state.history.length - 1]
      if (!entry) return state
      const { email, action } = entry
      const seq = state.seq + 1
      return {
        ...state,
        history: state.history.filter((item) => item !== entry),
        // Back on top of the deck, whichever queue it came from.
        emails: [email, ...state.emails.filter((item) => item.id !== email.id)],
        restored: { id: email.id, action },
        seq,
        outbox: [...state.outbox, { seq, kind: 'undo', email, action }],
      }
    }
    case 'flushed':
      return { ...state, outbox: state.outbox.filter((item) => item.seq > event.upto) }
    case 'sendFailed': {
      const { item } = event
      const notice = { id: item.seq, text: event.message }
      const entry = state.history.find((existing) => existing.email.id === item.email.id)
      if (item.kind === 'act') {
        // Gmail never got the swipe, so the card comes back as if it were undone.
        if (!entry || entry.action !== item.action) return { ...state, notice }
        return {
          ...state,
          notice,
          history: state.history.filter((existing) => existing !== entry),
          emails: [item.email, ...state.emails.filter((email) => email.id !== item.email.id)],
          restored: { id: item.email.id, action: item.action },
        }
      }
      // The undo never reached Gmail, so the email is still swiped there.
      if (entry) return { ...state, notice }
      return {
        ...state,
        notice,
        history: [...state.history, { email: item.email, action: item.action, at: event.at, queue: state.label }],
        lastAction: item.action,
        restored: null,
      }
    }
    case 'dismissNotice':
      return state.notice?.id === event.id ? { ...state, notice: null } : state
  }
}

export type Phase = 'loading' | 'error' | 'cards' | 'done'

export interface LabelOption {
  id: string | null
  name: string
  remaining: number
  /** The real number is higher than `remaining`. */
  capped: boolean
}

const describe = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong.'

export function useTriage(source: MailSource, onSignedOut: () => void) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(Date.now()))

  // Each (re)load gets a number; answers that arrive for an older one are dropped.
  const loadIdRef = useRef(0)

  const load = useCallback(
    (label: string | null, labelName: string) => {
      const loadId = ++loadIdRef.current
      dispatch({ type: 'load', label, labelName })
      Promise.all([source.queue(label), source.labels()]).then(
        ([page, labels]) => {
          if (loadIdRef.current === loadId) dispatch({ type: 'loaded', page, labels })
        },
        (error: unknown) => {
          if (loadIdRef.current !== loadId) return
          if (isSignedOut(error)) onSignedOut()
          else dispatch({ type: 'loadFailed', message: describe(error) })
        },
      )
    },
    [source, onSignedOut],
  )

  useEffect(() => {
    load(null, ALL_UNREAD)
  }, [load])

  const queue = useMemo(() => queueOf(state), [state])

  // Top up the deck before it runs dry.
  const { status, loadingMore, stalled, cooling, hasMore, label } = state
  const runningLow = queue.length <= LOW_WATER
  useEffect(() => {
    if (status !== 'ready' || loadingMore || stalled || cooling || !hasMore || !runningLow) return
    const loadId = loadIdRef.current
    dispatch({ type: 'more' })
    source.queue(label).then(
      (page) => {
        if (loadIdRef.current === loadId) dispatch({ type: 'moreLoaded', page })
      },
      (error: unknown) => {
        if (loadIdRef.current !== loadId) return
        if (isSignedOut(error)) onSignedOut()
        else dispatch({ type: 'moreFailed' })
      },
    )
  }, [status, loadingMore, stalled, cooling, hasMore, label, runningLow, source, onSignedOut])

  useEffect(() => {
    if (!cooling) return
    const timer = setTimeout(() => dispatch({ type: 'cooled' }), EMPTY_TOP_UP_WAIT_MS)
    return () => clearTimeout(timer)
  }, [cooling])

  // Send whatever the reducer queued up. Swipes are optimistic: the card is already
  // gone, and it only comes back if Gmail says no.
  const sentRef = useRef(0)
  const { outbox } = state
  useEffect(() => {
    const fresh = outbox.filter((item) => item.seq > sentRef.current)
    if (fresh.length === 0) return
    sentRef.current = fresh[fresh.length - 1].seq
    for (const item of fresh) {
      const call = item.kind === 'act' ? source.act(item.email, item.action) : source.undo(item.email, item.action)
      call.catch((error: unknown) => {
        if (isSignedOut(error)) return onSignedOut()
        const verb = ACTIONS[item.action].label.toLowerCase()
        const subject = `“${item.email.subject}”`
        const message =
          item.kind === 'act'
            ? `Couldn’t ${verb} ${subject}, so it’s back on top. ${describe(error)}`
            : `Couldn’t undo ${subject}. ${describe(error)}`
        dispatch({ type: 'sendFailed', item, message, at: Date.now() })
      })
    }
    dispatch({ type: 'flushed', upto: sentRef.current })
  }, [outbox, source, onSignedOut])

  const done = doneIn(state.history, state.label)
  const total = Math.max(state.baseTotal, done + queue.length)

  const labels = useMemo<LabelOption[]>(() => {
    const options = state.labels.map((item) => ({
      id: item.id,
      name: item.name,
      remaining: item.unread,
      capped: item.capped,
    }))
    // A label drops off the server's list once nothing in it is unread; keep it while selected.
    if (!options.some((option) => option.id === state.label)) {
      options.push({ id: state.label, name: state.labelName, remaining: 0, capped: false })
    }
    return options.map((option) =>
      option.id === state.label && state.status === 'ready'
        ? { ...option, remaining: Math.max(total - done, queue.length), capped: state.totalCapped }
        : option,
    )
  }, [state.labels, state.label, state.labelName, state.status, state.totalCapped, total, done, queue.length])

  let phase: Phase
  if (state.status === 'loading') phase = 'loading'
  else if (state.status === 'error') phase = 'error'
  else if (queue.length > 0) phase = 'cards'
  else if (state.stalled) phase = 'error'
  // Out of cards but Gmail has more: keep showing the placeholder while they arrive.
  else phase = state.hasMore ? 'loading' : 'done'

  const swipe = useCallback(
    (action: SwipeAction) => dispatch({ type: 'swipe', action, at: Date.now() }),
    [],
  )
  const undo = useCallback((id?: string) => dispatch({ type: 'undo', id }), [])
  const setLabel = useCallback(
    (option: { id: string | null; name: string }) => load(option.id, option.name),
    [load],
  )
  const reload = useCallback(() => load(state.label, state.labelName), [load, state.label, state.labelName])
  // Counts for the other labels go stale as swipes land, so the menu asks again when it opens.
  const refreshLabels = useCallback(() => {
    const loadId = loadIdRef.current
    source.labels().then(
      (labels) => {
        if (loadIdRef.current === loadId) dispatch({ type: 'labelsLoaded', labels })
      },
      (error: unknown) => {
        if (isSignedOut(error)) onSignedOut()
        // Otherwise keep the counts we have; they are only a hint.
      },
    )
  }, [source, onSignedOut])
  const dismissNotice = useCallback((id: number) => dispatch({ type: 'dismissNotice', id }), [])

  return {
    phase,
    error: state.loadError ?? 'Couldn’t load more mail.',
    queue,
    history: state.history,
    label: state.label,
    labelName: state.labelName,
    labels,
    done,
    total,
    totalCapped: state.totalCapped,
    startedAt: state.startedAt,
    lastAction: state.lastAction,
    restored: state.restored,
    notice: state.notice,
    swipe,
    undo,
    setLabel,
    reload,
    refreshLabels,
    dismissNotice,
  }
}

export type Triage = ReturnType<typeof useTriage>
