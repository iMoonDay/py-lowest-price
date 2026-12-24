import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, pruneCache, readStorePrices } from '../src/cache.ts'

test('public prices and both edition lists expire at local midnight', () => {
  const day = new Date(2026, 11, 23).getTime()
  const next = new Date(2026, 11, 24).getTime()
  for (const kind of ['public', 'store', 'wishlist']) {
    assert(fresh(kind, day, next - 1))
    assert(!fresh(kind, next - 1, next))
    assert(fresh(kind, next, next))
    assert(!fresh(kind, next, day))
  }
})

test('store previews match exact editions and fall back to public prices after live expiry', async (t) => {
  const at = Date.now()
  const expired = new Date(at).setHours(0, 0, 0, 0) - 1
  const item = { appId: '123', subId: '567', type: 'subid', title: 'Test', base: true }
  const bundle = { ...item, type: 'bundleid', base: false }
  const quote = { state: 'ok', id: '42', at, key: 2000, dai: 2200 }
  const checked = { at, key: { amount: 1900 } }
  const records = {
    'store:123': { at, items: [item, bundle, { ...item, subId: '568' }] },
    'public:123:subid:567': quote,
    'public:123:bundleid:567': { state: 'unknown', at },
    'live:123:42': checked,
  }
  globalThis.chrome = { storage: { local: {
    get: async (key) => key === null ? records : { [key]: records[key] },
    remove: async (keys) => keys.forEach((key) => delete records[key]),
  } } }
  t.after(() => { delete globalThis.chrome })
  assert.deepEqual(await readStorePrices('456'), [])
  assert.deepEqual(await readStorePrices('123'), [{ item, cached: { quote, checked } }])
  checked.at -= 600000
  assert.deepEqual(await readStorePrices('123'), [{ item, cached: { quote, checked: undefined } }])
  quote.at = expired
  assert.deepEqual(await readStorePrices('123'), [])
  records['store:123'].at = expired
  await pruneCache()
  assert.deepEqual(Object.keys(records), ['public:123:bundleid:567'])
})

test('live offers last exactly ten minutes, including across midnight', () => {
  const at = new Date(2026, 11, 23, 23, 55).getTime()
  assert(fresh('live', at, at + 599999))
  assert(!fresh('live', at, at + 600000))
  assert(!fresh('live', at, at - 1))
})
