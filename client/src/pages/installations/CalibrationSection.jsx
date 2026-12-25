import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { apiDownload, apiGet, apiUpload } from '../../utils/api'

export default function CalibrationSection() {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [records, setRecords] = useState({ rows: [], total: 0 })
  const [page, setPage] = useState(1)
  const load = useCallback(async () => {
    try { setRecords(await apiGet(`/fuel-calibrations?page=${page}&pageSize=25`)) }
    catch (error) { toast.error(error.message) }
  }, [page])
  useEffect(() => { load() }, [load])
  async function submit(action) {
    if (!file) return toast.error('Select a calibration workbook')
    const body = new FormData()
    body.append('file', file)
    setBusy(true)
    try {
      const result = await apiUpload(`/fuel-calibrations/${action}`, body)
      if (action === 'preview') setPreview(result)
      else { toast.success(`${result.imported} calibration rows imported; ${result.skipped} duplicates skipped`); setPreview(null); setFile(null); await load() }
    } catch (error) { toast.error(error.message) }
    finally { setBusy(false) }
  }
  return <div className="glass-card" style={{ padding: 20 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}><div><h2 style={{ fontSize: 18 }}>Fuel sensor calibration</h2><p className="page-subtitle">Upload an Excel workbook with vehicle number, sensor serial, calibration date, and tank capacity.</p></div><button className="btn-secondary" onClick={() => apiDownload('/fuel-calibrations/template.xlsx', 'fuel-calibration-template.xlsx').catch(error => toast.error(error.message))}>Download template</button></div>
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', margin: '16px 0' }}><input className="input-field" type="file" accept=".xlsx" onChange={e => { setFile(e.target.files?.[0] || null); setPreview(null) }} /><button className="btn-secondary" disabled={busy || !file} onClick={() => submit('preview')}>Preview import</button></div>
    {preview && <div style={{ marginBottom: 20 }}><p>{preview.importableCount} rows ready · {preview.errors.length} errors</p>{preview.errors.map(error => <p key={error.rowNumber} style={{ color: '#ef4444' }}>Row {error.rowNumber}: {error.message}</p>)}<button className="btn-primary" disabled={busy || preview.errors.length > 0 || preview.importableCount === 0} onClick={() => submit('import')}>Import calibration records</button></div>}
    <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Vehicle</th><th>Sensor serial</th><th>Calibration date</th><th>Tank capacity</th><th>Notes</th></tr></thead><tbody>{records.rows.map(row => <tr key={row.id}><td>{row.vehicleNumber}</td><td>{row.sensorSerial || '—'}</td><td>{String(row.calibratedAt).slice(0, 10)}</td><td>{row.tankCapacity || '—'}</td><td>{row.notes || '—'}</td></tr>)}{!records.rows.length && <tr><td colSpan="5">No calibration records.</td></tr>}</tbody></table></div>
    <div style={{ display: 'flex', justifyContent: 'end', gap: 8, marginTop: 12 }}><button className="btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="btn-secondary" disabled={page * 25 >= records.total} onClick={() => setPage(page + 1)}>Next</button></div>
  </div>
}
