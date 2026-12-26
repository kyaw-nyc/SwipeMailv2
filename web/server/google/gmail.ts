import { GoogleError } from '../errors.ts'

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'

export interface GmailHeader {
  name: string
  value: string
}

export interface GmailPart {
  mimeType?: string
  filename?: string
  headers?: GmailHeader[]
  body?: { data?: string; size?: number; attachmentId?: string }
  parts?: GmailPart[]
}

export interface GmailMessage {
  id: string
  threadId: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: GmailPart
}

export interface GmailThread {
  id: string
  snippet?: string
  messages?: GmailMessage[]
}

export interface GmailLabel {
  id: string
  name: string
  type?: 'system' | 'user'
  labelListVisibility?: string
  threadsUnread?: number
}

export interface LabelChange {
  add?: string[]
  remove?: string[]
}

/** A thin, typed wrapper over the handful of Gmail endpoints SwipeMail uses. */
export class Gmail {
  readonly #accessToken: string
  readonly #fetch: typeof fetch

  constructor(accessToken: string, fetchImpl: typeof fetch) {
    this.#accessToken = accessToken
    this.#fetch = fetchImpl
  }

  async #request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const response = await this.#fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${this.#accessToken}`,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    if (!response.ok) throw new GoogleError(response.status, await response.text())
    // batchModify answers 204 with no body.
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
  }

  listThreads(options: { labelIds: string[]; maxResults: number }) {
    const params = new URLSearchParams({ maxResults: String(options.maxResults) })
    for (const id of options.labelIds) params.append('labelIds', id)
    return this.#request<{ threads?: { id: string }[]; nextPageToken?: string }>(`/threads?${params}`)
  }

  getThread(id: string) {
    return this.#request<GmailThread>(`/threads/${encodeURIComponent(id)}?format=full`)
  }

  getMessage(id: string) {
    return this.#request<GmailMessage>(`/messages/${encodeURIComponent(id)}?format=full`)
  }

  modifyThread(id: string, change: LabelChange) {
    return this.#request<unknown>(`/threads/${encodeURIComponent(id)}/modify`, {
      method: 'POST',
      body: { addLabelIds: change.add ?? [], removeLabelIds: change.remove ?? [] },
    })
  }

  async modifyMessages(ids: string[], change: LabelChange): Promise<void> {
    if (ids.length === 0) return
    await this.#request<void>('/messages/batchModify', {
      method: 'POST',
      body: { ids, addLabelIds: change.add ?? [], removeLabelIds: change.remove ?? [] },
    })
  }

  async listLabels(): Promise<GmailLabel[]> {
    const data = await this.#request<{ labels?: GmailLabel[] }>('/labels')
    return data.labels ?? []
  }

  /** labels.list omits counts, so unread totals need one call per label. */
  getLabel(id: string) {
    return this.#request<GmailLabel>(`/labels/${encodeURIComponent(id)}`)
  }
}
