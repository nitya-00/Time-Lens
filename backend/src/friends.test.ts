import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import request from './testing/http.js'
import jwt from 'jsonwebtoken'
import app from './app.js'
import { prisma } from './lib/prisma.js'
import { todayInTimeZone } from './lib/dates.js'

const ids: string[] = []
async function account(timeZone = 'UTC') {
  const email = crypto.randomUUID() + '@timelens.local'
  const { id } = await prisma.user.create({ data: { email, timeZone } })
  ids.push(id)
  const cookie = 'timelens_session=' + jwt.sign({ sub: id }, process.env.SESSION_SECRET!, { expiresIn: '5m' })
  return { id, email, client: request.agent(app).set('Cookie', cookie) }
}
after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
})

const root = '/api/friends'
test('anonymous requests cannot manage connections or read shared data', async () => {
  const guest = request(app)
  await guest.get(root).expect(401)
  await guest.post(root).expect(401)
  await guest.post(root + '/presence').expect(401)
  await guest.get(root + '/fake/today?userId=victim').expect(401)
  await guest.patch(root + '/fake').expect(401)
  await guest.delete(root + '/fake').expect(401)
  await guest.post(root + '/fake/accept').expect(401)
})

test('acceptance, scoped consent, owner-local day, status and revocation', async () => {
  const zone = new Date().getUTCHours() >= 10 ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago'
  const a = await account(zone)
  const b = await account()
  const c = await account()
  const date = todayInTimeZone(zone)
  for (const [userId, day, activity] of [
    [a.id, date, 'Reading'], [a.id, new Date(+date - 86400000), 'Yesterday'],
    [a.id, new Date(+date + 86400000), 'Tomorrow'], [c.id, date, 'Other account']
  ] as const) {
    await prisma.dailyLog.create({ data: { userId, date: day, hourlyBlocks: {
      create: { activity, hourIndex: 7, plannedTask: 'Secret', missedPlanReason: 'Private' }
    } } })
  }
  const enable = { field: 'day', enabled: true }
  await a.client.post(root).send({ email: a.email }).expect(400)
  await a.client.post(root).send({ email: b.email, senderId: c.id }).expect(202)
  await b.client.post(root).send({ email: a.email }).expect(202)
  const rows = (await b.client.get(root).expect(200)).body
  assert.equal(rows.length, 1)
  assert.equal(rows[0].state, 'received')
  assert.deepEqual((await a.client.get(root)).body, [{ id: rows[0].id, state: 'sent', email: b.email }])
  const path = root + '/' + rows[0].id
  const today = path + '/today'
  await a.client.post(path + '/accept').expect(404)
  await c.client.post(path + '/accept').expect(404)
  await a.client.patch(path).send(enable).expect(404)
  await b.client.get(today).expect(404)
  await b.client.post(path + '/accept').expect(204)
  await b.client.get(today).expect(404)
  await b.client.patch(path).send({ ...enable, userId: a.id }).expect(400)
  await a.client.patch(path).send(enable).expect(204)
  await a.client.get(today).expect(404)
  await c.client.post(root).send({ email: a.email }).expect(202)
  const other = root + '/' + (await c.client.get(root)).body[0].id
  await a.client.post(other + '/accept').expect(204)
  await c.client.get(other + '/today').expect(404)
  await c.client.get(today + '?userId=' + b.id).expect(404)
  await c.client.patch(path).send(enable).expect(404)
  await c.client.delete(path).expect(404)
  const shared = await b.client.get(today + '?date=2000-01-01&userId=' + c.id).expect(200)
  assert.match(shared.headers['cache-control'], /no-store/)
  assert.deepEqual(shared.body, { date: date.toISOString().slice(0, 10),
    activities: [{ hourIndex: 7, activity: 'Reading', category: null }], hours: { Uncategorized: 1 } })
  const view = async () => (await b.client.get(root)).body[0]
  assert.equal((await view()).active, undefined)
  await a.client.patch(path).send({ field: 'status', enabled: true }).expect(204)
  await prisma.friendship.update({ where: { id: rows[0].id }, data: { senderSeen: new Date(Date.now() - 120000) } })
  assert.equal((await view()).active, false)
  await a.client.post(root + '/presence').expect(204)
  assert.equal((await view()).active, true)
  assert.equal((await c.client.get(root)).body[0].active, undefined)
  await a.client.patch(path).send({ field: 'day', enabled: false }).expect(204)
  await b.client.get(today).expect(404)
  assert.equal((await view()).active, true)
  await a.client.patch(path).send({ field: 'status', enabled: false }).expect(204)
  await a.client.post(root + '/presence').expect(204)
  assert.equal((await view()).active, undefined)
  await b.client.patch(path).send(enable).expect(204)
  await a.client.get(today).expect(200)
  await b.client.delete(path).expect(204)
  await a.client.get(today).expect(404)
})

test('fixed sharing includes both endpoints, isolates directions and revokes old dates', async () => {
  const a = await account()
  const b = await account()
  await a.client.post(root).send({ email: b.email }).expect(202)
  const path = root + '/' + (await b.client.get(root)).body[0].id
  await b.client.post(path + '/accept').expect(204)
  const dates = { from: '2024-02-28', to: '2024-03-01' }
  const share = { field: 'day', enabled: true, dates }
  for (const from of ['2024-03-02', '2024-02-30']) {
    await b.client.patch(path).send({ ...share, dates: { ...dates, from } }).expect(400)
  }
  await b.client.patch(path).send(share).expect(204)
  assert.deepEqual((await a.client.get(root)).body[0].viewDates, dates)
  assert.deepEqual((await b.client.get(root)).body[0].sharedDates, dates)
  const day = path + '/days/'
  for (const date of [dates.from, '2024-02-29', dates.to]) {
    assert.equal((await a.client.get(day + date).expect(200)).body.date, date)
  }
  await a.client.get(day + '2024-02-27').expect(404)
  await a.client.get(day + '2024-03-02').expect(404)
  await a.client.get(path + '/today').expect(404)
  await b.client.get(day + dates.from).expect(404)
  await b.client.patch(path).send({ ...share, dates: { ...dates, from: dates.to } }).expect(204)
  await a.client.get(day + dates.from).expect(404)
  await b.client.patch(path).send({ field: 'day', enabled: false }).expect(204)
  await a.client.get(day + dates.to).expect(404)
})

test('hourly details require per-friend consent and do not inflate logged hours', async () => {
  const a = await account()
  const b = await account()
  await a.client.post(root).send({ email: b.email }).expect(202)
  const path = root + '/' + (await b.client.get(root)).body[0].id
  await b.client.post(path + '/accept').expect(204)
  const date = '2026-12-01'
  const category = await prisma.category.create({ data: { userId: a.id, name: 'Study', group: 'STUDY' } })
  const full = { hourIndex: 0, activity: 'Planning for Productathon', plannedTask: 'Study',
    distraction: 'OTHER' as const, customDistraction: 'Distraction 1' }
  await prisma.dailyLog.create({ data: { date: new Date(date), userId: a.id, hourlyBlocks: { create: [
    { ...full, categoryId: category.id, missedPlanReason: 'Private' },
    { hourIndex: 1, plannedTask: 'Read' }, { hourIndex: 2, distraction: 'PHONE' }, { hourIndex: 3 }
  ] } } })
  const share = { field: 'day', enabled: true, dates: { from: date, to: date } }
  const read = async () => (await b.client.get(path + '/days/' + date).expect(200)).body
  await a.client.patch(path).send({ ...share, details: true }).expect(204)
  const result = await read()
  assert.deepEqual(result.hours, { Study: 1 })
  assert.equal(result.activities.length, 3)
  assert.deepEqual(result.activities[0], { ...full, category: 'Study' })
  assert.equal(result.activities[1].plannedTask, 'Read')
  assert.equal(result.activities[2].distraction, 'PHONE')
  await a.client.patch(path).send({ ...share, details: false }).expect(204)
  assert.deepEqual((await read()).activities, [{ hourIndex: 0, category: 'Study', activity: full.activity }])
})
