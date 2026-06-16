// Single source of truth for all IPC channel names.
// Both main-process handlers and preload bridge import from here.
export const IPC = {
  // LLC
  LLC_GET:           'llc:get',
  LLC_UPDATE:        'llc:update',
  LLC_UPLOAD_LOGO:   'llc:uploadLogo',
  LLC_GET_LOGO:      'llc:getLogo',
  LLC_REMOVE_LOGO:   'llc:removeLogo',
  LLC_UPLOAD_HEADER: 'llc:uploadHeaderImage',
  LLC_GET_HEADER:    'llc:getHeaderImage',
  LLC_REMOVE_HEADER: 'llc:removeHeaderImage',
  // Districts
  DISTRICTS_LIST:   'districts:list',
  DISTRICTS_CREATE: 'districts:create',
  DISTRICTS_UPDATE: 'districts:update',
  DISTRICTS_DELETE: 'districts:delete',
  // Clients
  CLIENTS_LIST:   'clients:list',
  CLIENTS_CREATE: 'clients:create',
  CLIENTS_UPDATE: 'clients:update',
  CLIENTS_DELETE: 'clients:delete',
  // Config
  CONFIG_GET:    'config:get',
  CONFIG_UPDATE: 'config:update',
  // Events
  EVENTS_LIST:           'events:list',
  EVENTS_UPDATE_MILEAGE: 'events:updateMileage',
  EVENTS_SET_ABSENT:     'events:setAbsent',
  EVENTS_UPDATE_DETAILS: 'events:updateDetails',
  // Auth
  AUTH_STATUS:     'auth:status',
  AUTH_CONNECT:    'auth:connect',
  AUTH_DISCONNECT: 'auth:disconnect',
  // Calendar
  CALENDAR_SYNC: 'calendar:sync',
  // Billing
  BILLING_SUMMARY: 'billing:summary',
  BILLING_MONTHS:  'billing:months',
  // PDF
  PDF_GENERATE: 'pdf:generate',
  // Shell
  SHELL_SHOW_IN_FOLDER: 'shell:showInFolder',
  // Prefs
  PREFS_GET: 'prefs:get',
  PREFS_SET: 'prefs:set',
  // Maps — apiKey intentionally NOT passed from renderer; main reads it from DB
  MAPS_DISTANCE: 'maps:distance',
  // Email
  EMAIL_SEND_INVOICE: 'email:sendInvoice',
  // Invoice counter
  INVOICE_NEXT: 'invoice:next',
  INVOICE_PEEK: 'invoice:peek',
  // Invoice ledger
  INVOICES_LIST:      'invoices:list',
  INVOICES_CREATE:    'invoices:create',
  INVOICES_SET_PAID:  'invoices:setPaid',
  INVOICES_DELETE:    'invoices:delete',
  LEDGER_EXPORT_CSV:  'ledger:exportCsv',
  // Share / export
  EXPORT_PACKAGE: 'export:package',
  // License
  LICENSE_STATUS:  'license:status',
  LICENSE_RECHECK: 'license:recheck',
  LICENSE_GET_URL: 'license:getUrl',
  LICENSE_SET_URL: 'license:setUrl',
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
