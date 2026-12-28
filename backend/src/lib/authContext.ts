import { AsyncLocalStorage } from 'node:async_hooks'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { prisma } from './prisma.js'

const session = new AsyncLocalStorage<string | undefined>()
const configuredSecret = process.env.SESSION_SECRET
if (!configuredSecret) throw new Error('SESSION_SECRET is required.')
const secret: string = configuredSecret

export class AuthenticationError extends Error {}

export async function sessionContext(request: Request, response: Response, next: NextFunction) {
  response.set('Cache-Control', 'private, no-store')
  const token = request.cookies.timelens_session
  if (!token) return session.run(undefined, next)
  let claims
  try { claims = jwt.verify(token, secret, { algorithms: ['HS256'] }) }
  catch { return session.run(undefined, next) }
  if (typeof claims === 'string' || !claims.sub) return session.run(undefined, next)
  const account = await prisma.user.findUnique({ where: { id: claims.sub }, select: { sessionVersion: true } })
  // Existing signed cookies predate the first password change.
  session.run(account && account.sessionVersion === (claims.version ?? 0) ? claims.sub : undefined, next)
}

export function hasSession() { return !!session.getStore() }

export function requireUserId() {
  const userId = session.getStore()
  if (!userId) throw new AuthenticationError('Please sign in to access your data.')
  return userId
}
