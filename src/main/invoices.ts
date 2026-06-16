import { getDb } from './db'
import type { Invoice, InvoiceFilters, CreateInvoiceInput, MiscCharge } from '../shared/types'

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

const SELECT_WITH_DISTRICT = `
  SELECT
    i.id, i.invoice_number, i.district_id,
    COALESCE(d.name, '') AS district_name,
    i.period_start, i.period_end,
    i.total_amount, i.due_date,
    i.paid, i.paid_date, i.payment_method,
    i.pdf_path, i.created_at
  FROM invoices i
  LEFT JOIN districts d ON d.id = i.district_id
`

// Upsert by (district_id, period_start, period_end).
// If a record already exists for that period, updates amount/path/charges/invoice_number
// while preserving paid status.
export function upsertInvoiceRecord(
  input: CreateInvoiceInput
): { record: Invoice; isUpdate: boolean } {
  const db = getDb()
  const misc_charges = JSON.stringify(input.misc_charges ?? [])

  const existing = db
    .prepare('SELECT id FROM invoices WHERE district_id = ? AND period_start = ? AND period_end = ?')
    .get(input.district_id, input.period_start, input.period_end) as { id: number } | undefined

  if (existing) {
    db.prepare(`
      UPDATE invoices
      SET total_amount   = @total_amount,
          pdf_path       = @pdf_path,
          misc_charges   = @misc_charges,
          invoice_number = @invoice_number,
          created_at     = @created_at
      WHERE id = @id
    `).run({
      total_amount:   input.total_amount,
      pdf_path:       input.pdf_path,
      misc_charges,
      invoice_number: input.invoice_number,
      created_at:     new Date().toISOString(),
      id:             existing.id,
    })
    const row = db
      .prepare(`${SELECT_WITH_DISTRICT} WHERE i.id = ?`)
      .get(existing.id) as Invoice
    return { record: row, isUpdate: true }
  }

  const record = createInvoiceRecord(input)
  return { record, isUpdate: false }
}

export function createInvoiceRecord(input: CreateInvoiceInput): Invoice {
  const db = getDb()
  const due_date = addDays(input.period_end, 15)
  const created_at = new Date().toISOString()

  const misc_charges = JSON.stringify(input.misc_charges ?? [])
  const result = db
    .prepare(`
      INSERT INTO invoices
        (invoice_number, district_id, period_start, period_end, total_amount, due_date, paid, paid_date, pdf_path, misc_charges, created_at)
      VALUES
        (@invoice_number, @district_id, @period_start, @period_end, @total_amount, @due_date, 0, NULL, @pdf_path, @misc_charges, @created_at)
    `)
    .run({ ...input, due_date, misc_charges, created_at })

  const row = db
    .prepare(`${SELECT_WITH_DISTRICT} WHERE i.id = ?`)
    .get(result.lastInsertRowid) as Invoice
  return row
}

export function listInvoices(filters?: InvoiceFilters): Invoice[] {
  const clauses: string[] = []
  const params: Record<string, unknown> = {}

  if (filters?.districtId !== undefined) {
    clauses.push('i.district_id = @districtId')
    params.districtId = filters.districtId
  }
  if (filters?.paid !== undefined) {
    clauses.push('i.paid = @paid')
    params.paid = filters.paid ? 1 : 0
  }
  if (filters?.fromDate !== undefined) {
    clauses.push('i.period_start >= @fromDate')
    params.fromDate = filters.fromDate
  }
  if (filters?.toDate !== undefined) {
    clauses.push('i.period_end <= @toDate')
    params.toDate = filters.toDate
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const sql = `${SELECT_WITH_DISTRICT} ${where} ORDER BY i.created_at DESC`

  return getDb().prepare(sql).all(params) as Invoice[]
}

export function deleteInvoices(ids: number[]): void {
  if (ids.length === 0) return
  const placeholders = ids.map(() => '?').join(', ')
  getDb().prepare(`DELETE FROM invoices WHERE id IN (${placeholders})`).run(...ids)
}

export function setInvoicePaid(id: number, paid: boolean, paymentMethod: string | null = null): void {
  const paid_date = paid ? new Date().toISOString().split('T')[0] : null
  const payment_method = paid ? (paymentMethod ?? null) : null
  getDb()
    .prepare('UPDATE invoices SET paid = ?, paid_date = ?, payment_method = ? WHERE id = ?')
    .run(paid ? 1 : 0, paid_date, payment_method, id)
}
