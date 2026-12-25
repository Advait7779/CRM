import PaginatedTable from '../../components/PaginatedTable'
import { useCallback, useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Phone, Mail, MapPin, Upload, Download, Pencil, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { apiDelete, apiDownload, apiGet, apiPost, apiPut, apiUpload } from '../../utils/api'
import ConfirmDeleteModal from '../../components/ConfirmDeleteModal'

function serviceList(value) {
  if (Array.isArray(value)) return value
  try { return JSON.parse(value || '[]') } catch { return [] }
}

function money(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`
}

function photoCount(value) {
  if (!value) return 0
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.length : 1 } catch { return 1 }
}

export default function CustomerDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('overview')
  const [relatedPage, setRelatedPage] = useState(1)
  const [relatedPageSize, setRelatedPageSize] = useState(10)
  const [relatedTotal, setRelatedTotal] = useState(0)
  const [relatedReload, setRelatedReload] = useState(0)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [uploading, setUploading] = useState(false)
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null)
  const [vehicles, setVehicles] = useState([])
  const [installations, setInstallations] = useState([])
  const [vehicleForm, setVehicleForm] = useState({ vehicleNumber: '', deviceName: '', installerName: '', installedAt: '', expiresAt: '', address: '' })
  const [photoJob, setPhotoJob] = useState(null)

  const load = useCallback(async () => {
    try {
      const result = await apiGet(`/customers/${id}/overview?summaryOnly=1`)
      setData(result)
      setForm(result.customer)
    } catch (error) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (activeTab !== 'vehicles') return
    Promise.all([apiGet(`/customers/${id}/vehicles`), apiGet(`/customers/${id}/installations`)]).then(([vehicleList, jobList]) => {
      setVehicles(vehicleList)
      setInstallations(jobList)
    }).catch(error => toast.error(error.message))
  }, [id, activeTab, relatedReload])
  useEffect(() => {
    const type = activeTab === 'services' ? 'renewals' : activeTab
    if (!['renewals', 'documents', 'invoices', 'tickets'].includes(type)) return
    let active = true
    apiGet(`/customers/${id}/related?type=${type}&withTotal=1&page=${relatedPage}&pageSize=${relatedPageSize}`)
      .then(result => {
        if (!active) return
        setRelatedTotal(result.total)
        setData(previous => {
          if (!previous) return previous
          if (type === 'documents') return { ...previous, customer: { ...previous.customer, documents: result.rows } }
          return { ...previous, [type]: result.rows }
        })
      })
      .catch(error => { if (active) toast.error(error.message) })
    return () => { active = false }
  }, [id, activeTab, relatedPage, relatedPageSize, relatedReload])

  const saveProfile = async (event) => {
    event.preventDefault()
    try {
      const customer = await apiPut(`/customers/${id}`, {
        name: form.name,
        contact: form.contact,
        phone: form.phone,
        email: form.email,
        gst: form.gst,
        address: form.address,
        status: form.status
      })
      setData(prev => ({ ...prev, customer }))
      await load()
      setRelatedReload(value => value + 1)
      setEditing(false)
      toast.success('Customer profile updated')
    } catch (error) {
      toast.error(error.message)
    }
  }

  const uploadDocument = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const body = new FormData()
    body.append('document', file)
    setUploading(true)
    try {
      await apiUpload(`/customers/${id}/documents`, body)
      await load()
      setRelatedReload(value => value + 1)
      toast.success('Document uploaded')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  const deleteDocument = async (document) => {
    try {
      await apiDelete(`/documents/${document.id}`)
      setData(prev => ({
        ...prev,
        customer: { ...prev.customer, documents: prev.customer.documents.filter(item => item.id !== document.id) }
      }))
      setRelatedReload(value => value + 1)
      toast.success('Document deleted')
    } catch (error) {
      toast.error(error.message)
    }
  }

  const addVehicle = async event => {
    event.preventDefault()
    try {
      await apiPost(`/customers/${id}/vehicles`, vehicleForm)
      setVehicleForm({ vehicleNumber: '', deviceName: '', installerName: '', installedAt: '', expiresAt: '', address: '' })
      setRelatedReload(value => value + 1)
      toast.success('Vehicle saved')
    } catch (error) { toast.error(error.message) }
  }

  if (loading) return <div className="glass-card" style={{ padding: 30 }}>Loading customer...</div>
  if (!data) return <div className="glass-card" style={{ padding: 30 }}>Customer could not be loaded.</div>

  const { customer, invoices, renewals } = data
  const tabs = ['overview', 'vehicles', 'services', 'documents', 'invoices']

  return (
    <div className="animate-fade-in">
      <button onClick={() => navigate('/customers')} className="btn-secondary" style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} /> Back to Customers
      </button>

      <div className="page-header">
        <div>
          <h1 className="page-title">{customer.name}</h1>
          <p className="page-subtitle">{customer.contact || 'No contact person'} · GST: {customer.gst || 'Not provided'}</p>
        </div>
        <button className="btn-secondary" onClick={() => setEditing(value => !value)}>
          <Pencil size={15} /> {editing ? 'Cancel Editing' : 'Edit Profile'}
        </button>
      </div>

      {editing && (
        <form className="glass-card" onSubmit={saveProfile} style={{ padding: 22, marginBottom: 20 }}>
          <div className="form-grid-3">
            {[
              ['name', 'Company Name', 'text'],
              ['contact', 'Contact Person', 'text'],
              ['phone', 'Phone', 'text'],
              ['email', 'Email', 'email'],
              ['gst', 'GSTIN', 'text'],
              ['status', 'Status', 'text']
            ].map(([field, label, type]) => (
              <div className="form-group" key={field}>
                <label className="form-label">{label}</label>
                <input className="input-field" type={type} value={form[field] || ''} onChange={e => setForm(current => ({ ...current, [field]: e.target.value }))} />
              </div>
            ))}
          </div>
          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label">Address</label>
            <textarea className="input-field" rows={2} value={form.address || ''} onChange={e => setForm(current => ({ ...current, address: e.target.value }))} />
          </div>
          <button className="btn-primary" type="submit" style={{ marginTop: 14 }}>Save Customer</button>
        </form>
      )}

      <div style={{ display: 'flex', gap: 12, borderBottom: '1px solid var(--border-subtle)', marginBottom: 24, overflowX: 'auto' }}>
        {tabs.map(tab => (
          <button key={tab} onClick={() => { setActiveTab(tab); setRelatedPage(1) }} style={{
            padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer',
            color: activeTab === tab ? '#6366f1' : 'var(--text-secondary)',
            borderBottom: activeTab === tab ? '2px solid #6366f1' : '2px solid transparent',
            textTransform: 'capitalize', fontWeight: 600
          }}>{tab}</button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="form-grid-2">
          <div className="glass-card" style={{ padding: 24 }}>
            <h3 style={{ marginBottom: 18 }}>Contact Profile</h3>
            <p><Phone size={15} /> {customer.phone}</p>
            <p style={{ marginTop: 12 }}><Mail size={15} /> {customer.email || 'No email'}</p>
            <p style={{ marginTop: 12 }}><MapPin size={15} /> {customer.address || 'No address'}</p>
          </div>
          <div className="glass-card" style={{ padding: 24 }}>
            <h3 style={{ marginBottom: 18 }}>Relationship Summary</h3>
            <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div><strong>{data.counts.invoices}</strong><div className="text-muted">Invoices</div></div>
              <div><strong>{data.counts.installations}</strong><div className="text-muted">Installations</div></div>
            </div>
          </div>
        </div>
      )}
      {activeTab === 'vehicles' && <>
        <div className="glass-card" style={{ padding: 20, marginBottom: 20 }}>
          <h3 style={{ marginBottom: 14 }}>Add vehicle and device</h3>
          <form onSubmit={addVehicle}><div className="form-grid-3">
            <label className="form-group"><span className="form-label">Vehicle number *</span><input className="input-field" required value={vehicleForm.vehicleNumber} onChange={e => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value.toUpperCase() })} /></label>
            <label className="form-group"><span className="form-label">Device name *</span><input className="input-field" required value={vehicleForm.deviceName} onChange={e => setVehicleForm({ ...vehicleForm, deviceName: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Installer</span><input className="input-field" value={vehicleForm.installerName} onChange={e => setVehicleForm({ ...vehicleForm, installerName: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Installed date *</span><input className="input-field" type="date" required value={vehicleForm.installedAt} onChange={e => setVehicleForm({ ...vehicleForm, installedAt: e.target.value })} /></label>
            <label className="form-group"><span className="form-label">Expiry date</span><input className="input-field" type="date" value={vehicleForm.expiresAt} onChange={e => setVehicleForm({ ...vehicleForm, expiresAt: e.target.value })} /><span className="text-muted">Defaults to one year after installation.</span></label>
            <label className="form-group"><span className="form-label">Address</span><input className="input-field" value={vehicleForm.address} onChange={e => setVehicleForm({ ...vehicleForm, address: e.target.value })} /></label>
          </div><button className="btn-primary" style={{ marginTop: 14 }}>Save vehicle</button></form>
        </div>
        <h3 style={{ marginBottom: 12 }}>Vehicles</h3><div style={{ overflowX: 'auto', marginBottom: 24 }}><table className="data-table"><thead><tr><th>Vehicle</th><th>Device</th><th>Installer</th><th>Installed</th><th>Expiry</th><th>Address</th><th>Photos</th></tr></thead><tbody>{vehicles.map(item => <tr key={item.id}><td>{item.vehicleNumber}</td><td>{item.deviceName}</td><td>{item.installerName || '—'}</td><td>{String(item.installedAt).slice(0, 10)}</td><td>{String(item.expiresAt).slice(0, 10)}</td><td>{item.address || '—'}</td><td>{item.installationId && item.Installations?.reportPhoto ? <button className="btn-secondary" onClick={() => setPhotoJob({ id: item.installationId, reportPhoto: item.Installations.reportPhoto })}>Photos ({photoCount(item.Installations.reportPhoto)})</button> : '—'}</td></tr>)}{!vehicles.length && <tr><td colSpan="7">No vehicles recorded.</td></tr>}</tbody></table></div>
        <h3 style={{ marginBottom: 12 }}>Installation and service history</h3><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Date</th><th>Type</th><th>Vehicle / Site</th><th>Technician</th><th>Service</th><th>Material</th><th>Status</th><th>Photos</th></tr></thead><tbody>{installations.map(item => <tr key={item.id}><td>{item.date ? String(item.date).slice(0, 10) : '—'}</td><td>{item.type}</td><td>{item.vehicle || item.site || '—'}</td><td>{item.installer || item.tech || '—'}</td><td>{item.serviceType || '—'}</td><td>{item.material || '—'}</td><td>{item.status}</td><td>{item.reportPhoto ? <button className="btn-secondary" onClick={() => setPhotoJob(item)}>Photos ({photoCount(item.reportPhoto)})</button> : '—'}</td></tr>)}{!installations.length && <tr><td colSpan="8">No installations recorded.</td></tr>}</tbody></table></div>
      </>}

      {activeTab === 'services' && (
        <>
          <div className="glass-card" style={{ padding: 24 }}>
            <h3>Active Services</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
              {serviceList(customer.services).map(service => <span className="badge badge-primary" key={service}>{service}</span>)}
              {serviceList(customer.services).length === 0 && <span className="text-muted">No services recorded.</span>}
            </div>
          </div>
          <h3 style={{ marginTop: 28, marginBottom: 12 }}>Renewals</h3>
          <PaginatedTable serverPagination={{ page: relatedPage, pageSize: relatedPageSize, total: relatedTotal, onPageChange: setRelatedPage, onPageSizeChange: size => { setRelatedPageSize(size); setRelatedPage(1) } }}><table className="data-table">
            <thead><tr><th>Type</th><th>Next Due</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {renewals.map(item => <tr key={item.id}><td>{item.type}</td><td>{item.nextDue}</td><td>{item.amount}</td><td>{item.status}</td></tr>)}
              {renewals.length === 0 && <tr><td colSpan="4">No renewal records.</td></tr>}
            </tbody>
          </table></PaginatedTable>
        </>
      )}
      {activeTab === 'documents' && (
        <>
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Customer Documents</h3>
              <label className="btn-primary" style={{ cursor: 'pointer' }}>
                <Upload size={15} /> {uploading ? 'Uploading...' : 'Upload'}
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" hidden disabled={uploading} onChange={uploadDocument} />
              </label>
            </div>
          </div>
          <PaginatedTable serverPagination={{ page: relatedPage, pageSize: relatedPageSize, total: relatedTotal, onPageChange: setRelatedPage, onPageSizeChange: size => { setRelatedPageSize(size); setRelatedPage(1) } }}><table className="data-table">
            <thead><tr><th>File</th><th>Uploaded</th><th>Size</th><th>Actions</th></tr></thead>
            <tbody>
              {(customer.documents || []).map(document => (
                <tr key={document.id}>
                  <td>{document.originalName}</td>
                  <td>{new Date(document.createdAt).toLocaleDateString('en-IN')}</td>
                  <td>{(document.size / 1024 / 1024).toFixed(2)} MB</td>
                  <td style={{ display: 'flex', gap: 8 }}>
                    <button className="btn-secondary" onClick={() => apiDownload(`/documents/${document.id}/download`, document.originalName).catch(error => toast.error(error.message))}><Download size={14} /></button>
                    <button className="btn-secondary" onClick={() => setConfirmDeleteDoc(document)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
              {(customer.documents || []).length === 0 && <tr><td colSpan="4">No documents uploaded.</td></tr>}
            </tbody>
          </table></PaginatedTable>
        </>
      )}

      {activeTab === 'invoices' && (
        <div className="table-pagination-shell" style={{ overflow: 'hidden' }}>
          <PaginatedTable serverPagination={{ page: relatedPage, pageSize: relatedPageSize, total: relatedTotal, onPageChange: setRelatedPage, onPageSizeChange: size => { setRelatedPageSize(size); setRelatedPage(1) } }}><table className="data-table">
            <thead><tr><th>Invoice</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {invoices.map(item => <tr key={item.id}><td>{item.id}</td><td>{item.date}</td><td>{money(item.total)}</td><td>{item.status}</td></tr>)}
              {invoices.length === 0 && <tr><td colSpan="4">No invoices.</td></tr>}
            </tbody>
          </table></PaginatedTable>
        </div>
      )}


      {photoJob && <div className="modal-backdrop" onClick={() => setPhotoJob(null)}><div className="modal-box" onClick={e => e.stopPropagation()}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3>Installation photos</h3><button className="btn-secondary" onClick={() => setPhotoJob(null)}>Close</button></div><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>{Array.from({ length: photoCount(photoJob.reportPhoto) }, (_, index) => <button key={index} className="btn-secondary" onClick={() => apiDownload(`/installations/${photoJob.id}/proof/photo?index=${index}`, `installation-${photoJob.id}-photo-${index + 1}`).catch(error => toast.error(error.message))}>Download photo {index + 1}</button>)}</div></div></div>}
      <ConfirmDeleteModal
        isOpen={Boolean(confirmDeleteDoc)}
        onClose={() => setConfirmDeleteDoc(null)}
        title="Delete Document"
        subtitle={confirmDeleteDoc ? `File: ${confirmDeleteDoc.originalName}` : ''}
        message={
          confirmDeleteDoc ? (
            <>Are you sure you want to delete document <strong style={{ color: 'var(--text-primary)' }}>{confirmDeleteDoc.originalName}</strong>? This action cannot be undone.</>
          ) : null
        }
        confirmText="Delete Document"
        onConfirm={async () => {
          if (!confirmDeleteDoc) return
          await deleteDocument(confirmDeleteDoc)
          setConfirmDeleteDoc(null)
        }}
      />
    </div>
  )
}
