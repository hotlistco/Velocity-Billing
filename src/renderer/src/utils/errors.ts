export type ErrorCode =
  | 'ERR_AUTH'
  | 'ERR_NETWORK'
  | 'ERR_QUOTA'
  | 'ERR_FILE'
  | 'ERR_DB'
  | 'ERR_NOTFOUND'
  | 'ERR_UNKNOWN'

export interface ParsedError {
  code: ErrorCode
  message: string
  isAuth: boolean
  isNetwork: boolean
  isDb: boolean
}

export function parseApiError(err: unknown): ParsedError {
  const raw = err instanceof Error ? err.message : String(err)
  const match = raw.match(/^\[([A-Z_]+)\] (.+)/)
  if (match) {
    const code = match[1] as ErrorCode
    return {
      code,
      message: match[2],
      isAuth: code === 'ERR_AUTH',
      isNetwork: code === 'ERR_NETWORK' || code === 'ERR_QUOTA',
      isDb: code === 'ERR_DB'
    }
  }
  return {
    code: 'ERR_UNKNOWN',
    message: raw,
    isAuth: false,
    isNetwork: false,
    isDb: false
  }
}
