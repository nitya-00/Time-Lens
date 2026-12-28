import { useEffect, useState } from 'react'
import { apiFetch, localDateInput } from './lib/api'
import { GuestPreview } from './GuestPreview'

type Card = { name: string; hours: number; dayPercentage: number; changePercentage: number | null }
type DashboardData = {
  date: string
  cards: Card[]
  studyBreakdown: Array<{ name: string; hours: number }>
  weekly: Array<{ name: string; hours: number; changePercentage: number | null }>
  insight: string
  recommendation: string
  celebration: string | null
  daily: { planned: number; complete: number; distractionHours: number; loggedHours: number }
  challenge: { completedDays: number; targetDays: number; percentage: number }
}
const dashboardCardPreferenceKey = 'timelens-dashboard-hidden-cards'

function DashboardSkeleton() {
  return <main className="dashboard-shell" aria-busy="true" aria-label="Loading dashboard">
    <div className="skeleton-title skeleton" /><div className="skeleton-date skeleton" />
    <section className="summary-grid skeleton-grid">{Array.from({ length: 5 }, (_, index) => <article className="summary-card skeleton-card" key={index}><i className="skeleton" /><b className="skeleton" /><em className="skeleton" /></article>)}</section>
    <section className="dashboard-columns"><article className="panel skeleton-panel skeleton" /><article className="panel skeleton-panel skeleton" /></section>
  </main>
}

function formatChange(value: number | null) {
  if (value === null) return 'No comparison yet'
  return `${value > 0 ? '↑' : value < 0 ? '↓' : '→'} ${Math.abs(value)}% vs yesterday`
}

function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + days)
  return localDateInput(next)
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState(false)
  const [guest, setGuest] = useState(false)
  const [engine, setEngine] = useState<{level:string;insight:string;recommendation:string}|null>(null)
  const [date, setDate] = useState(localDateInput())
  const [hiddenCards, setHiddenCards] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(dashboardCardPreferenceKey) ?? '[]') as string[] } catch { return [] }
  })

  useEffect(() => {
    setError(false)
    setData(null)
    apiFetch(`/api/analytics/dashboard?date=${date}`)
      .then(async (response) => {
        if (response.status === 401) { setGuest(true); return }
        if (!response.ok) throw new Error('Dashboard request failed')
        setData(await response.json() as DashboardData)
      })
      .catch(() => setError(true))
  }, [date])
  useEffect(() => { localStorage.setItem(dashboardCardPreferenceKey, JSON.stringify(hiddenCards)) }, [hiddenCards])
  useEffect(()=>{apiFetch('/api/insights').then(async r=>setEngine(await r.json() as {level:string;insight:string;recommendation:string})).catch(()=>undefined)},[])

  if (guest) return <GuestPreview eyebrow="YOUR TIME, CLEARER" title="A calmer way to see your day." description="Turn the moments you log into a focused view of what is working for you." points={['See where your focused hours go', 'Spot small wins and useful patterns', 'Build a day that matches your priorities']} cta="See my time clearly" />
  if (error) return <main className="dashboard-shell"><p className="notice">Unable to load your dashboard. Please refresh and try again.</p></main>
  if (!data) return <DashboardSkeleton />

  return <main className="dashboard-shell">
    <header className="masthead dashboard-header"><div><p className="eyebrow">TIME LENS</p><h1>Your day, in focus</h1></div><section className="date-bar" aria-label="Choose dashboard date"><button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">←</button><input name="dashboardDate" type="date" value={date} onChange={(event) => setDate(event.target.value)} /><button onClick={() => setDate(localDateInput())}>Today</button><button onClick={() => setDate(addDays(date, 1))} aria-label="Next day">→</button></section></header>
    <details className="dashboard-customize"><summary>Customize overview</summary><p>Choose which summary cards appear here. Your selection is saved on this device.</p><div>{data.cards.map((card) => <label key={card.name}><input name={`visibleCard-${card.name}`} type="checkbox" checked={!hiddenCards.includes(card.name)} onChange={() => setHiddenCards((current) => current.includes(card.name) ? current.filter((name) => name !== card.name) : [...current, card.name])} />{card.name}</label>)}</div><button type="button" onClick={() => setHiddenCards([])}>Show all</button></details>
    <section className="summary-grid" aria-label="Today’s time summary">
      {data.cards.filter((card) => !hiddenCards.includes(card.name)).map((card) => <article className="summary-card" key={card.name}>
        <p>{card.name}</p><strong>{card.hours}h</strong><span>{card.dayPercentage}% of day</span><small>{formatChange(card.changePercentage)}</small>
      </article>)}
      {data.cards.length > 0 && data.cards.every((card) => hiddenCards.includes(card.name)) && <p className="dashboard-empty">All summary cards are hidden. Use “Customize overview” to show them again.</p>}
    </section>
    <section className="dashboard-columns">
      <article className="panel"><p className="eyebrow">TODAY</p><h2>Your category mix</h2>{data.studyBreakdown.length ? <ul className="metric-list">{data.studyBreakdown.map((item) => <li key={item.name}><span>{item.name}</span><strong>{item.hours}h</strong></li>)}</ul> : <p className="quiet">Log a category to see how your time is distributed.</p>}</article>
      <article className="panel"><p className="eyebrow">100 DAYS</p><h2>{data.challenge.completedDays} / {data.challenge.targetDays}</h2><div className="progress-track"><span style={{ width: `${data.challenge.percentage}%` }} /></div><p className="quiet">{data.challenge.percentage}% complete · {data.challenge.completedDays} recorded new experiences</p></article>
    </section>
    <section className="weekly-panel panel"><div><p className="eyebrow">THIS WEEK SO FAR</p><p className="weekly-caption">Compared with the same number of days last week</p></div><ul className="weekly-list">{data.weekly.map((item) => <li key={item.name}><span><b>{item.name}</b><strong>{item.hours}h</strong></span><small>{item.changePercentage === null ? 'No comparison yet' : `${item.changePercentage > 0 ? '+' : ''}${item.changePercentage}%`}</small></li>)}</ul></section>
    <section className="insight-grid"><article className="insight"><p className="eyebrow">{engine?.level ?? 'ONE INSIGHT'}</p><p>{engine?.insight ?? data.insight}</p></article><article className="recommendation"><p className="eyebrow">{data.celebration ? 'DAILY BREAKTHROUGH' : 'NEXT SMALL EXPERIMENT'}</p><p>{data.celebration ?? engine?.recommendation ?? data.recommendation}</p></article></section>
  </main>
}
