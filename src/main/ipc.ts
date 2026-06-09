import { ipcMain, shell, dialog, app } from 'electron'
import { copyFileSync, readFileSync, writeFileSync, unlinkSync, mkdirSync, existsSync } from 'fs'
import { join, extname } from 'path'
import { getDb } from './db'
import { isAuthenticated, needsGmailReauth, startOAuthFlow, deleteToken } from './auth'
import { syncCalendar } from './sync'
import { computeDistrictMonthlySummary, getAvailableBillingMonths } from './billing'
import { generateDistrictPdf } from './pdf'
import { sendInvoiceEmail } from './email'
import { nextInvoiceNumber, peekNextInvoiceNumber } from './invoice'
import { listInvoices, createInvoiceRecord, setInvoicePaid, deleteInvoices } from './invoices'
import { exportDataPackage } from './export'
import { wrapHandler } from './errors'
import { IPC } from '../shared/ipc'
import type {
  LLC,
  District,
  Client,
  Config,
  CalendarEvent,
  Invoice,
  InvoiceFilters,
  CreateInvoiceInput,
  MiscCharge
} from '../shared/types'

export function registerIpcHandlers(): void {
  // ── LLC ──────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.LLC_GET, () => wrapHandler((): LLC => {
    return getDb().prepare('SELECT * FROM llc WHERE id = 1').get() as LLC
  }))

  ipcMain.handle(IPC.LLC_UPDATE, (_e, data: Partial<LLC>) => wrapHandler((): void => {
    getDb()
      .prepare('UPDATE llc SET name = @name, address = @address, contact = @contact WHERE id = 1')
      .run({ name: data.name ?? '', address: data.address ?? '', contact: data.contact ?? '' })
  }))

  // ── Districts ─────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.DISTRICTS_LIST, () => wrapHandler((): District[] => {
    return getDb().prepare('SELECT * FROM districts ORDER BY name').all() as District[]
  }))

  ipcMain.handle(IPC.DISTRICTS_CREATE, (_e, data: Omit<District, 'id'>) => wrapHandler((): District => {
    const result = getDb()
      .prepare(
        'INSERT INTO districts (name, address, billing_contact, billing_rate, billing_email) VALUES (@name, @address, @billing_contact, @billing_rate, @billing_email)'
      )
      .run(data)
    return { id: result.lastInsertRowid as number, ...data }
  }))

  ipcMain.handle(IPC.DISTRICTS_UPDATE, (_e, data: District) => wrapHandler((): void => {
    getDb()
      .prepare(
        'UPDATE districts SET name = @name, address = @address, billing_contact = @billing_contact, billing_rate = @billing_rate, billing_email = @billing_email WHERE id = @id'
      )
      .run(data)
  }))

  ipcMain.handle(IPC.DISTRICTS_DELETE, (_e, id: number) => wrapHandler((): void => {
    getDb().prepare('DELETE FROM districts WHERE id = ?').run(id)
  }))

  // ── Clients ───────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.CLIENTS_LIST, (_e, districtId?: number) => wrapHandler((): Client[] => {
    if (districtId !== undefined) {
      return getDb()
        .prepare('SELECT * FROM clients WHERE district_id = ? ORDER BY name')
        .all(districtId) as Client[]
    }
    return getDb().prepare('SELECT * FROM clients ORDER BY name').all() as Client[]
  }))

  ipcMain.handle(IPC.CLIENTS_CREATE, (_e, data: Omit<Client, 'id'>) => wrapHandler((): Client => {
    const result = getDb()
      .prepare('INSERT INTO clients (name, district_id) VALUES (@name, @district_id)')
      .run(data)
    return { id: result.lastInsertRowid as number, ...data }
  }))

  ipcMain.handle(IPC.CLIENTS_UPDATE, (_e, data: Client) => wrapHandler((): void => {
    getDb()
      .prepare('UPDATE clients SET name = @name, district_id = @district_id WHERE id = @id')
      .run(data)
  }))

  ipcMain.handle(IPC.CLIENTS_DELETE, (_e, id: number) => wrapHandler((): void => {
    getDb().prepare('DELETE FROM clients WHERE id = ?').run(id)
  }))

  // ── Config ────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.CONFIG_GET, () => wrapHandler((): Config => {
    return getDb().prepare('SELECT * FROM config WHERE id = 1').get() as Config
  }))

  ipcMain.handle(IPC.CONFIG_UPDATE, (_e, data: Partial<Config>) => wrapHandler((): void => {
    const current = getDb().prepare('SELECT * FROM config WHERE id = 1').get() as Config
    getDb()
      .prepare(
        `UPDATE config SET
          absentee_rate_percent = @absentee_rate_percent,
          mileage_rate          = @mileage_rate,
          company_tag           = @company_tag,
          maps_api_key          = @maps_api_key,
          calendar_id           = @calendar_id,
          last_run_timestamp    = @last_run_timestamp
        WHERE id = 1`
      )
      .run({
        absentee_rate_percent: data.absentee_rate_percent ?? current.absentee_rate_percent,
        mileage_rate: data.mileage_rate ?? current.mileage_rate,
        company_tag: data.company_tag ?? current.company_tag,
        maps_api_key: data.maps_api_key ?? current.maps_api_key,
        calendar_id: data.calendar_id ?? current.calendar_id,
        last_run_timestamp: data.last_run_timestamp ?? current.last_run_timestamp
      })
  }))

  // ── Events ────────────────────────────────────────────────────────────────
  ipcMain.handle(
    IPC.EVENTS_LIST,
    (_e, filters?: { districtId?: number; year?: number; month?: number }) =>
      wrapHandler((): CalendarEvent[] => {
        let sql = 'SELECT * FROM events WHERE 1=1'
        const params: Record<string, unknown> = {}

        if (filters?.districtId !== undefined) {
          sql += ' AND district_id = @districtId'
          params.districtId = filters.districtId
        }
        if (filters?.year !== undefined && filters?.month !== undefined) {
          const prefix = `${filters.year}-${String(filters.month).padStart(2, '0')}`
          sql += ' AND date LIKE @prefix'
          params.prefix = `${prefix}%`
        }

        sql += ' ORDER BY date, start_time'
        return getDb().prepare(sql).all(params) as CalendarEvent[]
      })
  )

  ipcMain.handle(IPC.EVENTS_UPDATE_MILEAGE, (_e, id: number, mileage: number) =>
    wrapHandler((): void => {
      getDb().prepare('UPDATE events SET mileage = ? WHERE id = ?').run(mileage, id)
    })
  )

  // ── Auth ──────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.AUTH_STATUS, () => wrapHandler((): { authenticated: boolean; needsReauth: boolean } => {
    return { authenticated: isAuthenticated(), needsReauth: needsGmailReauth() }
  }))

  ipcMain.handle(IPC.AUTH_CONNECT, () => wrapHandler(async (): Promise<{ authenticated: boolean }> => {
    await startOAuthFlow()
    return { authenticated: true }
  }))

  ipcMain.handle(IPC.AUTH_DISCONNECT, () => wrapHandler((): { authenticated: boolean } => {
    deleteToken()
    return { authenticated: false }
  }))

  // ── Calendar sync ─────────────────────────────────────────────────────────
  ipcMain.handle(IPC.CALENDAR_SYNC, () => wrapHandler(() => syncCalendar()))

  // ── Billing ───────────────────────────────────────────────────────────────
  ipcMain.handle(
    IPC.BILLING_SUMMARY,
    (_e, districtId: number, startDate: string, endDate: string) =>
      wrapHandler(() => computeDistrictMonthlySummary(districtId, startDate, endDate))
  )

  ipcMain.handle(IPC.BILLING_MONTHS, () => wrapHandler(() => getAvailableBillingMonths()))

  // ── PDF generation ────────────────────────────────────────────────────────
  ipcMain.handle(
    IPC.PDF_GENERATE,
    (_e, districtId: number, startDate: string, endDate: string, miscCharges: MiscCharge[] = []) =>
      wrapHandler(() => generateDistrictPdf(districtId, startDate, endDate, miscCharges))
  )

  // ── Invoice counter ───────────────────────────────────────────────────────
  ipcMain.handle(IPC.INVOICE_NEXT, () => wrapHandler((): string => nextInvoiceNumber()))
  ipcMain.handle(IPC.INVOICE_PEEK, () => wrapHandler((): string => peekNextInvoiceNumber()))

  // ── Invoice ledger ────────────────────────────────────────────────────────
  ipcMain.handle(IPC.INVOICES_LIST, (_e, filters?: InvoiceFilters) =>
    wrapHandler((): Invoice[] => listInvoices(filters))
  )

  ipcMain.handle(IPC.INVOICES_CREATE, (_e, input: CreateInvoiceInput) =>
    wrapHandler((): Invoice => createInvoiceRecord(input))
  )

  ipcMain.handle(IPC.INVOICES_SET_PAID, (_e, id: number, paid: boolean, paymentMethod: string | null) =>
    wrapHandler((): void => setInvoicePaid(id, paid, paymentMethod))
  )

  ipcMain.handle(IPC.INVOICES_DELETE, (_e, ids: number[]) =>
    wrapHandler((): void => deleteInvoices(ids))
  )

  ipcMain.handle(IPC.LEDGER_EXPORT_CSV, async (_e, csv: string, suggestedName: string): Promise<string | null> => {
    const result = await dialog.showSaveDialog({
      defaultPath: suggestedName,
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (result.canceled || !result.filePath) return null
    writeFileSync(result.filePath, csv, 'utf-8')
    return result.filePath
  })

  // ── Export / share ────────────────────────────────────────────────────────
  ipcMain.handle(IPC.EXPORT_PACKAGE, () => exportDataPackage())

  // ── Shell ─────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.SHELL_SHOW_IN_FOLDER, (_e, filePath: string) => {
    shell.showItemInFolder(filePath)
  })

  // ── Logo ──────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.LLC_UPLOAD_LOGO, () => wrapHandler(async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    if (result.canceled || !result.filePaths[0]) return null
    const src = result.filePaths[0]
    const ext = extname(src).toLowerCase()
    const destDir = join(app.getPath('userData'), 'assets')
    mkdirSync(destDir, { recursive: true })
    const dest = join(destDir, `logo${ext}`)
    copyFileSync(src, dest)
    getDb().prepare('UPDATE llc SET logo_path = ? WHERE id = 1').run(dest)
    return logoToDataUrl(dest)
  }))

  ipcMain.handle(IPC.LLC_GET_LOGO, () => wrapHandler((): string | null => {
    const row = getDb().prepare('SELECT logo_path FROM llc WHERE id = 1').get() as { logo_path: string | null }
    if (!row?.logo_path || !existsSync(row.logo_path)) return null
    return logoToDataUrl(row.logo_path)
  }))

  ipcMain.handle(IPC.LLC_REMOVE_LOGO, () => wrapHandler((): void => {
    const row = getDb().prepare('SELECT logo_path FROM llc WHERE id = 1').get() as { logo_path: string | null }
    if (row?.logo_path) { try { unlinkSync(row.logo_path) } catch {} }
    getDb().prepare('UPDATE llc SET logo_path = NULL WHERE id = 1').run()
  }))

  ipcMain.handle(IPC.LLC_UPLOAD_HEADER, () => wrapHandler(async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    if (result.canceled || !result.filePaths[0]) return null
    const src = result.filePaths[0]
    const ext = extname(src).toLowerCase()
    const destDir = join(app.getPath('userData'), 'assets')
    mkdirSync(destDir, { recursive: true })
    const dest = join(destDir, `header_image${ext}`)
    copyFileSync(src, dest)
    getDb().prepare('UPDATE llc SET header_image_path = ? WHERE id = 1').run(dest)
    return logoToDataUrl(dest)
  }))

  ipcMain.handle(IPC.LLC_GET_HEADER, () => wrapHandler((): string | null => {
    const row = getDb().prepare('SELECT header_image_path FROM llc WHERE id = 1').get() as { header_image_path: string | null }
    if (!row?.header_image_path || !existsSync(row.header_image_path)) return null
    return logoToDataUrl(row.header_image_path)
  }))

  ipcMain.handle(IPC.LLC_REMOVE_HEADER, () => wrapHandler((): void => {
    const row = getDb().prepare('SELECT header_image_path FROM llc WHERE id = 1').get() as { header_image_path: string | null }
    if (row?.header_image_path) { try { unlinkSync(row.header_image_path) } catch {} }
    getDb().prepare('UPDATE llc SET header_image_path = NULL WHERE id = 1').run()
  }))

  // ── Prefs ─────────────────────────────────────────────────────────────────
  const prefsPath = join(app.getPath('userData'), 'prefs.json')
  const readPrefs = (): Record<string, unknown> => {
    try { return JSON.parse(readFileSync(prefsPath, 'utf-8')) } catch { return {} }
  }

  ipcMain.handle(IPC.PREFS_GET, (_e, key: string) => wrapHandler((): unknown => {
    return readPrefs()[key] ?? null
  }))

  ipcMain.handle(IPC.PREFS_SET, (_e, key: string, value: unknown) => wrapHandler((): void => {
    const prefs = readPrefs()
    prefs[key] = value
    writeFileSync(prefsPath, JSON.stringify(prefs, null, 2), 'utf-8')
  }))

  // ── Email ─────────────────────────────────────────────────────────────────
  ipcMain.handle(
    IPC.EMAIL_SEND_INVOICE,
    async (_e, to: string, subject: string, body: string, pdfPath: string) => {
      return await sendInvoiceEmail(to, subject, body, pdfPath)
    }
  )

  // ── Maps ──────────────────────────────────────────────────────────────────
  // apiKey is read here from DB — never accepted from the renderer process.
  ipcMain.handle(IPC.MAPS_DISTANCE, async (_e, origin: string, dest: string): Promise<{ miles: number } | { error: string }> => {
    const cfg = getDb().prepare('SELECT maps_api_key FROM config WHERE id = 1').get() as { maps_api_key: string }
    const apiKey = cfg?.maps_api_key?.trim() ?? ''
    if (!apiKey) return { error: 'No API key configured. Add one in Billing Config.' }
    try {
      const originCoords = await geocodeORS(origin, apiKey)
      if (!originCoords) return { error: 'Geocode failed: origin not found' }
      const destCoords = await geocodeORS(dest, apiKey)
      if (!destCoords) return { error: 'Geocode failed: destination not found' }

      const url =
        `https://api.openrouteservice.org/v2/directions/driving-car` +
        `?api_key=${apiKey}` +
        `&start=${originCoords[0]},${originCoords[1]}` +
        `&end=${destCoords[0]},${destCoords[1]}`
      const res = await fetch(url)
      const data = await res.json() as {
        error?: { code: number; message: string }
        features?: { properties: { summary: { distance: number } } }[]
      }
      if (data.error) {
        const msg = data.error.message ?? String(data.error.code)
        const tooFar = msg.toLowerCase().includes('6000000') || msg.toLowerCase().includes('exceed')
        return { error: tooFar ? 'Address geocoded to wrong location — enter manually' : `Route: ${msg}` }
      }
      const distanceM = data?.features?.[0]?.properties?.summary?.distance
      if (distanceM === undefined) return { error: 'Route: no route found' }
      return { miles: distanceM / 1609.344 }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Unknown error' }
    }
  })

}

function logoToDataUrl(filePath: string): string | null {
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase().replace('.', '')
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
    return `data:${mime};base64,${data.toString('base64')}`
  } catch {
    return null
  }
}

// Session-level geocode cache — same address is only hit once per app lifetime.
// Keyed by lowercased address so "Lincoln Elementary" and "lincoln elementary" share a result.
const geocodeCache = new Map<string, [number, number]>()

async function geocodeORS(address: string, apiKey: string): Promise<[number, number] | null> {  // apiKey always comes from DB, never from renderer
  const cacheKey = address.toLowerCase().trim()
  if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey)!

  const url =
    `https://api.openrouteservice.org/geocode/search` +
    `?api_key=${apiKey}` +
    `&text=${encodeURIComponent(address)}` +
    `&size=1`
  const res = await fetch(url)
  const data = await res.json() as {
    features?: { geometry: { coordinates: [number, number] } }[]
  }
  const coords = data?.features?.[0]?.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  geocodeCache.set(cacheKey, [coords[0], coords[1]])
  return [coords[0], coords[1]]
}
