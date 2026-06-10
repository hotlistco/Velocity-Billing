import { useState, useEffect } from 'react'
import type { District, PdfResult, MiscCharge } from '../../../shared/types'
import { parseApiError } from '../utils/errors'
import SendPanel from './SendPanel'

interface LastParams {
  districtId: number
  districtName: string
  startDate: string
  endDate: string
  invoiceNumber: string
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

  const handleDistrictChange = (val: string): void => {
    setDistrictId(val === '' ? '' : Number(val))
    setResult(null)
    setError(null)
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
    return true
  }

  const runGenerate = async (dId: number, start: string, end: string, dName: string, charges: MiscCharge[] = []): Promise<void> => {
    setResult(null)
    setError(null)
    setSendDefaults(null)
    try {
      const r = await window.api.pdf.generate(dId, start, end, charges)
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
      setMiscCharges([])
      buildSendDefaults(dId, dName, start, end, r.invoiceNumber)
    } catch (err) {
      setError(parseApiError(err).message)
    }
  }

  const handleGenerate = async (): Promise<void> => {
    if (!validate() || !districtId) return
    setGenerating(true)
    const dName = districts.find(d => d.id === Number(districtId))?.name ?? ''
    await runGenerate(Number(districtId), startDate, endDate, dName, miscCharges)
    setGenerating(false)
  }

  const handleGenerateLast = async (): Promise<void> => {
    if (!last) return
    setGeneratingLast(true)
    await runGenerate(last.districtId, last.startDate, last.endDate, last.districtName)
    setGeneratingLast(false)
  }

  const noDistricts = districts.length === 0
  const canGenerate = !!districtId && !!startDate && !!endDate && !generating

  return (
    <div className="max-w-lg">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">PDF Export</h2>
        <p className="text-sm text-[#9d9180]">
          Generate a monthly billing PDF for a district. Invoice numbers are assigned automatically.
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
              onChange={(e) => { setStartDate(e.target.value); setResult(null); setDateError(null) }}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
            />
          </div>
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1.5">End date</label>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => { setEndDate(e.target.value); setResult(null); setDateError(null) }}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
            />
          </div>
        </div>
        {dateError && <p className="text-xs text-red-500">{dateError}</p>}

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

        <button
          onClick={handleGenerate}
          disabled={!canGenerate}
          className="w-full py-2.5 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
        >
          {generating ? 'Generating…' : 'Generate PDF'}
        </button>
      </div>

      {/* PDF success */}
      {result && (
        <div className="mt-4 bg-green-50 border border-green-200 rounded-xl p-4">
          <div className="flex items-start gap-3 mb-3">
            <svg className="w-5 h-5 text-green-600 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-green-800">PDF saved</p>
              <p className="text-xs text-green-600 mt-0.5">Invoice #{result.invoiceNumber}</p>
              <p className="text-xs text-green-700 mt-0.5 font-mono break-all">{result.fileName}</p>
            </div>
          </div>
          <button
            onClick={() => window.api.shell.showInFolder(result.path)}
            className="w-full py-2 text-sm font-medium text-green-800 bg-white border border-green-300 rounded-lg hover:bg-green-50 transition-colors"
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
