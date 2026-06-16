import { BrowserWindow, app } from 'electron'
import { writeFileSync, mkdirSync, readFileSync, existsSync, unlinkSync } from 'fs'
import { join, extname } from 'path'
import { tmpdir } from 'os'
import { computeDistrictMonthlySummary } from './billing'
import { nextInvoiceNumber } from './invoice'
import { upsertInvoiceRecord } from './invoices'
import { getDb } from './db'
import type { DistrictMonthlySummary, PdfResult, MiscCharge } from '../shared/types'

const OUTPUT_DIR = join(app.getPath('documents'), 'BillingApp')

export async function generateDistrictPdf(
  districtId: number,
  startDate: string,
  endDate: string,
  miscCharges: MiscCharge[] = [],
  invoiceNumberOverride?: string
): Promise<PdfResult> {
  const summary = computeDistrictMonthlySummary(districtId, startDate, endDate)
  if (!summary) throw new Error('No billing data found for this district and period.')

  const db = getDb()
  const existingRow = db
    .prepare('SELECT id, invoice_number FROM invoices WHERE district_id = ? AND period_start = ? AND period_end = ?')
    .get(districtId, startDate, endDate) as { id: number; invoice_number: string } | undefined

  // For new invoices always advance the counter so peek never returns a stale value.
  // For existing invoices the counter is untouched — we're updating in place.
  // The override takes precedence over the base number in both cases.
  const baseNumber = existingRow ? existingRow.invoice_number : nextInvoiceNumber()
  const invoiceNumber = invoiceNumberOverride?.trim() || baseNumber

  const llc = db
    .prepare('SELECT * FROM llc WHERE id = 1')
    .get() as { name: string; address: string; contact: string; logo_path: string | null; header_image_path: string | null }

  const toDataUrl = (p: string | null): string | null => {
    if (!p || !existsSync(p)) return null
    try {
      const data = readFileSync(p)
      const ext = extname(p).toLowerCase().replace('.', '')
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
      return `data:${mime};base64,${data.toString('base64')}`
    } catch { return null }
  }

  const logoDataUrl = toDataUrl(llc.logo_path)
  const headerImageDataUrl = toDataUrl(llc.header_image_path)

  const districtRow = db
    .prepare('SELECT billing_rate FROM districts WHERE id = ?')
    .get(districtId) as { billing_rate: number } | undefined
  const configRow = db
    .prepare('SELECT absentee_rate_percent, mileage_rate, company_tag FROM config WHERE id = 1')
    .get() as { absentee_rate_percent: number; mileage_rate: number; company_tag: string } | undefined

  const billingRate = districtRow?.billing_rate ?? 0
  const absenteeRatePercent = configRow?.absentee_rate_percent ?? 50
  const mileageRate = configRow?.mileage_rate ?? 0
  const companyTag = configRow?.company_tag ?? ''

  // Compute total amount the same way buildHtml does, so the ledger record matches the PDF.
  const mileageCharge = Math.round(summary.grand_total_mileage * mileageRate * 100) / 100
  const miscTotal     = Math.round(miscCharges.reduce((s, c) => s + c.amount, 0) * 100) / 100
  const totalAmount   = Math.round((summary.grand_total_amount + mileageCharge + miscTotal) * 100) / 100

  mkdirSync(OUTPUT_DIR, { recursive: true })

  const safeTag = companyTag.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
  const safeDistrict = summary.district_name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
  const prefix = safeTag ? `${safeTag}_` : ''
  const fileName = `${prefix}${safeDistrict}_${startDate}_to_${endDate}.pdf`
  const outputPath = join(OUTPUT_DIR, fileName)

  const html = buildHtml(summary, llc, billingRate, absenteeRatePercent, mileageRate, invoiceNumber, logoDataUrl, headerImageDataUrl, miscCharges)

  const tmpHtml = join(tmpdir(), `billing-${Date.now()}.html`)
  writeFileSync(tmpHtml, html, 'utf-8')

  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })

  await win.loadFile(tmpHtml)

  const pdfBuffer = await win.webContents.printToPDF({
    pageSize: 'Letter',
    printBackground: true,
    marginsType: 1
  })

  win.close()
  try { unlinkSync(tmpHtml) } catch {}
  writeFileSync(outputPath, pdfBuffer)

  const { record, isUpdate } = upsertInvoiceRecord({
    invoice_number: invoiceNumber,
    district_id: districtId,
    period_start: startDate,
    period_end: endDate,
    total_amount: totalAmount,
    pdf_path: outputPath,
    misc_charges: miscCharges,
  })

  return { path: outputPath, fileName, invoiceNumber, invoiceId: record.id, isUpdate }
}

// ---------------------------------------------------------------------------
// HTML builder
// ---------------------------------------------------------------------------

function fmtDateStr(s: string): string {
  const [y, m, d] = s.split('-')
  return `${m}/${d}/${y}`
}

function buildHtml(
  summary: DistrictMonthlySummary,
  llc: { name: string; address: string; contact: string },
  billingRate: number,
  absenteeRatePercent: number,
  mileageRate: number,
  invoiceNumber: string,
  logoDataUrl: string | null = null,
  headerImageDataUrl: string | null = null,
  miscCharges: MiscCharge[] = []
): string {
  const periodDisplay = summary.start_date === summary.end_date
    ? fmtDateStr(summary.start_date)
    : `${fmtDateStr(summary.start_date)} – ${fmtDateStr(summary.end_date)}`

  const fmtH = (h: number): string => (h % 1 === 0 ? h.toFixed(1) : h.toFixed(2))

  // Flat chronological list across all clients
  const items = summary.clients
    .flatMap((c) => c.line_items)
    .sort((a, b) => {
      const d = a.date.localeCompare(b.date)
      return d !== 0 ? d : a.start_time.localeCompare(b.start_time)
    })

  const rows = items
    .map((item) => {
      const startDate = new Date(item.date + 'T00:00:00') // local midnight for date display
      const startDt = new Date(item.start_time)
      const endDt = new Date(item.end_time)
      const dateStr = fmtDate(startDate)
      const timeStr = `${fmtTime(startDt)}–${fmtTime(endDt)}`
      const hoursStr = fmtH(item.hours)
      const milesStr = item.mileage > 0 ? item.mileage.toFixed(1) : '—'
      const absentHrsStr = item.absent ? hoursStr : ''
      const reason = stripHtml(item.reason)

      return `<tr${item.absent ? ' class="absent"' : ''}>
        <td>${esc(dateStr)}</td>
        <td class="no-wrap">${esc(timeStr)}</td>
        <td>${esc(item.client_name)}</td>
        <td>${esc(reason)}</td>
        <td class="num">${item.absent ? '' : hoursStr}</td>
        <td class="center">${absentHrsStr}</td>
        <td class="num">${milesStr}</td>
      </tr>`
    })
    .join('\n')

  const grandMiles =
    summary.grand_total_mileage > 0 ? summary.grand_total_mileage.toFixed(1) : '—'

  // Calculation summary
  const regularHours = round2(items.filter((i) => !i.absent).reduce((s, i) => s + i.hours, 0))
  const absentHours = round2(items.filter((i) => i.absent).reduce((s, i) => s + i.hours, 0))

  const grandRegularHours = fmtH(regularHours)
  const grandAbsentHours = absentHours > 0 ? fmtH(absentHours) : ''
  const absentRate = billingRate * (absenteeRatePercent / 100)
  const regularAmount = round2(regularHours * billingRate)
  const absentAmount = round2(absentHours * absentRate)

  const mileageCharge = round2(summary.grand_total_mileage * mileageRate)
  const miscTotal     = round2(miscCharges.reduce((s, c) => s + c.amount, 0))
  const grandTotal    = round2(summary.grand_total_amount + mileageCharge + miscTotal)

  const calcRows: string[] = []
  if (regularHours > 0) {
    calcRows.push(`<tr>
      <td class="calc-label">Regular &nbsp;(${fmtH(regularHours)} hrs × $${billingRate.toFixed(2)}/hr)</td>
      <td class="calc-amt">$${regularAmount.toFixed(2)}</td>
    </tr>`)
  }
  if (absentHours > 0) {
    calcRows.push(`<tr>
      <td class="calc-label">Absent &nbsp;(${fmtH(absentHours)} hrs × $${billingRate.toFixed(2)}/hr × ${absenteeRatePercent}%)</td>
      <td class="calc-amt">$${absentAmount.toFixed(2)}</td>
    </tr>`)
  }
  if (summary.grand_total_mileage > 0 && mileageRate > 0) {
    calcRows.push(`<tr>
      <td class="calc-label">Mileage &nbsp;(${summary.grand_total_mileage.toFixed(1)} mi × $${mileageRate.toFixed(2)}/mi)</td>
      <td class="calc-amt">$${mileageCharge.toFixed(2)}</td>
    </tr>`)
  }
  for (const charge of miscCharges) {
    const sign = charge.amount < 0 ? '−$' : '$'
    const absAmt = Math.abs(charge.amount).toFixed(2)
    const dateLabel = charge.date ? ` &nbsp;(${esc(fmtDateStr(charge.date))})` : ''
    calcRows.push(`<tr>
      <td class="calc-label">${esc(charge.description)}${dateLabel}</td>
      <td class="calc-amt">${sign}${absAmt}</td>
    </tr>`)
  }
  const calcHtml = `
<div class="totals-row">
  <div class="footer-logo">${logoDataUrl ? `<img src="${logoDataUrl}" class="logo" alt="Logo">` : ''}</div>
  <div class="calc-box">
    <table class="calc-table">
      <tbody>${calcRows.join('\n')}</tbody>
      <tfoot>
        <tr class="calc-total">
          <td class="calc-label">Total</td>
          <td class="calc-amt">$${grandTotal.toFixed(2)}</td>
        </tr>
      </tfoot>
    </table>
  </div>
</div>`

  const llcAddressHtml = esc(llc.address || '').replace(/\n/g, '<br>')
  const districtAddressHtml = esc(summary.district_address || '').replace(/\n/g, '<br>')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @page { margin: 0.7in 0.75in; }
  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
    font-size: 10px;
    color: #111;
    line-height: 1.45;
  }

  /* ── Header ── */
  .header {
    display: grid;
    grid-template-columns: 1fr 180px 1fr;
    gap: 12px;
    align-items: start;
    padding-bottom: 14px;
    margin-bottom: 20px;
    border-bottom: 2px solid #1d3557;
  }
  .header-right { text-align: right; }
  .entity-name { font-size: 13px; font-weight: 700; margin-bottom: 4px; }
  .entity-meta { font-size: 8.5px; color: #555; line-height: 1.6; }
  .period { text-align: center; display: flex; align-items: center; justify-content: center; }
  .period-label {
    font-size: 7.5px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: #888;
    margin-bottom: 3px;
    margin-top: 8px;
  }
  .period-value { font-size: 11px; font-weight: 600; }

  /* ── Table ── */
  table { width: 100%; border-collapse: collapse; }

  thead tr { background: #1d3557; color: #fff; }
  th {
    padding: 6px 8px;
    font-size: 8px;
    font-weight: 600;
    text-align: left;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  th.num, th.center { text-align: center; }

  td {
    padding: 5px 8px;
    font-size: 9px;
    border-bottom: 1px solid #e5e5e5;
    vertical-align: top;
  }
  td.num  { text-align: right;  font-variant-numeric: tabular-nums; }
  td.center { text-align: center; }
  td.no-wrap { white-space: nowrap; }

  tbody tr:nth-child(even) { background: #f7f7f7; }
  tr.absent td { color: #777; font-style: italic; }

  /* ── Totals ── */
  tfoot td {
    padding: 7px 8px;
    font-size: 9.5px;
    font-weight: 700;
    border-top: 2px solid #111;
    border-bottom: none;
    background: #efefef;
  }

  /* keep each row together on page break */
  tr { page-break-inside: avoid; }

  /* ── Logo ── */
  .logo {
    max-height: 76px;
    max-width: 200px;
    object-fit: contain;
    display: block;
  }
  .footer-logo { margin-top: 24px; }

  /* ── Service title ── */
  .service-title {
    text-align: center;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.01em;
    margin-bottom: 14px;
  }

  /* ── Calculation summary ── */
  .totals-row {
    margin-top: 18px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
  }
  .calc-box {
    display: flex;
    justify-content: flex-end;
  }
  .calc-table {
    width: auto;
    min-width: 300px;
    border-collapse: collapse;
  }
  .calc-table td {
    padding: 3px 10px;
    font-size: 9px;
    border: none;
    background: transparent;
  }
  .calc-label { color: #444; }
  .calc-amt { text-align: right; font-variant-numeric: tabular-nums; }
  .calc-total td {
    font-weight: 700;
    font-size: 10px;
    border-top: 1.5px solid #111;
    padding-top: 6px;
  }
</style>
</head>
<body>

<div class="service-title">Teacher of the Deaf Services</div>

<div class="header">
  <div class="header-left">
    <div class="entity-name">${esc(llc.name || 'Your LLC Name')}</div>
    <div class="entity-meta">
      ${llcAddressHtml}
      ${llc.contact ? `<br>${esc(llc.contact)}` : ''}
    </div>
    <div class="period-label">Billing Period</div>
    <div class="period-value">${esc(periodDisplay)}</div>
  </div>

  <div class="period">
    ${headerImageDataUrl ? `<img src="${headerImageDataUrl}" style="max-height:80px;max-width:220px;object-fit:contain;display:block;margin:0 auto;" alt="Header">` : ''}
  </div>

  <div class="header-right">
    <div class="entity-name">${esc(summary.district_name)}</div>
    <div class="entity-meta">
      ${districtAddressHtml}
      ${summary.billing_contact ? `<br>${esc(summary.billing_contact)}` : ''}
    </div>
    ${invoiceNumber ? `<div class="period-label">Invoice</div><div class="period-value">#${esc(invoiceNumber)}</div>` : ''}
  </div>
</div>

<table>
  <thead>
    <tr>
      <th>Date</th>
      <th>Time</th>
      <th>Client</th>
      <th>Reason for Visit</th>
      <th class="num">Hours</th>
      <th class="center">Absent Hrs</th>
      <th class="num">Miles</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
  <tfoot>
    <tr>
      <td colspan="4">Total</td>
      <td class="num">${grandRegularHours}</td>
      <td class="center">${grandAbsentHours}</td>
      <td class="num">${grandMiles}</td>
    </tr>
  </tfoot>
</table>

${calcHtml}

</body>
</html>`
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function fmtDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${mm}/${dd}/${yyyy}`
}

function fmtTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
