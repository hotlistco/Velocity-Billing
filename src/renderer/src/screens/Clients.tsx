import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { Client, District } from '../../../shared/types'
import Modal from '../components/Modal'
import Field from '../components/Field'
import { parseApiError } from '../utils/errors'

interface Form {
  name: string
  district_id: string
}

const EMPTY_FORM: Form = { name: '', district_id: '' }

interface Props {
  prefillName?: string
  onPrefillConsumed?: () => void
}

export default function Clients({ prefillName, onPrefillConsumed }: Props): JSX.Element {
  const [clients, setClients] = useState<Client[]>([])
  const [districts, setDistricts] = useState<District[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<{ mode: 'add' | 'edit'; item?: Client } | null>(null)
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<{ id: number; message: string } | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  const consumedRef = useRef('')

  useEffect(() => {
    if (prefillName && prefillName !== consumedRef.current) {
      consumedRef.current = prefillName
      setForm({ name: prefillName, district_id: '' })
      setErrors({})
      setModal({ mode: 'add' })
      onPrefillConsumed?.()
    }
  }, [prefillName, onPrefillConsumed])

  const load = useCallback(async () => {
    const [c, d] = await Promise.all([window.api.clients.list(), window.api.districts.list()])
    setClients(c)
    setDistricts(d)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const districtName = (id: number): string =>
    districts.find((d) => d.id === id)?.name ?? '—'

  const [sortKey, setSortKey] = useState<'name' | 'district'>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const sorted = useMemo(() => [...clients].sort((a, b) => {
    const av = sortKey === 'name' ? a.name : districtName(a.district_id)
    const bv = sortKey === 'name' ? b.name : districtName(b.district_id)
    return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
  }), [clients, districts, sortKey, sortDir])

  const handleSort = (key: 'name' | 'district'): void => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const sortArrow = (key: 'name' | 'district'): string =>
    sortKey !== key ? '↕' : sortDir === 'asc' ? '↑' : '↓'

  const openAdd = (): void => {
    setForm(EMPTY_FORM)
    setErrors({})
    setModal({ mode: 'add' })
  }

  const openEdit = (item: Client): void => {
    setForm({
      name: item.name,
      district_id: String(item.district_id)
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
    const e: Partial<Record<keyof Form, string>> = {}
    if (!form.name.trim()) e.name = 'Client name is required.'
    if (!form.district_id) e.district_id = 'Please select a district.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSave = async (): Promise<void> => {
    if (!validate()) return
    setSaving(true)
    setSaveError(null)
    const payload = {
      name: form.name.trim(),
      district_id: parseInt(form.district_id)
    }
    try {
      if (modal?.mode === 'add') {
        await window.api.clients.create(payload)
      } else if (modal?.item) {
        await window.api.clients.update({ ...payload, id: modal.item.id })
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
      await window.api.clients.delete(id)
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
          <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Clients</h2>
          <p className="text-sm text-[#9d9180]">
            People you service. Each client must belong to a district.
          </p>
        </div>
        <button
          onClick={openAdd}
          disabled={districts.length === 0}
          title={districts.length === 0 ? 'Add a district first' : undefined}
          className="shrink-0 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Add client
        </button>
      </div>

      {districts.length === 0 && (
        <div className="mb-6 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
          You need to add at least one district before adding clients.
        </div>
      )}

      {clients.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-gray-200 rounded-xl">
          <p className="text-gray-400 text-sm mb-3">No clients added yet.</p>
          {districts.length > 0 && (
            <button onClick={openAdd} className="text-sm text-blue-600 hover:underline font-medium">
              Add your first client
            </button>
          )}
        </div>
      ) : (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3">
                  <button onClick={() => handleSort('name')} className="flex items-center gap-1 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:text-gray-700 transition-colors">
                    Client name <span className="opacity-50">{sortArrow('name')}</span>
                  </button>
                </th>
                <th className="text-left px-4 py-3">
                  <button onClick={() => handleSort('district')} className="flex items-center gap-1 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:text-gray-700 transition-colors">
                    District <span className="opacity-50">{sortArrow('district')}</span>
                  </button>
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sorted.map((c) => (
                <tr key={c.id} className="bg-white hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-900">{c.name}</td>
                  <td className="px-4 py-3 text-gray-500">{districtName(c.district_id)}</td>
                  <td className="px-4 py-3">
                    {deleteError?.id === c.id ? (
                      <div className="flex items-center justify-end gap-3">
                        <span className="text-xs text-red-600">{deleteError.message}</span>
                        <button onClick={() => setDeleteError(null)} className="text-xs text-gray-400 hover:underline">Dismiss</button>
                      </div>
                    ) : confirmDeleteId === c.id ? (
                      <div className="flex items-center justify-end gap-3">
                        <span className="text-xs text-gray-500">Delete this client?</span>
                        <button
                          onClick={() => handleDelete(c.id)}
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
                          onClick={() => openEdit(c)}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-full hover:bg-gray-100 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(c.id)}
                          className="px-3 py-1.5 text-xs font-medium text-red-500 border border-red-100 rounded-md hover:bg-red-50 transition-colors"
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
          title={modal.mode === 'add' ? 'Add client' : 'Edit client'}
          onClose={closeModal}
          onSave={handleSave}
          saving={saving}
        >
          {saveError && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{saveError}</p>
          )}
          <Field
            label="Client name"
            value={form.name}
            onChange={set('name')}
            placeholder="Jane Smith"
            hint="Must match the name used in Google Calendar exactly."
            error={errors.name}
          />

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">District</label>
            <select
              value={form.district_id}
              onChange={(e) => set('district_id')(e.target.value)}
              className={`w-full border rounded-xl px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow ${
                errors.district_id ? 'border-red-400 bg-red-50' : 'border-gray-300 bg-white'
              }`}
            >
              <option value="">Select a district…</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {errors.district_id && (
              <p className="text-xs text-red-500 mt-1">{errors.district_id}</p>
            )}
          </div>

        </Modal>
      )}
    </div>
  )
}
