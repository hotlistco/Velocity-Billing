import { useState } from 'react'

function fmt(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
}

export default function LicenseLock({ onUnlocked }: { onUnlocked: () => void }): JSX.Element {
  const [checking, setChecking] = useState(false)
  const [checked,  setChecked]  = useState(false)

  const handleRecheck = async (): Promise<void> => {
    setChecking(true)
    setChecked(false)
    const result = await window.api.license.recheck()
    setChecking(false)
    if (result.status === 'active' || result.status === 'warning') {
      onUnlocked()
    } else {
      setChecked(true)           // still locked — show "still paused" message
    }
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        background: '#1e1e1e',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        fontFamily: "'Lora', Georgia, serif",
      }}
    >
      {/* Brand */}
      <div style={{ textAlign: 'center', marginBottom: 36 }}>
        <svg width="38" height="38" viewBox="0 0 24 24" style={{ marginBottom: 10 }}>
          <defs>
            <linearGradient id="lb" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f0b882" />
              <stop offset="100%" stopColor="#9a5e2e" />
            </linearGradient>
          </defs>
          <path d="M13 3L5 14h7l-1 7 8-11h-7l1-7z" fill="url(#lb)" />
        </svg>
        <div style={{ fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase' }}>
          <div style={{ fontSize: 24, color: '#c2cdd6', lineHeight: 1 }}>Velocity</div>
          <div style={{ fontSize: 24, color: '#c0845a', lineHeight: 1 }}>Billing</div>
        </div>
      </div>

      {/* Card */}
      <div style={{
        background: '#2a2a2a',
        border: '1px solid rgba(192,132,90,0.25)',
        borderRadius: 16, padding: '36px 44px', width: 420, textAlign: 'center',
      }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>🔒</div>
        <h2 style={{ color: '#f5f0ea', fontSize: 18, fontWeight: 600, margin: '0 0 10px' }}>
          Service paused
        </h2>
        <p style={{ color: '#888', fontSize: 13, lineHeight: 1.7, margin: '0 0 28px' }}>
          Access to Velocity Billing has been temporarily paused due to an outstanding account balance.
          Please contact your service provider to restore access.
        </p>

        <button
          onClick={handleRecheck}
          disabled={checking}
          style={{
            width: '100%', padding: '11px 0',
            background: '#c0845a', color: '#fff', border: 'none',
            borderRadius: 10, fontSize: 14, fontWeight: 600,
            cursor: 'pointer', fontFamily: "'Lora', Georgia, serif",
            opacity: checking ? 0.7 : 1, transition: 'opacity 0.15s',
          }}
        >
          {checking ? 'Checking…' : 'Check for restored access'}
        </button>

        {checked && (
          <p style={{ color: '#ef4444', fontSize: 12, marginTop: 12 }}>
            Service is still paused. Contact your provider if you believe this is an error.
          </p>
        )}

        <p style={{ color: '#444', fontSize: 11, marginTop: 24, lineHeight: 1.6 }}>
          Your data is safe and untouched.
          Service resumes as soon as access is restored.
        </p>
      </div>
    </div>
  )
}
