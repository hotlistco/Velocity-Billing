import { useState, useEffect } from 'react'
import Field from '../components/Field'
import { parseApiError } from '../utils/errors'

interface Form {
  name: string
  address: string
  contact: string
}

export default function LLCInfo(): JSX.Element {
  const [form, setForm] = useState<Form>({ name: '', address: '', contact: '' })
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [headerImage, setHeaderImage] = useState<string | null>(null)
  const [uploadingHeader, setUploadingHeader] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  useEffect(() => {
    window.api.llc.get().then((llc) => {
      setForm({ name: llc.name, address: llc.address, contact: llc.contact })
      setLoading(false)
    })
    window.api.llc.getHeaderImage().then(setHeaderImage)
  }, [])

  const handleUploadHeaderImage = async (): Promise<void> => {
    setUploadingHeader(true)
    setUploadError(null)
    try {
      const dataUrl = await window.api.llc.uploadHeaderImage()
      if (dataUrl) setHeaderImage(dataUrl)
    } catch (err) {
      setUploadError(parseApiError(err).message)
    } finally {
      setUploadingHeader(false)
    }
  }

  const handleRemoveHeaderImage = async (): Promise<void> => {
    await window.api.llc.removeHeaderImage()
    setHeaderImage(null)
  }

  const set = (key: keyof Form) => (v: string): void => setForm((f) => ({ ...f, [key]: v }))

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    setSaveError(null)
    try {
      await window.api.llc.update(form)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setSaveError(parseApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <p className="text-sm text-gray-400">Loading…</p>
  }

  return (
    <div className="max-w-lg">
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">LLC Info</h2>
        <p className="text-sm text-[#9d9180]">
          Your business information. This appears at the top of every bill you send.
        </p>
      </div>

      <div className="space-y-5">
        <Field
          label="Business name"
          value={form.name}
          onChange={set('name')}
          placeholder="Acme Consulting LLC"
        />
        <Field
          label="Address"
          value={form.address}
          onChange={set('address')}
          placeholder={'123 Main Street\nSpringfield, IL 62701'}
          multiline
        />
        <Field
          label="Phone and/or email"
          value={form.contact}
          onChange={set('contact')}
          placeholder="(555) 123-4567 · hello@acme.com"
          hint="This is printed on bills as your contact information."
        />
      </div>

      {/* Company Logo */}
      <div className="mt-10 pt-8 border-t border-gray-200">
        <h3 className="text-base font-semibold text-gray-800 mb-1">Company Logo</h3>
        <p className="text-sm text-gray-500 mb-5">
          Displayed centered at the top of every PDF invoice, under the title.
        </p>
        <div className="flex items-start gap-5">
          <div className="w-44 h-24 border border-gray-200 rounded-xl bg-gray-50 flex items-center justify-center overflow-hidden shrink-0">
            {headerImage ? (
              <img src={headerImage} alt="Company Logo" className="max-w-full max-h-full object-contain p-3" />
            ) : (
              <span className="text-xs text-gray-400">No logo uploaded</span>
            )}
          </div>
          <div className="flex flex-col gap-2 pt-1">
            <button
              onClick={handleUploadHeaderImage}
              disabled={uploadingHeader}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {uploadingHeader ? 'Uploading…' : headerImage ? 'Replace logo' : 'Upload logo'}
            </button>
            {headerImage && (
              <button
                onClick={handleRemoveHeaderImage}
                className="px-4 py-2 text-sm font-medium text-red-600 border border-red-200 bg-white rounded-full hover:bg-red-50 transition-colors"
              >
                Remove
              </button>
            )}
            <p className="text-xs text-gray-400 mt-1">PNG, JPG, or WebP</p>
            {uploadError && (
              <p className="text-xs text-red-600 mt-1">{uploadError}</p>
            )}
          </div>
        </div>
      </div>

      {saveError && (
        <p className="mt-6 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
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
