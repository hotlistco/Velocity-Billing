import { useState, useEffect, useCallback } from 'react'
import type { SyncResult } from '../../../shared/types'
import { parseApiError } from '../utils/errors'

interface Props {
  onGoToClients: (prefillName?: string) => void
}

type SyncStatus = 'idle' | 'syncing' | 'done' | 'error'

function StatusDot({ connected }: { connected: boolean }): JSX.Element {
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-gray-300'}`}
    />
  )
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Never'
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

export default function CalendarSync({ onGoToClients }: Props): JSX.Element {
  const [connected, setConnected] = useState(false)
  const [needsReauth, setNeedsReauth] = useState(false)
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')
  const [result, setResult] = useState<SyncResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)
  // Names the user has dismissed from the unmatched list this session
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const loadStatus = useCallback(async () => {
    const [authRes, config] = await Promise.all([
      window.api.auth.status(),
      window.api.config.get()
    ])
    setConnected(authRes.authenticated)
    setNeedsReauth(authRes.needsReauth)
    setLastSync(config.last_run_timestamp)
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  const handleConnect = async (): Promise<void> => {
    setConnecting(true)
    setError(null)
    try {
      await window.api.auth.connect()
      const status = await window.api.auth.status()
      setConnected(status.authenticated)
      setNeedsReauth(status.needsReauth)
    } catch (err) {
      setError(parseApiError(err).message)
    } finally {
      setConnecting(false)
    }
  }

  const handleDisconnect = async (): Promise<void> => {
    await window.api.auth.disconnect()
    setConnected(false)
    setResult(null)
    setSyncStatus('idle')
  }

  const handleSync = async (): Promise<void> => {
    setSyncStatus('syncing')
    setResult(null)
    setError(null)
    setDismissed(new Set())
    try {
      const res = await window.api.calendar.sync()
      setResult(res)
      setSyncStatus('done')
      setLastSync(new Date().toISOString())
    } catch (err) {
      const parsed = parseApiError(err)
      setError(parsed.message)
      setSyncStatus('error')
    }
  }

  const dismiss = (name: string): void =>
    setDismissed((prev) => new Set([...prev, name]))

  const visibleUnmatched = result?.unmatched.filter((n) => !dismissed.has(n)) ?? []

  return (
    <div className="max-w-xl">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Calendar Sync</h2>
        <p className="text-sm text-[#9d9180]">
          Connect your Google Calendar to pull in appointments for billing.
        </p>
      </div>

      {/* ── Connection card ── */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <StatusDot connected={connected} />
            <span className="text-sm font-medium text-gray-800">
              {connected ? 'Connected to Google Calendar' : 'Not connected'}
            </span>
          </div>
          {connected ? (
            <button
              onClick={handleDisconnect}
              className="text-sm text-red-500 hover:underline font-medium"
            >
              Disconnect
            </button>
          ) : (
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {connecting ? 'Opening browser…' : 'Connect Google Calendar'}
            </button>
          )}
        </div>
        {connecting && (
          <p className="mt-3 text-xs text-gray-400">
            A browser window has opened. Sign in and grant access, then return here.
          </p>
        )}
        {error && <p className="mt-3 text-xs text-red-500">{error}</p>}

        {/* Re-auth notice when gmail.send scope is missing */}
        {connected && needsReauth && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex items-start justify-between gap-4">
            <p className="text-xs text-amber-700">
              <span className="font-semibold">Additional permissions needed</span> — re-authenticate to enable email features. Your calendar connection won't be lost.
            </p>
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="shrink-0 px-3 py-1.5 text-xs font-medium text-white bg-amber-500 rounded-full hover:bg-amber-600 disabled:opacity-50 transition-colors"
            >
              Re-authenticate
            </button>
          </div>
        )}
      </div>

      {/* ── Sync card ── */}
      {connected && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm font-medium text-gray-800">
              Sync this month's appointments
            </span>
            <button
              onClick={handleSync}
              disabled={syncStatus === 'syncing'}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {syncStatus === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
          </div>
          <p className="text-xs text-gray-400">
            Last synced: {formatTimestamp(lastSync)}
          </p>
        </div>
      )}

      {/* ── Results ── */}
      {syncStatus === 'done' && result && (
        <div className="space-y-4">
          {/* Summary */}
          <div className="flex items-center gap-3 px-4 py-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700">
            <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span>
              {result.synced} appointment{result.synced !== 1 ? 's' : ''} synced.
              {result.deleted > 0 && ` ${result.deleted} removed from local records (no longer in your accepted calendar events).`}
            </span>
          </div>

          {/* Errors */}
          {result.errors.length > 0 && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 space-y-1">
              <p className="font-medium">Some events couldn't be processed:</p>
              {result.errors.map((e, i) => (
                <p key={i} className="text-xs">{e}</p>
              ))}
            </div>
          )}

          {/* Unmatched districts */}
          {result.unmatchedDistricts.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4">
              <p className="text-sm font-medium text-red-800 mb-1">
                {result.unmatchedDistricts.length} district
                {result.unmatchedDistricts.length !== 1 ? 's' : ''} weren't recognized
              </p>
              <p className="text-xs text-red-700 mb-3">
                These names appear in your calendar event titles inside parentheses but don't match
                any district in your list. Add them under Settings → Districts using the exact same
                name.
              </p>
              <div className="space-y-1">
                {result.unmatchedDistricts.map((name) => (
                  <div
                    key={name}
                    className="bg-white border border-red-200 rounded-lg px-3 py-2 text-sm text-gray-800 font-mono"
                  >
                    ({name})
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unmatched client names */}
          {visibleUnmatched.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <p className="text-sm font-medium text-amber-800 mb-1">
                {visibleUnmatched.length} client name
                {visibleUnmatched.length !== 1 ? 's' : ''} weren't recognized
              </p>
              <p className="text-xs text-amber-700 mb-3">
                These names appear after the district prefix in your calendar events but don't match
                any client in your list. Add them as clients now, or skip and they'll appear again
                after the next sync.
              </p>
              <div className="space-y-2">
                {visibleUnmatched.map((name) => (
                  <div
                    key={name}
                    className="flex items-center justify-between bg-white border border-amber-200 rounded-lg px-3 py-2"
                  >
                    <span className="text-sm text-gray-800 font-medium">{name}</span>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => onGoToClients(name)}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Add to clients
                      </button>
                      <button
                        onClick={() => dismiss(name)}
                        className="text-xs text-gray-400 hover:underline"
                      >
                        Skip for now
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {syncStatus === 'error' && error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          <p className="font-medium mb-1">Sync failed</p>
          <p className="text-xs">{error}</p>
          {parseApiError(error).isAuth && (
            <button
              onClick={handleConnect}
              className="mt-2 text-xs font-medium text-red-700 underline hover:no-underline"
            >
              Re-authenticate now
            </button>
          )}
        </div>
      )}
    </div>
  )
}
