import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from './lib/api'

type Day = { date: string, done: string[] }
type Score = {
  today: string, groups: Record<string, Record<string, string>>, days: Day[],
  achieved: number, current: number, longest: number
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const tiers = ['Below target', 'Day achieved', 'Great day', 'Extra productive day']
const level = (n: number) => n >= 7 ? 3 : n >= 4 ? 2 : n >= 3 ? 1 : 0

async function request(options?: RequestInit): Promise<Score> {
  const response = await apiFetch('/api/consistency', options)
  if (!response.ok) throw new Error()
  return response.json()
}

export default function Consistency({view}: {view: 'Checkins'|'Analytics'|'Goals'|'Experiments'|'Challenge'}) {
  const [score, setScore] = useState<Score>()
  const [selected, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    request().then(data => { if (active) setScore(data) })
      .catch(() => { if (active) setError('Could not load the 2027 challenge. Refresh to retry.') })
    return () => { active = false }
  }, [])
  if (!score) return <p className="quiet">{error || 'Loading consistency…'}</p>
  const {today, groups, days, achieved, current, longest} = score
  const elapsed = days.filter(day => day.date <= today)
  const day = elapsed.find(d => d.date === selected) ?? elapsed.at(-1)
  const experiments = view === 'Experiments'
  const checklist = experiments || view === 'Checkins'
  const habits = Object.assign({}, ...Object.values(groups)) as Record<string,string>
  const counts = Object.entries(habits).map(([key, label]) => ({
    key, label, count: elapsed.filter(d => d.done.includes(key)).length
  })).sort((a,b) => b.count - a.count)

  async function toggle(date: string, habit: string, completed: boolean) {
    setBusy(true)
    setError('')
    try {
      setScore(await request({method:'PUT', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({date, habit, completed})}))
    } catch { setError('Could not confirm this change. Refresh or try again.') }
    finally { setBusy(false) }
  }

  return <section className="panel consistency">
    <div className="year-row">
      <div><p className="eyebrow">2027 CONSISTENCY CHALLENGE</p>
        <h2>{experiments ? 'Daily experiments' : checklist ? 'Complete any three habits' : '365-Day Consistency Score'}</h2>
      </div>
      {checklist && day ? <div className="date-bar"><input type="date" aria-label="Challenge date"
        min="2027-01-01" max={elapsed.at(-1)?.date} value={day.date} disabled={busy}
        onChange={e => select(e.target.value)} /></div> :
        <Link to="/checkins">Log habits →</Link>}
    </div>
    {checklist ? day ? <>
      <p aria-live="polite">{day.done.length} of 18 complete · {day.done.length < 3
        ? (3-day.done.length) + ' more to reach your target' : tiers[level(day.done.length)]}
        {busy && ' · Saving…'}</p>
      {error && <p role="alert">{error}</p>}
      <div className="year-grid">{Object.entries(experiments ? {'Counts toward your daily three':
        {social: habits.social, sugar: habits.sugar, phone: habits.phone}} : groups).map(([group, items]) =>
        <div key={group}><p className="eyebrow">{group}</p>
          {Object.entries(items).map(([key,label]) => <label key={key}>
            <input type="checkbox" checked={day.done.includes(key)} disabled={busy}
              onChange={e => toggle(day.date, key, e.target.checked)} />{label}
            {experiments && <small>{counts.find(c => c.key === key)?.count} days</small>}
          </label>)}
        </div>)}</div>
    </> : <p>Starts January 1, 2027.</p> :
    <>
      <div className="year-row">
        <div><strong>{achieved} / 365</strong> days achieved</div>
        <div>Current streak <b>{current}</b></div><div>Longest streak <b>{longest}</b></div>
      </div>
      <div className="progress-track"><span style={{width: achieved/365*100+'%'}} /></div>
      {view === 'Goals' || view === 'Analytics' ? <p className="quiet">Complete any three habits in Check-ins to earn a day. <Link to="/analytics">View consistency details →</Link></p> :
      <details>
        <summary>Monthly heatmap and habit percentages</summary>
        <div className="year-row">{['0–2 below target','3 achieved','4–6 great','7+ extra productive'].map((text,i) =>
          <span key={text}><i data-tier={i}/> {text}</span>)}</div>
        <div className="year-scroll">{months.map((month,i) => <div className="year-month" key={month}>
          {month}{days.filter(d => Number(d.date.slice(5,7)) === i+1).map(d =>
            <i key={d.date} data-tier={d.date > today ? undefined : level(d.done.length)}
              title={d.date + (d.date > today ? ' · Future' : ' · '+d.done.length+' habits · '+tiers[level(d.done.length)])}>
              {Number(d.date.slice(-2))}</i>)}
        </div>)}</div>
        <p className="quiet">Completion across {elapsed.length} calendar days so far. Outlined dates are upcoming.</p>
        <div className="year-grid">{counts.map(({key,label,count}) =>
          <div key={key}>{label} <b>{Math.round(count*100/(elapsed.length||1))}%</b>
            {counts[0].count !== counts.at(-1)?.count &&
              <small>{count === counts[0].count ? 'Most consistent' : count === counts.at(-1)?.count ? 'Least consistent' : ''}</small>}
          </div>)}</div>
      </details>}
    </>}
  </section>
}
