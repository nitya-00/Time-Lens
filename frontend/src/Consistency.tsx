import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiFetch } from './lib/api'

type Day = { date: string, done: string[] }
type Score = { today: string, groups: Record<string, Record<string, string>>, days: Day[], achieved: number, current: number, longest: number }
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const tiers = ['Below target', 'Day achieved', 'Great day', 'Extra productive day']
const level = (n: number) => n >= 7 ? 3 : n >= 4 ? 2 : n >= 3 ? 1 : 0
const shades = ['#92979e', '#b8e6c8', '#55b879', '#147a45']
const palette = ['#147a45','#55b879','#8bcf9e','#b8e6c8','#357f9c','#6aaac0','#9bc8d4','#7668b8','#a294d8','#d0c7ed','#cc8b43','#e3b77c','#bd5b62','#d99095','#64758c','#a1aec0','#779350','#acc083']
async function request(options?: RequestInit): Promise<Score> {
  const response = await apiFetch('/api/consistency', options)
  if (!response.ok) throw new Error()
  return response.json()
}

export default function Consistency({view, onDateChange}: {view: 'Checkins'|'Analytics'|'Goals'|'Experiments'|'Challenge', onDateChange?: (date: string) => void}) {
  const [score, setScore] = useState<Score>()
  const [selected, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    request().then(data => { if (active) setScore(data) }).catch(() => { if (active) setError('Could not load the 2027 challenge. Refresh to retry.') })
    return () => { active = false }
  }, [])
  if (!score) return <p className="quiet">{error || 'Loading consistency…'}</p>
  const {today, groups, days, achieved, current, longest} = score
  const elapsed = days.filter(day => day.date <= today)
  const day = elapsed.find(d => d.date === selected) ?? elapsed.at(-1)
  const experiments = view === 'Experiments'
  const checklist = experiments || view === 'Checkins'
  const habits = Object.assign({}, ...Object.values(groups)) as Record<string,string>
  const habitTotal = Object.keys(habits).length
  const counts = Object.entries(habits).map(([key, label]) => ({ key, label, count: elapsed.filter(d => d.done.includes(key)).length })).sort((a,b) => b.count - a.count)
  const activityTotal = counts.reduce((sum, item) => sum + item.count, 0)
  const todayCount = days.find(item => item.date === today)?.done.length ?? 0
  const offset = new Date(`${days[0]?.date ?? '2027-01-01'}T00:00:00Z`).getUTCDay()
  const heatDays = [...Array(offset).fill(null), ...days, ...Array(371 - offset - days.length).fill(null)] as Array<Day | null>
  const monthColumns = months.map((month, index) => {
    const first = days.find(d => Number(d.date.slice(5,7)) === index + 1)
    return {month, column: first ? Math.floor(heatDays.findIndex(d => d?.date === first.date) / 7) + 1 : 1}
  })

  async function toggle(date: string, habit: string, completed: boolean) {
    setBusy(true); setError('')
    try { setScore(await request({method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({date, habit, completed})})) }
    catch { setError('Could not confirm this change. Refresh or try again.') }
    finally { setBusy(false) }
  }

  return <section className="panel consistency">
    <div className="year-row"><div><p className="eyebrow">2027 CONSISTENCY CHALLENGE</p><h2>{experiments ? 'Daily experiments' : checklist ? 'Complete any three habits' : '365-Day Consistency Score'}</h2></div>
      {checklist && day ? <div className="date-bar"><button type="button" aria-label="Previous day" disabled={busy || day.date <= '2027-01-01'} onClick={() => { const date = new Date(`${day.date}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - 1); const previous = date.toISOString().slice(0,10); select(previous); onDateChange?.(previous) }}>←</button><input type="date" aria-label="Challenge date" min="2027-01-01" max={elapsed.at(-1)?.date} value={day.date} disabled={busy} onChange={e => { select(e.target.value); onDateChange?.(e.target.value) }} /><button type="button" aria-label="Next day" disabled={busy || day.date >= today} onClick={() => { const date = new Date(`${day.date}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1); const next = date.toISOString().slice(0,10); select(next); onDateChange?.(next) }}>→</button></div> : <Link to="/checkins">Log habits →</Link>}
    </div>
    {checklist ? day ? <><p aria-live="polite">{day.done.length} of {habitTotal} complete · {day.done.length < 3 ? (3-day.done.length) + ' more to reach your target' : tiers[level(day.done.length)]}{busy && ' · Saving…'}</p>{error && <p role="alert">{error}</p>}<div className="year-grid">{Object.entries(experiments ? {'Counts toward your daily three': {social: habits.social, sugar: habits.sugar, phone: habits.phone}} : groups).map(([group, items]) => <div key={group}><p className="eyebrow">{group}</p>{Object.entries(items).map(([key,label]) => <label key={key}><input type="checkbox" checked={day.done.includes(key)} disabled={busy} onChange={e => toggle(day.date, key, e.target.checked)} />{label}{experiments && <small>{counts.find(c => c.key === key)?.count} days</small>}</label>)}</div>)}</div></> : <p>Starts January 1, 2027.</p> : <>
      <div className="year-row"><div><strong>{achieved} / 365</strong> days achieved</div><div>Current streak <b>{current}</b></div><div>Longest streak <b>{longest}</b></div></div>
      <div className="progress-track"><span style={{width: achieved/365*100+'%'}} /></div>
      {view === 'Goals' || view === 'Analytics' ? <p className="quiet">Complete any three habits in Check-ins to earn a day. <Link to="/analytics">View consistency details →</Link></p> : <>
        <div className="heatmap-legend">{['0–2 · below target','3 · achieved','4–6 · great','7+ · extra productive'].map((text,i) => <span key={text}><i data-tier={i}/> {text}</span>)}</div>
        <div className="year-scroll"><div className="heatmap-months">{monthColumns.map(({month,column}) => <span key={month} style={{gridColumn: column}}>{month}</span>)}</div><div className="heatmap-grid" role="img" aria-label="Daily habit completion heatmap">{heatDays.map((d,index) => d ? <i key={d.date} data-tier={d.date > today ? undefined : level(d.done.length)} style={{'--heat-color': shades[level(d.done.length)]} as React.CSSProperties} title={`${d.date} · ${d.date > today ? 'Future' : `${d.done.length} of ${habitTotal} activities`}`} /> : <i key={`pad-${index}`} className="heatmap-empty" />)}</div></div>
        <div className="activity-analytics"><div><h3>Activity share</h3><p className="quiet">Each slice is one habit’s share of all {activityTotal} logged completions.</p>{activityTotal ? <ResponsiveContainer width="100%" height={220}><PieChart><Pie data={counts.filter(item => item.count > 0)} dataKey="count" nameKey="label" innerRadius={48} outerRadius={82}>{counts.filter(item => item.count > 0).map(item => <Cell key={item.key} fill={palette[counts.indexOf(item) % palette.length]} />)}</Pie><Tooltip formatter={(value, name) => [`${value} completions (${Math.round(Number(value) * 100 / activityTotal)}%)`, name]} /></PieChart></ResponsiveContainer> : <p className="quiet">Log activities to build the chart.</p>}</div><div><h3>Daily activity log</h3><div className="daily-count-cards"><p><strong>{activityTotal}</strong><span>Total completions</span></p><p><strong>{todayCount}</strong><span>Today</span></p></div><label className="daily-count-date">Select a day<input type="date" min="2027-01-01" max={today} value={day?.date ?? today} onChange={event => select(event.target.value)} /></label><p className="daily-count-total"><strong>{day?.done.length ?? 0}</strong> activities on selected day</p></div></div>
        <section className="daily-trend"><h3>Completions by day</h3><p className="quiet">Daily habit activity throughout 2027.</p><div className="daily-trend-chart"><ResponsiveContainer width="100%" height={240}><LineChart data={elapsed} margin={{top:8,right:12,left:-20,bottom:4}}><CartesianGrid vertical={false} stroke="#6664"/><XAxis dataKey="date" tickFormatter={value => value.slice(5)} interval={Math.max(0,Math.floor(elapsed.length/8))} tick={{fontSize:10,fill:'#999'}}/><YAxis allowDecimals={false} domain={[0,habitTotal]} tick={{fontSize:10,fill:'#999'}}/><Tooltip labelFormatter={value => String(value)} formatter={(_value, _name, item) => [`${(item.payload as Day).done.length} activities`, 'Completed']}/><Line type="monotone" dataKey={(item: Day) => item.done.length} name="Completed activities" stroke="#39a96b" strokeWidth={2} dot={false} activeDot={{r:4}}/></LineChart></ResponsiveContainer></div></section>
      </>}
    </>}
  </section>
}
