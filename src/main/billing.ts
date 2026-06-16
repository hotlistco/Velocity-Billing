import { getDb } from './db'
import type {
  BillingLineItem,
  ClientSubtotal,
  DistrictMonthlySummary,
  BillingMonth
} from '../shared/types'

export type { BillingLineItem, ClientSubtotal, DistrictMonthlySummary, BillingMonth }

interface EventRow {
  id: number
  date: string
  start_time: string
  end_time: string
  duration_hours: number
  location: string
  client_name: string
  client_id: number | null
  reason: string
  absent: number
  mileage: number
  canonical_client_name: string | null
}

export function computeDistrictMonthlySummary(
  districtId: number,
  startDate: string,
  endDate: string
): DistrictMonthlySummary | null {
  const db = getDb()

  const district = db.prepare('SELECT * FROM districts WHERE id = ?').get(districtId) as
    | { id: number; name: string; address: string; billing_contact: string; billing_rate: number }
    | undefined
  if (!district) return null

  const config = db
    .prepare('SELECT absentee_rate_percent FROM config WHERE id = 1')
    .get() as { absentee_rate_percent: number } | undefined
  const absenteeRate = config?.absentee_rate_percent ?? 50

  const rows = db
    .prepare(
      `SELECT
        e.id, e.date, e.start_time, e.end_time, e.duration_hours,
        e.location, e.client_name, e.client_id, e.reason, e.absent, e.mileage,
        c.name AS canonical_client_name
      FROM events e
      LEFT JOIN clients c ON e.client_id = c.id
      WHERE e.district_id = ? AND e.date BETWEEN ? AND ?
      ORDER BY e.date, e.start_time, COALESCE(c.name, e.client_name)`
    )
    .all(districtId, startDate, endDate) as EventRow[]

  if (rows.length === 0) return null

  // Keyed by client_id when matched, or by the raw calendar client_name when
  // an event's client never matched a clients row (typo'd/deleted client).
  // LEFT JOIN (rather than the previous INNER JOIN) so unmatched events —
  // including absent ones — still land on the invoice instead of being
  // silently dropped.
  const clientMap = new Map<number | string, ClientSubtotal>()

  for (const row of rows) {
    const hours = row.duration_hours
    const rawAmount = row.absent
      ? hours * district.billing_rate * (absenteeRate / 100)
      : hours * district.billing_rate
    const amount = round2(rawAmount)

    const item: BillingLineItem = {
      event_id: row.id,
      date: row.date,
      start_time: row.start_time,
      end_time: row.end_time,
      client_id: row.client_id,
      client_name: row.client_name,
      location: row.location,
      reason: row.reason,
      hours,
      absent: row.absent === 1,
      mileage: row.mileage,
      amount
    }

    const key = row.client_id ?? `unmatched:${row.client_name}`
    if (!clientMap.has(key)) {
      clientMap.set(key, {
        client_id: row.client_id,
        client_name: row.canonical_client_name ?? row.client_name,
        total_hours: 0,
        total_mileage: 0,
        total_amount: 0,
        line_items: []
      })
    }

    const sub = clientMap.get(key)!
    sub.total_hours = round2(sub.total_hours + hours)
    sub.total_mileage = round2(sub.total_mileage + row.mileage)
    sub.total_amount = round2(sub.total_amount + amount)
    sub.line_items.push(item)
  }

  const clients = Array.from(clientMap.values())

  return {
    district_id: district.id,
    district_name: district.name,
    district_address: district.address,
    billing_contact: district.billing_contact,
    start_date: startDate,
    end_date: endDate,
    clients,
    grand_total_hours: round2(clients.reduce((s, c) => s + c.total_hours, 0)),
    grand_total_mileage: round2(clients.reduce((s, c) => s + c.total_mileage, 0)),
    grand_total_amount: round2(clients.reduce((s, c) => s + c.total_amount, 0))
  }
}

export function getAvailableBillingMonths(): BillingMonth[] {
  const db = getDb()
  return db
    .prepare(
      `SELECT DISTINCT
        CAST(strftime('%Y', e.date) AS INTEGER) AS year,
        CAST(strftime('%m', e.date) AS INTEGER) AS month,
        d.id AS district_id,
        d.name AS district_name
      FROM events e
      LEFT JOIN clients c ON e.client_id = c.id
      JOIN districts d ON e.district_id = d.id
      ORDER BY year DESC, month DESC, d.name`
    )
    .all() as BillingMonth[]
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
