import { hourLabel, distractionLabel, type Distraction } from './lib/hourly'
import { ChangeEvent, lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { apiFetch, localDateInput } from './lib/api'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { GuestPreview } from './GuestPreview'
import { trackPageView } from './lib/googleAnalytics'
const Dashboard = lazy(() => import('./Dashboard'))
const Analytics = lazy(() => import('./Analytics'))
const Friends = lazy(() => import('./Friends'))
const FriendDay = lazy(() => import('./FriendDay'))
const Goals = lazy(() => import('./Goals'))
const Challenge = lazy(() => import('./Challenge'))
const Checkins = lazy(() => import('./Checkins'))
const Experiments = lazy(() => import('./Experiments'))
const Auth = lazy(() => import('./Auth'))
const Account = lazy(() => import('./Account'))

type Category = { id: string; name: string }
type HourlyBlock = {
  hourIndex: number
  category: { name: string } | null
  categoryId: string | null
  activity: string | null
  plannedTask: string | null
  distraction: Distraction
  customDistraction: string | null
  missedPlanReason: string | null
}
type DailyLog = { date: string; blocks: HourlyBlock[]; categories: Category[]; distractionOptions: string[] }
type ThemePreference = 'system' | 'light' | 'dark'
const navigationItems = [
  { to: '/', label: 'Today', icon: '◷' },
  { to: '/dashboard', label: 'Overview', icon: '▦' },
  { to: '/analytics', label: 'Analytics', icon: '↗' },
  { to: '/goals', label: 'Goals', icon: '◎' },
  { to: '/challenge', label: '100 days', icon: '◌' },
  { to: '/checkins', label: 'Check-ins', icon: '✓' },
  { to: '/friends', label: 'Friends', icon: '♧' },
  { to: '/experiments', label: 'Experiments', icon: '⌁' },
]
function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + days)
  return localDateInput(next)
}

function ProfilePhoto() {
  const [photo, setPhoto] = useState(() => localStorage.getItem('timelens-profile-photo') ?? '')
  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => { const image = String(reader.result); localStorage.setItem('timelens-profile-photo', image); setPhoto(image) }
    reader.readAsDataURL(file)
  }
  return <label className="profile-photo" title="Choose your photo">
    {photo ? <img src={photo} alt="Your profile" /> : <span>✦</span>}
    <input name="profilePhoto" type="file" accept="image/*" onChange={choosePhoto} />
  </label>
}

function GoogleAnalyticsPageViews() {
  const location = useLocation()

  useEffect(() => {
    trackPageView(`${location.pathname}${location.search}`)
  }, [location.pathname, location.search])

  return null
}

function DailyLogPage() {
  const [date, setDate] = useState(localDateInput())
  const [log, setLog] = useState<DailyLog | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [distractionOptions, setDistractionOptions] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [loadedDate, setLoadedDate] = useState('')
  const [loadErrorDate, setLoadErrorDate] = useState('')
  const [guest, setGuest] = useState(false)
  const [visibleHours, setVisibleHours] = useState(1)
  const [activeHour, setActiveHour] = useState(0)
  const logRef = useRef<DailyLog | null>(null)
  const dateRef = useRef(date)
  const saving = useRef(new Set<number>())
  const versions = useRef<Record<number, number>>({})
  const debounceTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({})
  const loadVersion = useRef(0)

  const loadDay = useCallback(async (selectedDate: string) => {
    const version = ++loadVersion.current
    setMessage('')
    setLoadErrorDate('')
    try {
      const logResponse = await apiFetch(`/api/daily-log/${selectedDate}`)
      if (logResponse.status === 401) { setGuest(true); return }
      if (!logResponse.ok) throw new Error('Could not load the daily log.')
      const loaded = await logResponse.json() as DailyLog
      if (version !== loadVersion.current || dateRef.current !== selectedDate) return
      const lastUsed = loaded.blocks.reduce((last, block) => block.categoryId || block.activity || block.plannedTask || block.distraction !== 'NONE' ? Math.max(last, block.hourIndex) : last, -1)
      setVisibleHours(Math.max(1, lastUsed + 1))
      setActiveHour(Math.min(activeHour, Math.max(0, lastUsed + 1)))
      logRef.current = loaded
      setLog(loaded)
      setLoadedDate(selectedDate)
      setCategories(loaded.categories)
      setDistractionOptions(loaded.distractionOptions)
    } catch {
      if (version === loadVersion.current && dateRef.current === selectedDate) setLoadErrorDate(selectedDate)
    }
  }, [])

  useEffect(() => { dateRef.current = date; void loadDay(date) }, [date, loadDay])

  function updateDraft(hourIndex: number, values: Partial<HourlyBlock>) {
    const current = logRef.current
    if (!current) return
    const next = {
      ...current,
      blocks: current.blocks.map((block) => block.hourIndex === hourIndex ? { ...block, ...values } : block),
    }
    logRef.current = next
    setLog(next)
  }

  async function persistBlock(hourIndex: number) {
    const block = logRef.current?.blocks.find((item) => item.hourIndex === hourIndex)
    if (!block) return
    setMessage('')
    try {
      const response = await apiFetch(`/api/daily-log/${dateRef.current}/blocks/${block.hourIndex}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryId: block.categoryId,
          activity: block.activity || null,
          plannedTask: block.plannedTask || null,
          distraction: block.distraction,
          customDistraction: block.customDistraction,
          missedPlanReason: block.missedPlanReason || null,
        }),
      })
      if (!response.ok) throw new Error('Could not save the block.')
      await response.json()
    } catch {
      setMessage('Unable to save this block. Please try again.')
    }
  }

  async function saveLatest(hourIndex: number) {
    if (saving.current.has(hourIndex)) return
    saving.current.add(hourIndex)
    try {
      let savedVersion: number
      do {
        savedVersion = versions.current[hourIndex] ?? 0
        await persistBlock(hourIndex)
      } while ((versions.current[hourIndex] ?? 0) !== savedVersion)
    } finally { saving.current.delete(hourIndex) }
  }

  function updateAndSave(hourIndex: number, values: Partial<HourlyBlock>, debounceMs = 0) {
    updateDraft(hourIndex, values)
    versions.current[hourIndex] = (versions.current[hourIndex] ?? 0) + 1
    if (debounceMs) {
      clearTimeout(debounceTimers.current[hourIndex])
      debounceTimers.current[hourIndex] = setTimeout(() => void saveLatest(hourIndex), debounceMs)
      return
    }
    clearTimeout(debounceTimers.current[hourIndex])
    void saveLatest(hourIndex)
  }

  const isActualDistraction = (block: HourlyBlock) => block.distraction !== 'NONE'
  const distractionTime = (block: HourlyBlock) => isActualDistraction(block) ? (!block.categoryId || block.activity?.trim().toLowerCase() === block.distraction.toLowerCase() ? 1 : 1 / 3) : 0
  const filledBlocks = log?.blocks.filter((block) => block.categoryId).length ?? 0
  const plannedBlocks = log?.blocks.filter((block) => block.plannedTask && block.plannedTask.toLowerCase() !== 'optional').length ?? 0
  const completedPlannedBlocks = log?.blocks.filter((block) => block.plannedTask && block.plannedTask.toLowerCase() !== 'optional' && block.category?.name.toLowerCase() === block.plannedTask.toLowerCase()).length ?? 0
  const distractionBlocks = Number((log?.blocks.reduce((sum, block) => sum + distractionTime(block), 0) ?? 0).toFixed(1))
  const planCompletionPercentage = plannedBlocks ? Math.round((completedPlannedBlocks / plannedBlocks) * 100) : 0
  const plannedDayPercentage = Math.round((plannedBlocks / 24) * 100)
  const distractionPercentage = filledBlocks ? Math.round((distractionBlocks / filledBlocks) * 100) : 0
  const selectedDay = new Date(`${date}T12:00:00`)
  const formattedDate = selectedDay.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const isLoadingDay = loadedDate !== date && loadErrorDate !== date

  if (guest) return <GuestPreview eyebrow="TODAY" title="Your time has a pattern." description="TimeLens helps you see it. Build a calmer day, one focused hour at a time." points={['Plan a clear, flexible day', 'Keep a gentle record of your time', 'Less guilt. More clarity.']} cta="Start planning my day" />

  return (
    <main className="app-shell daily-workspace">
      <header className="daily-topbar">
        <div><p className="eyebrow">{formattedDate}</p><h1>Daily log</h1><p className="daily-motto">One focused hour is still progress.</p></div>
        <section className="date-bar" aria-label="Choose a day"><button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">←</button><input name="logDate" type="date" value={date} onChange={(event) => setDate(event.target.value)} /><button onClick={() => setDate(localDateInput())}>Today</button><button onClick={() => setDate(addDays(date, 1))} aria-label="Next day">→</button></section>
      </header>
      {isLoadingDay ? <section className="panel daily-loading" role="status" aria-live="polite">Loading {formattedDate}…</section> : loadErrorDate === date ? <p className="notice" role="alert">Unable to load this day. Please refresh and try again.</p> : <>
      <section className="daily-metrics" aria-label="Daily summary">
        <article><span className="metric-ring focus-ring" style={{ '--metric-progress': `${planCompletionPercentage}%` } as CSSProperties}><b>{planCompletionPercentage}%</b></span><div><strong>{completedPlannedBlocks} / {plannedBlocks}</strong><small>Plan complete</small></div></article>
        <article><span className="metric-ring plan-ring" style={{ '--metric-progress': `${plannedDayPercentage}%` } as CSSProperties}><b>{plannedDayPercentage}%</b></span><div><strong>{plannedBlocks}h</strong><small>Day planned</small></div></article>
        <article><span className="metric-ring distract-ring" style={{ '--metric-progress': `${distractionPercentage}%` } as CSSProperties}><b>{distractionPercentage}%</b></span><div><strong>{distractionBlocks}h</strong><small>Distractions</small></div></article>
      </section>

      {message && <p className="notice" role="status">{message}</p>}
      <section className="hour-notebook panel" aria-label="Hourly daily log">
        <div className="hour-tabs" role="tablist" aria-label="Logged hours">{Array.from({ length: visibleHours }, (_, hourIndex) => <button type="button" role="tab" aria-selected={activeHour === hourIndex} key={hourIndex} onClick={() => setActiveHour(hourIndex)}>{hourLabel(hourIndex)}{log?.blocks[hourIndex]?.categoryId || log?.blocks[hourIndex]?.activity ? <i aria-label="has activity">●</i> : null}</button>)}<button type="button" className="hour-add" aria-label="Add next hour" disabled={visibleHours >= 24} onClick={() => { setActiveHour(visibleHours); setVisibleHours(count => Math.min(24, count + 1)) }}>+</button></div>
        {log?.blocks[activeHour] && (() => { const block = log.blocks[activeHour]; return <div className="hour-editor table-frame" role="tabpanel"><table><thead><tr><th>Time</th><th>Category</th><th>Activity</th><th>Planned task</th><th>Distraction</th></tr></thead><tbody><tr><th scope="row">{hourLabel(block.hourIndex)}</th><td><select name={`category-${block.hourIndex}`} aria-label={`${hourLabel(block.hourIndex)} category`} value={block.categoryId ?? ''} onChange={event => { const category = categories.find(item => item.id === event.target.value); updateAndSave(block.hourIndex, { categoryId: event.target.value || null, category: category ? { name: category.name } : null }) }}><option value="">—</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></td><td><input name={`activity-${block.hourIndex}`} aria-label={`${hourLabel(block.hourIndex)} activity`} value={block.activity ?? ''} placeholder="What did you do?" onChange={event => updateAndSave(block.hourIndex, { activity: event.target.value }, 700)} onBlur={() => { clearTimeout(debounceTimers.current[block.hourIndex]); void saveLatest(block.hourIndex) }} /></td><td><select name={`plannedTask-${block.hourIndex}`} aria-label={`${hourLabel(block.hourIndex)} planned task`} value={block.plannedTask ?? ''} onChange={event => updateAndSave(block.hourIndex, { plannedTask: event.target.value || null })}><option value="">Optional</option>{categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select></td><td><select name={`distraction-${block.hourIndex}`} aria-label={`${hourLabel(block.hourIndex)} distraction`} value={distractionLabel(block)} onChange={event => { const label = event.target.value; updateAndSave(block.hourIndex, label ? { distraction: 'OTHER', customDistraction: label } : { distraction: 'NONE', customDistraction: null }) }}><option value="">None</option>{distractionLabel(block) && !distractionOptions.includes(distractionLabel(block)) && <option disabled value={distractionLabel(block)}>{distractionLabel(block)} (removed)</option>}{distractionOptions.map(label => <option key={label} value={label}>{label}</option>)}</select></td></tr></tbody></table></div> })()}
      </section>
      </>}
    </main>
  )
}

export default function App() {
  const [state, setState] = useState<'loading' | 'guest' | 'signedIn' | 'error'>('loading')
  const [sessionAttempt, setSessionAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let retries = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    async function check() {
      try {
        const response = await apiFetch('/api/auth/session', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const { authenticated } = await response.json()
        retries = 0
        if (!controller.signal.aborted) setState(authenticated === true ? 'signedIn' : 'guest')
      } catch {
        if (controller.signal.aborted) return
        retries += 1
        if (retries <= 3) {
          setState(current => current === 'signedIn' ? current : 'loading')
          retryTimer = window.setTimeout(check, retries * 700)
        } else setState(current => current === 'signedIn' ? current : 'error')
      }
    }
    void check()
    window.addEventListener('timelens-unauthorized', check)
    return () => {
      controller.abort()
      if (retryTimer) window.clearTimeout(retryTimer)
      window.removeEventListener('timelens-unauthorized', check)
    }
  }, [sessionAttempt])
  if (state === 'error') return <main>Could not check your session. <button onClick={() => { setState('loading'); setSessionAttempt(attempt => attempt + 1) }}>Retry</button></main>
  if (state === 'loading') return <main>Checking your session…</main>
  if (state === 'guest') return <Suspense fallback="Loading sign in…"><Auth /></Suspense>
  return <SignedInApp />
}

function SignedInApp() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('timelens-sidebar-collapsed') === 'true')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    const savedPreference = localStorage.getItem('timelens-theme')
    if (savedPreference === 'system' || savedPreference === 'light' || savedPreference === 'dark') return savedPreference
    return localStorage.getItem('timelens-dark-mode') === 'false' ? 'light' : 'system'
  })
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const resolvedTheme = themePreference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePreference

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches)
    setSystemPrefersDark(mediaQuery.matches)
    mediaQuery.addEventListener('change', updateSystemTheme)
    return () => mediaQuery.removeEventListener('change', updateSystemTheme)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.style.colorScheme = resolvedTheme
    localStorage.setItem('timelens-theme', themePreference)
  }, [resolvedTheme, themePreference])

  useEffect(() => { localStorage.setItem('timelens-sidebar-collapsed', String(sidebarCollapsed)) }, [sidebarCollapsed])

  useEffect(() => {
    function heartbeat() {
      if (!document.hidden) void apiFetch('/api/friends/presence', { method: 'POST' }).catch(() => {})
    }
    heartbeat()
    const timer = window.setInterval(heartbeat, 45000)
    document.addEventListener('visibilitychange', heartbeat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', heartbeat)
    }
  }, [])

  const primaryMobileItems = navigationItems.filter((item) => ['/', '/dashboard', '/goals', '/checkins'].includes(item.to))
  const moreMobileItems = navigationItems.filter((item) => !primaryMobileItems.includes(item))

  return <div className={`app-layout${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}><GoogleAnalyticsPageViews /><nav className="main-nav" aria-label="Main navigation"><div className="sidebar-heading"><NavLink className="app-brand" to="/"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span><span>Time<span>Lens</span></span></NavLink><button className="sidebar-collapse" type="button" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{sidebarCollapsed ? '›' : '‹'}</button></div><div className="nav-links">{navigationItems.map((item) => <NavLink key={item.to} to={item.to} title={sidebarCollapsed ? item.label : undefined}><span className="nav-icon" aria-hidden="true">{item.icon}</span><span className="nav-text">{item.label}</span></NavLink>)}</div><div className="nav-profile"><label className="theme-toggle"><span className="theme-label">Theme</span><select name="colorTheme" aria-label="Color theme" value={themePreference} onChange={(event) => setThemePreference(event.target.value as ThemePreference)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label><ProfilePhoto /><NavLink to="/account"><span className="nav-text">Account</span></NavLink></div></nav><nav className="mobile-nav" aria-label="Mobile navigation">{primaryMobileItems.map((item) => <NavLink key={item.to} to={item.to} onClick={() => setMobileMenuOpen(false)}><span aria-hidden="true">{item.icon}</span><small>{item.label}</small></NavLink>)}<button type="button" aria-expanded={mobileMenuOpen} aria-controls="mobile-more-menu" onClick={() => setMobileMenuOpen((value) => !value)}><span aria-hidden="true">•••</span><small>More</small></button></nav>{mobileMenuOpen && <div id="mobile-more-menu" className="mobile-more-menu" role="dialog" aria-label="More pages">{moreMobileItems.map((item) => <NavLink key={item.to} to={item.to} onClick={() => setMobileMenuOpen(false)}><span aria-hidden="true">{item.icon}</span>{item.label}</NavLink>)}<NavLink to="/account" onClick={() => setMobileMenuOpen(false)}><span aria-hidden="true">◉</span>Account</NavLink></div>}<Suspense fallback={<main className="dashboard-shell"><p className="quiet">Loading…</p></main>}><Routes><Route path="/" element={<DailyLogPage />} /><Route path="/dashboard" element={<Dashboard />} /><Route path="/analytics" element={<Analytics />} /><Route path="/goals" element={<Goals />} /><Route path="/challenge" element={<Challenge />} /><Route path="/checkins" element={<Checkins />} /><Route path="/experiments" element={<Experiments />} /><Route path="/friends" element={<Friends />} /><Route path="/friends/:id/day" element={<FriendDay />} /><Route path="/account" element={<Account />} /><Route path="/auth" element={<Navigate to="/" replace />} /></Routes></Suspense></div>
}
