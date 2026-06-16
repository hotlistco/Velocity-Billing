import { useState, useRef, KeyboardEvent } from 'react'
import { parseApiError } from '../utils/errors'

interface SendPanelProps {
  pdfPath: string
  initialEmail: string   // comma-separated
  initialSubject: string
  initialBody: string
  onDismiss: () => void
}

type SendStatus = 'idle' | 'sending' | 'sent' | 'error'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseEmails(raw: string): string[] {
  return raw.split(',').map(e => e.trim()).filter(Boolean)
}

// ── Recipient chip strip ──────────────────────────────────────────────────────
function RecipientStrip({
  emails,
  selected,
  onToggle,
  onAdd,
  onRemove,
}: {
  emails: string[]
  selected: Set<string>
  onToggle: (email: string) => void
  onAdd: (email: string) => void
  onRemove: (email: string) => void
}): JSX.Element {
  const [draft, setDraft] = useState('')
  const [err, setErr]     = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const commit = (): void => {
    const val = draft.trim().toLowerCase()
    if (!val) return
    if (!EMAIL_RE.test(val)) { setErr('Invalid email.'); return }
    if (emails.includes(val)) { setErr('Already added.'); return }
    onAdd(val)
    setDraft('')
    setErr('')
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit() }
  }

  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">
        Recipients
        <span className="ml-1 text-gray-400 font-normal">
          ({selected.size} of {emails.length} selected)
        </span>
      </label>

      {/* Chip list */}
      <div className="flex flex-wrap gap-1.5 mb-2">
        {emails.map(email => {
          const active = selected.has(email)
          return (
            <button
              key={email}
              type="button"
              onClick={() => onToggle(email)}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border transition-colors ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-400 border-gray-200 line-through'
              }`}
              title={active ? 'Click to exclude' : 'Click to include'}
            >
              {email}
              <span
                role="button"
                onClick={(e) => { e.stopPropagation(); onRemove(email) }}
                className={`transition-colors ${active ? 'text-blue-200 hover:text-white' : 'text-gray-300 hover:text-red-400'}`}
                aria-label={`Remove ${email}`}
              >
                ×
              </span>
            </button>
          )
        })}
      </div>

      {/* Add address inline */}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          value={draft}
          onChange={e => { setDraft(e.target.value); setErr('') }}
          onKeyDown={onKey}
          onBlur={commit}
          placeholder="Add another address…"
          className="flex-1 border border-gray-300 rounded-xl px-3 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
        />
        <button
          type="button"
          onClick={commit}
          className="px-3 py-1.5 text-xs font-medium text-blue-600 border border-blue-200 rounded-xl hover:bg-blue-50 transition-colors"
        >
          Add
        </button>
      </div>
      {err && <p className="text-xs text-red-500 mt-1">{err}</p>}
    </div>
  )
}

// ── Main panel ────────────────────────────────────────────────────────────────
export default function SendPanel({
  pdfPath,
  initialEmail,
  initialSubject,
  initialBody,
  onDismiss,
}: SendPanelProps): JSX.Element {
  const initEmails = parseEmails(initialEmail)

  const [emails, setEmails]     = useState<string[]>(initEmails)
  const [selected, setSelected] = useState<Set<string>>(new Set(initEmails))
  const [subject, setSubject]   = useState(initialSubject)
  const [body, setBody]         = useState(initialBody)
  const [status, setStatus]     = useState<SendStatus>('idle')
  const [error, setError]       = useState<string | null>(null)
  const [sentTo, setSentTo]     = useState<string[]>([])

  const toggle  = (e: string): void => setSelected(prev => {
    const n = new Set(prev); n.has(e) ? n.delete(e) : n.add(e); return n
  })
  const addAddr = (e: string): void => {
    setEmails(prev => [...prev, e])
    setSelected(prev => new Set([...prev, e]))
  }
  const remove  = (e: string): void => {
    setEmails(prev => prev.filter(x => x !== e))
    setSelected(prev => { const n = new Set(prev); n.delete(e); return n })
  }

  const reset = (): void => {
    const fresh = parseEmails(initialEmail)
    setEmails(fresh)
    setSelected(new Set(fresh))
    setSubject(initialSubject)
    setBody(initialBody)
    setStatus('idle')
    setError(null)
    setSentTo([])
  }

  const handleSend = async (): Promise<void> => {
    const recipients = [...selected]
    if (recipients.length === 0 || !subject.trim()) return
    setStatus('sending')
    setError(null)
    try {
      const to  = recipients.join(', ')
      const res = await window.api.email.sendInvoice(to, subject.trim(), body, pdfPath)
      if (res.success) {
        setSentTo(recipients)
        setStatus('sent')
      } else {
        setError(res.error)
        setStatus('error')
      }
    } catch (err) {
      setError(parseApiError(err).message)
      setStatus('error')
    }
  }

  // ── States ────────────────────────────────────────────────────────────────

  if (status === 'sending') {
    return (
      <div className="mt-4 bg-white border border-gray-200 rounded-xl p-5 flex items-center gap-3 text-sm text-gray-500">
        <svg className="w-4 h-4 animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        Sending to {selected.size} recipient{selected.size !== 1 ? 's' : ''}…
      </div>
    )
  }

  if (status === 'sent') {
    return (
      <div className="mt-4 border border-gray-200 rounded-xl overflow-hidden">
        <div className="bg-green-50 border-b border-green-100 px-5 py-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-sm font-semibold text-green-800">
            Invoice sent to {sentTo.length} recipient{sentTo.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="bg-white px-5 py-4 space-y-2">
          {sentTo.map(addr => (
            <div key={addr} className="flex gap-2 text-xs">
              <span className="text-gray-400 shrink-0">→</span>
              <span className="text-gray-700 font-medium">{addr}</span>
            </div>
          ))}
          <div className="flex gap-2 text-xs pt-1">
            <span className="text-gray-400 w-14 shrink-0">Subject</span>
            <span className="text-gray-500">{subject}</span>
          </div>
        </div>
        <div className="bg-gray-50 border-t border-gray-100 px-5 py-3 flex gap-3">
          <button onClick={reset} className="text-xs font-medium text-blue-600 hover:underline">
            Send another
          </button>
          <button onClick={onDismiss} className="text-xs text-gray-400 hover:underline">
            Dismiss
          </button>
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="mt-4 border border-red-200 rounded-xl overflow-hidden">
        <div className="bg-red-50 border-b border-red-100 px-5 py-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-red-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span className="text-sm font-semibold text-red-700">Email failed to send</span>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-red-600">{error}</p>
        </div>
        <div className="bg-gray-50 border-t border-gray-100 px-5 py-3">
          <button onClick={() => setStatus('idle')} className="text-xs font-medium text-blue-600 hover:underline">
            Try again
          </button>
        </div>
      </div>
    )
  }

  // idle
  return (
    <div className="mt-4 bg-white border border-gray-200 rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-gray-800">Send to District</h3>

      <RecipientStrip
        emails={emails}
        selected={selected}
        onToggle={toggle}
        onAdd={addAddr}
        onRemove={remove}
      />

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Subject</label>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Message</label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={7}
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 resize-none"
        />
      </div>

      <button
        onClick={handleSend}
        disabled={selected.size === 0 || !subject.trim()}
        className="w-full py-2.5 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
      >
        {selected.size > 1
          ? `Send Invoice to ${selected.size} recipients`
          : 'Send Invoice'}
      </button>
    </div>
  )
}
