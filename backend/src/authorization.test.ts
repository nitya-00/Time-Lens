import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import jwt from 'jsonwebtoken'
import request from './testing/http.js'
import app from './app.js'
import { prisma } from './lib/prisma.js'

const server = app.listen(0, '127.0.0.1')
const ids: string[] = []
after(async () => {
  server.close()
  await prisma.user.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
})

const routes = {
  get: ['auth/account', 'categories', 'daily-log/today', 'daily-log/2026-01-01',
    'analytics/dashboard?date=2026-01-01', 'analytics/habits', 'analytics/7?date=2026-01-01',
    'goals', 'goals/analytics', 'challenge', 'checkins', 'reminders', 'insights', 'experiments',
    'friends', 'friends/example/today'],
  post: ['auth/account/categories', 'goals', 'goals/example/check-in', 'challenge/today',
    'checkins', 'experiments', 'friends', 'friends/presence', 'friends/example/accept'],
  put: ['auth/account/profile', 'auth/account/password', 'auth/account/timezone',
    'auth/account/productive-day', 'auth/account/distractions', 'analytics/habits/override',
    'goals/example', 'reminders/WAKE_UP'],
  patch: ['daily-log/2026-01-01/blocks/7', 'friends/example'],
  delete: ['auth/account/categories/example', 'goals/example', 'friends/example']
}
for (const method of Object.keys(routes) as (keyof typeof routes)[]) {
  for (const path of routes[method]) {
    test('anonymous ' + method + ' /api/' + path + ' requires authentication before validation', async () => {
      await request(server)[method]('/api/' + path).expect(401)
    })
  }
}

async function fixture() {
  const user = await prisma.user.create({ data: { email: crypto.randomUUID() + '@timelens.local' } })
  ids.push(user.id)
  const token = jwt.sign({ sub: user.id }, process.env.SESSION_SECRET!, { expiresIn: '5m' })
  return { ...user, client: request.agent(server).set('Cookie', 'timelens_session=' + token) }
}

test('foreign goal IDs cannot be read, changed, checked in or deleted', async () => {
  const owner = await fixture()
  const other = await fixture()
  const goal = await prisma.goal.create({ data: { title: 'Private goal', userId: owner.id } })
  for (const route of ['goals', 'goals/analytics']) {
    const response = await other.client.get('/api/' + route + '?userId=' + owner.id).expect(200)
    assert.deepEqual(response.body.goals, [])
  }
  const path = '/api/goals/' + goal.id
  await other.client.put(path).send({ title: 'Changed', userId: owner.id }).expect(404)
  await other.client.post(path + '/check-in').expect(404)
  await other.client.delete(path).expect(404)
  assert.deepEqual(await prisma.goal.findUnique({ where: { id: goal.id } }), goal)
  assert.equal(await prisma.goalCheckIn.count({ where: { goalId: goal.id } }), 0)
})

test('an expired signed cookie fails both the session probe and protected access', async () => {
  const { id } = await fixture()
  const expired = jwt.sign({ sub: id }, process.env.SESSION_SECRET!, { expiresIn: -60 })
  const client = request.agent(server).set('Cookie', 'timelens_session=' + expired)
  await client.get('/api/auth/session').expect(200, { authenticated: false })
  await client.get('/api/auth/account').expect(401)
  await client.put('/api/auth/account/password').expect(401)
})

test('spoofed IDs do not expose or overwrite logs, categories or account preferences', async () => {
  const owner = await fixture()
  const other = await fixture()
  const log = '/api/daily-log/2026-01-01'
  const block = log + '/blocks/7'
  const category = (await owner.client.get('/api/categories').expect(200)).body.categories[0]
  await owner.client.patch(block).send({ activity: 'Private', categoryId: category.id }).expect(200)
  const spoof = '?userId=' + owner.id
  assert.equal((await other.client.get('/api/auth/account' + spoof).expect(200)).body.email, other.email)
  assert.equal((await other.client.get(log + spoof).expect(200)).body.blocks[7].activity, null)
  await other.client.delete('/api/auth/account/categories/' + category.id).expect(404)
  await other.client.patch(block).send({ categoryId: category.id }).expect(400)
  await other.client.patch(block + spoof).send({ userId: owner.id, activity: 'Mine' }).expect(200)
  await other.client.put('/api/auth/account/distractions').send({ userId: owner.id, options: [] }).expect(200)
  const original = (await owner.client.get(log).expect(200)).body
  assert.equal(original.blocks[7].activity, 'Private')
  assert.equal(original.blocks[7].categoryId, category.id)
  assert.ok(original.distractionOptions.length)
  const mine = (await other.client.get(log).expect(200)).body
  assert.equal(mine.blocks[7].activity, 'Mine')
  assert.deepEqual(mine.distractionOptions, [])
})
