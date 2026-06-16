import { app } from 'electron'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'

const configFile = (): string => join(app.getPath('userData'), 'vb-license.json')

interface LicenseConfig { statusUrl: string }

function readConfig(): LicenseConfig {
  try {
    if (!existsSync(configFile())) return { statusUrl: '' }
    return JSON.parse(readFileSync(configFile(), 'utf8')) as LicenseConfig
  } catch { return { statusUrl: '' } }
}

function writeConfig(data: LicenseConfig): void {
  writeFileSync(configFile(), JSON.stringify(data), 'utf8')
}

export function getStatusUrl(): string  { return readConfig().statusUrl ?? '' }
export function setStatusUrl(url: string): void { writeConfig({ statusUrl: url.trim() }) }

// ── Remote check ──────────────────────────────────────────────────────────────

type RemoteResult = 'active' | 'paused' | 'unreachable'

export async function checkRemoteStatus(url: string): Promise<RemoteResult> {
  if (!url) return 'active'           // no URL configured = no restriction
  try {
    const ctrl = new AbortController()
    const t    = setTimeout(() => ctrl.abort(), 6000)
    const res  = await fetch(url, { signal: ctrl.signal, cache: 'no-store' })
    clearTimeout(t)
    if (!res.ok) return 'unreachable'
    const body = await res.json() as { active?: boolean }
    return body.active === true ? 'active' : 'paused'
  } catch {
    return 'unreachable'
  }
}

// ── Lock date: first day of the last-7-day window of the month ───────────────
// e.g. Jan (31 days) → Jan 25 · Apr (30 days) → Apr 24

export function getLockDate(): Date {
  const now     = new Date()
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const lockDay = lastDay - 6                        // start of the 7-day window
  const d       = new Date(now.getFullYear(), now.getMonth(), lockDay)
  d.setHours(0, 0, 0, 0)
  return d
}

// ── Public status ─────────────────────────────────────────────────────────────

export type AccessStatus = {
  status: 'active' | 'warning' | 'locked'
  lockDate: string          // ISO date string
  daysUntilLock: number     // negative once locked
}

export async function getAccessStatus(): Promise<AccessStatus> {
  const url      = getStatusUrl()
  const remote   = await checkRemoteStatus(url)
  const lockDate = getLockDate()
  const lockISO  = lockDate.toISOString()

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const msPerDay      = 1000 * 60 * 60 * 24
  const daysUntilLock = Math.ceil((lockDate.getTime() - today.getTime()) / msPerDay)

  if (remote === 'active') {
    return { status: 'active', lockDate: lockISO, daysUntilLock }
  }

  // paused or unreachable → grace period logic
  const isLocked = today >= lockDate
  return {
    status:       isLocked ? 'locked' : 'warning',
    lockDate:     lockISO,
    daysUntilLock,
  }
}
