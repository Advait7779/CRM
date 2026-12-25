import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CarFront, Receipt, RefreshCw, TrendingUp, Wallet, Wrench } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../../context/AuthContext'
import { apiGet } from '../../utils/api'
import './Dashboard.css'

const money = value => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const shortDate = value => {
  const date = String(value || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
    : '—'
}
const monthLabel = month => /^\d{4}-\d{2}$/.test(month || '')
  ? new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  : 'This month'
const compactMoney = value => Number(value) >= 100000
  ? '₹' + (Number(value) / 100000).toFixed(1) + 'L'
  : Number(value) >= 1000 ? '₹' + (Number(value) / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : '₹' + Number(value)
const INSTALLATION_COLORS = { GPS: '#6366f1', CCTV: '#10b981', Website: '#f59e0b' }

function FinancialTrend({ data }) {
  const activeMonths = data.months.filter(row => row.sales || row.received || row.expenses)
  return <section className="glass-card overview-chart overview-chart-financial">
    <div className="overview-chart-header"><div><h2>{data.hasExpenses ? 'Financial activity' : 'Sales activity'}</h2><p>Months with recorded activity in the last six months</p></div><span>6-month window</span></div>
    <div className="overview-chart-legend"><span><i style={{ background: '#6366f1' }} /> Sales</span><span><i style={{ background: '#10b981' }} /> Received</span>{data.hasExpenses && <span><i style={{ background: '#f97316' }} /> Expenses</span>}</div>
    {activeMonths.length ? <div className="overview-chart-canvas"><ResponsiveContainer width="100%" height="100%">
      <BarChart data={activeMonths} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={5} barCategoryGap="35%">
        <CartesianGrid vertical={false} stroke="var(--border-subtle)" strokeDasharray="3 4" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-secondary)', fontSize: 12 }} dy={8} />
        <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} tickFormatter={compactMoney} width={58} />
        <Tooltip formatter={(value, name) => [money(value), name]} contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 10, boxShadow: '0 10px 30px rgba(15,23,42,0.12)' }} />
        <Bar dataKey="sales" name="Sales" fill="#6366f1" maxBarSize={36} radius={[5, 5, 0, 0]} />
        <Bar dataKey="received" name="Received" fill="#10b981" maxBarSize={36} radius={[5, 5, 0, 0]} />
        {data.hasExpenses && <Bar dataKey="expenses" name="Expenses" fill="#f97316" maxBarSize={36} radius={[5, 5, 0, 0]} />}
      </BarChart>
    </ResponsiveContainer></div> : <div className="overview-chart-empty">No financial activity recorded in the last six months.</div>}
  </section>
}

function InstallationMix({ data }) {
  const mix = data.mix || []
  return <section className="glass-card overview-chart overview-chart-operations">
    <div className="overview-chart-header"><div><h2>Open installation mix</h2><p>GPS, CCTV, and website jobs awaiting completion</p></div></div>
    <div className="overview-mix-body">
      {data.open ? <div className="overview-donut"><ResponsiveContainer width="100%" height="100%"><PieChart>
        <Pie data={mix.filter(row => row.count > 0)} dataKey="count" nameKey="type" cx="50%" cy="50%" innerRadius={66} outerRadius={93} paddingAngle={3} stroke="none">
          {mix.filter(row => row.count > 0).map(row => <Cell key={row.type} fill={INSTALLATION_COLORS[row.type]} />)}
        </Pie>
        <Tooltip formatter={(value, name) => [value + ' open', name]} contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 10 }} />
      </PieChart></ResponsiveContainer><div className="overview-donut-center"><strong>{data.open}</strong><span>open jobs</span></div></div>
        : <div className="overview-donut overview-chart-empty">No open jobs</div>}
      <div className="overview-mix-details">
        {mix.map(row => <div className="overview-mix-row" key={row.type}><span><i style={{ background: INSTALLATION_COLORS[row.type] }} />{row.type}</span><strong>{row.count}</strong></div>)}
        <div className="overview-mix-status"><span>{data.pending} pending</span><span>{data.inProgress} in progress</span></div>
      </div>
    </div>
  </section>
}

function Metric({ label, value, detail, icon: Icon, link, color }) {
  const content = <>
    <span className="overview-metric-icon" style={{ color, backgroundColor: color + '18' }}><Icon size={18} /></span>
    <span className="overview-metric-copy"><span className="overview-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></span>
  </>
  return link
    ? <Link to={link} className="glass-card overview-metric" aria-label={'Open ' + label}>{content}<ArrowUpRight className="overview-metric-arrow" size={16} /></Link>
    : <div className="glass-card overview-metric">{content}</div>
}

function Section({ title, detail, link, children }) {
  return <section className="glass-card overview-section">
    <div className="overview-section-header">
      <div><h2>{title}</h2><p>{detail}</p></div>
      <Link to={link}>View all <ArrowUpRight size={14} /></Link>
    </div>
    {children}
  </section>
}

function EmptyRows({ columns, text }) {
  return <tr><td colSpan={columns} className="overview-empty">{text}</td></tr>
}

export default function Dashboard() {
  const { user } = useAuth()
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try { setOverview(await apiGet('/dashboard/overview')) }
    catch (caught) { setError(caught.message || 'Could not load the dashboard.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const sales = overview?.sales
  const expenses = overview?.expenses
  const installations = overview?.installations
  const vehicles = overview?.vehicles
  const calibrations = overview?.calibrations

  return <div className="page-container overview-page animate-fade-in">
    <div className="page-header overview-header">
      <div><h1 className="page-title">Business overview</h1><p className="page-subtitle">Sales, installation work, and costs at a glance.</p></div>
      <div className="overview-header-actions"><span>{monthLabel(overview?.month)}</span><button type="button" className="btn-secondary" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>
    </div>

    {loading && !overview ? <div className="glass-card overview-message">Loading dashboard...</div>
      : error ? <div className="glass-card overview-message" role="alert">{error} <button type="button" className="btn-secondary" onClick={load}>Try again</button></div>
        : overview && <>
          <div className="overview-metrics">
            {sales && <Metric label={user?.role === 'sales_executive' ? 'Your sales this month' : 'Sales this month'} value={money(sales.amount)} detail={sales.count + ' sale' + (sales.count === 1 ? '' : 's') + ' recorded'} icon={TrendingUp} color="#6366f1" link="/sales" />}
            {sales && <Metric label="Payments received" value={money(sales.received)} detail="From sales this month" icon={Wallet} color="#10b981" link="/sales" />}
            {expenses && <Metric label="Expenses this month" value={money(expenses.amount)} detail={expenses.count + ' expense' + (expenses.count === 1 ? '' : 's') + ' recorded'} icon={Receipt} color="#f97316" link="/expenses" />}
            {installations && <Metric label="Open installations" value={installations.open.toLocaleString()} detail="Pending or in progress" icon={Wrench} color="#3b82f6" link="/installations" />}
            {vehicles && <Metric label="GPS vehicles recorded" value={vehicles.count.toLocaleString()} detail="Customer vehicle records" icon={CarFront} color="#14b8a6" />}
          </div>

          {(overview.financialTrend || installations) && <div className="overview-charts">
            {overview.financialTrend && <FinancialTrend data={overview.financialTrend} />}
            {installations && <InstallationMix data={installations} />}
          </div>}

          {(sales || installations) ? <div className="overview-sections">
            {sales && <Section title="Recent sales" detail={user?.role === 'sales_executive' ? 'Your latest recorded sales' : 'Latest recorded sales'} link="/sales">
              <div className="overview-table-wrap"><table className="data-table overview-table"><thead><tr><th>Date</th><th>Customer</th><th>Sale</th><th>Received</th></tr></thead><tbody>
                {sales.recent.map(row => <tr key={row.id}><td>{shortDate(row.date)}</td><td><strong>{row.customer}</strong><small>{row.device}{user?.role !== 'sales_executive' ? ' · ' + row.salesperson : ''}</small></td><td>{money(row.amount)}</td><td>{money(row.received)}</td></tr>)}
                {!sales.recent.length && <EmptyRows columns={4} text="No sales recorded yet." />}
              </tbody></table></div>
            </Section>}

            {installations && <Section title="Installation work" detail={calibrations ? calibrations.thisMonth + ' fuel calibrations this month' : 'Latest GPS, CCTV, and website jobs'} link="/installations">
              <div className="overview-table-wrap"><table className="data-table overview-table"><thead><tr><th>Date</th><th>Customer</th><th>Type</th><th>Status</th></tr></thead><tbody>
                {installations.recent.map(row => <tr key={row.id}><td>{shortDate(row.date)}</td><td><strong>{row.customer}</strong></td><td>{row.type}</td><td><span className={'overview-status overview-status-' + String(row.status || 'pending').toLowerCase()}>{String(row.status || 'Pending').replaceAll('_', ' ')}</span></td></tr>)}
                {!installations.recent.length && <EmptyRows columns={4} text="No installation jobs recorded yet." />}
              </tbody></table></div>
            </Section>}

          </div> : <div className="glass-card overview-message">No overview sections are assigned to your role.</div>}
        </>}
  </div>
}
