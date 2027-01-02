import { FormEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch } from './lib/api'

type Rule = { enabled: boolean; study: number; work: number; fun: number; health: number }
type Category = { id: string; name: string; group: string }
type AccountData = { displayName: string; email: string; timeZone: string; productiveDayRule: Rule; categories: Category[]; distractionOptions: string[]; consistencyHabits: Record<string, Record<string, string>> }
const defaultHabitGroups: Record<string, Record<string, string>> = {
  'Career & learning': { github: 'GitHub contribution', article: 'Read a technical article', write: 'Write something', dsa: 'DSA practice', project: 'Personal project progress' },
  Knowledge: { book: 'Read a book', podcast: 'Listen to a podcast', learn: 'Learn something new' },
  Health: { workout: 'Workout / weight training', walk: 'Walk or stretch', protein: 'Eat sufficient protein', sugar: 'Minimize added sugar', sleep: 'Sleep on time', meditation: 'Meditation' },
  Discipline: { social: 'No social media', phone: 'Phone-free time', journal: 'Journal', outdoors: 'Spend time outdoors', reflect: 'Personal reflection', cleaning: 'Cleaning', houseChores: 'House chores' },
}
const emptyRule: Rule = { enabled: false, study: 0, work: 0, fun: 0, health: 0 }

function PasswordForm() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    if (values.newPassword !== values.confirmPassword) return setMessage('Passwords do not match.')
    setBusy(true)
    setMessage('')
    try {
      const response = await apiFetch('/api/auth/account/password', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values)
      })
      if (!response.ok) return setMessage((await response.json()).message || 'Unable to change password.')
      form.reset()
      setMessage('Password changed. Other sessions have been signed out.')
    } catch {
      setMessage('Could not confirm the password change. Check your connection.')
    } finally {
      setBusy(false)
    }
  }
  return <form className="panel preference-editor" onSubmit={submit}>
    <h2>Change password</h2>
    <p className="quiet">Use at least 8 characters and at most 72 bytes. Other sessions will be signed out.</p>
    <div className="account-profile-grid">
      <label>Current password<input type="password" name="currentPassword" required autoComplete="current-password" /></label>
      <label>New password<input type="password" name="newPassword" required minLength={8} autoComplete="new-password" /></label>
      <label>Confirm new password<input type="password" name="confirmPassword" required minLength={8} autoComplete="new-password" /></label>
    </div>
    <button disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button>
    <p role="status">{message}</p>
  </form>
}

export default function Account() {
  const [rule, setRule] = useState<Rule>(emptyRule)
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [savedEmail, setSavedEmail] = useState(''); const [currentPassword, setCurrentPassword] = useState('')
  const [timeZone, setTimeZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [categories, setCategories] = useState<Category[]>([]); const [distractions, setDistractions] = useState<string[]>([])
  const [habitGroups, setHabitGroups] = useState<Record<string, Record<string, string>>>(defaultHabitGroups)
  const [customHabit, setCustomHabit] = useState(''); const [customHabitGroup, setCustomHabitGroup] = useState('Career & learning')
  const [categoryName, setCategoryName] = useState(''); const [distractionName, setDistractionName] = useState(''); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true); const [savingProfile, setSavingProfile] = useState(false)
  const nav = useNavigate()
  useEffect(() => { apiFetch('/api/auth/account').then(async response => { if (response.status === 401) { nav('/auth', { replace: true }); return }; if (!response.ok) throw new Error(); const account = await response.json() as AccountData; setName(account.displayName); setEmail(account.email); setSavedEmail(account.email); setTimeZone(account.timeZone); setRule(account.productiveDayRule); setCategories(account.categories); setDistractions(account.distractionOptions); setHabitGroups(account.consistencyHabits ?? defaultHabitGroups) }).catch(() => setMessage('Unable to load your account settings.')).finally(() => setLoading(false)) }, [nav])
  const updateRule = (key: keyof Omit<Rule, 'enabled'>, value: string) => setRule(current => ({ ...current, [key]: Math.max(0, Math.min(24, Number(value) || 0)) }))
  const [profileMessage, setProfileMessage] = useState('')
  async function saveProfile(event: FormEvent) { event.preventDefault(); setProfileMessage(''); setSavingProfile(true); const response = await apiFetch('/api/auth/account/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: name, email, currentPassword: email.toLowerCase() !== savedEmail.toLowerCase() ? currentPassword : undefined }) }); const body = await response.json().catch(() => null) as { displayName?: string; email?: string; message?: string } | null; setSavingProfile(false); if (!response.ok || !body?.email) { setProfileMessage(body?.message ?? 'Unable to save your details.'); return }; setName(body.displayName ?? name); setEmail(body.email); setSavedEmail(body.email); setCurrentPassword(''); setProfileMessage('Account details saved.') }
  async function signOut() { const response = await apiFetch('/api/auth/logout', { method: 'POST' }); if (!response.ok) { setMessage('Unable to sign out. Please try again.'); return }; localStorage.removeItem('timelens-profile-photo'); window.location.replace('/auth') }
  async function saveRule(event: FormEvent) { event.preventDefault(); const response = await apiFetch('/api/auth/account/productive-day', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rule) }); setMessage(response.ok ? 'Your productive-day experiment is ready.' : 'Unable to save this experiment.') }
  async function saveTimeZone(event: FormEvent) { event.preventDefault(); const response = await apiFetch('/api/auth/account/timezone', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeZone }) }); setMessage(response.ok ? 'Timezone saved.' : 'Please enter a valid timezone, for example Asia/Kolkata.') }
  async function addCategory(event: FormEvent) { event.preventDefault(); if (!categoryName.trim()) return; const response = await apiFetch('/api/auth/account/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: categoryName, group: 'OTHER' }) }); const body = await response.json().catch(() => null) as { category?: Category; message?: string } | null; if (!response.ok || !body?.category) { setMessage(body?.message ?? 'Unable to add category.'); return }; setCategories(current => [...current, body.category!]); setCategoryName('') }
  async function removeCategory(id: string) { const response = await apiFetch(`/api/auth/account/categories/${id}`, { method: 'DELETE' }); if (!response.ok) { setMessage('Unable to remove category.'); return }; setCategories(current => current.filter(category => category.id !== id)) }
  async function saveDistractions(next: string[]) { const response = await apiFetch('/api/auth/account/distractions', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ options: next }) }); if (!response.ok) { setMessage('Unable to save distraction options.'); return }; setDistractions(next) }
  function addDistraction(event: FormEvent) { event.preventDefault(); const value = distractionName.trim(); if (!value || distractions.some(option => option.toLowerCase() === value.toLowerCase())) return; void saveDistractions([...distractions, value]); setDistractionName('') }
  function toggleHabit(group: string, key: string, label: string, enabled: boolean) { setHabitGroups(current => { const next = { ...current, [group]: { ...(current[group] ?? {}) } }; if (enabled) next[group][key] = label; else { delete next[group][key]; if (!Object.keys(next[group]).length) delete next[group] }; return next }) }
  function addCustomHabit(event: FormEvent) { event.preventDefault(); const label = customHabit.trim(); if (!label) return; const key = `custom${Date.now().toString(36)}`; setHabitGroups(current => ({ ...current, [customHabitGroup]: { ...(current[customHabitGroup] ?? {}), [key]: label } })); setCustomHabit('') }
  async function saveHabits() { const response = await apiFetch('/api/auth/account/consistency-habits', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groups: habitGroups }) }); const body = await response.json().catch(() => null) as { message?: string } | null; setMessage(response.ok ? 'Habit trackers saved.' : body?.message ?? 'Unable to save habit trackers.') }
  if (loading) return <main className="dashboard-shell"><p className="quiet">Loading your account…</p></main>
  return <main className="dashboard-shell account-page"><header className="masthead"><div><p className="eyebrow">ACCOUNT</p><h1>Your account</h1><p className="quiet">Keep your TimeLens details and preferences in one place.</p></div></header><form className="panel preference-editor" onSubmit={saveProfile}><p className="eyebrow">PROFILE</p><h2>Your details</h2><p className="quiet">Use your current password only when changing your email address.</p><div className="account-profile-grid"><label>Name<input name="displayName" value={name} maxLength={80} onChange={event => setName(event.target.value)} required /></label><label>Email<input name="email" type="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label className="account-password">Current password <span>(needed for email changes)</span><input name="currentPassword" type="password" value={currentPassword} minLength={8} autoComplete="current-password" onChange={event => setCurrentPassword(event.target.value)} /></label></div><button disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save details'}</button>{profileMessage && <p className="notice" role="status">{profileMessage}</p>}</form><PasswordForm /><form className="panel preference-editor" onSubmit={saveTimeZone}><p className="eyebrow">CALENDAR</p><h2>Your timezone</h2><p className="quiet">This keeps daily logs, streaks, and check-ins on the correct local day.</p><div className="add-preference"><input name="timeZone" value={timeZone} onChange={event => setTimeZone(event.target.value)} aria-label="Timezone" /><button>Save timezone</button></div></form><section className="panel preference-editor"><p className="eyebrow">2027 CONSISTENCY</p><h2>Your habit trackers</h2><p className="quiet">Choose the habits you want to see on Check-ins. Complete any three active habits to earn a day.</p>{Object.entries(defaultHabitGroups).map(([group, defaults]) => <fieldset className="habit-settings-group" key={group}><legend>{group}</legend>{Object.entries(defaults).map(([key, label]) => <label key={key}><input type="checkbox" checked={!!habitGroups[group]?.[key]} onChange={event => toggleHabit(group, key, label, event.target.checked)} />{label}</label>)}{Object.entries(habitGroups[group] ?? {}).filter(([key]) => !defaults[key]).map(([key,label]) => <label key={key}><input type="checkbox" checked onChange={() => toggleHabit(group,key,label,false)} />{label} <small>Custom</small></label>)}</fieldset>)}<form className="add-preference" onSubmit={addCustomHabit}><select aria-label="Habit category" value={customHabitGroup} onChange={event => setCustomHabitGroup(event.target.value)}>{Object.keys(defaultHabitGroups).map(group => <option key={group}>{group}</option>)}</select><input aria-label="New habit" value={customHabit} onChange={event => setCustomHabit(event.target.value)} maxLength={60} placeholder="Add a habit" /><button>Add habit</button></form><button type="button" onClick={() => void saveHabits()}>Save habit trackers</button></section><form className="panel productive-rule-form" onSubmit={saveRule}><div className="productive-rule-heading"><div><p className="eyebrow">OPTIONAL EXPERIMENT</p><h2>What counts as a productive day?</h2><p className="quiet">Choose the hours that feel meaningful to you. TimeLens calculates this from your daily log.</p></div><label className="switch"><input name="productiveDay" type="checkbox" checked={rule.enabled} onChange={event => setRule(current => ({ ...current, enabled: event.target.checked }))} /><span>Use this experiment</span></label></div><div className="productive-rule-inputs">{(['study', 'work', 'fun', 'health'] as const).map(key => <label key={key}>{key} hours<input name={`hours-${key}`} type="number" min="0" max="24" step="0.5" value={rule[key]} onChange={event => updateRule(key, event.target.value)} disabled={!rule.enabled} /></label>)}</div><button disabled={!rule.enabled}>Save productive-day rule</button></form><section className="panel preference-editor"><p className="eyebrow">YOUR DAILY LOG</p><h2>Your categories</h2><p className="quiet">These appear in your category and planned-task menus, plus your dashboard.</p><div className="preference-chips">{categories.map(category => <span key={category.id}>{category.name}<button type="button" onClick={() => void removeCategory(category.id)} aria-label={`Remove ${category.name}`}>×</button></span>)}</div><form className="add-preference" onSubmit={addCategory}><input name="categoryName" value={categoryName} maxLength={40} onChange={event => setCategoryName(event.target.value)} placeholder="Add a category" /><button>Add</button></form></section><section className="panel preference-editor"><p className="eyebrow">YOUR DAILY LOG</p><h2>Your distraction options</h2><p className="quiet">Keep only the interruptions you actually want to notice.</p><div className="preference-chips">{distractions.map(option => <span key={option}>{option}<button type="button" onClick={() => void saveDistractions(distractions.filter(item => item !== option))} aria-label={`Remove ${option}`}>×</button></span>)}</div><form className="add-preference" onSubmit={addDistraction}><input name="distractionName" value={distractionName} maxLength={40} onChange={event => setDistractionName(event.target.value)} placeholder="Add an interruption" /><button>Add</button></form></section><section className="panel preference-editor account-signout"><p className="eyebrow">SESSION</p><h2>Sign out</h2><p className="quiet">This safely ends this browser session on this device.</p><button className="danger-button" type="button" onClick={() => void signOut()}>Sign out</button></section>{message && <p className="notice" role="status">{message}</p>}</main>
}
