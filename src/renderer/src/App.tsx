import { useState, useEffect, useRef } from 'react'
import LicenseLock from './components/LicenseLock'
import PaymentWarning from './components/PaymentWarning'
import LLCInfo from './screens/LLCInfo'
import Districts from './screens/Districts'
import Clients from './screens/Clients'
import BillingConfig from './screens/BillingConfig'
import CalendarSync from './screens/CalendarSync'
import MileageEntry from './screens/MileageEntry'
import PdfExport from './screens/PdfExport'
import Ledger from './screens/Ledger'
import About from './screens/About'

type Screen =
  | 'llc'
  | 'districts'
  | 'clients'
  | 'billing-config'
  | 'calendar-sync'
  | 'mileage'
  | 'pdf-export'
  | 'ledger'
  | 'about'

const NAV: { label: string; screen: Screen; group?: string }[] = [
  { label: 'LLC Info', screen: 'llc', group: 'Settings' },
  { label: 'Districts', screen: 'districts', group: 'Settings' },
  { label: 'Clients', screen: 'clients', group: 'Settings' },
  { label: 'Billing Configuration', screen: 'billing-config', group: 'Settings' },
  { label: 'Calendar Sync', screen: 'calendar-sync' },
  { label: 'Mileage Entry', screen: 'mileage' },
  { label: 'PDF Export', screen: 'pdf-export' },
  { label: 'Ledger', screen: 'ledger' },
  { label: 'About', screen: 'about' }
]

interface ContentProps {
  screen: Screen
  navigate: (s: Screen) => void
  clientPrefill: string
  setClientPrefill: (name: string) => void
}

function ScreenContent({ screen, navigate, clientPrefill, setClientPrefill }: ContentProps): JSX.Element {
  switch (screen) {
    case 'llc':
      return <LLCInfo />
    case 'districts':
      return <Districts />
    case 'clients':
      return <Clients prefillName={clientPrefill} onPrefillConsumed={() => setClientPrefill('')} />
    case 'billing-config':
      return <BillingConfig />
    case 'calendar-sync':
      return (
        <CalendarSync
          onGoToClients={(name?: string) => {
            setClientPrefill(name ?? '')
            navigate('clients')
          }}
        />
      )
    case 'mileage':
      return <MileageEntry />
    case 'pdf-export':
      return <PdfExport />
    case 'ledger':
      return <Ledger />
    case 'about':
      return <About />
  }
}

function SplashScreen({ visible }: { visible: boolean }): JSX.Element {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#2e2e2e',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        paddingTop: '15%',
        transition: 'opacity 0.65s cubic-bezier(0.4, 0, 0.2, 1)',
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'all' : 'none',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        {/* Lightning bolt — drops in then pulses */}
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          lineHeight: 1,
          marginBottom: 18,
          animation: 'bolt-drop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both, bolt-pulse 1.6s ease-in-out 0.5s infinite alternate',
        }}>
          <svg width="56" height="56" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="splashBolt" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f0b882" />
                <stop offset="100%" stopColor="#9a5e2e" />
              </linearGradient>
            </defs>
            <path d="M13 3L5 14h7l-1 7 8-11h-7l1-7z" fill="url(#splashBolt)" />
          </svg>
        </div>

        {/* "Velocity" — slides up */}
        <div style={{
          fontFamily: "'Rajdhani', sans-serif",
          fontSize: 52,
          fontWeight: 700,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#c2cdd6',
          lineHeight: 1,
          marginBottom: 2,
          animation: 'text-rise 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both',
        }}>
          Velocity
        </div>

        {/* "Billing" — slides up slightly after */}
        <div style={{
          fontFamily: "'Rajdhani', sans-serif",
          fontSize: 52,
          fontWeight: 700,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#c0845a',
          lineHeight: 1,
          marginBottom: 72,
          animation: 'text-rise 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.22s both',
        }}>
          Billing
        </div>

        {/* Progress bar */}
        <div style={{
          position: 'relative',
          width: 420,
          height: 3,
          background: 'rgba(255,255,255,0.08)',
          borderRadius: 99,
          margin: '0 auto',
          overflow: 'visible',
          animation: 'bar-fade 0.4s ease-out 0.35s both',
        }}>
          {/* Fill — ease-out so it surges in then decelerates */}
          <div style={{
            position: 'absolute',
            left: 0, top: 0,
            height: '100%',
            borderRadius: 99,
            background: 'linear-gradient(90deg, #a06840, #c0845a)',
            boxShadow: '0 0 8px #c0845a, 0 0 20px #c0845a55',
            animation: 'splash-progress 2s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.55s both',
          }} />
          {/* Traveling glow dot */}
          <div style={{
            position: 'absolute',
            top: '50%',
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: '#fff',
            transform: 'translate(-50%, -50%)',
            animation: 'bolt-travel 2s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.55s both, spark-glow 0.7s ease-in-out infinite',
          }} />
        </div>
      </div>

      <style>{`
        @keyframes bolt-drop {
          from { opacity: 0; transform: scale(0.55) translateY(-8px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes text-rise {
          from { opacity: 0; transform: translateY(14px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes bar-fade {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes splash-progress {
          from { width: 0%; }
          to   { width: 100%; }
        }
        @keyframes bolt-travel {
          from { left: 0%; }
          to   { left: 100%; }
        }
        @keyframes bolt-pulse {
          from {
            filter: drop-shadow(0 0 4px #c0845a) drop-shadow(0 0 10px #c0845a66);
            opacity: 0.8;
            transform: scale(0.96);
          }
          to {
            filter: drop-shadow(0 0 20px #c0845a) drop-shadow(0 0 40px #c0845a99);
            opacity: 1;
            transform: scale(1.06);
          }
        }
        @keyframes spark-glow {
          0%, 100% {
            box-shadow: 0 0 4px 2px #fffb, 0 0 10px 5px #ffd58077, 0 0 20px 10px #c0845a66;
            opacity: 0.85;
          }
          50% {
            box-shadow: 0 0 6px 3px #fff, 0 0 14px 7px #ffd580cc, 0 0 28px 14px #c0845a;
            opacity: 1;
          }
        }
      `}</style>
    </div>
  )
}

type LicenseStatus = { status: 'active' | 'warning' | 'locked'; lockDate: string; daysUntilLock: number }

export default function App(): JSX.Element {
  const [active, setActive]           = useState<Screen>('llc')
  const [splashVisible, setSplashVisible] = useState(true)
  const [splashGone,    setSplashGone]    = useState(false)
  const [clientPrefill, setClientPrefill] = useState('')
  const [sidebarLogo, setSidebarLogo]   = useState<string | null>(null)
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null)

  // Hidden admin panel — triple-click the sidebar brand logo to open
  const [adminOpen, setAdminOpen]   = useState(false)
  const [adminUrl,  setAdminUrl]    = useState('')
  const [adminSaved, setAdminSaved] = useState(false)
  const clickCountRef = useRef(0)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout>>()

  const paintedRef   = useRef(false)
  const minTimeRef   = useRef(false)
  const dismissedRef = useRef(false)

  function tryDismiss(): void {
    if (paintedRef.current && minTimeRef.current && !dismissedRef.current) {
      dismissedRef.current = true
      setSplashVisible(false)
      setTimeout(() => setSplashGone(true), 700)
    }
  }

  // License: check on mount + every 30 min
  useEffect(() => {
    const check = (): void => {
      window.api.license.status().then(setLicenseStatus)
    }
    check()
    const id = setInterval(check, 30 * 60 * 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    window.api.llc.getLogo().then(setSidebarLogo)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => { minTimeRef.current = true; tryDismiss() }, 2900)
    requestAnimationFrame(() => requestAnimationFrame(() => { paintedRef.current = true; tryDismiss() }))
    return () => clearTimeout(t)
  }, [])

  function handleBrandClick(): void {
    clickCountRef.current++
    clearTimeout(clickTimerRef.current)
    if (clickCountRef.current >= 3) {
      clickCountRef.current = 0
      window.api.license.getUrl().then((url) => { setAdminUrl(url); setAdminSaved(false); setAdminOpen(true) })
    } else {
      clickTimerRef.current = setTimeout(() => { clickCountRef.current = 0 }, 600)
    }
  }

  async function handleAdminSave(): Promise<void> {
    await window.api.license.setUrl(adminUrl)
    const fresh = await window.api.license.recheck()
    setLicenseStatus(fresh)
    setAdminSaved(true)
    setTimeout(() => setAdminOpen(false), 900)
  }

  // Waiting for first check
  if (licenseStatus === null) {
    return <div style={{ background: '#1e1e1e', position: 'fixed', inset: 0 }} />
  }

  // Locked — full block
  if (licenseStatus.status === 'locked') {
    return (
      <LicenseLock
        onUnlocked={() => window.api.license.recheck().then(setLicenseStatus)}
      />
    )
  }

  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <SplashScreen visible={splashVisible} />

      {splashGone && (
        <>
          <aside className="w-52 shrink-0 bg-white border-r border-gray-200 flex flex-col pt-4">
            <div className="px-4 mb-6">
              {/* Triple-click to open hidden admin panel */}
              <div
                onClick={handleBrandClick}
                style={{ fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', lineHeight: 1.1, textAlign: 'center', background: '#2e2e2e', border: '1px solid rgba(192,132,90,0.35)', borderRadius: 12, padding: '10px 8px', cursor: 'default', userSelect: 'none' }}
              >
                <div style={{ fontSize: 22, color: '#c2cdd6' }}>Velocity</div>
                <div style={{ fontSize: 22, color: '#c0845a' }}>Billing</div>
              </div>
            </div>

            <nav className="flex-1 px-2 space-y-0.5">
              {NAV.map((item, i) => {
                const prevGroup = i > 0 ? NAV[i - 1].group : undefined
                const showGroupLabel = item.group && item.group !== prevGroup
                return (
                  <div key={item.screen}>
                    {showGroupLabel && (
                      <p className="px-2 pt-4 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                        {item.group}
                      </p>
                    )}
                    <button
                      onClick={() => setActive(item.screen)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-colors ${
                        active === item.screen
                          ? 'bg-blue-50 text-blue-700 font-medium'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  </div>
                )
              })}
            </nav>

            {sidebarLogo && (
              <div className="px-3 pb-3 mt-2">
                <img src={sidebarLogo} alt="Company logo" className="w-full object-contain" style={{ display: 'block', maxHeight: 64 }} />
              </div>
            )}
          </aside>

          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Warning banner — shown during grace period */}
            {licenseStatus.status === 'warning' && (
              <PaymentWarning lockDate={licenseStatus.lockDate} daysUntilLock={licenseStatus.daysUntilLock} />
            )}
            <main className="flex-1 overflow-y-auto p-8">
              <ScreenContent screen={active} navigate={setActive} clientPrefill={clientPrefill} setClientPrefill={setClientPrefill} />
            </main>
          </div>
        </>
      )}

      {/* Hidden admin panel — triple-click the sidebar logo to open */}
      {adminOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={(e) => { if (e.target === e.currentTarget) setAdminOpen(false) }}
        >
          <div style={{ background: '#1e1e1e', border: '1px solid #c0845a44', borderRadius: 14, padding: '28px 32px', width: 480, fontFamily: "'Lora', Georgia, serif" }}>
            <h3 style={{ color: '#c0845a', fontSize: 13, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', margin: '0 0 16px' }}>
              Service Control — Admin
            </h3>
            <p style={{ color: '#888', fontSize: 12, margin: '0 0 12px', lineHeight: 1.6 }}>
              Status URL — must return <code style={{ color: '#c0845a' }}>{'{"active":true}'}</code> or <code style={{ color: '#c0845a' }}>{'{"active":false}'}</code>
            </p>
            <input
              value={adminUrl}
              onChange={(e) => { setAdminUrl(e.target.value); setAdminSaved(false) }}
              placeholder="https://your-host.com/client-id/status"
              style={{ width: '100%', background: '#2a2a2a', border: '1px solid #c0845a44', borderRadius: 8, color: '#f5f0ea', fontSize: 12, padding: '9px 12px', outline: 'none', boxSizing: 'border-box', fontFamily: 'monospace' }}
            />
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button onClick={handleAdminSave} style={{ flex: 1, padding: '9px 0', background: '#c0845a', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'Lora', Georgia, serif" }}>
                {adminSaved ? 'Saved ✓' : 'Save & recheck'}
              </button>
              <button onClick={() => setAdminOpen(false)} style={{ padding: '9px 18px', background: 'transparent', color: '#666', border: '1px solid #333', borderRadius: 8, fontSize: 13, cursor: 'pointer', fontFamily: "'Lora', Georgia, serif" }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
