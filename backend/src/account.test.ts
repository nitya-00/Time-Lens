import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import request, { type TestResponse } from './testing/http.js'
import app from './app.js'
import { prisma } from './lib/prisma.js'

const server = app.listen(0, '127.0.0.1')
const emails: string[] = []
after(async () => {
  server.close()
  await prisma.user.deleteMany({ where: { email: { in: emails } } })
  await prisma.$disconnect()
})

const password = 'local-test-password'
const change = '/api/auth/account/password'
const account = '/api/auth/account'
const login = '/api/auth/login'
const session = '/api/auth/session'

// Supertest uses HTTP even when the production cookie is marked Secure.
function retainSecureCookie(client: ReturnType<typeof request.agent>, response: TestResponse) {
  const cookie = response.headers['set-cookie'][0]
  if (cookie.includes('Secure')) client.set('Cookie', cookie.split(';')[0])
}

async function fixture() {
  const email = crypto.randomUUID() + '@timelens.local'
  const client = request.agent(server)
  const response = await client.post('/api/auth/register').send({ email, password, displayName: 'Fixture' }).expect(200)
  retainSecureCookie(client, response)
  emails.push(email)
  return { email, client, cookie: response.headers['set-cookie'][0].split(';')[0] }
}

test('password changes require the owner and revoke prior sessions', async () => {
  const newPassword = 'another-local-password'
  const body = { currentPassword: password, newPassword, confirmPassword: newPassword }
  await request(server).get(session).expect(200, { authenticated: false })
  await request(server).get(account).expect(401)
  await request(server).get('/api/checkins').expect(401)
  await request(server).put(change).send(body).expect(401)
  const a = await fixture()
  const b = await fixture()
  const peer = await prisma.user.findUniqueOrThrow({ where: { email: b.email } })
  await a.client.get(session).expect(200, { authenticated: true })
  await a.client.put(change).send({ ...body, userId: peer.id }).expect(400)
  await a.client.put(change).send({ ...body, currentPassword: 'incorrect' })
    .expect(401, { message: 'Current password is incorrect.' })
  await a.client.get(session).expect(200, { authenticated: true })
  await a.client.put(account + '/profile').send({
    displayName: 'Fixture', email: 'changed-' + a.email, currentPassword: 'incorrect'
  }).expect(401, { message: 'Enter your current password to change your email address.' })
  await a.client.get(session).expect(200, { authenticated: true })
  assert.equal((await a.client.get(account).expect(200)).body.email, a.email)
  await a.client.put(change).send({ ...body, confirmPassword: 'mismatch' }).expect(400)
  for (const value of ['short', ' '.repeat(10), 'é'.repeat(37), password]) {
    await a.client.put(change).send({ ...body, newPassword: value, confirmPassword: value }).expect(400)
  }
  const previous = request.agent(server)
  retainSecureCookie(previous, await previous.post(login).send({ email: a.email, password }).expect(200))
  retainSecureCookie(a.client, await a.client.put(change).send(body).expect(200))
  await a.client.get(account).expect(200)
  await previous.get(account).expect(401)
  await request(server).get(account).set('Cookie', a.cookie).expect(401)
  await request(server).post(login).send({ email: a.email, password }).expect(401)
  await request(server).post(login).send({ email: a.email, password: newPassword }).expect(200)
  await b.client.get(account).expect(200)
  await request(server).post(login).send({ email: b.email, password }).expect(200)
  await request(server).post(login).send({ email: b.email, password: newPassword }).expect(401)
  await a.client.post('/api/auth/logout').expect(200)
  a.client.set('Cookie', '')
  await a.client.get(session).expect(200, { authenticated: false })
})

test('saved distraction choices persist across sign-in, including an empty list', async () => {
  const { client, email } = await fixture()
  const original: string[] = (await client.get(account).expect(200)).body.distractionOptions
  assert.ok(original.includes('Procrastination'))
  for (const options of [original.filter(label => label !== 'Procrastination'), []]) {
    await client.put(account + '/distractions').send({ options }).expect(200)
    await client.post('/api/auth/logout').expect(200)
    retainSecureCookie(client, await client.post(login).send({ email, password }).expect(200))
    for (const path of [account, '/api/daily-log/2026-10-01']) {
      assert.deepEqual((await client.get(path).expect(200)).body.distractionOptions, options)
    }
  }
})
