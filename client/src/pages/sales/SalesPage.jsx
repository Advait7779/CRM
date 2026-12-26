import { useCallback, useEffect, useMemo, useState } from 'react'
import { Eye, Plus, Upload, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import ModalBackdrop from '../../components/ModalBackdrop'
import PaginatedTable from '../../components/PaginatedTable'
import ThemeDatePicker from '../../components/ThemeDatePicker'
import ThemeSelect from '../../components/ThemeSelect'
import { useAuth } from '../../context/AuthContext'
import { apiGet, apiGetAll, apiGetBlob, apiPost, apiUpload } from '../../utils/api'
import { localDateString, localMonthString } from '../../utils/date'
import './SalesPage.css'

const currency = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const displayDate = value => {
  const date = String(value || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—'
}
const emptyForm = () => ({ customerId: '', customerName: '', leadId: '', salespersonId: '', address: '', deviceName: '', amount: '', paymentAmount: '', soldAt: localDateString(), installedAt: '', notes: '' })

export default function SalesPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const canCreate = user?.role !== 'accounts'
  const initialCustomerId = searchParams.get('customerId') || ''
  const initialLeadId = searchParams.get('leadId') || ''
  const [activeTab, setActiveTab] = useState('records')
  const [breakdown, setBreakdown] = useState('monthly')
  const [showForm, setShowForm] = useState(Boolean(initialCustomerId && canCreate))
  const [rows, setRows] = useState([])
  const [report, setReport] = useState([])
  const [summary, setSummary] = useState({ total: 0, amount: 0, received: 0 })
  const [customers, setCustomers] = useState([])
  const [staff, setStaff] = useState([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [month, setMonth] = useState(localMonthString())
  const [salespersonId, setSalespersonId] = useState('')
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ ...emptyForm(), customerId: initialCustomerId, leadId: initialLeadId })
  const [proof, setProof] = useState(null)
  const [proofPreview, setProofPreview] = useState(null)
  const [viewingProofId, setViewingProofId] = useState(null)

  useEffect(() => () => {
    if (proofPreview?.url) URL.revokeObjectURL(proofPreview.url)
  }, [proofPreview])

  const monthlyTotals = useMemo(() => Object.values(report.reduce((byEmployee, row) => {
    const previous = byEmployee[row.salespersonId] || { salesperson: row.salesperson, count: 0, amount: 0, received: 0 }
    byEmployee[row.salespersonId] = { ...previous, count: previous.count + row.count,
      amount: previous.amount + row.amount, received: previous.received + row.received }
    return byEmployee
  }, {})).sort((a, b) => b.amount - a.amount), [report])
  const reportRows = breakdown === 'monthly' ? monthlyTotals : report

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (salespersonId) params.set('salespersonId', salespersonId)
    try {
      const [sales, tally] = await Promise.all([apiGet(`/sales-records?${params}`), apiGet(`/sales-records/report?month=${month}`)])
      setRows(sales.rows)
      setSummary(sales)
      setReport(tally)
    } catch (error) { toast.error(error.message) }
  }, [page, pageSize, from, to, salespersonId, month])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    Promise.all([apiGetAll('/customers'), apiGet('/staff-options')]).then(([list, users]) => {
      setCustomers(list)
      setStaff(users.filter(item => ['super_admin', 'director', 'sales_manager', 'sales_executive'].includes(item.role)))
      setForm(current => {
        const customer = list.find(item => String(item.id) === String(current.customerId))
        return customer ? { ...current, customerName: current.customerName || customer.name,
          address: current.address || customer.address || '' } : current
      })
    }).catch(error => toast.error(error.message))
  }, [])

  function closeForm() {
    setShowForm(false)
    setForm(emptyForm())
    setProof(null)
  }

  async function save(event) {
    event.preventDefault()
    if (!form.customerName.trim() || (user?.role !== 'sales_executive' && !form.salespersonId) || !form.soldAt || !form.address.trim()) {
      toast.error('Enter a customer name and address, then select a salesperson and sale date.')
      return
    }
    setSaving(true)
    try {
      const sale = await apiPost('/sales-records', form)
      let proofFailed = false
      if (proof) {
        const data = new FormData()
        data.append('proof', proof)
        if (form.paymentAmount) data.append('paymentAmount', form.paymentAmount)
        try { await apiUpload(`/sales-records/${sale.id}/proof`, data) }
        catch (error) { proofFailed = true; toast.error(`Sale recorded, but payment proof failed: ${error.message}`) }
      }
      closeForm()
      setActiveTab('records')
      setPage(1)
      await load()
      if (!proofFailed) toast.success('Sale recorded')
    } catch (error) { toast.error(error.message) }
    finally { setSaving(false) }
  }

  async function uploadProof(row, file) {
    if (!file) return
    const body = new FormData()
    body.append('proof', file)
    try { await apiUpload(`/sales-records/${row.id}/proof`, body); await load(); toast.success('Payment screenshot saved') }
    catch (error) { toast.error(error.message) }
  }

  async function viewProof(row) {
    setViewingProofId(row.id)
    try {
      const image = await apiGetBlob(`/sales-records/${row.id}/proof`)
      if (!image.type.startsWith('image/')) throw new Error('Payment proof is not an image.')
      setProofPreview({ url: URL.createObjectURL(image), customer: row.customerName || row.Customers?.name || 'Customer' })
    } catch (error) { toast.error(error.message) }
    finally { setViewingProofId(null) }
  }

  return <div className="page-container sales-page animate-fade-in">
    <div className="page-header sales-header">
      <div><h1 className="page-title">Sales</h1><p className="page-subtitle">Sales records and employee performance.</p></div>
      {canCreate && <button type="button" className="btn-primary" onClick={() => setShowForm(true)}><Plus size={16} /> New Sale</button>}
    </div>

    {activeTab === 'records' && <div className="sales-summary">
      <div className="glass-card sales-summary-card"><span>Sales</span><strong>{summary.total}</strong></div>
      <div className="glass-card sales-summary-card"><span>Sale amount</span><strong>{currency(summary.amount)}</strong></div>
      <div className="glass-card sales-summary-card"><span>Received</span><strong>{currency(summary.received)}</strong></div>
    </div>}

    <div className="sales-tabs" role="tablist" aria-label="Sales views">
      <button type="button" role="tab" aria-selected={activeTab === 'records'} className={activeTab === 'records' ? 'active' : ''} onClick={() => setActiveTab('records')}>Sales records</button>
      <button type="button" role="tab" aria-selected={activeTab === 'totals'} className={activeTab === 'totals' ? 'active' : ''} onClick={() => setActiveTab('totals')}>Employee totals</button>
    </div>

    {activeTab === 'records' ? <>
      <div className="sales-filters">
        <label className="form-group"><span className="form-label">From</span><ThemeDatePicker value={from} onChange={e => { setFrom(e.target.value); setPage(1) }} placeholder="Any date" /></label>
        <label className="form-group"><span className="form-label">To</span><ThemeDatePicker value={to} onChange={e => { setTo(e.target.value); setPage(1) }} placeholder="Any date" /></label>
        {user?.role !== 'sales_executive' && <label className="form-group sales-staff-filter"><span className="form-label">Salesperson</span><ThemeSelect value={salespersonId} onChange={e => { setSalespersonId(e.target.value); setPage(1) }}><option value="">All salespeople</option>{staff.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</ThemeSelect></label>}
        {(from || to || salespersonId) && <button type="button" className="sales-clear" onClick={() => { setFrom(''); setTo(''); setSalespersonId(''); setPage(1) }}>Clear filters</button>}
      </div>
      <div className="table-pagination-shell sales-table-shell">
        <PaginatedTable serverPagination={{ page, pageSize, total: summary.total, onPageChange: setPage, onPageSizeChange: size => { setPageSize(size); setPage(1) } }}>
          <table className="data-table sales-table">
            <thead><tr><th>Date</th><th>Customer</th><th>Address / location</th><th>Salesperson</th><th>Device / service</th><th>Sale amount</th><th>Received</th><th>Payment proof</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td>{displayDate(row.soldAt)}</td>
              <td><strong>{row.customerName || row.Customers?.name || '—'}</strong>{row.Customers?.phone && <small>{row.Customers.phone}</small>}</td>
              <td className="sales-address" title={row.address || row.Customers?.address || ''}>{row.address || row.Customers?.address || '—'}</td>
              <td>{row.Users?.name || '—'}</td>
              <td>{row.deviceName}</td>
              <td className="sales-amount">{currency(row.amount)}</td>
              <td>{currency(row.paymentAmount)}</td>
              <td><div className="sales-proof-actions">
                {row.paymentProof && <button type="button" className="sales-icon-button" title="View payment proof" aria-label={`View payment proof for ${row.customerName || row.Customers?.name || 'customer'}`} disabled={viewingProofId === row.id} onClick={() => viewProof(row)}><Eye size={15} /></button>}
                {canCreate && <label className="sales-icon-button" title={row.paymentProof ? 'Replace payment proof' : 'Upload payment proof'}><Upload size={15} /><span className="sr-only">Upload payment proof</span><input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { uploadProof(row, e.target.files?.[0]); e.target.value = '' }} /></label>}
                {!row.paymentProof && !canCreate && '—'}
              </div></td>
            </tr>)}{!rows.length && <tr><td colSpan="8" className="sales-empty">No sales found for these filters.</td></tr>}</tbody>
          </table>
        </PaginatedTable>
      </div>
    </> : <>
      <div className="sales-filters sales-report-filters">
        <label className="form-group"><span className="form-label">Month</span><input className="input-field" type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
        <div className="sales-view-switch" aria-label="Employee totals breakdown">
          <button type="button" className={breakdown === 'monthly' ? 'active' : ''} onClick={() => setBreakdown('monthly')}>By employee</button>
          <button type="button" className={breakdown === 'daily' ? 'active' : ''} onClick={() => setBreakdown('daily')}>By day</button>
        </div>
      </div>
      <div className="table-pagination-shell sales-table-shell">
        <PaginatedTable>
          <table className="data-table sales-table">
            <thead><tr>{breakdown === 'daily' && <th>Date</th>}<th>Salesperson</th><th>Sales</th><th>Sale amount</th><th>Received</th></tr></thead>
            <tbody>{reportRows.map((row, index) => <tr key={breakdown === 'monthly' ? row.salesperson : `${row.date}-${row.salespersonId}-${index}`}>
              {breakdown === 'daily' && <td>{displayDate(row.date)}</td>}
              <td><strong>{row.salesperson}</strong></td><td>{row.count}</td><td className="sales-amount">{currency(row.amount)}</td><td>{currency(row.received)}</td>
            </tr>)}{!reportRows.length && <tr><td colSpan={breakdown === 'daily' ? 5 : 4} className="sales-empty">No sales in this month.</td></tr>}</tbody>
          </table>
        </PaginatedTable>
      </div>
    </>}

    {proofPreview && <ModalBackdrop onClick={() => setProofPreview(null)}>
      <div className="modal-box sales-proof-modal" role="dialog" aria-modal="true" aria-label="Payment proof" onClick={event => event.stopPropagation()}>
        <div className="sales-modal-header"><div><h2>Payment proof</h2><p>{proofPreview.customer}</p></div><button type="button" className="sales-close" aria-label="Close payment proof" onClick={() => setProofPreview(null)}><X size={20} /></button></div>
        <img className="sales-proof-image" src={proofPreview.url} alt={`Payment proof for ${proofPreview.customer}`} />
      </div>
    </ModalBackdrop>}

    {showForm && canCreate && <ModalBackdrop onClick={closeForm}>
      <div className="modal-box sales-modal" role="dialog" aria-modal="true" aria-labelledby="sales-form-title" onClick={event => event.stopPropagation()}>
        <div className="sales-modal-header"><div><h2 id="sales-form-title">New sale</h2><p>Record the sale details and payment proof.</p></div><button type="button" className="sales-close" aria-label="Close" onClick={closeForm}><X size={20} /></button></div>
        <form onSubmit={save}>
          {form.leadId && <p className="sales-lead-note">Recording sale for lead #{form.leadId}</p>}
          <div className="sales-form-grid">
            <label className="form-group"><span className="form-label">Customer name *</span><input className="input-field" required maxLength="255" value={form.customerName} onChange={e => {
              const name = e.target.value
              setForm(current => {
                const linked = customers.find(item => String(item.id) === String(current.customerId))
                const keepLink = linked && linked.name.trim().toLowerCase() === name.trim().toLowerCase()
                return { ...current, customerName: name, ...(keepLink ? {} : { customerId: '', leadId: '' }) }
              })
            }} placeholder="Enter customer name" /></label>
            <label className="form-group"><span className="form-label">Salesperson *</span><ThemeSelect required value={user?.role === 'sales_executive' ? user.id : form.salespersonId} onChange={e => setForm({ ...form, salespersonId: e.target.value })} disabled={user?.role === 'sales_executive'}><option value="">Select salesperson</option>{staff.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</ThemeSelect></label>
            <label className="form-group sales-address-field"><span className="form-label">Customer address / location *</span><textarea className="input-field" required maxLength="1000" rows="2" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Enter the address or installation location" /></label>
            <label className="form-group"><span className="form-label">Device / service *</span><input className="input-field" required value={form.deviceName} onChange={e => setForm({ ...form, deviceName: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Sale amount *</span><input className="input-field" type="number" min="0.01" step="0.01" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Amount received</span><input className="input-field" type="number" min="0.01" step="0.01" value={form.paymentAmount} onChange={e => setForm({ ...form, paymentAmount: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Sale date *</span><ThemeDatePicker value={form.soldAt} onChange={e => setForm({ ...form, soldAt: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Installation date</span><ThemeDatePicker value={form.installedAt} onChange={e => setForm({ ...form, installedAt: e.target.value })} placeholder="Optional" /></label>
            <label className="form-group"><span className="form-label">Payment screenshot</span><input className="input-field" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setProof(e.target.files?.[0] || null)} /></label>
            <label className="form-group sales-notes"><span className="form-label">Notes</span><textarea className="input-field" rows="2" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
          </div>
          <div className="sales-modal-actions"><button type="button" className="btn-secondary" onClick={closeForm}>Cancel</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Record Sale'}</button></div>
        </form>
      </div>
    </ModalBackdrop>}
  </div>
}
