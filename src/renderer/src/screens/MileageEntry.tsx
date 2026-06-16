import { useState, useEffect, useCallback, useMemo, Fragment } from 'react'
import type { CalendarEvent, District } from '../../../shared/types'
import { parseApiError } from '../utils/errors'

const SUPPORT_EMAIL = 'a.lindholm@hotlistco.com'

type ErrorKey = 'no-api-key' | 'origin' | 'dest' | 'wrong-loc' | 'no-route' | 'route-api' | 'network'

interface AutoCalcResult {
  updated: number
  noLocation: number
  errors: { key: ErrorKey; count: number }[]
  outerError: string | null   // network / unexpected — replaces everything else
}

function categorizeError(msg: string): ErrorKey {
  if (msg.includes('No API key'))          return 'no-api-key'
  if (msg.includes('origin not found'))    return 'origin'
  if (msg.includes('destination not found')) return 'dest'
  if (msg.includes('wrong location'))      return 'wrong-loc'
  if (msg === 'Route: no route found')     return 'no-route'
  if (msg.startsWith('Route:'))            return 'route-api'
  return 'network'
}

const ERROR_GUIDANCE: Record<ErrorKey, { title: string; fix: string; contactSupport?: boolean }> = {
  'no-api-key': {
    title: 'Maps API key is not set up.',
    fix: 'Go to Billing Configuration in the left menu and paste your OpenRouteService API key into the Maps API Key field.',
  },
  'origin': {
    title: 'Your office address couldn\'t be found on the map.',
    fix: 'Go to LLC Info in the left menu and make sure your address is a full street address — for example: 123 Main St, Springfield, IL 62701.',
  },
  'dest': {
    title: 'One or more appointment locations couldn\'t be found on the map.',
    fix: 'Open Google Calendar and find the affected appointments. Add a full street address in the Location field of each event, then run Auto-calculate again.',
  },
  'wrong-loc': {
    title: 'A calculated route came out unusually long — the calendar location may be too vague.',
    fix: 'Open Google Calendar and replace any abbreviated locations (like a school name only) with the full street address. Then run Auto-calculate again.',
  },
  'no-route': {
    title: 'No driving route could be found between two locations.',
    fix: 'This sometimes happens with locations that aren\'t reachable by car (e.g. a P.O. box or an address on a private road). Enter those miles manually in the table.',
  },
  'route-api': {
    title: 'The mapping service returned an unexpected error.',
    fix: 'Wait a minute and try again. If it keeps happening, contact support.',
    contactSupport: true,
  },
  'network': {
    title: 'Auto-calculate couldn\'t reach the mapping service.',
    fix: 'Check your internet connection and try again. If the problem continues, contact support.',
    contactSupport: true,
  },
}

function AutoCalcResultCard({ result, onDismiss }: { result: AutoCalcResult; onDismiss: () => void }): JSX.Element {
  const hasErrors = result.outerError !== null || result.errors.length > 0

  return (
    <div className="mt-4 border rounded-xl overflow-hidden" style={{ borderColor: hasErrors ? '#fca5a5' : '#bbf7d0' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5" style={{ background: hasErrors ? '#fef2f2' : '#f0fdf4' }}>
        <div className="flex items-center gap-2">
          {result.updated > 0 && (
            <span className="text-xs font-semibold text-green-700">
              Updated {result.updated} appointment{result.updated !== 1 ? 's' : ''}.
            </span>
          )}
          {result.updated === 0 && !hasErrors && (
            <span className="text-xs font-semibold text-gray-500">No appointments with location data found.</span>
          )}
        </div>
        <button onClick={onDismiss} className="text-xs text-gray-400 hover:text-gray-600 ml-4 shrink-0">Dismiss</button>
      </div>

      {/* Error guidance blocks */}
      {result.outerError && (
        <div className="px-4 py-3 border-t border-red-100 bg-white">
          <p className="text-xs font-semibold text-red-700 mb-0.5">Couldn't connect to the mapping service.</p>
          <p className="text-xs text-gray-600">Check your internet connection and try again. If the problem continues, email{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-blue-600 underline">{SUPPORT_EMAIL}</a>.
          </p>
        </div>
      )}

      {result.errors.map(({ key, count }) => {
        const g = ERROR_GUIDANCE[key]
        return (
          <div key={key} className="px-4 py-3 border-t border-red-100 bg-white">
            <p className="text-xs font-semibold text-red-700 mb-0.5">
              {count > 1 ? `${count} appointments — ` : ''}{g.title}
            </p>
            <p className="text-xs text-gray-600">
              {g.fix}
              {g.contactSupport && (
                <> Email us at{' '}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="text-blue-600 underline">{SUPPORT_EMAIL}</a>.
                </>
              )}
            </p>
          </div>
        )
      })}

      {/* Skipped / no-location note */}
      {result.noLocation > 0 && (
        <div className="px-4 py-3 border-t border-gray-100 bg-white">
          <p className="text-xs font-semibold text-amber-700 mb-0.5">
            {result.noLocation} appointment{result.noLocation !== 1 ? 's' : ''} skipped — no location on the calendar event.
          </p>
          <p className="text-xs text-gray-600">
            Open Google Calendar, find those appointments, and add the meeting address in the Location field. Then run Auto-calculate again.
          </p>
        </div>
      )}
    </div>
  )
}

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
  const [districts, setDistricts] = useState<District[]>([])
  const [loading, setLoading] = useState(true)
  const [mileageInputs, setMileageInputs] = useState<Record<number, string>>({})
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [autoCalcing, setAutoCalcing] = useState(false)
  const [autoCalcResult, setAutoCalcResult] = useState<AutoCalcResult | null>(null)
  const [autoCalced, setAutoCalced] = useState<Set<number>>(new Set())
  const [showLocation, setShowLocation] = useState(false)
  const [sortKey, setSortKey] = useState<'date' | 'client' | 'district'>('date')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [absentUpdating, setAbsentUpdating] = useState<Set<number>>(new Set())
  const [absentErrors, setAbsentErrors] = useState<Record<number, string>>({})

  const districtName = (id: number | null): string =>
    districts.find(d => d.id === id)?.name ?? '—'

  const handleSortMileage = (key: 'date' | 'client' | 'district'): void => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const mileageSortArrow = (key: 'date' | 'client' | 'district'): string =>
    sortKey !== key ? '↕' : sortDir === 'asc' ? '↑' : '↓'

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
  useEffect(() => { window.api.districts.list().then(setDistricts) }, [])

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
    await window.api.events.updateMileage(ev.id, val, true)
    setEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, mileage: val, mileage_locked: 1 } : e)))
    setSaved((prev) => new Set([...prev, ev.id]))
    setTimeout(() => {
      setSaved((prev) => { const n = new Set(prev); n.delete(ev.id); return n })
    }, 2000)
  }

  const handleUnlock = async (ev: CalendarEvent): Promise<void> => {
    await window.api.events.updateMileage(ev.id, ev.mileage, false)
    setEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, mileage_locked: 0 } : e)))
  }

  const handleAbsent = async (ev: CalendarEvent): Promise<void> => {
    const newAbsent = ev.absent === 0
    setAbsentUpdating(prev => new Set([...prev, ev.id]))
    setAbsentErrors(prev => { const n = { ...prev }; delete n[ev.id]; return n })
    // Optimistic update
    setEvents(prev => prev.map(e => e.id === ev.id ? { ...e, absent: newAbsent ? 1 : 0 } : e))
    const res = await window.api.events.setAbsent(ev.id, newAbsent)
    setAbsentUpdating(prev => { const n = new Set(prev); n.delete(ev.id); return n })
    if (!res.calendarUpdated && res.calendarError) {
      setAbsentErrors(prev => ({ ...prev, [ev.id]: res.calendarError! }))
    }
  }

  const matched = events.filter((e) => e.client_id !== null)
  const unmatchedCount = events.length - matched.length

  const fmtGroupDate = (d: string): string =>
    new Date(d + 'T00:00:00').toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric'
    })

  const sortedMatched = useMemo(() => [...matched].sort((a, b) => {
    let av: string, bv: string
    if (sortKey === 'date') {
      av = a.date + a.start_time; bv = b.date + b.start_time
    } else if (sortKey === 'client') {
      av = a.client_name; bv = b.client_name
    } else {
      av = districtName(a.district_id); bv = districtName(b.district_id)
    }
    return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
  }), [matched, sortKey, sortDir, districts])

  const groupedMatched = useMemo(() => {
    const getKey = (ev: CalendarEvent): string => {
      if (sortKey === 'date') return ev.date
      if (sortKey === 'district') return districtName(ev.district_id)
      return ev.client_name
    }
    const getLabel = (key: string): string =>
      sortKey === 'date' ? fmtGroupDate(key) : key

    const groups: { key: string; label: string; events: CalendarEvent[] }[] = []
    for (const ev of sortedMatched) {
      const key = getKey(ev)
      if (!groups.length || groups[groups.length - 1].key !== key) {
        groups.push({ key, label: getLabel(key), events: [ev] })
      } else {
        groups[groups.length - 1].events.push(ev)
      }
    }
    return groups
  }, [sortedMatched, sortKey, districts])

  const handleAutoCalc = async (): Promise<void> => {
    setAutoCalcing(true)
    setAutoCalcResult(null)
    try {
      const llc = await window.api.llc.get()
      const officeAddress = llc.address.replace(/\n/g, ', ').trim()

      if (!officeAddress) {
        setAutoCalcResult({
          updated: 0, noLocation: 0,
          errors: [{ key: 'origin', count: 1 }],
          outerError: null,
        })
        return
      }

      const byDate = new Map<string, CalendarEvent[]>()
      for (const ev of matched) {
        const arr = byDate.get(ev.date) ?? []
        arr.push(ev)
        byDate.set(ev.date, arr)
      }

      // Build legs — carry the last known location forward so gaps don't break the chain.
      // Locked (manually edited) events are skipped for calculation but their location is
      // still used as the origin for the next unlocked event so the chain stays accurate.
      // The final leg of each day is the return trip back to the office.
      const legs: { id: number; origin: string; dest: string }[] = []
      for (const dayEvents of byDate.values()) {
        const sorted = [...dayEvents].sort((a, b) => a.start_time.localeCompare(b.start_time))
        let lastKnownOrigin = officeAddress
        let lastUnlockedWithLocation: { id: number; location: string } | null = null
        for (const ev of sorted) {
          const dest = (ev.location ?? '').trim()
          if (!dest) continue
          if (!ev.mileage_locked) {
            legs.push({ id: ev.id, origin: lastKnownOrigin, dest })
            lastUnlockedWithLocation = { id: ev.id, location: dest }
          }
          lastKnownOrigin = dest  // always advance, even past locked events
        }
        // Return trip: from final day location → office, attributed to last unlocked event
        if (lastUnlockedWithLocation && lastKnownOrigin.toLowerCase() !== officeAddress.toLowerCase()) {
          legs.push({ id: lastUnlockedWithLocation.id, origin: lastKnownOrigin, dest: officeAddress })
        }
      }

      const errorCounts = new Map<ErrorKey, number>()
      // Accumulate miles per event — the last event of each day has two legs
      // (outbound + return trip) that must be summed, not overwritten.
      const mileageAccum = new Map<number, number>()

      // Sequential — not concurrent. ORS free tier allows ~40 req/min across
      // geocoding + routing combined. Firing all legs at once reliably hits that
      // limit and returns errors for most of the batch.
      for (const { id, origin, dest } of legs) {
        if (origin.toLowerCase() === dest.toLowerCase()) {
          if (!mileageAccum.has(id)) mileageAccum.set(id, 0)
          continue
        }
        const result = await window.api.maps.distance(origin, dest)
        if ('error' in result) {
          const key = categorizeError(result.error)
          errorCounts.set(key, (errorCounts.get(key) ?? 0) + 1)
        } else {
          const miles = Math.round(result.miles * 10) / 10
          mileageAccum.set(id, (mileageAccum.get(id) ?? 0) + miles)
        }
        // 200ms between calls — geocode cache means repeat addresses cost 0 extra calls
        await new Promise(r => setTimeout(r, 200))
      }

      const updates = [...mileageAccum.entries()].map(([id, mileage]) => ({
        id, mileage: Math.round(mileage * 10) / 10
      }))

      await Promise.all(updates.map(({ id, mileage }) => window.api.events.updateMileage(id, mileage, false)))

      if (updates.length > 0) {
        const updateMap = new Map(updates.map(({ id, mileage }) => [id, mileage]))
        setEvents((prev) => prev.map((e) => updateMap.has(e.id) ? { ...e, mileage: updateMap.get(e.id)!, mileage_locked: 0 } : e))
        setMileageInputs((prev) => {
          const next = { ...prev }
          for (const { id, mileage } of updates) next[id] = String(mileage)
          return next
        })
        setAutoCalced(new Set(updates.map((u) => u.id)))
        setTimeout(() => setAutoCalced(new Set()), 4000)
      }

      const noLocation = matched.length - [...byDate.values()].reduce(
        (s, evs) => s + evs.filter(e => (e.location ?? '').trim()).length, 0
      )

      setAutoCalcResult({
        updated: updates.length,
        noLocation,
        errors: [...errorCounts.entries()].map(([key, count]) => ({ key, count })),
        outerError: null,
      })
    } catch (err) {
      setAutoCalcResult({ updated: 0, noLocation: 0, errors: [], outerError: parseApiError(err).message })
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
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setShowLocation(v => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap ${
              showLocation
                ? 'text-gray-700 bg-gray-100 border-gray-300'
                : 'text-gray-500 bg-white border-gray-200 hover:bg-gray-50'
            }`}
          >
            {showLocation ? 'Hide location' : 'Show location'}
          </button>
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
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSortMileage('date')} className="flex items-center gap-1 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-700 transition-colors">
                      Date <span className="opacity-50">{mileageSortArrow('date')}</span>
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Time
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSortMileage('client')} className="flex items-center gap-1 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-700 transition-colors">
                      Client <span className="opacity-50">{mileageSortArrow('client')}</span>
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSortMileage('district')} className="flex items-center gap-1 text-xs font-semibold text-gray-500 uppercase tracking-wide hover:text-gray-700 transition-colors">
                      District <span className="opacity-50">{mileageSortArrow('district')}</span>
                    </button>
                  </th>
                  {showLocation && (
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Location
                    </th>
                  )}
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Status
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    Miles
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedMatched.map(({ key, label, events: groupEvents }, groupIdx) => (
                  <Fragment key={key}>
                    {/* Group separator row */}
                    <tr>
                      <td
                        colSpan={showLocation ? 7 : 6}
                        className={groupIdx === 0 ? '' : 'pt-1'}
                        style={{ padding: 0 }}
                      >
                        <div
                          className={`flex items-center justify-between px-4 py-2 ${groupIdx > 0 ? 'border-t-2 border-gray-200' : 'border-t border-gray-100'}`}
                          style={{ background: '#f9f7f5', borderLeft: '3px solid #c0845a' }}
                        >
                          <span className="text-xs font-semibold text-gray-700 tracking-wide">{label}</span>
                          <span className="text-xs text-gray-400">
                            {groupEvents.length} appointment{groupEvents.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Data rows for this group */}
                    {groupEvents.map((ev) => {
                      const start = new Date(ev.start_time)
                      const end = new Date(ev.end_time)
                      const dateStr = new Date(ev.date + 'T00:00:00').toLocaleDateString('en-US', {
                        weekday: 'short', month: 'short', day: 'numeric'
                      })
                      const timeStr = `${fmtTime(start)} – ${fmtTime(end)}`
                      const isSaved = saved.has(ev.id)
                      const isAutoCalced = autoCalced.has(ev.id)
                      const isAbsent = ev.absent === 1
                      const isAbsentUpdating = absentUpdating.has(ev.id)
                      const absentError = absentErrors[ev.id]

                      return (
                        <tr
                          key={ev.id}
                          className="border-t border-gray-100 transition-colors"
                          style={isAbsent ? { background: '#fef9f0' } : isAutoCalced ? { background: '#fff7ed' } : undefined}
                        >
                          <td className="px-4 py-3 text-gray-800 whitespace-nowrap text-sm">{dateStr}</td>
                          <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-xs">{timeStr}</td>
                          <td className="px-4 py-3 text-gray-800 text-sm">{ev.client_name}</td>
                          <td className="px-4 py-3 text-gray-600 text-sm">{districtName(ev.district_id)}</td>
                          {showLocation && (
                            <td className="px-4 py-3 text-gray-400 text-xs">{ev.location || '—'}</td>
                          )}
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1 items-start">
                              <button
                                onClick={() => handleAbsent(ev)}
                                disabled={isAbsentUpdating}
                                className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors disabled:opacity-50 whitespace-nowrap ${
                                  isAbsent
                                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                    : 'text-gray-400 border border-gray-200 hover:border-amber-300 hover:text-amber-700 hover:bg-amber-50'
                                }`}
                              >
                                {isAbsentUpdating ? '…' : isAbsent ? 'Absent ✓' : 'Mark absent'}
                              </button>
                              {absentError && (
                                <span className="text-[10px] text-red-500 leading-tight max-w-[120px]">
                                  Calendar not updated
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              {ev.mileage_locked === 1 && (
                                <button
                                  onClick={() => handleUnlock(ev)}
                                  title="Manually edited — click to allow auto-calculate"
                                  className="text-amber-400 hover:text-gray-400 transition-colors"
                                >
                                  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M12 1C8.676 1 6 3.676 6 7v1H4v15h16V8h-2V7c0-3.324-2.676-6-6-6zm0 2c2.276 0 4 1.724 4 4v1H8V7c0-2.276 1.724-4 4-4zm0 9a2 2 0 110 4 2 2 0 010-4z"/>
                                  </svg>
                                </button>
                              )}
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
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {unmatchedCount > 0 && (
            <p className="text-xs text-gray-400 mt-3">
              {unmatchedCount} unmatched event{unmatchedCount !== 1 ? 's' : ''} this month are
              hidden. Add them as clients to include them in billing.
            </p>
          )}

          {autoCalcResult && (
            <AutoCalcResultCard
              result={autoCalcResult}
              onDismiss={() => setAutoCalcResult(null)}
            />
          )}
        </>
      )}

      {/* Show result card even when matched.length === 0 (e.g. no-api-key before any events) */}
      {matched.length === 0 && autoCalcResult && (
        <AutoCalcResultCard
          result={autoCalcResult}
          onDismiss={() => setAutoCalcResult(null)}
        />
      )}
    </div>
  )
}
