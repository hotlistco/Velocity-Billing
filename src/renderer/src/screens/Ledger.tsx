import { useState, useEffect, useMemo } from 'react'
import type { Invoice, District } from '../../../shared/types'
import { parseApiError } from '../utils/errors'

// ── Brand colours ─────────────────────────────────────────────────────────────
const BRONZE   = '#c0845a'
const CHARCOAL = '#2e2e2e'
const SILVER   = '#c2cdd6'

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtDate(d: string): string {
  const [y, m, day] = d.split('-')
  return `${m}/${day}/${y}`
}

function fmtAmount(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// ── CSV ───────────────────────────────────────────────────────────────────────
function csvField(v: string): string {
  return (v.includes(',') || v.includes('"') || v.includes('\n'))
    ? '"' + v.replace(/"/g, '""') + '"'
    : v
}

function buildCsv(rows: import('../../../shared/types').Invoice[]): string {
  const header = [
    'Invoice #', 'District', 'Period Start', 'Period End',
    'Total Amount', 'Due Date', 'Status', 'Paid Date', 'Payment Method'
  ].join(',')

  const lines = rows.map(inv => [
    csvField(inv.invoice_number),
    csvField(inv.district_name),
    csvField(inv.period_start),
    csvField(inv.period_end),
    inv.total_amount.toFixed(2),
    csvField(inv.due_date),
    inv.paid === 1 ? 'Paid' : 'Unpaid',
    csvField(inv.paid_date ?? ''),
    csvField(inv.payment_method ?? ''),
  ].join(','))

  return [header, ...lines].join('\r\n')
}

// ── Types ─────────────────────────────────────────────────────────────────────
type SortKey     = 'invoice_number' | 'district_name' | 'period_start' | 'total_amount' | 'due_date' | 'paid'
type StatusFilter = 'all' | 'unpaid' | 'paid'

// ── Sub-components ────────────────────────────────────────────────────────────
function ColHeader({
  label, sortKey, active, dir, onSort
}: {
  label: string; sortKey: SortKey; active: boolean; dir: 'asc' | 'desc'; onSort: () => void
}): JSX.Element {
  return (
    <th className="px-4 py-3 text-left">
      <button
        onClick={onSort}
        className="flex items-center gap-1 hover:opacity-80 transition-opacity w-full text-left"
      >
        <span className="text-xs font-semibold uppercase tracking-wider whitespace-nowrap" style={{ color: SILVER }}>
          {label}
        </span>
        <span className="text-xs" style={{ color: SILVER, opacity: active ? 0.9 : 0.25 }}>
          {active ? (dir === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  )
}

function StatCard({
  label, value, accent, warn
}: {
  label: string; value: string | number; accent?: boolean; warn?: boolean
}): JSX.Element {
  return (
    <div className={`border rounded-xl px-4 py-2.5 ${warn ? 'bg-red-50 border-red-200' : 'bg-white border-gray-200'}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide mb-0.5 ${warn ? 'text-red-400' : 'text-gray-400'}`}>
        {label}
      </p>
      <p
        className="text-xl font-semibold"
        style={{ color: warn ? '#dc2626' : accent && String(value) !== '$0.00' ? BRONZE : '#374151' }}
      >
        {value}
      </p>
    </div>
  )
}

// ── Toggle switch ─────────────────────────────────────────────────────────────
function PaidToggle({ paid, disabled, onClick }: {
  paid: boolean; disabled?: boolean; onClick: () => void
}): JSX.Element {
  return (
    <button
      role="switch"
      aria-checked={paid}
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-2.5 group disabled:opacity-40 cursor-pointer"
    >
      <div
        className="relative w-9 h-5 rounded-full flex-shrink-0 transition-colors duration-200"
        style={{ background: paid ? BRONZE : '#d1d5db' }}
      >
        <div
          className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200"
          style={{ transform: paid ? 'translateX(18px)' : 'translateX(2px)' }}
        />
      </div>
      <span
        className="text-sm font-medium transition-colors"
        style={{ color: paid ? BRONZE : '#9ca3af' }}
      >
        {paid ? 'Paid' : 'Unpaid'}
      </span>
    </button>
  )
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function Ledger(): JSX.Element {
  const today = new Date().toISOString().split('T')[0]

  const [invoices, setInvoices]       = useState<Invoice[]>([])
  const [districts, setDistricts]     = useState<District[]>([])
  const [loading, setLoading]         = useState(true)

  // Filters
  const [filterDistrict,    setFilterDistrict]    = useState('')
  const [filterStatus,      setFilterStatus]      = useState<StatusFilter>('all')
  const [filterPeriodFrom,  setFilterPeriodFrom]  = useState('')
  const [filterPeriodTo,    setFilterPeriodTo]    = useState('')
  const [filterDueFrom,     setFilterDueFrom]     = useState('')
  const [filterDueTo,       setFilterDueTo]       = useState('')

  // Sort
  const [sortKey, setSortKey] = useState<SortKey>('period_start')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  // Paid toggle
  const [confirmId,    setConfirmId]    = useState<number | null>(null)
  const [toggling,     setToggling]     = useState(false)
  const [toggleError,  setToggleError]  = useState<{ id: number; message: string } | null>(null)
  const [pendingMethod, setPendingMethod] = useState('')

  // CSV export
  const [exportStatus, setExportStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')

  // Delete mode
  const [deleteMode,    setDeleteMode]    = useState(false)
  const [selectedIds,   setSelectedIds]   = useState<Set<number>>(new Set())
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleting,      setDeleting]      = useState(false)
  const [deleteError,   setDeleteError]   = useState('')

  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    Promise.all([window.api.invoices.list(), window.api.districts.list()])
      .then(([invs, dists]) => {
        setInvoices(invs)
        setDistricts(dists)
        setLoading(false)
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Failed to load invoices.')
        setLoading(false)
      })
  }, [])

  // ── Derived data ─────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let r = invoices
    if (filterDistrict)    r = r.filter(i => String(i.district_id) === filterDistrict)
    if (filterStatus === 'paid')   r = r.filter(i => i.paid === 1)
    if (filterStatus === 'unpaid') r = r.filter(i => i.paid === 0)
    if (filterPeriodFrom)  r = r.filter(i => i.period_start >= filterPeriodFrom)
    if (filterPeriodTo)    r = r.filter(i => i.period_end   <= filterPeriodTo)
    if (filterDueFrom)     r = r.filter(i => i.due_date     >= filterDueFrom)
    if (filterDueTo)       r = r.filter(i => i.due_date     <= filterDueTo)

    return [...r].sort((a, b) => {
      const av = a[sortKey] as string | number
      const bv = b[sortKey] as string | number
      const cmp = av < bv ? -1 : av > bv ? 1 : 0
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [invoices, filterDistrict, filterStatus, filterPeriodFrom, filterPeriodTo,
      filterDueFrom, filterDueTo, sortKey, sortDir])

  const totalInvoiced = filtered.reduce((s, i) => s + i.total_amount, 0)
  const totalCollected = filtered.filter(i => i.paid === 1).reduce((s, i) => s + i.total_amount, 0)
  const outstanding  = filtered.filter(i => i.paid === 0).reduce((s, i) => s + i.total_amount, 0)
  const overdueCount = filtered.filter(i => i.paid === 0 && i.due_date < today).length
  const hasFilters   = filterDistrict || filterStatus !== 'all' || filterPeriodFrom ||
                       filterPeriodTo || filterDueFrom || filterDueTo

  // ── Handlers ──────────────────────────────────────────────────────────────────
  const handleSort = (key: SortKey): void => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const handleToggle = async (inv: Invoice): Promise<void> => {
    setToggling(true)
    setToggleError(null)
    const newPaid = inv.paid === 0
    const method = newPaid ? (pendingMethod || null) : null
    try {
      await window.api.invoices.setPaid(inv.id, newPaid, method)
      setInvoices(prev => prev.map(i =>
        i.id !== inv.id ? i : {
          ...i,
          paid: newPaid ? 1 : 0,
          paid_date: newPaid ? today : null,
          payment_method: method,
        }
      ))
      setConfirmId(null)
      setPendingMethod('')
    } catch (err) {
      setToggleError({ id: inv.id, message: parseApiError(err).message })
    } finally {
      setToggling(false)
    }
  }

  const handleExport = async (): Promise<void> => {
    setExportStatus('saving')
    try {
      const csv = buildCsv(filtered)
      const suggestedName = `Ledger_Export_${today}.csv`
      const savedPath = await window.api.ledger.exportCsv(csv, suggestedName)
      if (savedPath) {
        setExportStatus('done')
        setTimeout(() => setExportStatus('idle'), 3000)
      } else {
        setExportStatus('idle') // user cancelled the save dialog
      }
    } catch {
      setExportStatus('error')
      setTimeout(() => setExportStatus('idle'), 3000)
    }
  }

  const clearFilters = (): void => {
    setFilterDistrict(''); setFilterStatus('all')
    setFilterPeriodFrom(''); setFilterPeriodTo('')
    setFilterDueFrom(''); setFilterDueTo('')
  }

  const exitDeleteMode = (): void => {
    setDeleteMode(false); setSelectedIds(new Set())
    setDeleteConfirm(false); setDeleteError('')
  }

  const toggleSelect = (id: number): void =>
    setSelectedIds(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const allFilteredSelected = filtered.length > 0 && filtered.every(i => selectedIds.has(i.id))
  const someFilteredSelected = filtered.some(i => selectedIds.has(i.id))

  const toggleSelectAll = (): void =>
    setSelectedIds(allFilteredSelected ? new Set() : new Set(filtered.map(i => i.id)))

  const handleDelete = async (): Promise<void> => {
    setDeleting(true); setDeleteError('')
    try {
      await window.api.invoices.delete([...selectedIds])
      setInvoices(prev => prev.filter(i => !selectedIds.has(i.id)))
      exitDeleteMode()
    } catch (err) {
      setDeleteError(parseApiError(err).message)
      setDeleting(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  if (loading) return <p className="text-sm text-gray-400">Loading…</p>
  if (loadError) return <p className="text-sm text-red-500">{loadError}</p>

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between bg-[#2e2e2e] border border-[#c0845a]/30 rounded-xl px-6 py-4 mb-6">
        <div>
          <h2 className="text-2xl font-semibold text-[#f5f0ea] mb-1">Ledger</h2>
          <p className="text-sm text-[#9d9180]">Invoice history, payment status, and outstanding balances.</p>
        </div>

        <div className="flex items-center gap-2 mt-1">
          {exportStatus === 'done' && (
            <span className="text-xs font-medium" style={{ color: BRONZE }}>Saved!</span>
          )}
          {exportStatus === 'error' && (
            <span className="text-xs text-red-500 font-medium">Export failed</span>
          )}
          {!deleteMode && (
            <button
              onClick={handleExport}
              disabled={exportStatus === 'saving'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium transition-colors disabled:opacity-50"
              style={{ borderColor: BRONZE + '80', color: BRONZE, background: BRONZE + '0d' }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              {exportStatus === 'saving' ? 'Saving…' : 'Export CSV'}
            </button>
          )}
          <button
            onClick={deleteMode ? exitDeleteMode : () => setDeleteMode(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium transition-colors"
            style={deleteMode
              ? { borderColor: '#fca5a5', color: '#dc2626', background: '#fef2f2' }
              : { borderColor: '#e5e7eb', color: '#6b7280', background: '#fff' }}
          >
            {deleteMode ? (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
                Exit Delete Mode
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Delete Mode
              </>
            )}
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 mb-4">
        <div className="flex flex-wrap gap-x-4 gap-y-3 items-end">

          {/* District */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">District</label>
            <select
              value={filterDistrict}
              onChange={e => setFilterDistrict(e.target.value)}
              className="border border-gray-300 rounded-xl px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-400 min-w-[160px]"
            >
              <option value="">All districts</option>
              {districts.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>

          {/* Status segmented control */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Status</label>
            <div className="flex rounded-full border border-gray-300 overflow-hidden text-sm h-[34px]">
              {(['all', 'unpaid', 'paid'] as const).map(s => {
                const active = filterStatus === s
                const isPaidActive = active && s === 'paid'
                return (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className="px-4 capitalize font-medium transition-colors"
                    style={
                      isPaidActive
                        ? { background: BRONZE, color: '#fff' }
                        : active
                        ? { background: CHARCOAL, color: '#fff' }
                        : { background: '#fff', color: '#6b7280' }
                    }
                  >
                    {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Billing period */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Billing period</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date" value={filterPeriodFrom}
                onChange={e => setFilterPeriodFrom(e.target.value)}
                className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-400"
              />
              <span className="text-xs text-gray-400">–</span>
              <input
                type="date" value={filterPeriodTo}
                onChange={e => setFilterPeriodTo(e.target.value)}
                className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-400"
              />
            </div>
          </div>

          {/* Due date */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Due date</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date" value={filterDueFrom}
                onChange={e => setFilterDueFrom(e.target.value)}
                className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-400"
              />
              <span className="text-xs text-gray-400">–</span>
              <input
                type="date" value={filterDueTo}
                onChange={e => setFilterDueTo(e.target.value)}
                className="border border-gray-300 rounded-xl px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-400"
              />
            </div>
          </div>

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="self-end pb-[7px] text-xs text-gray-400 hover:text-gray-600 underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Summary stats */}
      <div className="flex flex-wrap gap-3 mb-4">
        <StatCard label="Invoices" value={filtered.length} />
        <StatCard label="Total Invoiced" value={fmtAmount(totalInvoiced)} accent />
        <StatCard label="Total Collected" value={fmtAmount(totalCollected)} accent />
        <StatCard label="Outstanding" value={fmtAmount(outstanding)} />
        {overdueCount > 0 && <StatCard label="Overdue" value={overdueCount} warn />}
      </div>
      {hasFilters && (
        <p className="text-xs text-gray-400 -mt-2 mb-4">
          Totals reflect current filters
        </p>
      )}

      {/* Delete mode action bar */}
      {deleteMode && (
        <div className="mb-4 border rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap"
             style={{ background: '#fef2f2', borderColor: '#fca5a5' }}>
          <span className="text-sm font-medium text-red-800 flex-1">
            {selectedIds.size === 0
              ? 'Click rows to select invoices for deletion'
              : `${selectedIds.size} invoice${selectedIds.size !== 1 ? 's' : ''} selected`}
          </span>
          {deleteError && <span className="text-xs text-red-600">{deleteError}</span>}
          {selectedIds.size > 0 && !deleteConfirm && (
            <>
              <button onClick={() => setSelectedIds(new Set())}
                className="text-xs text-red-500 hover:text-red-700 underline">
                Clear selection
              </button>
              <button onClick={() => setDeleteConfirm(true)}
                className="text-sm font-semibold px-3 py-1.5 rounded-full border border-red-300 text-red-700 hover:bg-red-100 transition-colors">
                Delete {selectedIds.size}
              </button>
            </>
          )}
          {selectedIds.size > 0 && deleteConfirm && (
            <>
              <span className="text-sm text-red-700 font-medium">This cannot be undone.</span>
              <button onClick={() => setDeleteConfirm(false)} disabled={deleting}
                className="text-sm text-red-500 hover:underline disabled:opacity-40">
                Cancel
              </button>
              <button onClick={handleDelete} disabled={deleting}
                className="text-sm font-semibold px-3 py-1.5 rounded-full text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition-colors">
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </>
          )}
        </div>
      )}

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className="text-center py-20 border-2 border-dashed border-gray-200 rounded-xl">
          <p className="text-gray-400 text-sm">
            {invoices.length === 0
              ? 'No invoices yet. Generate a PDF to create the first record.'
              : 'No invoices match the current filters.'}
          </p>
          {hasFilters && (
            <button onClick={clearFilters} className="mt-2 text-sm text-blue-600 hover:underline font-medium">
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">

              {/* Charcoal header */}
              <thead>
                <tr style={{ background: CHARCOAL }}>
                  {deleteMode && (
                    <th className="pl-4 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        ref={el => { if (el) el.indeterminate = someFilteredSelected && !allFilteredSelected }}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded cursor-pointer accent-red-500"
                      />
                    </th>
                  )}
                  <ColHeader label="Invoice #"      sortKey="invoice_number" active={sortKey === 'invoice_number'} dir={sortDir} onSort={() => handleSort('invoice_number')} />
                  <ColHeader label="District"        sortKey="district_name"  active={sortKey === 'district_name'}  dir={sortDir} onSort={() => handleSort('district_name')} />
                  <ColHeader label="Billing Period"  sortKey="period_start"   active={sortKey === 'period_start'}   dir={sortDir} onSort={() => handleSort('period_start')} />
                  <ColHeader label="Amount"          sortKey="total_amount"   active={sortKey === 'total_amount'}   dir={sortDir} onSort={() => handleSort('total_amount')} />
                  <ColHeader label="Due Date"        sortKey="due_date"       active={sortKey === 'due_date'}       dir={sortDir} onSort={() => handleSort('due_date')} />
                  <ColHeader label="Status"          sortKey="paid"           active={sortKey === 'paid'}           dir={sortDir} onSort={() => handleSort('paid')} />
                  <th className="px-4 py-3 text-left">
                    <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: SILVER }}>Paid Date</span>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: SILVER }}>Method</span>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {filtered.map(inv => {
                  const isOverdue    = inv.paid === 0 && inv.due_date < today
                  const isConfirming = confirmId === inv.id
                  const hasError     = toggleError?.id === inv.id
                  const isSelected   = selectedIds.has(inv.id)

                  return (
                    <tr
                      key={inv.id}
                      onClick={deleteMode ? () => toggleSelect(inv.id) : undefined}
                      className={`transition-colors ${
                        deleteMode
                          ? isSelected ? 'bg-red-50 cursor-pointer' : 'bg-white hover:bg-red-50/40 cursor-pointer'
                          : isConfirming ? 'bg-gray-50' : 'bg-white hover:bg-gray-50'
                      }`}
                    >
                      {/* Checkbox (delete mode only) */}
                      {deleteMode && (
                        <td className="pl-4 pr-2 py-3" onClick={e => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(inv.id)}
                            className="w-4 h-4 rounded cursor-pointer accent-red-500"
                          />
                        </td>
                      )}

                      {/* Invoice # */}
                      <td className="px-4 py-3 font-mono text-xs text-gray-500 whitespace-nowrap">
                        {inv.invoice_number}
                      </td>

                      {/* District */}
                      <td className="px-4 py-3 font-medium text-gray-900">{inv.district_name}</td>

                      {/* Billing period */}
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {fmtDate(inv.period_start)} – {fmtDate(inv.period_end)}
                      </td>

                      {/* Amount */}
                      <td className="px-4 py-3 font-medium text-gray-900 tabular-nums whitespace-nowrap">
                        {fmtAmount(inv.total_amount)}
                      </td>

                      {/* Due date */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={isOverdue ? 'text-red-600 font-medium' : 'text-gray-600'}>
                          {fmtDate(inv.due_date)}
                        </span>
                        {isOverdue && (
                          <span className="ml-2 text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded-full font-medium">
                            Overdue
                          </span>
                        )}
                      </td>

                      {/* Status toggle */}
                      <td className="px-4 py-3" onClick={e => deleteMode && e.stopPropagation()}>
                        {deleteMode ? (
                          <span
                            className="text-xs font-medium px-2.5 py-1 rounded-full"
                            style={inv.paid === 1
                              ? { background: BRONZE + '1a', color: BRONZE }
                              : { background: '#f3f4f6', color: '#6b7280' }}
                          >
                            {inv.paid === 1 ? 'Paid' : 'Unpaid'}
                          </span>
                        ) : hasError ? (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-red-600">{toggleError!.message}</span>
                            <button
                              onClick={() => setToggleError(null)}
                              className="text-xs text-gray-400 hover:text-gray-600 underline"
                            >
                              Dismiss
                            </button>
                          </div>
                        ) : isConfirming ? (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-gray-700 whitespace-nowrap">
                              {inv.paid === 1 ? 'Mark as unpaid?' : 'Mark as paid?'}
                            </span>
                            {inv.paid === 0 && (
                              <select
                                value={pendingMethod}
                                onChange={e => setPendingMethod(e.target.value)}
                                className="border border-gray-300 rounded-md px-2 py-0.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-gray-300"
                              >
                                <option value="">Method (optional)</option>
                                <option value="Check">Check</option>
                                <option value="ACH">ACH</option>
                                <option value="Direct Deposit">Direct Deposit</option>
                                <option value="Credit Card">Credit Card</option>
                                <option value="Cash">Cash</option>
                              </select>
                            )}
                            <button
                              onClick={() => handleToggle(inv)}
                              disabled={toggling}
                              className="text-xs font-semibold px-2.5 py-1 rounded-md text-white disabled:opacity-50 transition-opacity whitespace-nowrap"
                              style={{ background: inv.paid === 1 ? '#6b7280' : BRONZE }}
                            >
                              {toggling ? '…' : 'Confirm'}
                            </button>
                            <button
                              onClick={() => { setConfirmId(null); setPendingMethod('') }}
                              disabled={toggling}
                              className="text-xs text-gray-400 hover:text-gray-600 disabled:opacity-40"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <PaidToggle
                            paid={inv.paid === 1}
                            onClick={() => { setConfirmId(inv.id); setPendingMethod('') }}
                          />
                        )}
                      </td>

                      {/* Paid date */}
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                        {inv.paid_date ? fmtDate(inv.paid_date) : '—'}
                      </td>

                      {/* Payment method */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        {inv.payment_method
                          ? <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{inv.payment_method}</span>
                          : <span className="text-gray-300">—</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
