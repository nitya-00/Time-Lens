import test from 'node:test'
import assert from 'node:assert/strict'
import { keys, prefix, summarize } from './consistency.js'

function entries(date: string, habits = ['phone', 'journal', 'learn']) {
  return habits.map(key => ({ date: new Date(date), habit: prefix + key }))
}

test('2027 includes 365 dates and accepts any three distinct habits', () => {
  assert.equal(new Set(keys).size, 18)
  const score = summarize('2027-01-02', [
    ...entries('2027-01-01', ['book','book','walk']),
    ...entries('2027-01-02'), ...entries('2027-01-03'),
  ])
  assert.equal(score.days.length, 365)
  assert.equal(score.days[364].date, '2027-12-31')
  assert.equal(score.days[0].done.length, 2)
  assert.equal(score.achieved, 1)
  assert.equal(score.current, 1)
})

test('open day preserves a streak, missed dates break it and extra habits earn one day', () => {
  const rows = [...entries('2027-01-31'), ...entries('2027-02-01', keys)]
  assert.equal(summarize('2027-02-02', rows).current, 2)
  assert.equal(summarize('2027-02-03', rows).current, 0)
  const score = summarize('2027-02-03', [...rows, ...entries('2027-02-03')])
  assert.equal(score.achieved, 3)
  assert.equal(score.current, 1)
  assert.equal(score.longest, 2)
})
