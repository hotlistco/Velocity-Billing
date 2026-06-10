import { useState, useEffect, useCallback } from 'react'
import type { District } from '../../../shared/types'
import Modal from '../components/Modal'
import Field from '../components/Field'
import { parseApiError } from '../utils/errors'

interface Form {
  name: string
  address: string
  billing_contact: string
  billing_email: string
  billing_rate: string
}

const EMPTY_FORM: Form = { name: '', address: '', billing_contact: '', billing_email: '', billing_rate: '' }

export default function Districts(): JSX.Element {
  const [districts, setDistricts] = useState<District[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<{ mode: 'add' | 'edit'; item?: District } | null>(null)
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Form>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<{ id: number; message: string } | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  const load = useCallback(async () => {
    const data = await window.api.districts.list()
    setDistricts(data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const openAdd = (): void => {
    setForm(EMPTY_FORM)
    setErrors({})
    setModal({ mode: 'add' })
  }

  const openEdit = (item: District): void => {
    setForm({
      name: item.name,
      address: item.address,
      billing_contact: item.billing_contact,
      billing_email: item.billing_email,
      billing_rate: String(item.billing_rate)
    })
    setErrors({})
    setModal({ mode: 'edit', item })
  }

  const closeModal = (): void => { setModal(null); setSaveError(null) }

  const set = (key: keyof Form) => (v: string): void => {
    setForm((f) => ({ ...f, [key]: v }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const validate = (): boolean => {
    const e: Partial<Form> = {}
    if (!form.name.trim()) e.name = 'Organization name is required.'
    const rate = parseFloat(form.billing_rate)
    if (form.billing_rate === '' || isNaN(rate) || rate < 0)
      e.billing_rate = 'Enter a valid hourly rate (e.g. 75 or 87.50).'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSave = async (): Promise<void> => {
    if (!validate()) return
    setSaving(true)
    setSaveError(null)
    const payload = {
      name: form.name.trim(),
      address: form.address,
      billing_contact: form.billing_contact,
      billing_email: form.billing_email.trim(),
      billing_rate: parseFloat(form.billing_rate)
    }
    try {
      if (modal?.mode === 'add') {
        await window.api.districts.create(payload)
      } else if (modal?.item) {
        await window.api.districts.update({ ...payload, id: modal.item.id })
      }
      closeModal()
      load()
    } catch (err) {
      setSaveError(parseApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: number): Promise<void> => {
    setDeleteError(null)
    try {
      await window.api.districts.delete(id)
      setConfirmDeleteId(null)
      load()
    } catch (err) {
      setDeleteError({ id, message: parseApiError(err).message })
      setConfirmDeleteId(null)
    }
  }

  if (loading) return <p className="text-sm text-gray-400">Loading…</p>

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-8">
        <div>
          <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Districts</h2>
          <p className="text-sm text-[#9d9180]">
            Organizations you bill. One invoice is generated per district each month.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="shrink-0 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 transition-colors"
        >
          Add district
        </button>
      </div>

      {districts.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-gray-200 rounded-xl">
          <p className="text-gray-400 text-sm mb-3">No districts added yet.</p>
          <button onClick={openAdd} className="text-sm text-blue-600 hover:underline font-medium">
            Add your first district
          </button>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Organization
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Billing contact
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Pay rate
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {districts.map((d) => (
                <tr key={d.id} className="bg-white hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-900">{d.name}</td>
                  <td className="px-4 py-3 text-gray-500">{d.billing_contact || '—'}</td>
                  <td className="px-4 py-3 text-gray-700 font-mono text-xs">${d.billing_rate.toFixed(2)}/hr</td>
                  <td className="px-4 py-3">
                    {deleteError?.id === d.id ? (
                      <div className="flex items-center justify-end gap-3">
                        <span className="text-xs text-red-600">{deleteError.message}</span>
                        <button
                          onClick={() => setDeleteError(null)}
                          className="text-xs text-gray-400 hover:underline"
                        >
                          Dismiss
                        </button>
                      </div>
                    ) : confirmDeleteId === d.id ? (
                      <div className="flex items-center justify-end gap-3">
                        <span className="text-xs text-gray-500">Delete this district?</span>
                        <button
                          onClick={() => handleDelete(d.id)}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Yes, delete
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs text-gray-500 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEdit(d)}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-full hover:bg-gray-100 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(d.id)}
                          className="px-3 py-1.5 text-xs font-medium text-red-500 border border-red-100 rounded-full hover:bg-red-50 transition-colors"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>

          </table>
        </div>
      )}

      {modal && (
        <Modal
          title={modal.mode === 'add' ? 'Add district' : 'Edit district'}
          onClose={closeModal}
          onSave={handleSave}
          saving={saving}
        >
          <Field
            label="Organization name"
            value={form.name}
            onChange={set('name')}
            placeholder="Westside Unified School District"
            error={errors.name}
          />
          <Field
            label="Billing address"
            value={form.address}
            onChange={set('address')}
            placeholder={'1000 District Drive\nSpringfield, IL 62701'}
            multiline
          />
          <Field
            label="Billing contact"
            value={form.billing_contact}
            onChange={set('billing_contact')}
            placeholder="Jane Doe"
            hint="Name of the person who receives invoices."
          />
          <Field
            label="Billing email"
            value={form.billing_email}
            onChange={set('billing_email')}
            placeholder="billing@westside.edu"
            hint="Email address invoices are sent to."
          />
          {saveError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Pay rate</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.billing_rate}
                onChange={(e) => set('billing_rate')(e.target.value)}
                placeholder="75.00"
                className={`w-full border rounded-xl pl-7 pr-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow ${
                  errors.billing_rate ? 'border-red-400 bg-red-50' : 'border-gray-300 bg-white'
                }`}
              />
            </div>
            {errors.billing_rate && (
              <p className="text-xs text-red-500 mt-1">{errors.billing_rate}</p>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
