const SUPPORT_EMAIL = 'a.lindholm@hotlistco.com'

export default function About(): JSX.Element {
  return (
    <div className="max-w-lg">
      {/* Header */}
      <div className="bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-5 mb-8">
        <div
          style={{ fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', lineHeight: 1.1 }}
          className="mb-3"
        >
          <span className="text-3xl" style={{ color: '#c2cdd6' }}>Velocity</span>
          <span className="text-3xl" style={{ color: '#c0845a' }}> Billing</span>
        </div>
        <p className="text-sm text-[#9d9180]">
          Purpose-built billing software for special education service providers
        </p>
      </div>

      {/* What we do */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 mb-4">
        <p className="text-xs font-semibold text-[#c0845a] uppercase tracking-widest mb-4">What Velocity Billing Does</p>
        <p className="text-sm text-gray-700 leading-relaxed mb-4">
          Velocity Billing handles the full monthly billing cycle for itinerant service providers — syncing your Google Calendar, calculating mileage, generating professional invoices, and tracking payments — all in one place on your Mac.
        </p>
        <div className="space-y-3">
          {[
            ['Calendar Sync', 'Pulls sessions directly from Google Calendar so you never re-enter what you already scheduled.'],
            ['Mileage Auto-Calculation', 'Calculates drive distances between sessions automatically using your LLC address as the origin.'],
            ['PDF Invoices', 'Generates clean, numbered invoices per district per billing period, saved directly to your Documents folder.'],
            ['Ledger & Payments', 'Tracks every invoice, marks payments, and keeps yearly totals accurate — no duplicate entries, ever.'],
            ['Email Delivery', 'Sends invoices straight from the app to one or multiple contacts per district.'],
          ].map(([title, desc]) => (
            <div key={title} className="flex gap-3">
              <div className="w-1.5 h-1.5 rounded-full bg-[#c0845a] shrink-0 mt-2" />
              <div>
                <span className="text-sm font-medium text-gray-800">{title} — </span>
                <span className="text-sm text-gray-500">{desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Personalization */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 mb-4">
        <p className="text-xs font-semibold text-[#c0845a] uppercase tracking-widest mb-4">Built Around You</p>
        <p className="text-sm text-gray-700 leading-relaxed mb-4">
          Velocity Billing is designed to adapt — not the other way around. Every client runs a different operation, and off-the-shelf software rarely fits the way you actually work.
        </p>
        <p className="text-sm text-gray-700 leading-relaxed">
          If there's a workflow, report, automation, or feature that would save you time, it can be built. Common requests include custom invoice layouts, additional rate structures, district-specific billing rules, and data export formats. New functionality is scoped and priced individually, so you only pay for what you actually need.
        </p>
      </div>

      {/* Request a consult CTA */}
      <div className="bg-[#fff8f5] border border-[#f0cbb0] rounded-xl p-6">
        <p className="text-xs font-semibold text-[#c0845a] uppercase tracking-widest mb-2">Request a Consultation</p>
        <p className="text-sm text-gray-700 leading-relaxed mb-5">
          Have an idea for something that would make your billing process faster or easier? Reach out to discuss it — consultations are free and there's no commitment to move forward.
        </p>
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=Velocity Billing — Feature Consultation Request`}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2e2e2e] text-[#c0845a] text-sm font-semibold rounded-full hover:bg-[#3a3a3a] transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          {SUPPORT_EMAIL}
        </a>
      </div>
    </div>
  )
}
