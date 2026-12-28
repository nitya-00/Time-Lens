import { hourLabel, distractionLabel, type Distraction } from './lib/hourly'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from './lib/api'

type Dates = { from: string, to: string }
type Friend = {
  id: string
  name?: string
  email: string
  state: 'sent' | 'received' | 'accepted'
  sharedDates?: Dates
  viewDates?: Dates
  shareDetails?: boolean
  shareDay?: boolean
  shareStatus?: boolean
  active?: boolean
  canView?: boolean
}
type Day = {
  date: string
  hours: Record<string, number>
  activities: { hourIndex: number, activity: string | null, category: string | null,
    plannedTask?: string | null, distraction?: Distraction, customDistraction?: string | null }[]
}

function countDays({ from, to }: Dates) {
  const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1
  return count === 1 ? '1 day' : count + ' days'
}

function Sharing({ friend, busy, save }: { friend: Friend, busy: boolean, save: (body: object) => void }) {
  const initial = friend.sharedDates ? 'fixed' : friend.shareDay ? 'today' : 'private'
  const [details, setDetails] = useState(!!friend.shareDetails)
  const [mode, setMode] = useState(initial)
  const [from, setFrom] = useState(friend.sharedDates?.from ?? '')
  const [to, setTo] = useState(friend.sharedDates?.to ?? '')
  const valid = from && to && from <= to
  const changed = mode !== initial || (mode !== 'private' && details !== !!friend.shareDetails) || (mode === 'fixed' && (from !== friend.sharedDates?.from || to !== friend.sharedDates?.to))
  return <form className="sharing-dates" onSubmit={event => {
    event.preventDefault()
    save({ field: 'day', enabled: mode !== 'private', details: mode !== 'private' && details, dates: mode === 'fixed' ? { from, to } : undefined })
  }}>
    <label>Hourly activities, categories and daily totals
      <select value={mode} disabled={busy} onChange={e => setMode(e.target.value)}>
        <option value="private">Private</option>
        <option value="today">Current day · updates at midnight</option>
        <option value="fixed">Specific dates</option>
      </select>
    </label>
    {mode === 'fixed' && <>
      <label>From<input type="date" required disabled={busy} value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label>Through<input type="date" required disabled={busy} min={from} value={to} onChange={e => setTo(e.target.value)} /></label>
      <span aria-live="polite">{valid ? countDays({ from, to }) : from && to ? 'End date must be on or after start.' : ''}</span>
    </>}
    {mode !== 'private' && <label><input type="checkbox" checked={details} disabled={busy}
      onChange={event => setDetails(event.target.checked)} /> Include planned tasks and distractions</label>}
    {changed && <button disabled={busy || (mode === 'fixed' && !valid)}>{mode === 'private' ? 'Stop sharing' : 'Save sharing'}</button>}
    {changed && <small>Currently shared — {friend.sharedDates ? friend.sharedDates.from + ' through ' + friend.sharedDates.to : friend.shareDay ? 'current day' : 'nothing'}</small>}
  </form>
}

export default function Friends() {
  const [friends, setFriends] = useState<Friend[]>([])
  const [selected, select] = useState('')
  const [viewDate, setViewDate] = useState('')
  const [day, setDay] = useState<Day>()
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<'loading' | 'guest' | 'ready' | 'error'>('loading')
  const [revision, refresh] = useState(0)
  const pending = useRef(false)

  useEffect(() => {
    let controller: AbortController | undefined
    async function load() {
      controller?.abort()
      if (document.hidden || pending.current) {
        setDay(undefined)
        setFriends([])
        return
      }
      controller = new AbortController()
      const { signal } = controller
      try {
        const response = await apiFetch('/api/friends', { signal })
        if (!response.ok) {
          setFriends([])
          setDay(undefined)
          setState(response.status === 401 ? 'guest' : 'error')
          return
        }
        const rows: Friend[] = await response.json()
        if (signal.aborted) return
        setFriends(rows)
        setState('ready')
        const peer = rows.find(row => row.id === selected && row.canView)
        if (!peer) {
          setDay(undefined)
          select('')
          return
        }
        const dates = peer.viewDates
        const date = dates && (viewDate >= dates.from && viewDate <= dates.to ? viewDate : dates.from)
        if ((date ?? '') !== viewDate) {
          setDay(undefined)
          setViewDate(date ?? '')
          return
        }
        const result = await apiFetch('/api/friends/' + selected + (date ? '/days/' + date : '/today'), { signal })
        const data = result.ok ? await result.json() : undefined
        if (!signal.aborted) {
          setDay(data)
          if (!result.ok) setNotice('This day is unavailable.')
        }
      } catch {
        if (!signal.aborted) {
          setFriends([])
          setDay(undefined)
          setState('error')
        }
      }
    }
    void load()
    const timer = window.setInterval(load, 30000)
    document.addEventListener('visibilitychange', load)
    return () => {
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [selected, revision, viewDate])

  async function change(path: string, method: string, body?: object) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setNotice('')
    try {
      const response = await apiFetch('/api/friends' + path, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      })
      if (!response.ok) throw new Error()
      if (!path) {
        setEmail('')
        setNotice('If that account exists, check your connections below.')
      }
    } catch {
      setNotice('Could not confirm the change. Check your connections and try again.')
    } finally {
      pending.current = false
      setBusy(false)
      refresh(value => value + 1)
    }
  }

  return <main className="dashboard-shell account-page friends">
    <header className="masthead"><h1>Friends</h1></header>
    {state === 'guest' && <p><Link to="/auth">Sign in</Link> to manage friends.</p>}
    {state === 'loading' && <p>Loading connections…</p>}
    {state === 'error' && <button onClick={() => refresh(value => value + 1)}>Retry loading friends</button>}
    {state === 'ready' && <>
      <section className="panel preference-editor">
        <h2>Invite a friend</h2>
        <p>Sending shows your name and email. Accepting shows your name and keeps both days and active statuses private.</p>
        <form className="add-preference" onSubmit={event => {
          event.preventDefault()
          void change('', 'POST', { email })
        }}>
          <input name="friendEmail" type="email" required aria-label="Friend’s email" placeholder="Friend’s email" value={email} onChange={event => setEmail(event.target.value)} />
          <button disabled={busy}>Send request</button>
        </form>
        <p className="quiet">Each setting applies only to that friend until you turn it off. Dates use your account time zone. Specific dates stay visible until you change sharing, including later edits. Active means TimeLens was visible in the last 90 seconds.</p>
        <div role="status">{notice}</div>
      </section>
      {friends.map(friend => {
        const path = '/' + friend.id
        const accepted = friend.state === 'accepted'
        return <section className="panel preference-editor" key={friend.id}>
          <div className="eyebrow">{accepted ? 'Connected' : friend.state === 'sent' ? 'Request sent' : 'Request received'}
            {friend.active !== undefined && (friend.active ? ' · Active now' : ' · Away')}</div>
          <h2>{friend.name ?? friend.email}</h2>{friend.name && <div className="quiet">{friend.email}</div>}
          {accepted && <>
            <Sharing key={JSON.stringify([friend.shareDay, friend.sharedDates, friend.shareDetails])} friend={friend} busy={busy}
              save={body => change(path, 'PATCH', body)} />
            <label><input name={`shareStatus-${friend.id}`} type="checkbox" disabled={busy} checked={friend.shareStatus}
              onChange={e => change(path, 'PATCH', { field: 'status', enabled: e.target.checked })} /> Share my active status</label>
            {friend.canView ? <button onClick={() => {
              setDay(undefined)
              setViewDate(friend.viewDates?.from ?? '')
              select(selected === friend.id ? '' : friend.id)
            }}>{selected === friend.id ? 'Close day' : friend.viewDates ? 'View shared dates' : 'View their day'}</button> : <p className="quiet">Their day is private.</p>}
            {friend.canView && selected === friend.id && friend.viewDates && <label>
              {friend.viewDates.from} through {friend.viewDates.to} · {countDays(friend.viewDates)}
              <input aria-label="View shared date" type="date" min={friend.viewDates.from} max={friend.viewDates.to}
                value={viewDate} onChange={e => {
                  if (!e.target.value || !e.target.validity.valid) return
                  setDay(undefined)
                  setViewDate(e.target.value)
                }} />
            </label>}
            {friend.canView && selected === friend.id && day && <div>
              <h3>{day.date} · {Object.values(day.hours).reduce((sum, hours) => sum + hours, 0)} hours logged</h3>
              <p>{Object.entries(day.hours).map(([name, hours]) => name + ' ' + hours + 'h').join(' · ')}</p>
              {day.activities.map(item => <article className="shared-hour" key={item.hourIndex}>
                <strong>{hourLabel(item.hourIndex)}</strong>
                <dl>
                  <dt>Category</dt><dd>{item.category || '—'}</dd>
                  <dt>Activity</dt><dd>{item.activity || '—'}</dd>
                  {item.distraction !== undefined && <>
                    <dt>Planned task</dt><dd>{item.plannedTask || '—'}</dd>
                    <dt>Distraction</dt><dd>{distractionLabel(item) || 'None'}</dd>
                  </>}
                </dl>
              </article>)}
            </div>}
          </>}
          {friend.state === 'received' && <button disabled={busy} onClick={() => change(path + '/accept', 'POST')}>Accept</button>}
          <button disabled={busy} onClick={() => {
            if (!accepted || window.confirm('Remove this friend and stop sharing in both directions?')) void change(path, 'DELETE')
          }}>{accepted ? 'Remove friend' : friend.state === 'sent' ? 'Cancel request' : 'Decline'}</button>
        </section>
      })}
    </>}
  </main>
}
