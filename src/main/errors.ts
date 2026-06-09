export type ErrorCode =
  | 'ERR_AUTH'
  | 'ERR_NETWORK'
  | 'ERR_QUOTA'
  | 'ERR_FILE'
  | 'ERR_DB'
  | 'ERR_NOTFOUND'
  | 'ERR_UNKNOWN'

export function classifyError(err: unknown): { code: ErrorCode; message: string } {
  const raw = err instanceof Error ? err.message : String(err)

  // Already classified — don't double-wrap
  if (/^\[ERR_/.test(raw)) {
    const m = raw.match(/^\[([A-Z_]+)\] (.+)/)
    return m ? { code: m[1] as ErrorCode, message: m[2] } : { code: 'ERR_UNKNOWN', message: raw }
  }

  // Auth — token / scope problems
  if (/invalid_grant|token_revoked|Token has been expired|invalid_token/i.test(raw)) {
    return { code: 'ERR_AUTH', message: 'Your Google session has expired. Go to Calendar Sync and re-authenticate.' }
  }
  if (/insufficient_scope|authentication scopes/i.test(raw)) {
    return { code: 'ERR_AUTH', message: 'Missing Gmail permission. Go to Calendar Sync and re-authenticate to enable email sending.' }
  }
  if (/credentials\.json not found/i.test(raw)) {
    return { code: 'ERR_AUTH', message: 'Google credentials file is missing. Reinstall the app or contact support.' }
  }
  if (/No refresh token|no access token/i.test(raw)) {
    return { code: 'ERR_AUTH', message: 'Not authenticated with Google. Go to Calendar Sync and connect your account.' }
  }

  // Specific Google API not enabled
  if (/Gmail API has not been (used|enabled)|gmail\.googleapis\.com/i.test(raw)) {
    return { code: 'ERR_NETWORK', message: 'Gmail API is not enabled in your Google Cloud project. Enable it at console.cloud.google.com (project 839696775430), then re-authenticate.' }
  }
  if (/Calendar API has not been (used|enabled)|calendar\.googleapis\.com/i.test(raw)) {
    return { code: 'ERR_NETWORK', message: 'Google Calendar API is not enabled. Enable it at console.cloud.google.com.' }
  }

  // Rate / quota
  if (/rateLimitExceeded|Too Many Requests|userRateLimitExceeded|quota/i.test(raw)) {
    return { code: 'ERR_QUOTA', message: 'Google API rate limit reached. Wait a moment and try again.' }
  }

  // Network connectivity
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network socket disconnected|fetch failed/i.test(raw)) {
    return { code: 'ERR_NETWORK', message: 'Network request failed. Check your internet connection and try again.' }
  }

  // File system
  if (/ENOENT/i.test(raw)) {
    return { code: 'ERR_FILE', message: 'File not found — it may have been moved or deleted.' }
  }
  if (/EACCES|EPERM/i.test(raw)) {
    return { code: 'ERR_FILE', message: 'Permission denied. Check that the app can access your Documents folder.' }
  }
  if (/ENOSPC/i.test(raw)) {
    return { code: 'ERR_FILE', message: 'Disk full. Free up space and try again.' }
  }

  // SQLite
  if (/SQLITE_CONSTRAINT/i.test(raw)) {
    return { code: 'ERR_DB', message: 'Cannot delete — this record is still referenced by other data.' }
  }
  if (/SQLITE_/i.test(raw)) {
    return { code: 'ERR_DB', message: 'Database error. Try restarting the app.' }
  }

  // No data
  if (/No billing data found/i.test(raw)) {
    return { code: 'ERR_NOTFOUND', message: raw }
  }

  return { code: 'ERR_UNKNOWN', message: raw }
}

export async function wrapHandler<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    const { code, message } = classifyError(err)
    throw new Error(`[${code}] ${message}`)
  }
}
