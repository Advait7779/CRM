import { useEffect, useState } from 'react'
import { MessageSquare, Phone, PhoneCall, Save, ExternalLink } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { apiGet, apiPost, apiPut } from '../../utils/api'

const CUSTOMER_SETTING_KEYS = ['sms_webhook_url', 'whatsapp_webhook_url', 'rcs_webhook_url', 'voice_call_webhook_url']
const JUSTDIAL_GROUPS = [
  { id: 'cctv', title: 'CCTV', description: 'CCTV installation and repair enquiries' },
  { id: 'gps_fuel', title: 'GPS & Fuel Sensor', description: 'GPS tracking and fuel sensor enquiries' },
  { id: 'digital', title: 'Digital Services', description: 'SMS, WABA, RCS, voice, website, software, and digital marketing enquiries (runs for Justdial enquiries & Website CMS leads)' }
]
const JUSTDIAL_CHANNELS = [
  { id: 'sms', label: 'SMS' },
  { id: 'rcs', label: 'RCS' },
  { id: 'voice', label: 'Voice Call' },
  { id: 'whatsapp', label: 'WhatsApp WABA' }
]
const FACEBOOK_CHANNELS = JUSTDIAL_CHANNELS.filter(channel => channel.id !== 'voice')
const GREETING_OPTIONS = [
  { occasion: 'birthday', channel: 'sms', label: 'Birthday SMS' },
  { occasion: 'birthday', channel: 'voice', label: 'Birthday Voice Call' },
  { occasion: 'anniversary', channel: 'sms', label: 'Anniversary SMS' },
  { occasion: 'anniversary', channel: 'voice', label: 'Anniversary Voice Call' }
]
const SETTING_KEYS = [
  ...CUSTOMER_SETTING_KEYS,
  'gps_renewal_expired_sms_webhook_url',
  ...GREETING_OPTIONS.flatMap(option => [
    `greeting_${option.occasion}_${option.channel}_webhook_url`,
    `greeting_${option.occasion}_${option.channel}_preview_text`
  ]),
  ...JUSTDIAL_GROUPS.flatMap(group => JUSTDIAL_CHANNELS.map(channel => `justdial_${group.id}_${channel.id}_webhook_url`)),
  ...JUSTDIAL_GROUPS.flatMap(group => FACEBOOK_CHANNELS.map(channel => `facebook_${group.id}_${channel.id}_webhook_url`))
]
const emptySettings = () => Object.fromEntries(SETTING_KEYS.map(key => [key, '']))
const readSettings = data => Object.fromEntries(SETTING_KEYS.map(key => [key, data?.[key] || '']))

export default function SettingsPage() {
  const { user } = useAuth()
  const [form, setForm] = useState(emptySettings)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [savedSmsUrl, setSavedSmsUrl] = useState('')
  const [smsMode, setSmsMode] = useState('range')
  const [smsFrom, setSmsFrom] = useState('')
  const [smsTo, setSmsTo] = useState('')
  const [smsMonth, setSmsMonth] = useState('')
  const [smsPreview, setSmsPreview] = useState(null)
  const [previewingSms, setPreviewingSms] = useState(false)
  const [sendingSms, setSendingSms] = useState(false)

  const isAdmin = ['super_admin', 'director'].includes(user?.role)

  useEffect(() => {
    if (!isAdmin) { setLoading(false); return }
    apiGet('/settings')
      .then(data => { setForm(readSettings(data)); setSavedSmsUrl(data?.gps_renewal_expired_sms_webhook_url || '') })
      .catch(error => toast.error(error.message))
      .finally(() => setLoading(false))
  }, [isAdmin])

  const saveSettings = async event => {
    event.preventDefault()
    setSaving(true)
    try {
      const updated = await apiPut('/settings', form)
      setForm(readSettings(updated))
      setSavedSmsUrl(updated.gps_renewal_expired_sms_webhook_url || '')
      setSmsPreview(null)
      toast.success('Settings saved successfully')
    } catch (error) { toast.error(error.message) }
    finally { setSaving(false) }
  }

  const previewSmsRecipients = async () => {
    setPreviewingSms(true)
    setSmsPreview(null)
    try {
      const result = await apiPost('/gps-renewals/sms/preview', { mode: smsMode, from: smsFrom, to: smsTo })
      setSmsPreview(result)
    } catch (error) { toast.error(error.message) }
    finally { setPreviewingSms(false) }
  }

  const sendSms = async () => {
    if (sendingSms) return
    setSendingSms(true)
    try {
      const preview = await apiPost('/gps-renewals/sms/preview', { mode: smsMode, from: smsFrom, to: smsTo })
      setSmsPreview(preview)
      if (preview.configuration !== 'enabled') return toast.error('Save a valid GPS renewal SMS URL first.')
      if (!preview.eligible) return toast('No eligible vehicles to message.', { icon: 'ℹ️' })
      const scope = smsMode === 'all' ? 'all expired renewal dates' : `${smsFrom} through ${smsTo} (expired renewals only)`
      if (!window.confirm(`Send GPS renewal SMS to ${preview.eligible} vehicle${preview.eligible === 1 ? '' : 's'} for ${scope}?`)) return
      const result = await apiPost('/gps-renewals/sms/send', {
        mode: smsMode, from: smsFrom, to: smsTo, recipientIds: preview.recipientIds
      })
      toast.success(`${result.queued} GPS renewal SMS request${result.queued === 1 ? '' : 's'} queued.`)
      setSmsPreview(null)
    } catch (error) { toast.error(error.message) }
    finally { setSendingSms(false) }
  }

  const chooseSmsMonth = value => {
    setSmsMonth(value)
    setSmsMode('range')
    setSmsPreview(null)
    if (value) {
      const [year, month] = value.split('-').map(Number)
      setSmsFrom(`${value}-01`)
      setSmsTo(`${value}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`)
    }
  }

  if (!isAdmin) {
    return (
      <div className="animate-fade-in">
        <div className="page-header">
          <div><h1 className="page-title">Settings</h1><p className="page-subtitle">You do not have permission to access settings.</p></div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="animate-fade-in">
        <div className="page-header">
          <div><h1 className="page-title">Settings</h1><p className="page-subtitle">Loading...</p></div>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Configure notification URLs for customers, manual leads, greetings, and Justdial enquiries.</p>
        </div>
      </div>

      <form onSubmit={saveSettings}>
        <h2 style={{ fontSize: 19, margin: '0 0 6px' }}>New Customer & Manual Lead Notifications</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 18px' }}>These four URLs run when a customer profile or a manually entered lead is created.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          {/* SMS API Webhook */}
          <div className="glass-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #10b981, #059669)', display: 'grid', placeItems: 'center' }}>
                <Phone size={18} color="white" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>SMS API</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>Advait Digital SMS Gateway</p>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                SMS Webhook URL
                <ExternalLink size={12} style={{ color: 'var(--text-secondary)' }} />
              </label>
              <textarea
                className="input-field"
                value={form.sms_webhook_url}
                onChange={e => setForm(current => ({ ...current, sms_webhook_url: e.target.value }))}
                placeholder="https://appapi.advaitdigital.co.in/api/smsapi?key=..."
                style={{ minHeight: 120, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
              />
              <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                Paste the full SMS API endpoint URL including all query parameters (key, route, sender, number, sms, templateid).
              </p>
            </div>
          </div>

          {/* WhatsApp WABA Webhook */}
          <div className="glass-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #25d366, #128c7e)', display: 'grid', placeItems: 'center' }}>
                <MessageSquare size={18} color="white" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>WhatsApp WABA API</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>WhatsApp Business API Gateway</p>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                WhatsApp Webhook URL
                <ExternalLink size={12} style={{ color: 'var(--text-secondary)' }} />
              </label>
              <textarea
                className="input-field"
                value={form.whatsapp_webhook_url}
                onChange={e => setForm(current => ({ ...current, whatsapp_webhook_url: e.target.value }))}
                placeholder="https://api.example.com/whatsapp/webhook?..."
                style={{ minHeight: 120, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
              />
              <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                Paste the full WhatsApp WABA API webhook URL for sending messages and notifications.
              </p>
            </div>
          </div>

          {/* RCS Webhook */}
          <div className="glass-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)', display: 'grid', placeItems: 'center' }}>
                <MessageSquare size={18} color="white" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>RCS API</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>Rich Communication Services Gateway</p>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                RCS Webhook URL
                <ExternalLink size={12} style={{ color: 'var(--text-secondary)' }} />
              </label>
              <textarea
                className="input-field"
                value={form.rcs_webhook_url}
                onChange={e => setForm(current => ({ ...current, rcs_webhook_url: e.target.value }))}
                placeholder="https://api.example.com/send-rcs?phone=..."
                style={{ minHeight: 120, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
              />
              <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                Paste the full RCS API URL. The phone or number value is replaced, or phone is appended when absent.
              </p>
            </div>
          </div>

          {/* Voice Call Webhook */}
          <div className="glass-card" style={{ padding: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #ec4899, #be185d)', display: 'grid', placeItems: 'center' }}>
                <PhoneCall size={18} color="white" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Voice Call API</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>Automated Voice Call Gateway</p>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                Voice Call Webhook URL
                <ExternalLink size={12} style={{ color: 'var(--text-secondary)' }} />
              </label>
              <textarea
                className="input-field"
                value={form.voice_call_webhook_url}
                onChange={e => setForm(current => ({ ...current, voice_call_webhook_url: e.target.value }))}
                placeholder="https://api.example.com/voice-call?phone=..."
                style={{ minHeight: 120, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
              />
              <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                Paste the full Voice Call API URL. The phone or number value is replaced, or phone is appended when absent.
              </p>
            </div>
          </div>
        </div>

        <section className="glass-card" style={{ padding: 28, marginTop: 36 }}>
          <h2 style={{ fontSize: 19, margin: '0 0 6px' }}>GPS Renewal SMS</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 18px' }}>
            Choose a month or date range, or select All expired dates. This SMS says the service has expired, so only renewals with an expiry date before today are eligible. The separate Send SMS button sends only after you confirm the recipient count. Selecting All, saving the URL, and importing Excel do not send SMS. Each vehicle and expiry date receives at most one successful SMS.
          </p>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end', marginBottom: 18 }}>
            <div className="form-group" style={{ minWidth: 170 }}>
              <label className="form-label" htmlFor="gps-sms-month">Choose month</label>
              <input id="gps-sms-month" type="month" className="input-field" value={smsMonth} onChange={e => chooseSmsMonth(e.target.value)} />
            </div>
            <div className="form-group" style={{ minWidth: 170 }}>
              <label className="form-label" htmlFor="gps-sms-from">From expiry date</label>
              <input id="gps-sms-from" type="date" className="input-field" value={smsFrom} disabled={smsMode === 'all'}
                onChange={e => { setSmsFrom(e.target.value); setSmsMonth(''); setSmsPreview(null) }} />
            </div>
            <div className="form-group" style={{ minWidth: 170 }}>
              <label className="form-label" htmlFor="gps-sms-to">To expiry date</label>
              <input id="gps-sms-to" type="date" className="input-field" value={smsTo} disabled={smsMode === 'all'}
                onChange={e => { setSmsTo(e.target.value); setSmsMonth(''); setSmsPreview(null) }} />
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 42, cursor: 'pointer' }}>
              <input type="checkbox" checked={smsMode === 'all'} onChange={e => { setSmsMode(e.target.checked ? 'all' : 'range'); setSmsPreview(null) }} />
              All expired dates
            </label>
          </div>
          <div className="form-group">
            <label className="form-label">GPS renewal SMS URL</label>
            <textarea
              className="input-field"
              value={form.gps_renewal_expired_sms_webhook_url}
              onChange={e => { setForm(current => ({ ...current, gps_renewal_expired_sms_webhook_url: e.target.value })); setSmsPreview(null) }}
              placeholder="https://provider.example/send-sms?number={phone}&sms=...&templateid=..."
              style={{ minHeight: 92, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
            />
            <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
              Use {'{phone}'} for the recipient. In the SMS text, the first [alp] becomes the customer name and the second [alp] becomes the vehicle number. You can also use {'{name}'}, {'{imei}'}, {'{vehicle}'}, and {'{expiry_date}'}. Save Settings before previewing and sending.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 18 }}>
            <button type="button" className="btn-secondary" disabled={previewingSms || sendingSms || smsMode === 'range' && (!smsFrom || !smsTo)} onClick={previewSmsRecipients}>
              {previewingSms ? 'Checking…' : 'Preview SMS recipients'}
            </button>
            <button type="button" className="btn-primary" onClick={sendSms}
              disabled={sendingSms || previewingSms || !savedSmsUrl.trim()
                || savedSmsUrl.trim() !== form.gps_renewal_expired_sms_webhook_url.trim()
                || smsMode === 'range' && (!smsFrom || !smsTo)}
              title={!savedSmsUrl.trim() ? 'Save the GPS renewal SMS URL first' : 'Send SMS for the selected expiry dates'}>
              {sendingSms ? 'Checking and sending…' : 'Send SMS'}
            </button>
          </div>
          {smsPreview && <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text-secondary)' }}>
            <strong>{smsPreview.eligible} eligible vehicle{smsPreview.eligible === 1 ? '' : 's'}</strong> · {smsPreview.notExpired} not expired · {smsPreview.duplicates} duplicate row{smsPreview.duplicates === 1 ? '' : 's'} skipped · {smsPreview.alreadySent} already sent · {smsPreview.pending} in progress · {smsPreview.confirmed} confirmed · {smsPreview.missingMobile} without a customer mobile number
            {smsPreview.configuration !== 'enabled' && <p style={{ color: '#b45309', marginTop: 8 }}>Save a valid GPS renewal SMS URL before sending.</p>}
            {smsPreview.sample?.length > 0 && <div style={{ marginTop: 10 }}>First recipients: {smsPreview.sample.map(row => `${row.customer} (${row.vehicle}, ${row.expiryDate}, ending ${row.phoneEnding})`).join(' · ')}</div>}
          </div>}
        </section>

        <section style={{ marginTop: 36 }}>
          <h2 style={{ fontSize: 19, margin: '0 0 6px' }}>Birthday and Anniversary Greetings</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 18px' }}>
            These URLs run only after a staff member reviews and confirms a greeting from a customer row. Use {'{phone}'} for the recipient and {'{name}'} or [alp] in SMS text for the contact name.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
            {GREETING_OPTIONS.map(option => {
              const prefix = `greeting_${option.occasion}_${option.channel}`
              return (
                <div className="glass-card" key={prefix} style={{ padding: 22 }}>
                  <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{option.label}</h3>
                  <div className="form-group" style={{ marginBottom: 14 }}>
                    <label className="form-label">Provider URL</label>
                    <textarea
                      className="input-field"
                      value={form[`${prefix}_webhook_url`]}
                      onChange={e => setForm(current => ({ ...current, [`${prefix}_webhook_url`]: e.target.value }))}
                      placeholder="https://provider.example/send?phone={phone}&templateid=..."
                      style={{ minHeight: 95, fontSize: 12, fontFamily: 'monospace', resize: 'vertical' }}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Message or voice script shown in preview</label>
                    <textarea
                      className="input-field"
                      value={form[`${prefix}_preview_text`]}
                      onChange={e => setForm(current => ({ ...current, [`${prefix}_preview_text`]: e.target.value }))}
                      placeholder={option.channel === 'sms' ? 'Happy Birthday, {name}!' : 'Description of the voice recording or script'}
                      style={{ minHeight: 80, fontSize: 12, resize: 'vertical' }}
                    />
                    <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                      {option.channel === 'sms' ? 'For accuracy, this text should match the SMS approved with your provider.' : 'This is a preview description; the voice provider controls the recording.'}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <div style={{ marginTop: 36, marginBottom: 18 }}>
          <h2 style={{ fontSize: 19, margin: '0 0 6px' }}>Enquiry Notifications (Justdial & Website Leads)</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: 0 }}>Use approved, product-specific provider URLs. Newly received Justdial leads and incoming Website CMS leads use these URLs. Leave a field empty to disable that channel.</p>
        </div>
        {JUSTDIAL_GROUPS.map(group => (
          <section key={group.id} className="glass-card" style={{ padding: 28, marginBottom: 24 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>{group.title}</h3>
            <p style={{ margin: '0 0 18px', fontSize: 12, color: 'var(--text-secondary)' }}>{group.description}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
              {JUSTDIAL_CHANNELS.map(channel => {
                const key = `justdial_${group.id}_${channel.id}_webhook_url`
                return (
                  <div className="form-group" key={key}>
                    <label className="form-label">{channel.label} URL</label>
                    <textarea
                      className="input-field"
                      value={form[key]}
                      onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))}
                      placeholder={`https://provider.example/send-${channel.id}?phone={phone}`}
                      style={{ minHeight: 92, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
                    />
                  </div>
                )
              })}
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>Use {'{phone}'} in the recipient parameter, or the existing phone/number parameter will be replaced. In SMS text, [alp] or {'{name}'} becomes the contact name. Justdial DNC marked numbers are skipped.</p>
          </section>
        ))}

        <div style={{ marginTop: 36, marginBottom: 18 }}>
          <h2 style={{ fontSize: 19, margin: '0 0 6px' }}>Facebook & Instagram Lead Notifications</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: 0 }}>
            New leads imported from the Facebook spreadsheet use these separate URLs. Existing Justdial URLs are copied here once during deployment so messaging continues; you can then edit or clear each Facebook URL independently. Older sheet leads and repeated imports are not messaged.
          </p>
        </div>
        {JUSTDIAL_GROUPS.map(group => (
          <section key={`facebook_${group.id}`} className="glass-card" style={{ padding: 28, marginBottom: 24 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>{group.title}</h3>
            <p style={{ margin: '0 0 18px', fontSize: 12, color: 'var(--text-secondary)' }}>
              SMS, RCS, and WhatsApp for new Facebook and Instagram {group.title} leads. Leave a field empty to disable that channel.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
              {FACEBOOK_CHANNELS.map(channel => {
                const key = `facebook_${group.id}_${channel.id}_webhook_url`
                return (
                  <div className="form-group" key={key}>
                    <label className="form-label">{channel.label} URL</label>
                    <textarea
                      className="input-field"
                      value={form[key]}
                      onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))}
                      placeholder={`https://provider.example/send-${channel.id}?phone={phone}`}
                      style={{ minHeight: 92, fontSize: 12, fontFamily: 'monospace', resize: 'vertical', lineHeight: 1.5 }}
                    />
                  </div>
                )
              })}
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>
              Use {'{phone}'} in the recipient parameter, or the existing phone/number parameter will be replaced. In SMS text, [alp] or {'{name}'} becomes the contact name.
            </p>
          </section>
        ))}

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn-primary" disabled={saving} style={{ padding: '10px 28px', fontSize: 14 }}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  )
}
