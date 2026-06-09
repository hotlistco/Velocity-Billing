import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import { sendDueReminders } from './reminder'

const prefsPath = join(app.getPath('userData'), 'prefs.json')

function readPrefs(): Record<string, unknown> {
  try { return JSON.parse(readFileSync(prefsPath, 'utf-8')) } catch { return {} }
}

function writePrefs(prefs: Record<string, unknown>): void {
  writeFileSync(prefsPath, JSON.stringify(prefs, null, 2), 'utf-8')
}

export function scheduleReminders(): void {
  const today = new Date().toISOString().split('T')[0]
  if (readPrefs().last_reminder_date === today) return

  sendDueReminders()
    .then(() => {
      const prefs = readPrefs()
      prefs.last_reminder_date = today
      writePrefs(prefs)
    })
    .catch(err => console.error('[scheduler] Reminder run failed:', err))
}
