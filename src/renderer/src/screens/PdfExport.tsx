import { useState, useEffect } from 'react'
import type { District, Client, PdfResult, MiscCharge } from '../../../shared/types'
import { parseApiError } from '../utils/errors'
import SendPanel from './SendPanel'

interface LastParams {
  districtId: number
  districtName: string
  startDate: string
  endDate: string
  invoiceNumber: string
}

interface PreviewRow {
  event_id: number
  date: string
  start_time: string
  end_time: string
  client_id: number | null
  client_name: string
  reason: string
  hours: number
  absent: boolean
  mileage: number
}

const LAST_KEY = 'lastPdf'

export default function PdfExport(): JSX.Element {
  const [districts, setDistricts] = useState<District[]>([])
  const [districtId, setDistrictId] = useState<number | ''>('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generatingLast, setGeneratingLast] = useState(false)
  const [result, setResult] = useState<PdfResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [last, setLast] = useState<LastParams | null>(null)
  const [llcName, setLlcName] = useState('')

  const [sendDefaults, setSendDefaults] = useState<{
    email: string
    subject: string
    body: string
  } | null>(null)

  const [invoiceNumberInput, setInvoiceNumberInput] = useState('')
  const [invoiceNumberLoading, setInvoiceNumberLoading] = useState(false)

  const [previewRows, setPreviewRows] = useState<PreviewRow[] | null>(null)
  const [previewClients, setPreviewClients] = useState<Client[]>([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({})

  const today = new Date().toISOString().split('T')[0]
  const [miscCharges, setMiscCharges] = useState<MiscCharge[]>([])

  const addCharge = (): void =>
    setMiscCharges(prev => [...prev, { description: '', amount: 0, date: today }])

  const removeCharge = (idx: number): void =>
    setMiscCharges(prev => prev.filter((_, i) => i !== idx))

  const updateCharge = (idx: number, field: keyof MiscCharge, value: string | number): void =>
    setMiscCharges(prev => prev.map((c, i) => i === idx ? { ...c, [field]: value } : c))

  useEffect(() => {
    window.api.districts.list().then(setDistricts)
    window.api.prefs.get(LAST_KEY).then(v => setLast((v as LastParams) ?? null))
    window.api.llc.get().then(llc => setLlcName(llc.name))
  }, [])

  useEffect(() => {
    if (!districtId || !startDate || !endDate) {
      setInvoiceNumberInput('')
      return
    }
    let cancelled = false
    setInvoiceNumberLoading(true)
    ;(async () => {
      try {
        const invs = await window.api.invoices.list({ districtId: Number(districtId) })
        const existing = invs.find(i => i.period_start === startDate && i.period_end === endDate)
        if (cancelled) return
        if (existing) {
          setInvoiceNumberInput(existing.invoice_number)
        } else {
          const peeked = await window.api.invoice.peek()
          if (!cancelled) setInvoiceNumberInput(peeked)
        }
      } finally {
        if (!cancelled) setInvoiceNumberLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [districtId, startDate, endDate])

  const handleDistrictChange = (val: string): void => {
    setDistrictId(val === '' ? '' : Number(val))
    setResult(null)
    setError(null)
    setPreviewRows(null)
  }

  const fmtDate = (d: string): string => {
    const [y, m, day] = d.split('-')
    return `${m}/${day}/${y}`
  }

  const buildDefaultBody = (dName: string, contact: string, start: string, end: string, invoice: string): string => {
    const greeting = contact ? `Dear ${contact},\n\n` : ''
    const sig = llcName ? `\nBest regards,\n${llcName}` : ''
    return `${greeting}Please find attached your invoice for services rendered from ${fmtDate(start)} through ${fmtDate(end)}.\n\nInvoice #: ${invoice}\nDistrict: ${dName}\n\nThank you for your continued partnership. Please don't hesitate to reach out with any questions.${sig}`
  }

  const buildSendDefaults = (dId: number, dName: string, start: string, end: string, invoice: string): void => {
    const district = districts.find(d => d.id === dId)
    setSendDefaults({
      email: district?.billing_email ?? '',
      subject: `Invoice #${invoice} — ${dName} — ${fmtDate(start)}–${fmtDate(end)}`,
      body: buildDefaultBody(dName, district?.billing_contact ?? '', start, end, invoice),
    })
  }

  const validate = (): boolean => {
    setDateError(null)
    if (!districtId) return false
    if (!startDate || !endDate) { setDateError('Please enter both a start and end date.'); return false }
    if (endDate < startDate) { setDateError('End date must be on or after start date.'); return false }
    if (!invoiceNumberInput.trim()) { setDateError('Invoice number is required.'); return false }
    return true
  }

  const runGenerate = async (dId: number, start: string, end: string, dName: string, charges: MiscCharge[] = [], invoiceNumber?: string): Promise<void> => {
    setResult(null)
    setError(null)
    setSendDefaults(null)
    try {
      const r = await window.api.pdf.generate(dId, start, end, charges, invoiceNumber)
      const params: LastParams = {
        districtId: dId,
        districtName: dName,
        startDate: start,
        endDate: end,
        invoiceNumber: r.invoiceNumber
      }
      await window.api.prefs.set(LAST_KEY, params)
      setLast(params)
      setResult(r)
      setInvoiceNumberInput(r.invoiceNumber)
      setMiscCharges([])
      setPreviewRows(null)
      buildSendDefaults(dId, dName, start, end, r.invoiceNumber)
    } catch (err) {
      setError(parseApiError(err).message)
    }
  }

  const fmtTimeRange = (start: string, end: string): string => {
    const fmt = (s: string): string =>
      new Date(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    return `${fmt(start)}–${fmt(end)}`
  }

  const fmtH = (h: number): string => (h % 1 === 0 ? h.toFixed(1) : h.toFixed(2))

  const handlePreview = async (): Promise<void> => {
    if (!validate() || !districtId) return
    setPreviewLoading(true)
    setError(null)
    setRowErrors({})
    try {
      const [summary, clientList] = await Promise.all([
        window.api.billing.summary(Number(districtId), startDate, endDate),
        window.api.clients.list(Number(districtId))
      ])
      setPreviewClients(clientList)
      const rows = (summary?.clients ?? [])
        .flatMap((c) => c.line_items)
        .sort((a, b) => {
          const d = a.date.localeCompare(b.date)
          return d !== 0 ? d : a.start_time.localeCompare(b.start_time)
        })
        .map((i) => ({
          event_id: i.event_id,
          date: i.date,
          start_time: i.start_time,
          end_time: i.end_time,
          client_id: i.client_id,
          client_name: i.client_name,
          reason: i.reason,
          hours: i.hours,
          absent: i.absent,
          mileage: i.mileage
        }))
      setPreviewRows(rows)
    } catch (err) {
      setError(parseApiError(err).message)
    } finally {
      setPreviewLoading(false)
    }
  }

  const updateRowLocal = (eventId: number, patch: Partial<PreviewRow>): void =>
    setPreviewRows((prev) => prev && prev.map((r) => (r.event_id === eventId ? { ...r, ...patch } : r)))

  const clearRowError = (eventId: number): void =>
    setRowErrors((prev) => {
      if (!(eventId in prev)) return prev
      const next = { ...prev }
      delete next[eventId]
      return next
    })

  const saveRowError = (eventId: number, err: unknown): void =>
    setRowErrors((prev) => ({ ...prev, [eventId]: parseApiError(err).message }))

  const saveReasonHours = async (row: PreviewRow): Promise<void> => {
    try {
      await window.api.events.updateDetails(row.event_id, { reason: row.reason, duration_hours: row.hours })
      clearRowError(row.event_id)
    } catch (err) {
      saveRowError(row.event_id, err)
    }
  }

  const handleClientChange = async (row: PreviewRow, newClientId: number | null): Promise<void> => {
    const client = previewClients.find((c) => c.id === newClientId)
    updateRowLocal(row.event_id, { client_id: newClientId, client_name: client?.name ?? row.client_name })
    try {
      await window.api.events.updateDetails(row.event_id, { client_id: newClientId })
      clearRowError(row.event_id)
    } catch (err) {
      saveRowError(row.event_id, err)
    }
  }

  const handleAbsentToggle = async (row: PreviewRow): Promise<void> => {
    const next = !row.absent
    updateRowLocal(row.event_id, { absent: next })
    try {
      await window.api.events.setAbsent(row.event_id, next)
      clearRowError(row.event_id)
    } catch (err) {
      saveRowError(row.event_id, err)
      updateRowLocal(row.event_id, { absent: !next })
    }
  }

  const handleMileageBlur = async (row: PreviewRow): Promise<void> => {
    try {
      await window.api.events.updateMileage(row.event_id, row.mileage, true)
      clearRowError(row.event_id)
    } catch (err) {
      saveRowError(row.event_id, err)
    }
  }

  const handleGenerate = async (): Promise<void> => {
    if (!validate() || !districtId) return
    setGenerating(true)
    const dName = districts.find(d => d.id === Number(districtId))?.name ?? ''
    await runGenerate(Number(districtId), startDate, endDate, dName, miscCharges, invoiceNumberInput.trim())
    setGenerating(false)
  }

  const handleGenerateLast = async (): Promise<void> => {
    if (!last) return
    setGeneratingLast(true)
    await runGenerate(last.districtId, last.startDate, last.endDate, last.districtName, [], last.invoiceNumber)
    setGeneratingLast(false)
  }

  const noDistricts = districts.length === 0
  const readyForInvoice = !!districtId && !!startDate && !!endDate
  const canGenerate = readyForInvoice && !!invoiceNumberInput.trim() && !generating && !invoiceNumberLoading && !previewLoading

  return (
    <div className="max-w-lg">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">PDF Export</h2>
        <p className="text-sm text-[#9d9180]">
          Generate a monthly billing PDF for a district. The invoice number is pre-filled automatically — edit it before generating if needed.
          Files are saved to{' '}
          <span className="font-mono text-xs bg-white/10 px-1 py-0.5 rounded text-[#c2cdd6]">
            ~/Documents/BillingApp/
          </span>
        </p>
      </div>

      {/* Generate Last */}
      {last && (
        <div className="mb-5 bg-white border border-gray-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-0.5">Last generated</p>
            <p className="text-sm font-medium text-gray-800 truncate">{last.districtName}</p>
            <p className="text-xs text-gray-400">
              {fmtDate(last.startDate)} – {fmtDate(last.endDate)}
              {last.invoiceNumber ? ` · #${last.invoiceNumber}` : ''}
            </p>
          </div>
          <button
            onClick={handleGenerateLast}
            disabled={generatingLast || generating}
            className="shrink-0 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
          >
            {generatingLast ? 'Generating…' : 'Generate Last'}
          </button>
        </div>
      )}

      {noDistricts && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-6 text-sm text-amber-800">
          No districts set up yet. Add districts and clients in Settings first.
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">District</label>
          <select
            value={districtId}
            onChange={(e) => handleDistrictChange(e.target.value)}
            disabled={noDistricts}
            className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 disabled:bg-gray-50 disabled:text-gray-400"
          >
            <option value="">Select a district…</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Start date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setResult(null); setDateError(null); setPreviewRows(null) }}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
            />
          </div>
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1.5">End date</label>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => { setEndDate(e.target.value); setResult(null); setDateError(null); setPreviewRows(null) }}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
            />
          </div>
        </div>
        {dateError && <p className="text-xs text-red-500">{dateError}</p>}

        {readyForInvoice && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Invoice number</label>
            <input
              type="text"
              value={invoiceNumberInput}
              onChange={e => setInvoiceNumberInput(e.target.value)}
              disabled={invoiceNumberLoading}
              placeholder={invoiceNumberLoading ? 'Loading…' : 'e.g. INV-001'}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 disabled:bg-gray-50 disabled:text-gray-400"
            />
            <p className="mt-1 text-xs text-gray-400">Auto-filled — edit before generating if you need a different number.</p>
          </div>
        )}

        {/* Miscellaneous charges */}
        <div className="border-t border-gray-100 pt-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-gray-700">Miscellaneous Charges</span>
            <button
              type="button"
              onClick={addCharge}
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
            >
              + Add charge
            </button>
          </div>

          {miscCharges.length > 0 && (
            <div className="space-y-2">
              {miscCharges.map((charge, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="date"
                    value={charge.date}
                    onChange={e => updateCharge(idx, 'date', e.target.value)}
                    className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 w-36 shrink-0"
                  />
                  <input
                    type="text"
                    placeholder="Description"
                    value={charge.description}
                    onChange={e => updateCharge(idx, 'description', e.target.value)}
                    className="flex-1 border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 min-w-0"
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={charge.amount === 0 ? '' : charge.amount}
                    onChange={e => updateCharge(idx, 'amount', parseFloat(e.target.value) || 0)}
                    className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 w-24 shrink-0 text-right"
                  />
                  <button
                    type="button"
                    onClick={() => removeCharge(idx)}
                    className="text-gray-300 hover:text-red-400 text-lg leading-none shrink-0 transition-colors"
                    aria-label="Remove charge"
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="flex justify-end pt-1 border-t border-gray-100">
                <span className="text-xs text-gray-500">
                  Subtotal:{' '}
                  <span className="font-semibold text-gray-700">
                    ${miscCharges.reduce((s, c) => s + (c.amount || 0), 0).toFixed(2)}
                  </span>
                </span>
              </div>
            </div>
          )}
        </div>

        {!previewRows && (
          <button
            onClick={handlePreview}
            disabled={!canGenerate}
            className="w-full py-2.5 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
          >
            {previewLoading ? 'Loading preview…' : 'Preview Invoice'}
          </button>
        )}
      </div>

      {/* Preview & edit line items before generating */}
      {previewRows && (
        <div className="mt-5 bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">Review line items</h3>
              <p className="text-xs text-gray-400">Fix anything that's wrong before generating the PDF.</p>
            </div>
            <button
              onClick={() => setPreviewRows(null)}
              className="text-xs text-gray-400 hover:underline shrink-0"
            >
              Back to edit
            </button>
          </div>

          {previewRows.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">No billable events found for this period.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-400 border-b border-gray-100">
                    <th className="py-1.5 px-1 font-medium">Date</th>
                    <th className="py-1.5 px-1 font-medium">Time</th>
                    <th className="py-1.5 px-1 font-medium">Client</th>
                    <th className="py-1.5 px-1 font-medium">Reason</th>
                    <th className="py-1.5 px-1 font-medium text-right">Hours</th>
                    <th className="py-1.5 px-1 font-medium text-center">Absent</th>
                    <th className="py-1.5 px-1 font-medium text-right">Miles</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row) => (
                    <tr
                      key={row.event_id}
                      className={`border-b border-gray-50 align-top ${rowErrors[row.event_id] ? 'bg-red-50' : ''}`}
                    >
                      <td className="py-1.5 px-1 whitespace-nowrap text-gray-600">{fmtDate(row.date)}</td>
                      <td className="py-1.5 px-1 whitespace-nowrap text-gray-600">
                        {fmtTimeRange(row.start_time, row.end_time)}
                      </td>
                      <td className="py-1.5 px-1">
                        <select
                          value={row.client_id ?? ''}
                          onChange={(e) =>
                            handleClientChange(row, e.target.value ? Number(e.target.value) : null)
                          }
                          className="w-32 border border-gray-200 rounded px-1 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-200"
                        >
                          <option value="">— Unmatched —</option>
                          {previewClients.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-1">
                        <input
                          type="text"
                          value={row.reason}
                          onChange={(e) => updateRowLocal(row.event_id, { reason: e.target.value })}
                          onBlur={() => saveReasonHours(row)}
                          className="w-40 border border-gray-200 rounded px-1.5 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-200"
                        />
                      </td>
                      <td className="py-1.5 px-1">
                        <input
                          type="number"
                          step="0.25"
                          value={row.hours}
                          onChange={(e) => updateRowLocal(row.event_id, { hours: parseFloat(e.target.value) || 0 })}
                          onBlur={() => saveReasonHours(row)}
                          className="w-16 border border-gray-200 rounded px-1.5 py-1 text-xs bg-white text-right focus:outline-none focus:ring-1 focus:ring-blue-200"
                        />
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        <input
                          type="checkbox"
                          checked={row.absent}
                          onChange={() => handleAbsentToggle(row)}
                        />
                      </td>
                      <td className="py-1.5 px-1">
                        <input
                          type="number"
                          step="0.1"
                          value={row.mileage}
                          onChange={(e) => updateRowLocal(row.event_id, { mileage: parseFloat(e.target.value) || 0 })}
                          onBlur={() => handleMileageBlur(row)}
                          className="w-16 border border-gray-200 rounded px-1.5 py-1 text-xs bg-white text-right focus:outline-none focus:ring-1 focus:ring-blue-200"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-gray-200 font-medium text-gray-700">
                    <td colSpan={4} className="py-2 px-1 text-right">Total</td>
                    <td className="py-2 px-1 text-right">
                      {fmtH(previewRows.filter((r) => !r.absent).reduce((s, r) => s + r.hours, 0))}
                    </td>
                    <td className="py-2 px-1 text-center">
                      {fmtH(previewRows.filter((r) => r.absent).reduce((s, r) => s + r.hours, 0))}
                    </td>
                    <td className="py-2 px-1 text-right">
                      {previewRows.reduce((s, r) => s + r.mileage, 0).toFixed(1)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {Object.keys(rowErrors).length > 0 && (
            <p className="mt-2 text-xs text-red-500">
              Some edits failed to save — check the highlighted row(s) and try again.
            </p>
          )}

          <button
            onClick={handleGenerate}
            disabled={!canGenerate || previewRows.length === 0}
            className="w-full mt-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
          >
            {generating ? 'Generating…' : 'Confirm & Generate PDF'}
          </button>
        </div>
      )}

      {/* PDF success */}
      {result && (
        <div className={`mt-4 border rounded-xl p-4 ${result.isUpdate ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
          <div className="flex items-start gap-3 mb-3">
            <svg className={`w-5 h-5 shrink-0 mt-0.5 ${result.isUpdate ? 'text-amber-600' : 'text-green-600'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${result.isUpdate ? 'text-amber-800' : 'text-green-800'}`}>
                {result.isUpdate ? 'Invoice updated' : 'PDF saved'}
              </p>
              {result.isUpdate && (
                <p className="text-xs text-amber-700 mt-0.5">
                  The existing ledger entry for this period was replaced — no duplicate was created.
                </p>
              )}
              <p className={`text-xs mt-0.5 ${result.isUpdate ? 'text-amber-600' : 'text-green-600'}`}>Invoice #{result.invoiceNumber}</p>
              <p className={`text-xs mt-0.5 font-mono break-all ${result.isUpdate ? 'text-amber-700' : 'text-green-700'}`}>{result.fileName}</p>
            </div>
          </div>
          <button
            onClick={() => window.api.shell.showInFolder(result.path)}
            className={`w-full py-2 text-sm font-medium bg-white rounded-lg transition-colors ${
              result.isUpdate
                ? 'text-amber-800 border border-amber-300 hover:bg-amber-50'
                : 'text-green-800 border border-green-300 hover:bg-green-50'
            }`}
          >
            Show in Finder
          </button>
        </div>
      )}

      {error && (
        <div className="mt-4 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          <p className="font-medium mb-1">Generation failed</p>
          <p className="text-xs">{error}</p>
        </div>
      )}

      {result && sendDefaults && (
        <SendPanel
          pdfPath={result.path}
          initialEmail={sendDefaults.email}
          initialSubject={sendDefaults.subject}
          initialBody={sendDefaults.body}
          onDismiss={() => { setResult(null); setSendDefaults(null) }}
        />
      )}
    </div>
  )
}
