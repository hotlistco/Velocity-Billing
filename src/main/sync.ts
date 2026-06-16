import { getDb } from './db'
import { fetchCalendarEvents } from './calendar'
import type { Client, Config, District, SyncResult } from '../shared/types'

// ---------------------------------------------------------------------------
// Event title parsing
//
// Convention:
//   (District Name) Client Name
//   (District Name) Client Name - ABSENT
//
// The content inside the leading (...) identifies the district.
// Everything after it is the client name.
// If no (...) prefix is present, district is inferred from the client record.
// ---------------------------------------------------------------------------

interface ParsedTitle {
  clientName: string
  districtName: string | null
  absent: boolean
}

function parseTitle(title: string): ParsedTitle {
  // Extract leading (District Name)
  const prefixMatch = title.match(/^\(([^)]+)\)\s*/)
  const districtName = prefixMatch ? prefixMatch[1].trim() : null
  const remainder = prefixMatch ? title.slice(prefixMatch[0].length) : title

  // Split remainder on any dash for ABSENT detection
  const parts = remainder
    .split(/\s*-\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
  const clientName = parts[0] ?? ''
  const absent = parts.slice(1).some((p) => p.toUpperCase() === 'ABSENT')

  return { clientName, districtName, absent }
}

// ---------------------------------------------------------------------------
// Main sync
// ---------------------------------------------------------------------------

export async function syncCalendar(): Promise<SyncResult> {
  const db = getDb()

  const config = db.prepare('SELECT * FROM config WHERE id = 1').get() as Config
  const clients = db.prepare('SELECT * FROM clients').all() as Client[]
  const districts = db.prepare('SELECT * FROM districts').all() as District[]

  const norm = (s: string): string => s.trim().toLowerCase()

  const clientByName = new Map(clients.map((c) => [c.name, c]))
  const clientByNorm = new Map(clients.map((c) => [norm(c.name), c]))
  const districtByName = new Map(districts.map((d) => [d.name, d]))
  const districtByNorm = new Map(districts.map((d) => [norm(d.name), d]))
  const districtById = new Map(districts.map((d) => [d.id, d]))

  const findClient = (name: string) => clientByName.get(name) ?? clientByNorm.get(norm(name)) ?? null
  const findDistrict = (name: string) => districtByName.get(name) ?? districtByNorm.get(norm(name)) ?? null

  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)

  const rawEvents = await fetchCalendarEvents(config.calendar_id, monthStart, monthEnd)

  const unmatched = new Set<string>()
  const unmatchedDistricts = new Set<string>()
  const errors: string[] = []

  const upsert = db.prepare(`
    INSERT INTO events (
      google_event_id, date, start_time, end_time, duration_hours,
      location, client_name, client_id, district_id, reason,
      absent, mileage, billed_hours, billed_amount
    ) VALUES (
      @google_event_id, @date, @start_time, @end_time, @duration_hours,
      @location, @client_name, @client_id, @district_id, @reason,
      @absent, 0, @billed_hours, @billed_amount
    )
    ON CONFLICT(google_event_id) DO UPDATE SET
      date           = excluded.date,
      start_time     = excluded.start_time,
      end_time       = excluded.end_time,
      duration_hours = excluded.duration_hours,
      location       = excluded.location,
      client_name    = excluded.client_name,
      client_id      = excluded.client_id,
      district_id    = excluded.district_id,
      reason         = excluded.reason,
      absent         = MAX(excluded.absent, events.absent),
      billed_hours   = excluded.billed_hours,
      billed_amount  = excluded.billed_amount
      -- mileage intentionally omitted: preserves manual entries on re-sync
      -- absent uses MAX so a locally-set absent=1 is never silently reset to 0 by a sync
  `)

  let synced = 0
  let deleted = 0

  const monthStartStr = monthStart.toISOString().slice(0, 10)
  const monthEndStr   = monthEnd.toISOString().slice(0, 10)
  const returnedIds   = rawEvents.map((e) => e.id)

  const runAll = db.transaction(() => {
    for (const raw of rawEvents) {
      try {
        const start = new Date(raw.startDateTime)
        const end = new Date(raw.endDateTime)
        const durationHours = (end.getTime() - start.getTime()) / 3_600_000

        const { clientName, districtName, absent } = parseTitle(raw.summary)

        // Resolve district: from title's (...) first, fall back to client's district
        let resolvedDistrictId: number | null = null
        if (districtName !== null) {
          const district = findDistrict(districtName)
          if (district) {
            resolvedDistrictId = district.id
          } else {
            unmatchedDistricts.add(districtName)
          }
        }

        // Resolve client
        const client = findClient(clientName)
        if (!client) {
          if (districtName !== null) unmatched.add(clientName)
        }

        const districtId = resolvedDistrictId ?? client?.district_id ?? null

        const billedHours = durationHours
        let billedAmount = 0
        const effectiveDistrictId = resolvedDistrictId ?? client?.district_id ?? null
        const effectiveDistrict = effectiveDistrictId ? districtById.get(effectiveDistrictId) : null
        if (client && effectiveDistrict) {
          const rate = absent
            ? effectiveDistrict.billing_rate * (config.absentee_rate_percent / 100)
            : effectiveDistrict.billing_rate
          billedAmount = durationHours * rate
        }

        upsert.run({
          google_event_id: raw.id,
          date: start.toISOString().slice(0, 10),
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          duration_hours: round2(durationHours),
          location: raw.location,
          client_name: clientName,
          client_id: client?.id ?? null,
          district_id: districtId,
          reason: raw.description.split('\n')[0].trim(),
          absent: absent ? 1 : 0,
          billed_hours: round2(billedHours),
          billed_amount: round2(billedAmount)
        })

        synced++
      } catch (err) {
        errors.push(`"${raw.summary}": ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    // Remove local events in this month that no longer appear in Google Calendar.
    // Absent events (absent = 1) are preserved regardless — they are billing records
    // for appointments that were scheduled but missed, and must survive calendar changes
    // (e.g. events cancelled, response status changed, or attendee filter exclusions).
    if (returnedIds.length > 0) {
      const placeholders = returnedIds.map(() => '?').join(',')
      const result = db
        .prepare(`DELETE FROM events WHERE date >= ? AND date <= ? AND absent = 0 AND google_event_id NOT IN (${placeholders})`)
        .run(monthStartStr, monthEndStr, ...returnedIds)
      deleted = result.changes
    } else {
      const result = db
        .prepare(`DELETE FROM events WHERE date >= ? AND date <= ? AND absent = 0`)
        .run(monthStartStr, monthEndStr)
      deleted = result.changes
    }
  })

  runAll()

  db.prepare('UPDATE config SET last_run_timestamp = ? WHERE id = 1').run(
    new Date().toISOString()
  )

  return {
    synced,
    deleted,
    unmatched: [...unmatched],
    unmatchedDistricts: [...unmatchedDistricts],
    errors
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
