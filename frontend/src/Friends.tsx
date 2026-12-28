import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from './lib/api'

type Friend = {
  id: string
  name?: string
  email: string
  state: 'sent' | 'received' | 'accepted'
  shareDay?: boolean
  shareStatus?: boolean
  active?: boolean
  canView?: boolean
}
type Day = {
  date: string
  hours: Record<string, number>
  activities: { hourIndex: number, activity: string | null, category: string | null }[]
}

export default function Friends() {
  const [friends, setFriends] = useState<Friend[]>([])
  const [selected, select] = useState('')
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
        if (!rows.some(row => row.id === selected && row.canView)) {
          setDay(undefined)
          select('')
          return
        }
        const result = await apiFetch('/api/friends/' + selected + '/today', { signal })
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
  }, [selected, revision])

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
        <p className="quiet">Each setting applies only to that friend until you turn it off. Your shared day updates at midnight in your account time zone. Active means TimeLens was visible in the last 90 seconds.</p>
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
            <label><input name={`shareDay-${friend.id}`} type="checkbox" disabled={busy} checked={friend.shareDay}
              onChange={e => change(path, 'PATCH', { field: 'day', enabled: e.target.checked })} /> Share my hourly activities, categories and daily totals</label>
            <label><input name={`shareStatus-${friend.id}`} type="checkbox" disabled={busy} checked={friend.shareStatus}
              onChange={e => change(path, 'PATCH', { field: 'status', enabled: e.target.checked })} /> Share my active status</label>
            {friend.canView ? <button onClick={() => {
              setDay(undefined)
              select(selected === friend.id ? '' : friend.id)
            }}>{selected === friend.id ? 'Close day' : 'View their day'}</button> : <p className="quiet">Their day is private.</p>}
            {friend.canView && selected === friend.id && day && <div>
              <h3>{day.date} · {day.activities.length} hours logged</h3>
              <p>{Object.entries(day.hours).map(([name, hours]) => name + ' ' + hours + 'h').join(' · ')}</p>
              {day.activities.map(item => <p key={item.hourIndex}><strong>{String(item.hourIndex).padStart(2, '0')}:00</strong> {[item.category, item.activity].filter(Boolean).join(' · ')}</p>)}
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
