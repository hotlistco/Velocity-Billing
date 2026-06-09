import { getDb } from './db'

const INVOICE_PAD = 10

// Atomically increments the global counter and returns a zero-padded 10-digit string.
// The entire read-modify is wrapped in a single transaction so concurrent calls
// (including any future background scheduler) can never produce duplicates.
export function nextInvoiceNumber(): string {
  const db = getDb()

  const assign = db.transaction((): number => {
    db.prepare('UPDATE invoice_counter SET last_number = last_number + 1 WHERE id = 1').run()
    const row = db
      .prepare('SELECT last_number FROM invoice_counter WHERE id = 1')
      .get() as { last_number: number }
    return row.last_number
  })

  const n = assign()
  return String(n).padStart(INVOICE_PAD, '0')
}

// Peeks at the next number without consuming it — useful for previews.
// Do NOT use this to pre-assign a number; call nextInvoiceNumber() at commit time.
export function peekNextInvoiceNumber(): string {
  const row = getDb()
    .prepare('SELECT last_number FROM invoice_counter WHERE id = 1')
    .get() as { last_number: number }
  return String(row.last_number + 1).padStart(INVOICE_PAD, '0')
}
