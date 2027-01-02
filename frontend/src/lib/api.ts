const apiOrigin = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const getCache = new Map<string, { expiresAt: number; response: Response }>()
const getCacheMs = 10_000

export async function apiFetch(path: string, options: RequestInit = {}) {
  const method = (options.method ?? 'GET').toUpperCase()
  if (method !== 'GET') getCache.clear()
  const key = `${apiOrigin}${path}`
  if (method === 'GET') {
    const now = Date.now()
    for (const [entryKey, entry] of getCache) if (entry.expiresAt <= now) getCache.delete(entryKey)
    const cached = getCache.get(key)
    if (cached) return cached.response.clone()
  }
  const response = await fetch(key, { ...options, credentials: 'include' })
  if (response.status === 401) getCache.clear()
  else if (method === 'GET' && response.ok) getCache.set(key, { expiresAt: Date.now() + getCacheMs, response: response.clone() })
  if (response.status === 401 && !['/api/auth/session', '/api/auth/login', '/api/auth/register'].includes(path)) {
    window.dispatchEvent(new Event('timelens-unauthorized'))
  }
  return response
}

export function localDateInput(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
