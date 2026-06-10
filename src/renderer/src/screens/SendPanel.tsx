import { useState } from 'react'
import { parseApiError } from '../utils/errors'

interface SendPanelProps {
  pdfPath: string
  initialEmail: string
  initialSubject: string
  initialBody: string
  onDismiss: () => void
}

type SendStatus = 'idle' | 'sending' | 'sent' | 'error'

interface SentMeta {
  to: string
  subject: string
  at: string
}

export default function SendPanel({
  pdfPath,
  initialEmail,
  initialSubject,
  initialBody,
  onDismiss,
}: SendPanelProps): JSX.Element {
  const [email, setEmail] = useState(initialEmail)
  const [subject, setSubject] = useState(initialSubject)
  const [body, setBody] = useState(initialBody)
  const [status, setStatus] = useState<SendStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [sentMeta, setSentMeta] = useState<SentMeta | null>(null)

  const reset = (): void => {
    setEmail(initialEmail)
    setSubject(initialSubject)
    setBody(initialBody)
    setStatus('idle')
    setError(null)
    setSentMeta(null)
  }

  const handleSend = async (): Promise<void> => {
    const to = email.trim()
    const subj = subject.trim()
    if (!to || !subj) return
    setStatus('sending')
    setError(null)
    try {
      const res = await window.api.email.sendInvoice(to, subj, body, pdfPath)
      if (res.success) {
        setSentMeta({
          to,
          subject: subj,
          at: new Date().toLocaleString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: 'numeric', minute: '2-digit'
          })
        })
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

  if (status === 'sending') {
    return (
      <div className="mt-4 bg-white border border-gray-200 rounded-xl p-5 flex items-center gap-3 text-sm text-gray-500">
        <svg className="w-4 h-4 animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        Sending email…
      </div>
    )
  }

  if (status === 'sent' && sentMeta) {
    return (
      <div className="mt-4 border border-gray-200 rounded-xl overflow-hidden">
        <div className="bg-green-50 border-b border-green-100 px-5 py-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-sm font-semibold text-green-800">Email sent</span>
        </div>
        <div className="bg-white px-5 py-4 space-y-2">
          <div className="flex gap-2 text-xs">
            <span className="text-gray-400 w-14 shrink-0">To</span>
            <span className="text-gray-800 font-medium">{sentMeta.to}</span>
          </div>
          <div className="flex gap-2 text-xs">
            <span className="text-gray-400 w-14 shrink-0">Subject</span>
            <span className="text-gray-700">{sentMeta.subject}</span>
          </div>
          <div className="flex gap-2 text-xs">
            <span className="text-gray-400 w-14 shrink-0">Sent at</span>
            <span className="text-gray-500">{sentMeta.at}</span>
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
          <button
            onClick={() => setStatus('idle')}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  // idle — show form
  return (
    <div className="mt-4 bg-white border border-gray-200 rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-gray-800">Send to District</h3>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Recipient email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="billing@district.edu"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400"
        />
      </div>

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
        disabled={!email.trim() || !subject.trim()}
        className="w-full py-2.5 text-sm font-medium text-white bg-blue-600 rounded-full hover:bg-blue-700 disabled:opacity-40 transition-colors"
      >
        Send Invoice
      </button>
    </div>
  )
}
