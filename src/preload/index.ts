import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type {
  LLC,
  District,
  Client,
  Config,
  CalendarEvent,
  SyncResult,
  DistrictMonthlySummary,
  BillingMonth,
  PdfResult,
  Invoice,
  InvoiceFilters,
  CreateInvoiceInput,
  MiscCharge
} from '../shared/types'

const api = {
  llc: {
    get: (): Promise<LLC> => ipcRenderer.invoke(IPC.LLC_GET),
    update: (data: Partial<LLC>): Promise<void> => ipcRenderer.invoke(IPC.LLC_UPDATE, data),
    uploadLogo: (): Promise<string | null> => ipcRenderer.invoke(IPC.LLC_UPLOAD_LOGO),
    getLogo: (): Promise<string | null> => ipcRenderer.invoke(IPC.LLC_GET_LOGO),
    removeLogo: (): Promise<void> => ipcRenderer.invoke(IPC.LLC_REMOVE_LOGO),
    uploadHeaderImage: (): Promise<string | null> => ipcRenderer.invoke(IPC.LLC_UPLOAD_HEADER),
    getHeaderImage: (): Promise<string | null> => ipcRenderer.invoke(IPC.LLC_GET_HEADER),
    removeHeaderImage: (): Promise<void> => ipcRenderer.invoke(IPC.LLC_REMOVE_HEADER)
  },

  districts: {
    list: (): Promise<District[]> => ipcRenderer.invoke(IPC.DISTRICTS_LIST),
    create: (data: Omit<District, 'id'>): Promise<District> =>
      ipcRenderer.invoke(IPC.DISTRICTS_CREATE, data),
    update: (data: District): Promise<void> => ipcRenderer.invoke(IPC.DISTRICTS_UPDATE, data),
    delete: (id: number): Promise<void> => ipcRenderer.invoke(IPC.DISTRICTS_DELETE, id)
  },

  clients: {
    list: (districtId?: number): Promise<Client[]> =>
      ipcRenderer.invoke(IPC.CLIENTS_LIST, districtId),
    create: (data: Omit<Client, 'id'>): Promise<Client> =>
      ipcRenderer.invoke(IPC.CLIENTS_CREATE, data),
    update: (data: Client): Promise<void> => ipcRenderer.invoke(IPC.CLIENTS_UPDATE, data),
    delete: (id: number): Promise<void> => ipcRenderer.invoke(IPC.CLIENTS_DELETE, id)
  },

  config: {
    get: (): Promise<Config> => ipcRenderer.invoke(IPC.CONFIG_GET),
    update: (data: Partial<Config>): Promise<void> => ipcRenderer.invoke(IPC.CONFIG_UPDATE, data)
  },

  events: {
    list: (filters?: {
      districtId?: number
      year?: number
      month?: number
    }): Promise<CalendarEvent[]> => ipcRenderer.invoke(IPC.EVENTS_LIST, filters),
    updateMileage: (id: number, mileage: number, lock = true): Promise<void> =>
      ipcRenderer.invoke(IPC.EVENTS_UPDATE_MILEAGE, id, mileage, lock),
    setAbsent: (id: number, absent: boolean): Promise<{ calendarUpdated: boolean; calendarError?: string }> =>
      ipcRenderer.invoke(IPC.EVENTS_SET_ABSENT, id, absent),
    updateDetails: (
      id: number,
      fields: { client_id?: number | null; reason?: string; duration_hours?: number }
    ): Promise<void> => ipcRenderer.invoke(IPC.EVENTS_UPDATE_DETAILS, id, fields)
  },

  auth: {
    status: (): Promise<{ authenticated: boolean; needsReauth: boolean }> =>
      ipcRenderer.invoke(IPC.AUTH_STATUS),
    connect: (): Promise<{ authenticated: boolean }> => ipcRenderer.invoke(IPC.AUTH_CONNECT),
    disconnect: (): Promise<{ authenticated: boolean }> => ipcRenderer.invoke(IPC.AUTH_DISCONNECT)
  },

  calendar: {
    sync: (): Promise<SyncResult> => ipcRenderer.invoke(IPC.CALENDAR_SYNC)
  },

  billing: {
    summary: (
      districtId: number,
      startDate: string,
      endDate: string
    ): Promise<DistrictMonthlySummary | null> =>
      ipcRenderer.invoke(IPC.BILLING_SUMMARY, districtId, startDate, endDate),
    months: (): Promise<BillingMonth[]> => ipcRenderer.invoke(IPC.BILLING_MONTHS)
  },

  pdf: {
    generate: (
      districtId: number,
      startDate: string,
      endDate: string,
      miscCharges: MiscCharge[] = [],
      invoiceNumber?: string
    ): Promise<PdfResult> =>
      ipcRenderer.invoke(IPC.PDF_GENERATE, districtId, startDate, endDate, miscCharges, invoiceNumber)
  },

  invoice: {
    next: (): Promise<string> => ipcRenderer.invoke(IPC.INVOICE_NEXT),
    peek: (): Promise<string> => ipcRenderer.invoke(IPC.INVOICE_PEEK)
  },

  shell: {
    showInFolder: (filePath: string): Promise<void> =>
      ipcRenderer.invoke(IPC.SHELL_SHOW_IN_FOLDER, filePath)
  },

  // apiKey is NOT passed — the main process reads it from DB to keep it out of the renderer.
  maps: {
    distance: (origin: string, dest: string): Promise<{ miles: number } | { error: string }> =>
      ipcRenderer.invoke(IPC.MAPS_DISTANCE, origin, dest)
  },

  prefs: {
    get: (key: string): Promise<unknown> => ipcRenderer.invoke(IPC.PREFS_GET, key),
    set: (key: string, value: unknown): Promise<void> =>
      ipcRenderer.invoke(IPC.PREFS_SET, key, value)
  },

  email: {
    sendInvoice: (
      to: string,
      subject: string,
      body: string,
      pdfPath: string
    ): Promise<{ success: true; messageId: string } | { success: false; error: string }> =>
      ipcRenderer.invoke(IPC.EMAIL_SEND_INVOICE, to, subject, body, pdfPath)
  },

  invoices: {
    list: (filters?: InvoiceFilters): Promise<Invoice[]> =>
      ipcRenderer.invoke(IPC.INVOICES_LIST, filters),
    create: (input: CreateInvoiceInput): Promise<Invoice> =>
      ipcRenderer.invoke(IPC.INVOICES_CREATE, input),
    setPaid: (id: number, paid: boolean, paymentMethod: string | null): Promise<void> =>
      ipcRenderer.invoke(IPC.INVOICES_SET_PAID, id, paid, paymentMethod),
    delete: (ids: number[]): Promise<void> =>
      ipcRenderer.invoke(IPC.INVOICES_DELETE, ids)
  },

  ledger: {
    exportCsv: (csv: string, suggestedName: string): Promise<string | null> =>
      ipcRenderer.invoke(IPC.LEDGER_EXPORT_CSV, csv, suggestedName)
  },

  share: {
    exportPackage: (): Promise<string | null> =>
      ipcRenderer.invoke(IPC.EXPORT_PACKAGE),
  },

  license: {
    status:  (): Promise<{ status: string; lockDate: string; daysUntilLock: number }> =>
      ipcRenderer.invoke(IPC.LICENSE_STATUS),
    recheck: (): Promise<{ status: string; lockDate: string; daysUntilLock: number }> =>
      ipcRenderer.invoke(IPC.LICENSE_RECHECK),
    getUrl: (): Promise<string> =>
      ipcRenderer.invoke(IPC.LICENSE_GET_URL),
    setUrl: (url: string): Promise<boolean> =>
      ipcRenderer.invoke(IPC.LICENSE_SET_URL, url),
  }
}

contextBridge.exposeInMainWorld('api', api)

export type API = typeof api
