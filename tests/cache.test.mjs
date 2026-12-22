import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh } from '../src/cache.ts'

test('public prices and wishlist editions expire at local midnight', () => {
  const day = new Date(2026, 11, 23).getTime()
  const next = new Date(2026, 11, 24).getTime()
  for (const kind of ['public', 'wishlist']) {
    assert(fresh(kind, day, next - 1))
    assert(!fresh(kind, next - 1, next))
    assert(fresh(kind, next, next))
    assert(!fresh(kind, next, day))
  }
})

test('live offers last exactly ten minutes, including across midnight', () => {
  const at = new Date(2026, 11, 23, 23, 55).getTime()
  assert(fresh('live', at, at + 599999))
  assert(!fresh('live', at, at + 600000))
  assert(!fresh('live', at, at - 1))
})
