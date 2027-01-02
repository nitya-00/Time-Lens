import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { apiFetch } from './lib/api'
import { hourLabel, distractionLabel, type Distraction } from './lib/hourly'

type SharedDay = {
  date: string
  hours: Record<string, number>
  activities: Array<{ hourIndex: number; activity: string | null; category: string | null; plannedTask?: string | null; distraction?: Distraction; customDistraction?: string | null }>
}

export default function FriendDay() {
  const { id = '' } = useParams()
  const [search, setSearch] = useSearchParams()
  const [data, setData] = useState<SharedDay>()
  const [range, setRange] = useState<{ from: string; to: string }>()
  const [name, setName] = useState('Friend')
  const [error, setError] = useState('')
  const date = search.get('date') ?? ''

  useEffect(() => {
    let alive = true
    async function load() {
      setData(undefined)
      setError('')
      try {
        const friendsResponse = await apiFetch('/api/friends')
        if (!friendsResponse.ok) throw new Error()
        const friends = await friendsResponse.json() as Array<{ id: string; name?: string; viewDates?: { from: string; to: string }; canView?: boolean }>
        const friend = friends.find(item => item.id === id && item.canView)
        if (!friend) throw new Error()
        if (!alive) return
        setName(friend.name ?? 'Friend')
        setRange(friend.viewDates)
        const defaultDate = friend.viewDates?.from
        if (defaultDate && !date) { setSearch({ date: defaultDate }, { replace: true }); return }
        const endpoint = date ? `/api/friends/${id}/days/${date}` : `/api/friends/${id}/today`
        const response = await apiFetch(endpoint)
        if (!response.ok) throw new Error()
        const result = await response.json() as SharedDay
        if (alive) setData(result)
      } catch { if (alive) setError('This shared date is unavailable. The owner may have changed their sharing settings.') }
    }
    void load()
    return () => { alive = false }
  }, [id, date, setSearch])

  return <main className="dashboard-shell account-page friends"><header className="masthead"><div><p className="eyebrow">SHARED DAILY LOG</p><h1>{name}’s day</h1><p className="quiet">Only dates they chose to share are available here.</p></div><Link to="/friends">← Back to friends</Link></header>
    {range && <label className="daily-count-date">Shared date<input type="date" min={range.from} max={range.to} value={date} onChange={event => setSearch({ date: event.target.value })} /></label>}
    {error && <p className="notice" role="alert">{error}</p>}
    {!data && !error && <p className="quiet">Loading shared day…</p>}
    {data && <><section className="daily-metrics" aria-label="Shared daily totals"><article><div><strong>{Object.values(data.hours).reduce((sum, count) => sum + count, 0)}h</strong><small>Logged hours</small></div></article>{Object.entries(data.hours).map(([category, count]) => <article key={category}><div><strong>{count}h</strong><small>{category}</small></div></article>)}</section>
      <section className="table-frame shared-day-table"><table><thead><tr><th>Time</th><th>Category</th><th>Activity</th><th>Planned task</th><th>Distraction</th></tr></thead><tbody>{Array.from({ length: 24 }, (_, hourIndex) => {
        const item = data.activities.find(activity => activity.hourIndex === hourIndex)
        return <tr key={hourIndex}><th scope="row">{hourLabel(hourIndex)}</th><td>{item?.category ?? '—'}</td><td>{item?.activity ?? '—'}</td><td>{item?.plannedTask ?? '—'}</td><td>{item?.distraction ? distractionLabel({ distraction: item.distraction, customDistraction: item.customDistraction ?? null }) || 'None' : '—'}</td></tr>
      })}</tbody></table></section></>}
  </main>
}
