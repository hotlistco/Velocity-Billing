export interface LLC {
  id: number
  name: string
  address: string
  contact: string
}

export interface District {
  id: number
  name: string
  address: string
  billing_contact: string
  billing_rate: number
  billing_email: string
}

export interface Client {
  id: number
  name: string
  district_id: number
}

export interface Config {
  id: number
  absentee_rate_percent: number
  mileage_rate: number
  company_tag: string
  maps_api_key: string
  last_run_timestamp: string | null
  calendar_id: string
}

export interface SyncResult {
  synced: number
  deleted: number
  unmatched: string[]         // client names from calendar with no DB match
  unmatchedDistricts: string[] // district names in () with no DB match
  errors: string[]
}

export interface BillingLineItem {
  event_id: number
  date: string
  start_time: string
  end_time: string
  client_id: number | null
  client_name: string
  location: string
  reason: string
  hours: number
  absent: boolean
  mileage: number
  amount: number
}

export interface ClientSubtotal {
  client_id: number | null
  client_name: string
  total_hours: number
  total_mileage: number
  total_amount: number
  line_items: BillingLineItem[]
}

export interface DistrictMonthlySummary {
  district_id: number
  district_name: string
  district_address: string
  billing_contact: string
  start_date: string
  end_date: string
  clients: ClientSubtotal[]
  grand_total_hours: number
  grand_total_mileage: number
  grand_total_amount: number
}

export interface BillingMonth {
  year: number
  month: number
  district_id: number
  district_name: string
}

export interface PdfResult {
  path: string
  fileName: string
  invoiceNumber: string
  invoiceId: number
  isUpdate: boolean   // true when an existing ledger entry was overwritten
}

export interface Invoice {
  id: number
  invoice_number: string
  district_id: number
  district_name: string
  period_start: string
  period_end: string
  total_amount: number
  due_date: string
  paid: 0 | 1
  paid_date: string | null
  payment_method: string | null
  pdf_path: string
  created_at: string
}

export interface InvoiceFilters {
  districtId?: number
  paid?: boolean
  fromDate?: string
  toDate?: string
}

export interface MiscCharge {
  description: string
  amount: number
  date: string
}

export interface CreateInvoiceInput {
  invoice_number: string
  district_id: number
  period_start: string
  period_end: string
  total_amount: number
  pdf_path: string
  misc_charges: MiscCharge[]
}

export interface CalendarEvent {
  id: number
  google_event_id: string
  date: string
  start_time: string
  end_time: string
  duration_hours: number
  location: string
  client_name: string
  client_id: number | null
  district_id: number | null
  reason: string
  absent: 0 | 1
  mileage: number
  mileage_locked: 0 | 1
  billed_hours: number
  billed_amount: number
}
