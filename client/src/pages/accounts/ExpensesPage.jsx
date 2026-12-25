import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import ConfirmDeleteModal from '../../components/ConfirmDeleteModal'
import ModalBackdrop from '../../components/ModalBackdrop'
import PaginatedTable from '../../components/PaginatedTable'
import ThemeDatePicker from '../../components/ThemeDatePicker'
import ThemeSelect from '../../components/ThemeSelect'
import { apiDelete, apiGet, apiPost } from '../../utils/api'
import { localDateString } from '../../utils/date'
import './ExpensesPage.css'

const categories = {
  General: ['Electricity', 'Phone bill', 'Courier', 'Stationery', 'Maintenance', 'Water charges', 'Rent', 'Petrol', 'WiFi bill', 'Staff welfare'],
  'IT & Software': ['Airtel', 'VI', 'AWS', 'GPS panel', 'Hostinger'],
  Communications: ['WhatsApp bill', 'SMS', 'RCS', 'Voice call']
}
const emptyForm = () => ({ category: 'General', item: '', vendor: '', amount: '', date: localDateString(), notes: '' })
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const displayDate = value => {
  const date = String(value || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—'
}

export default function ExpensesPage() {
  const [category, setCategory] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [data, setData] = useState({ rows: [], total: 0, amount: 0 })
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    if (category) query.set('category', category)
    if (from) query.set('from', from)
    if (to) query.set('to', to)
    try { setData(await apiGet(`/expenses?${query}`)) }
    catch (error) { toast.error(error.message) }
  }, [page, pageSize, category, from, to])
  useEffect(() => { load() }, [load])

  function closeForm() {
    setShowForm(false)
    setForm(emptyForm())
  }

  async function save(event) {
    event.preventDefault()
    if (!form.category || !form.item.trim() || !form.date || Number(form.amount) <= 0) {
      toast.error('Enter a category, item, amount, and date.')
      return
    }
    setSaving(true)
    try {
      await apiPost('/expenses', form)
      closeForm()
      setPage(1)
      await load()
      toast.success('Expense recorded')
    } catch (error) { toast.error(error.message) }
    finally { setSaving(false) }
  }

  async function remove() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await apiDelete(`/expenses/${deleteTarget.id}`)
      setDeleteTarget(null)
      await load()
      toast.success('Expense deleted')
    } catch (error) { toast.error(error.message) }
    finally { setDeleting(false) }
  }

  return <div className="page-container expenses-page animate-fade-in">
    <div className="page-header expenses-header">
      <div><h1 className="page-title">Expenses</h1><p className="page-subtitle">Track office, software, and communication costs.</p></div>
      <button type="button" className="btn-primary" onClick={() => setShowForm(true)}><Plus size={16} /> New Expense</button>
    </div>

    <div className="expenses-summary">
      <div className="glass-card expenses-summary-card"><span>Expenses</span><strong>{data.total}</strong></div>
      <div className="glass-card expenses-summary-card"><span>Total amount</span><strong>{money(data.amount)}</strong></div>
    </div>

    <div className="expenses-filters">
      <label className="form-group expenses-category-filter"><span className="form-label">Category</span><ThemeSelect value={category} onChange={e => { setCategory(e.target.value); setPage(1) }}><option value="">All categories</option>{Object.keys(categories).map(item => <option key={item} value={item}>{item}</option>)}</ThemeSelect></label>
      <label className="form-group"><span className="form-label">From</span><ThemeDatePicker value={from} onChange={e => { setFrom(e.target.value); setPage(1) }} placeholder="Any date" /></label>
      <label className="form-group"><span className="form-label">To</span><ThemeDatePicker value={to} onChange={e => { setTo(e.target.value); setPage(1) }} placeholder="Any date" /></label>
      {(category || from || to) && <button type="button" className="expenses-clear" onClick={() => { setCategory(''); setFrom(''); setTo(''); setPage(1) }}>Clear filters</button>}
    </div>

    <div className="table-pagination-shell expenses-table-shell">
      <PaginatedTable serverPagination={{ page, pageSize, total: data.total, onPageChange: setPage, onPageSizeChange: size => { setPageSize(size); setPage(1) } }}>
        <table className="data-table expenses-table">
          <thead><tr><th>Date</th><th>Category</th><th>Expense item</th><th>Vendor</th><th>Amount</th><th>Notes</th><th>Action</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}>
            <td>{displayDate(row.date)}</td>
            <td>{row.category}</td>
            <td><strong>{row.item}</strong></td>
            <td>{row.vendor || '—'}</td>
            <td className="expenses-amount">{money(row.amount)}</td>
            <td className="expenses-notes" title={row.notes || ''}>{row.notes || '—'}</td>
            <td><button type="button" className="expenses-delete" title="Delete expense" aria-label={`Delete ${row.item} expense`} onClick={() => setDeleteTarget(row)}><Trash2 size={15} /></button></td>
          </tr>)}{!data.rows.length && <tr><td colSpan="7" className="expenses-empty">No expenses found for these filters.</td></tr>}</tbody>
        </table>
      </PaginatedTable>
    </div>

    {showForm && <ModalBackdrop onClick={closeForm}>
      <div className="modal-box expenses-modal" role="dialog" aria-modal="true" aria-labelledby="expenses-form-title" onClick={event => event.stopPropagation()}>
        <div className="expenses-modal-header"><div><h2 id="expenses-form-title">New expense</h2><p>Record an office, software, or communication cost.</p></div><button type="button" className="expenses-close" aria-label="Close" onClick={closeForm}><X size={20} /></button></div>
        <form onSubmit={save}>
          <div className="expenses-form-grid">
            <label className="form-group"><span className="form-label">Category *</span><ThemeSelect value={form.category} onChange={e => setForm({ ...form, category: e.target.value, item: '' })}>{Object.keys(categories).map(item => <option key={item} value={item}>{item}</option>)}</ThemeSelect></label>
            <label className="form-group"><span className="form-label">Expense item *</span><input className="input-field" list="expense-items" required maxLength="100" value={form.item} onChange={e => setForm({ ...form, item: e.target.value })} placeholder="Choose or enter an item" /><datalist id="expense-items">{categories[form.category].map(item => <option key={item} value={item} />)}</datalist></label>
            <label className="form-group"><span className="form-label">Amount *</span><input className="input-field" type="number" min="0.01" step="0.01" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Date *</span><ThemeDatePicker value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
            <label className="form-group expenses-full"><span className="form-label">Vendor</span><input className="input-field" maxLength="255" value={form.vendor} onChange={e => setForm({ ...form, vendor: e.target.value })} /></label>
            <label className="form-group expenses-full"><span className="form-label">Notes</span><textarea className="input-field" rows="2" maxLength="2000" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
          </div>
          <div className="expenses-modal-actions"><button type="button" className="btn-secondary" onClick={closeForm}>Cancel</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Record Expense'}</button></div>
        </form>
      </div>
    </ModalBackdrop>}

    <ConfirmDeleteModal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={remove} title="Delete expense?" message={deleteTarget ? `Delete the ${deleteTarget.item} expense from ${displayDate(deleteTarget.date)}?` : ''} loading={deleting} />
  </div>
}
