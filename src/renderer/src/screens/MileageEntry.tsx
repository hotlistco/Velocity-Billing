import { useState, useEffect, useCallback } from 'react'
import type { CalendarEvent } from '../../../shared/types'
import { parseApiError } from '../utils/errors'



const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function fmtTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

export default function MileageEntry(): JSX.Element {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [mileageInputs, setMileageInputs] = useState<Record<number, string>>({})
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [autoCalcing, setAutoCalcing] = useState(false)
  const [autoCalcMsg, setAutoCalcMsg] = useState<string | null>(null)
  const [autoCalced, setAutoCalced] = useState<Set<number>>(new Set())

  const loadEvents = useCallback(async () => {
    setLoading(true)
    try {
      const evs = await window.api.events.list({ year, month })
      setEvents(evs)
      const inputs: Record<number, string> = {}
      for (const ev of evs) {
        inputs[ev.id] = ev.mileage > 0 ? String(ev.mileage) : ''
      }
      setMileageInputs(inputs)
    } finally {
      setLoading(false)
    }
  }, [year, month])

  useEffect(() => { loadEvents() }, [loadEvents])

  const prevMonth = (): void => {
    if (month === 1) { setYear((y) => y - 1); setMonth(12) }
    else setMonth((m) => m - 1)
  }
  const nextMonth = (): void => {
    if (month === 12) { setYear((y) => y + 1); setMonth(1) }
    else setMonth((m) => m + 1)
  }

  const handleBlur = async (ev: CalendarEvent): Promise<void> => {
    const raw = mileageInputs[ev.id] ?? ''
    const val = raw === '' ? 0 : parseFloat(raw)
    if (isNaN(val) || val === ev.mileage) return
    await window.api.events.updateMileage(ev.id, val)
    setEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, mileage: val } : e)))
    setSaved((prev) => new Set([...prev, ev.id]))
    setTimeout(() => {
      setSaved((prev) => { const n = new Set(prev); n.delete(ev.id); return n })
    }, 2000)
  }

  const matched = events.filter((e) => e.client_id !== null)
  const unmatchedCount = events.length - matched.length

  const handleAutoCalc = async (): Promise<void> => {
    setAutoCalcing(true)
    setAutoCalcMsg(null)
    try {
      const llc = await window.api.llc.get()
      const officeAddress = llc.address.replace(/\n/g, ', ').trim()

      if (!officeAddress) {
        setAutoCalcMsg('Add an address in LLC Info to use as the starting location.')
        return
      }

      const byDate = new Map<string, CalendarEvent[]>()
      for (const ev of matched) {
        const arr = byDate.get(ev.date) ?? []
        arr.push(ev)
        byDate.set(ev.date, arr)
      }

      // Build legs — carry the last known location forward so gaps don't break the chain
      const legs: { id: number; origin: string; dest: string }[] = []
      for (const dayEvents of byDate.values()) {
        const sorted = [...dayEvents].sort((a, b) => a.start_time.localeCompare(b.start_time))
        let lastKnownOrigin = officeAddress
        for (const ev of sorted) {
          const dest = (ev.location ?? '').trim()
          if (!dest) continue // no location on this meeting — skip, keep current origin
          legs.push({ id: ev.id, origin: lastKnownOrigin, dest })
          lastKnownOrigin = dest
        }
      }

      const errorReasons = new Map<string, number>()
      const updates: { id: number; mileage: number }[] = []

      // Sequential — not concurrent. ORS free tier allows ~40 req/min across
      // geocoding + routing combined. Firing all legs at once reliably hits that
      // limit and returns errors for most of the batch. Processing one at a time
      // with a small pause keeps us well within limits.
      for (const { id, origin, dest } of legs) {
        if (origin.toLowerCase() === dest.toLowerCase()) {
          updates.push({ id, mileage: 0 })
          continue
        }
        const result = await window.api.maps.distance(origin, dest)
        if ('error' in result) {
          errorReasons.set(result.error, (errorReasons.get(result.error) ?? 0) + 1)
        } else {
          updates.push({ id, mileage: Math.round(result.miles * 10) / 10 })
        }
        // 200ms between calls — geocode cache in main process means repeat
        // addresses (e.g. the LLC office used as origin every day) cost 0 extra
        // API calls, so this delay is only paid for genuinely new addresses.
        await new Promise(r => setTimeout(r, 200))
      }

      await Promise.all(updates.map(({ id, mileage }) => window.api.events.updateMileage(id, mileage)))

      if (updates.length > 0) {
        const updateMap = new Map(updates.map(({ id, mileage }) => [id, mileage]))
        setEvents((prev) => prev.map((e) => updateMap.has(e.id) ? { ...e, mileage: updateMap.get(e.id)! } : e))
        setMileageInputs((prev) => {
          const next = { ...prev }
          for (const { id, mileage } of updates) next[id] = String(mileage)
          return next
        })
        const updatedIds = new Set(updates.map((u) => u.id))
        setAutoCalced(updatedIds)
        setTimeout(() => setAutoCalced(new Set()), 4000)
      }

      const noLocation = matched.length - [...byDate.values()].reduce((s, evs) => s + evs.filter(e => (e.location ?? '').trim()).length, 0)
      const failed = [...errorReasons.values()].reduce((s, n) => s + n, 0)
      const parts: string[] = []
      if (updates.length > 0) parts.push(`Updated ${updates.length} appointment${updates.length !== 1 ? 's' : ''}`)
      if (failed > 0) {
        const reasons = [...errorReasons.entries()].map(([r, n]) => `${n}× ${r}`).join(', ')
        parts.push(`${failed} failed (${reasons})`)
      }
      if (noLocation > 0) parts.push(`${noLocation} skipped (no calendar location)`)
      setAutoCalcMsg(parts.length > 0 ? parts.join(' · ') : 'No appointments with location data found.')
    } catch (err) {
      setAutoCalcMsg(parseApiError(err).message)
    } finally {
      setAutoCalcing(false)
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-6">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Mileage Entry</h2>
        <p className="text-sm text-[#9d9180]">
          Enter miles driven to each appointment. Saves automatically when you leave the field.
        </p>
      </div>

      {/* Month nav */}
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={prevMonth}
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500 text-lg leading-none"
        >
          ‹
        </button>
        <span className="text-sm font-semibold text-gray-800 w-36 text-center">
          {MONTH_NAMES[month - 1]} {year}
        </span>
        <button
          onClick={nextMonth}
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500 text-lg leading-none"
        >
          ›
        </button>
        <div className="ml-auto flex items-center gap-3">
          {autoCalcMsg && (
            <span className="text-xs text-gray-500">{autoCalcMsg}</span>
          )}
          <button
            onClick={handleAutoCalc}
            disabled={autoCalcing || matched.length === 0}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-full hover:bg-blue-100 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {autoCalcing ? 'Calculating…' : 'Auto-calculate mileage'}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : matched.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-sm">No matched appointments this month.</p>
          <p className="text-xs mt-1">
            Sync your calendar and add clients to see appointments here.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Date
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Time
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Client
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Location
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Miles
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {matched.map((ev) => {
                  const start = new Date(ev.start_time)
                  const end = new Date(ev.end_time)
                  const dateStr = new Date(ev.date + 'T00:00:00').toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric'
                  })
                  const timeStr = `${fmtTime(start)} – ${fmtTime(end)}`
                  const isSaved = saved.has(ev.id)
                  const isAutoCalced = autoCalced.has(ev.id)

                  return (
                    <tr
                      key={ev.id}
                      className="transition-colors"
                      style={isAutoCalced ? { background: '#fff7ed' } : undefined}
                    >
                      <td className="px-4 py-3 text-gray-800 whitespace-nowrap text-sm">
                        {dateStr}
                      </td>
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-xs">
                        {timeStr}
                      </td>
                      <td className="px-4 py-3 text-gray-800 text-sm">{ev.client_name}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{ev.location || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {isAutoCalced && (
                            <span className="text-xs font-medium" style={{ color: '#f97316' }}>auto</span>
                          )}
                          {isSaved && !isAutoCalced && (
                            <span className="text-xs text-green-600 font-medium">✓</span>
                          )}
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="0"
                            className="w-20 text-right border border-gray-200 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:border-gray-400 focus:ring-gray-100"
                            value={mileageInputs[ev.id] ?? ''}
                            onChange={(e) =>
                              setMileageInputs((prev) => ({ ...prev, [ev.id]: e.target.value }))
                            }
                            onBlur={() => handleBlur(ev)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {unmatchedCount > 0 && (
            <p className="text-xs text-gray-400 mt-3">
              {unmatchedCount} unmatched event{unmatchedCount !== 1 ? 's' : ''} this month are
              hidden. Add them as clients to include them in billing.
            </p>
          )}
        </>
      )}
    </div>
  )
}
