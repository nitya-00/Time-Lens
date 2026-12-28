const apiOrigin = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export async function apiFetch(path: string, options: RequestInit = {}) {
  const response = await fetch(`${apiOrigin}${path}`, { ...options, credentials: 'include' })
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
