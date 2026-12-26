import type { ApiErrorCode } from '../shared/api.ts'

/** An error that is safe to show to the browser as-is. */
export class ApiError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 429 | 502
  readonly code: ApiErrorCode

  constructor(status: ApiError['status'], code: ApiErrorCode, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** A failed call to a Google API. The body is logged, never sent to the browser. */
export class GoogleError extends Error {
  readonly status: number
  readonly body: string

  constructor(status: number, body: string) {
    super(`Google API responded ${status}`)
    this.name = 'GoogleError'
    this.status = status
    this.body = body
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof GoogleError) {
    switch (error.status) {
      case 401:
        return new ApiError(401, 'unauthenticated', 'Your Google session expired. Sign in again.')
      case 403:
        return new ApiError(403, 'forbidden', 'Google refused this request. SwipeMail may be missing Gmail permission.')
      case 404:
        return new ApiError(404, 'not_found', 'That email no longer exists.')
      case 429:
        return new ApiError(429, 'rate_limited', 'Gmail is rate limiting requests. Try again in a moment.')
    }
  }
  return new ApiError(502, 'upstream', 'Gmail is not responding right now.')
}
