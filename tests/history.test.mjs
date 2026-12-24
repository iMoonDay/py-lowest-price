import test from 'node:test'
import assert from 'node:assert/strict'
import { movement, timeline, recordCheck } from '../src/history.ts'
import { productKey } from '../src/prices.ts'

test('changes use the preceding in-stock price, including equal and intraday prices', () => {
  const start = new Date(2026, 11, 24, 10).getTime()
  const points = [12000, 10000, 10000, 10302].map((amount, i) => ({
    at: start + i * 60000,
    amount,
  }))
  assert.equal(movement(points, 0), undefined)
  assert.deepEqual(movement(points, 1), { delta: -2000, percent: '16.67' })
  assert.deepEqual(movement(points, 2), { delta: 0, percent: '0.00' })
  assert.deepEqual(movement(points, 3), { delta: 302, percent: '3.02' })
  assert.equal(timeline(points, 250).low, 2)
})

test('a single check and a flat timeline have valid coordinates and select the latest minimum', () => {
  const single = timeline([{ amount: 1300, at: 42 }], 200)
  assert.equal(single.x(0), 100)
  assert.equal(single.nearest(-1), 0)
  const flat = timeline(
    [10, 11, 20].map((at) => ({ at, amount: 1300 })),
    200,
  )
  assert.equal(flat.x(1), 20)
  assert.equal(flat.low, 2)
  assert.equal(flat.nearest(21), 1)
  assert.equal(flat.nearest(201), 2)
  assert.deepEqual(flat.visible, [0, 1, 2])
})

test('dense columns retain their extrema, and inspection uses the unsampled timeline', () => {
  const points = Array.from({ length: 10001 }, (_, at) => ({ at, amount: 1000 }))
  points[21].amount = 300
  points[22].amount = 5000
  const chart = timeline(points, 100)
  assert.deepEqual(chart.visible.slice(0, 4), [0, 21, 22, 99])
  assert(chart.visible.length <= 404)
  assert.equal(chart.low, 21)
  assert.equal(chart.high, 22)
  assert.equal(chart.nearest(0.6), 60)
})

test('coalesced requests share one write per product, real checks and editions remain distinct', async () => {
  const product = { appId: '123', type: 'subid', subId: '567' }
  const key = productKey(product)
  const bundle = productKey({ ...product, type: 'bundleid' })
  const other = productKey({ ...product, subId: '568' })
  const writes = []
  const save = async (id, point) => writes.push([id, point.amount])
  const shared = { key: { amount: 3000 } }
  const first = recordCheck(key, shared, save)
  assert.equal(first, recordCheck(key, shared, save))
  await first
  await recordCheck(bundle, shared, save)
  await recordCheck(other, shared, save)
  await recordCheck(key, { ...shared }, save)
  await recordCheck(key, { key: null }, save)
  assert.deepEqual(writes, [
    ['123:subid:567', 3000],
    ['123:bundleid:567', 3000],
    ['123:subid:568', 3000],
    ['123:subid:567', 3000],
  ])
})

test('a failed write preserves the stock check and flags the missing record', async () => {
  const result = await recordCheck('123:subid:567', { key: { amount: 3000 } }, async () => {
    throw Error('quota')
  })
  assert.equal(result.historyFailed, true)
  assert.equal(result.key.amount, 3000)
})
