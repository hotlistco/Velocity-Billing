import { getDb } from './db'
import { isAuthenticated } from './auth'
import { sendReminderEmail } from './email'

interface ReminderCandidate {
  id: number
  invoice_number: string
  total_amount: number
  due_date: string
  district_name: string
  billing_email: string
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

function fmtDate(dateStr: string): string {
  const [y, m, day] = dateStr.split('-')
  return `${m}/${day}/${y}`
}

function fmtAmount(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function buildBody(inv: ReminderCandidate): string {
  return [
    `Dear ${inv.district_name},`,
    '',
    `This is a friendly reminder that the following invoice is due in 5 days.`,
    '',
    `  Invoice Number : ${inv.invoice_number}`,
    `  Amount Due     : ${fmtAmount(inv.total_amount)}`,
    `  Due Date       : ${fmtDate(inv.due_date)}`,
    '',
    'Please remit payment at your earliest convenience. If you have already sent',
    'payment or believe this notice was sent in error, please disregard this email',
    'or contact us directly.',
    '',
    'Thank you for your continued partnership.',
  ].join('\n')
}

export async function sendDueReminders(): Promise<void> {
  if (!isAuthenticated()) return

  const today = new Date().toISOString().split('T')[0]
  const targetDue = addDays(today, 5)
  const db = getDb()

  const candidates = db.prepare(`
    SELECT
      i.id,
      i.invoice_number,
      i.total_amount,
      i.due_date,
      d.name         AS district_name,
      d.billing_email
    FROM invoices i
    JOIN districts d ON d.id = i.district_id
    WHERE i.paid = 0
      AND i.due_date = ?
      AND i.reminder_sent_at IS NULL
      AND d.billing_email != ''
  `).all(targetDue) as ReminderCandidate[]

  for (const inv of candidates) {
    const subject = `Payment Reminder: Invoice #${inv.invoice_number} — Due ${fmtDate(inv.due_date)}`
    const result = await sendReminderEmail(inv.billing_email, subject, buildBody(inv))

    if (result.success) {
      db.prepare('UPDATE invoices SET reminder_sent_at = ? WHERE id = ?')
        .run(new Date().toISOString(), inv.id)
      console.log(`[reminder] Sent to ${inv.billing_email} — invoice ${inv.invoice_number}`)
    } else {
      console.error(`[reminder] Failed for invoice ${inv.invoice_number}: ${result.error}`)
    }
  }
}
