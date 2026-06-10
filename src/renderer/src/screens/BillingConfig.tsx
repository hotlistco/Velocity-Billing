import { useState, useEffect } from 'react'
import { parseApiError } from '../utils/errors'

export default function BillingConfig(): JSX.Element {
  const [rate, setRate] = useState('')
  const [mileageRate, setMileageRate] = useState('')
  const [companyTag, setCompanyTag] = useState('')
  const [mapsApiKey, setMapsApiKey] = useState('')
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ rate?: string; mileage?: string }>({})

  useEffect(() => {
    window.api.config.get().then((config) => {
      setRate(String(config.absentee_rate_percent))
      setMileageRate(String(config.mileage_rate))
      setCompanyTag(config.company_tag)
      setMapsApiKey(config.maps_api_key ?? '')
      setLoading(false)
    })
  }, [])

  const handleSave = async (): Promise<void> => {
    const parsedRate = parseFloat(rate)
    const parsedMileage = parseFloat(mileageRate)
    const e: { rate?: string; mileage?: string } = {}
    if (rate === '' || isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100)
      e.rate = 'Enter a number between 0 and 100.'
    if (mileageRate === '' || isNaN(parsedMileage) || parsedMileage < 0)
      e.mileage = 'Enter a valid rate (e.g. 0.67).'
    if (Object.keys(e).length > 0) { setErrors(e); return }
    setErrors({})
    setSaveError(null)
    setSaving(true)
    try {
      await window.api.config.update({
        absentee_rate_percent: parsedRate,
        mileage_rate: parsedMileage,
        company_tag: companyTag.trim(),
        maps_api_key: mapsApiKey.trim()
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setSaveError(parseApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-gray-400">Loading…</p>

  return (
    <div className="max-w-lg">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Billing Configuration</h2>
        <p className="text-sm text-[#9d9180]">
          Global settings that apply to all clients and invoices.
        </p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-2">
        <label className="block text-sm font-medium text-gray-700">
          Company tag
        </label>
        <p className="text-xs text-gray-400 leading-relaxed">
          Short identifier prepended to PDF file names, e.g.{' '}
          <span className="font-medium text-gray-600">ABC</span> produces{' '}
          <span className="font-medium text-gray-600">ABC_Westside_June_2026.pdf</span>.
        </p>
        <input
          type="text"
          value={companyTag}
          onChange={(e) => setCompanyTag(e.target.value)}
          placeholder="ABC"
          maxLength={20}
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
        />
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-2">
        <label className="block text-sm font-medium text-gray-700">
          Absentee billing rate
        </label>
        <p className="text-xs text-gray-400 leading-relaxed">
          When a client is marked absent, this percentage of their normal hourly rate is charged.
          For example, enter <span className="font-medium text-gray-600">50</span> to bill at
          half-rate for missed appointments.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <div className="relative w-36">
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={rate}
              onChange={(e) => {
                setRate(e.target.value)
                if (errors.rate) setErrors((prev) => ({ ...prev, rate: undefined }))
              }}
              placeholder="50"
              className={`w-full border rounded-xl px-3 py-2 pr-8 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow ${
                errors.rate ? 'border-red-400 bg-red-50' : 'border-gray-300'
              }`}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
          </div>
          <span className="text-sm text-gray-500">of the district's hourly rate</span>
        </div>
        {errors.rate && <p className="text-xs text-red-500">{errors.rate}</p>}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-2">
        <label className="block text-sm font-medium text-gray-700">
          Mileage reimbursement rate
        </label>
        <p className="text-xs text-gray-400 leading-relaxed">
          Rate charged per mile driven. This is added to the invoice total. Set to{' '}
          <span className="font-medium text-gray-600">0</span> to omit mileage charges.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <div className="relative w-36">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={mileageRate}
              onChange={(e) => {
                setMileageRate(e.target.value)
                if (errors.mileage) setErrors((prev) => ({ ...prev, mileage: undefined }))
              }}
              placeholder="0.67"
              className={`w-full border rounded-xl pl-7 pr-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow ${
                errors.mileage ? 'border-red-400 bg-red-50' : 'border-gray-300'
              }`}
            />
          </div>
          <span className="text-sm text-gray-500">per mile</span>
        </div>
        {errors.mileage && <p className="text-xs text-red-500">{errors.mileage}</p>}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-2">
        <label className="block text-sm font-medium text-gray-700">
          OpenRouteService API key
        </label>
        <p className="text-xs text-gray-400 leading-relaxed">
          Free API key from openrouteservice.org. Used to automatically calculate driving
          distances in Mileage Entry.
        </p>
        <input
          type="text"
          value={mapsApiKey}
          onChange={(e) => setMapsApiKey(e.target.value)}
          placeholder="eyJ…"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm font-mono text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
        />
      </div>

      {saveError && (
        <p className="mt-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{saveError}</p>
      )}
      <div className="flex items-center gap-4 mt-4">
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {saved && (
          <span className="text-sm text-green-600 font-medium flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Saved
          </span>
        )}
      </div>
    </div>
  )
}
