import test from 'node:test'
import assert from 'node:assert/strict'
import { Lowest } from '../src/live.ts'
import samples from './fixtures/prices.json' with { type: 'json' }

test('replay 59 anonymized CDKey pages', () => {
  assert.equal(samples.length, 59)
  for (const sample of samples) {
    const lowest = new Lowest()
    const rows = sample.rows.map(([price, stock]) => ({ ccy: 'CNY', stock, keyPrice: price / 100 }))
    assert.equal(lowest.add(rows, false).amount, sample.expected)
  }
})
test('skip currency and stock mismatches, preserve genuine tiny offers', () => {
  const lowest = new Lowest()
  assert.equal(
    lowest.add(
      [
        { ccy: 'CNY', stock: 0, keyPrice: 1 },
        { ccy: 'USD', stock: 1, keyPrice: 1 },
      ],
      false,
    ),
    undefined,
  )
  assert.equal(lowest.add([{ ccy: 'CNY', stock: 1, keyPrice: 0.1 }], true).amount, 10)
  assert.equal(new Lowest().add([], true), null)
  assert.throws(() => new Lowest().add([{ ccy: 'CNY', keyPrice: 1 }], true))
})
