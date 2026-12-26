import type {
  ActionRequest,
  ApiErrorBody,
  ApiErrorCode,
  Email,
  LabelsResponse,
  MessageHtmlResponse,
  QueueResponse,
  SessionResponse,
  SwipeAction,
} from '../../shared/api'

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode | 'network'

  constructor(status: number, code: ApiErrorCode | 'network', message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export const isSignedOut = (error: unknown) => error instanceof ApiError && error.status === 401

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, { credentials: 'same-origin', ...init })
  } catch {
    throw new ApiError(0, 'network', 'You appear to be offline.')
  }
  if (response.status === 204) return undefined as T

  const isJson = response.headers.get('content-type')?.includes('application/json') ?? false
  if (!response.ok) {
    const body = isJson ? ((await response.json().catch(() => null)) as ApiErrorBody | null) : null
    throw new ApiError(response.status, body?.code ?? 'upstream', body?.error ?? 'Something went wrong.')
  }
  if (!isJson) throw new ApiError(502, 'upstream', 'The SwipeMail server sent an unexpected reply.')
  return (await response.json()) as T
}

function post(path: string, body?: unknown): Promise<void> {
  return request<void>(path, {
    method: 'POST',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
}

const actionBody = (email: Email): ActionRequest => ({
  messageId: email.messageId,
  unreadIds: email.unreadIds,
})

export const api = {
  session: () => request<SessionResponse>('/session'),
  labels: () => request<LabelsResponse>('/labels'),
  queue: (label: string | null) =>
    request<QueueResponse>(label ? `/queue?${new URLSearchParams({ label })}` : '/queue'),
  html: (messageId: string) => request<MessageHtmlResponse>(`/messages/${encodeURIComponent(messageId)}/html`),
  act: (email: Email, action: SwipeAction) =>
    post(`/threads/${encodeURIComponent(email.id)}/${action}`, actionBody(email)),
  undo: (email: Email, action: SwipeAction) =>
    post(`/threads/${encodeURIComponent(email.id)}/${action}/undo`, actionBody(email)),
  logout: () => post('/auth/logout'),
  loginUrl: '/api/auth/login',
}
