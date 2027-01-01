import Consistency from './Consistency'
import { GuestPreview } from './GuestPreview'
import { useEffect, useState } from 'react'
import { apiFetch } from './lib/api'

export default function Challenge() {
  const [guest, setGuest] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    apiFetch('/api/consistency').then(response => {
      if (response.status === 401) setGuest(true)
      setReady(true)
    }).catch(() => setReady(true))
  }, [])
  if (guest) return <GuestPreview eyebrow="365 DAYS" title="Build consistency, one day at a time." description="Log habits, see your streaks, and keep a yearlong record of showing up." points={['Track progress toward 365 days', 'See your monthly habit patterns', 'Build a steady habit rhythm']} cta="Start my consistency challenge" />
  if (!ready) return <main className="dashboard-shell"><p className="quiet">Loading your challenge…</p></main>
  return <main className="dashboard-shell challenge-page"><header className="masthead"><div><p className="eyebrow">YOUR YEAR, AT YOUR PACE</p><h1>365-Day Consistency Challenge</h1></div><p className="quiet">Log habits →. Complete any three habits to count a day toward your goal.</p></header><Consistency view="Challenge" /></main>
}
