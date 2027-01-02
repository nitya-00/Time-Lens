import { useEffect, useState } from 'react'
import { apiFetch, localDateInput } from './lib/api'
import { GuestPreview } from './GuestPreview'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type AnalyticsData = {
  days: number; loggedHours: number; categoryHours: number; totalSlots: number
  categories: Array<{ name: string; hours: number; percentage: number; previousHours: number; changePercentage: number | null }>
  hourly: Array<{ hour: string; focus: number; distractions: number }>
  planned: { total: number; completed: number; diverted: number; completionPercentage: number | null }
  distractions: Array<{ name: string; count: number }>
  studyBreakdown: Array<{ name: string; hours: number }>
  otherActivities: Array<{ name: string; hours: number }>
  phoneDistractions: number
}
const colors=['#6558c8','#50a889','#f0a03c','#6085e8','#dd6b75','#9b7be2','#4aa9b9','#c97954']
function PieCard({title,data}:{title:string;data:Array<{name:string;hours:number}>}){return <article className="panel pie-card"><p className="eyebrow">{title}</p>{data.length?<><div className="chart-wrap pie-wrap"><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={data} dataKey="hours" nameKey="name" innerRadius={0} outerRadius={84} paddingAngle={1}>{data.map((item,index)=><Cell key={item.name} fill={colors[index%colors.length]}/>)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div><ul className="metric-list">{data.map((item,index)=><li key={item.name}><span><i className="legend-dot" style={{background:colors[index%colors.length]}}/> {item.name}</span><strong>{item.hours}h</strong></li>)}</ul></>:<p className="quiet">Nothing recorded here yet.</p>}</article>}

export default function Analytics() {
  const [days, setDays] = useState(7)
  const [custom, setCustom] = useState(false)
  const [start, setStart] = useState(() => { const value = new Date(); value.setDate(value.getDate() - 6); return localDateInput(value) })
  const [end, setEnd] = useState(localDateInput())
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [error, setError] = useState(false)
  const [guest, setGuest] = useState(false)

  useEffect(() => {
    setData(null); setError(false)
    const query = custom ? `date=${end}&start=${start}` : `date=${localDateInput()}`
    if (custom && (!start || !end || start > end)) { setError(true); return }
    apiFetch(`/api/analytics/${days}?${query}`).then(async (response) => {
        if (response.status === 401) { setGuest(true); return }
        if (!response.ok) throw new Error('Analytics request failed')
      setData(await response.json() as AnalyticsData)
    }).catch(() => setError(true))
  }, [days, custom, start, end])

  if (guest) return <GuestPreview eyebrow="YOUR PATTERNS" title="Find your best focus window." description="Once you log a few days, your analytics reveal the hours and activities that help you make progress." points={['Compare focus time across days', 'See the rhythm behind productive weeks', 'Turn gentle patterns into better plans']} cta="Discover my patterns" />
  if (error) return <main className="dashboard-shell"><p className="notice">Unable to load analytics. Please refresh and try again.</p></main>
  if (!data) return <main className="dashboard-shell"><p className="quiet">Calculating your patterns…</p></main>
  return <main className="dashboard-shell">
    <header className="masthead"><div><p className="eyebrow">PATTERNS OVER TIME</p><h1>Analytics</h1></div><p className="quiet">Only recorded hours are included. Comparisons use the immediately preceding matching period.</p></header>
    <div className="period-tabs" role="tablist" aria-label="Analytics period">{[{days:7,label:'7 days'},{days:15,label:'15 days'},{days:30,label:'30 days'},{days:50,label:'50 days'},{days:90,label:'3 months'},{days:180,label:'6 months'}].map((period) => <button key={period.days} role="tab" aria-selected={!custom && days === period.days} onClick={() => { setCustom(false); setDays(period.days) }}>{period.label}</button>)}<button role="tab" aria-selected={custom} onClick={() => setCustom(true)}>Custom</button></div>
    {custom && <div className="period-tabs" aria-label="Custom analytics dates"><label>From <input type="date" value={start} max={end || undefined} onChange={event => setStart(event.target.value)} /></label><label>To <input type="date" value={end} min={start || undefined} max={localDateInput()} onChange={event => setEnd(event.target.value)} /></label></div>}
    <p className="analytics-note">{data.loggedHours} of {data.totalSlots} possible hourly blocks have a category. Category shares divide each category’s hours by {data.categoryHours} categorized hours{data.categoryHours ? ' and total 100%; unlogged time is excluded.' : '.'}</p>
    <section className="analytics-table panel"><p className="eyebrow">TIME SPENT</p><h2>Where your time went</h2><div className="category-period-table" role="table" aria-label="Time spent by category"><div className="category-period-row category-period-head" role="row"><span>Category</span><span>This period</span><span>Share</span><span>Previous</span><span>Change</span></div>{data.categories.map((item) => <div className="category-period-row" role="row" key={item.name}><strong>{item.name}</strong><span>{item.hours}h</span><span>{item.percentage}%</span><span>{item.previousHours}h</span><small>{item.changePercentage === null ? 'No comparison yet' : `${item.changePercentage > 0 ? '+' : ''}${item.changePercentage}%`}</small></div>)}</div></section>
    <section className="dashboard-columns analytics-gap"><PieCard title="PLANNED VS ACTUAL" data={[{name:'Done as planned',hours:data.planned.completed},{name:'Changed course',hours:data.planned.diverted}].filter(item=>item.hours>0)}/><article className="panel"><p className="eyebrow">DISTRACTIONS</p><h2>Recorded interruptions</h2><p className="phone-callout"><strong>{data.phoneDistractions}</strong> phone interruptions</p>{data.distractions.length ? <ul className="metric-list">{data.distractions.map((item) => <li key={item.name}><span>{item.name}</span><strong>{item.count}</strong></li>)}</ul> : <p className="quiet">No distractions were recorded for this period.</p>}</article></section>
    <section className="panel chart-panel"><p className="eyebrow">HOURLY PATTERN</p><h2>Focused time and interruptions by hour</h2><div className="chart-wrap hourly-chart"><ResponsiveContainer width="100%" height={260}><BarChart data={data.hourly} barGap={4} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><CartesianGrid vertical={false} strokeDasharray="0" stroke="#383838" /><XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#bcbcbc' }} axisLine={false} tickLine={false} interval={2} /><YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#bcbcbc' }} axisLine={false} tickLine={false} /><Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={{ background: '#111', border: '1px solid #444', borderRadius: 6 }} labelStyle={{ color: '#eee' }} itemStyle={{ color: '#eee' }} /><Bar dataKey="focus" name="Focused time" fill="#E8D8B8" radius={[3, 3, 0, 0]} /><Bar dataKey="distractions" name="Interruptions" fill="#777" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></section>
    <section className="dashboard-columns analytics-gap"><PieCard title="CATEGORY DISTRIBUTION" data={data.studyBreakdown}/><PieCard title="OTHER ACTIVITIES" data={data.otherActivities}/></section>
  </main>
}
