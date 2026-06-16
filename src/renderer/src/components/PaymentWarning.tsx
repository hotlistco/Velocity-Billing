interface Props {
  lockDate: string       // ISO string
  daysUntilLock: number
}

function fmt(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
}

export default function PaymentWarning({ lockDate, daysUntilLock }: Props): JSX.Element {
  const urgency = daysUntilLock <= 2
  const label   = daysUntilLock === 1
    ? '1 day'
    : daysUntilLock === 0
    ? 'today'
    : `${daysUntilLock} days`

  return (
    <div style={{
      background:  urgency ? '#7f1d1d' : '#451a03',
      borderBottom: `1px solid ${urgency ? '#ef4444' : '#c0845a'}44`,
      padding: '9px 20px',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0,
    }}>
      <span style={{ fontSize: 15 }}>{urgency ? '🚨' : '⚠️'}</span>
      <p style={{
        margin: 0,
        fontSize: 12,
        color: urgency ? '#fca5a5' : '#fcd3a0',
        lineHeight: 1.5,
        fontFamily: "'Lora', Georgia, serif",
      }}>
        <strong style={{ color: urgency ? '#fef2f2' : '#fef3c7' }}>
          Your account has an outstanding balance.
        </strong>
        {' '}Velocity Billing will be paused on <strong>{fmt(lockDate)}</strong> ({label} from now).
        Contact your service provider to keep uninterrupted access.
      </p>
    </div>
  )
}
