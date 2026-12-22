import test from 'node:test'
import assert from 'node:assert/strict'
import { cents, parseQuote, productKey, validProduct, suspect, purchaseUrl } from '../src/prices.ts'
const product = { appId: '3722330', type: 'subid', subId: '1310505' }
const id = '9001092473744136859648'
test('public fields, cent conversion, long game ID', () => {
  const got = parseQuote(
    '{"success":true,"result":{"id":9001092473744136859648,"marketPrice":18,"keyPrice":"20.00","daiPrice":32.15}}',
    product,
  )
  assert.equal(got.id, id)
  assert.equal(got.key, 2000)
  assert.equal(got.dai, 3215)
  assert.equal(cents('0.1000'), 10)
  for (const x of [0, -1, '', '0.001', 'NaN', null, '23.567', true])
    assert.equal(cents(x), undefined)
})
test('hidden purchasing channel is excluded from new quotes', () => {
  const raw = JSON.stringify({ success: true, result: { id, keyPrice: 25.4, daiPrice: 23 } })
  const quote = parseQuote(raw, product, true)
  assert.equal(quote.key, 2540)
  assert.equal(quote.keyOnly, true)
  assert(!('dai' in quote))
})
test('no cross-edition, cross-currency or fallback price', () => {
  assert(validProduct(product))
  assert(!validProduct({ ...product, subId: '1&a=2' }))
  assert.notEqual(productKey(product), productKey({ ...product, type: 'bundleid' }))
  for (const extra of [{ appId: '2' }, { subId: '2' }, { type: 'bundleid' }, { ccy: 'USD' }]) {
    assert.equal(
      parseQuote(JSON.stringify({ success: true, result: { id, ...extra } }), product).state,
      'mismatch',
    )
  }
  const absent = parseQuote(
    JSON.stringify({ success: true, result: { id, keyPrice: 0, marketPrice: 30 } }),
    product,
  )
  assert.equal(absent.key, undefined)
  assert.equal(absent.dai, undefined)
  assert.equal(parseQuote('{"success":false,"code":203}', product).state, 'unknown')
})
test('flag suspect public prices and keep normal cheap games', () => {
  assert(suspect(10, 19370))
  assert(suspect(100, 8940))
  assert(!suspect(100, 500))
  assert(!suspect(2000, 3420))
})
test('external protocol in Steam only, preserves query and game id', () => {
  for (const ua of ['Valve Steam Client', 'Valve Steam Tenfoot', 'Valve Steam GameOverlay']) {
    assert.equal(
      purchaseUrl(id, 'key', ua),
      'steam://openurl_external/https://steampy.com/cdkDetail?name=cn&gameId=' + id,
    )
    assert.equal(
      purchaseUrl(id, 'dai', ua),
      'steam://openurl_external/https://steampy.com/hotGameDetail?gameId=' + id,
    )
  }
  assert.equal(
    purchaseUrl(id, 'dai', 'Mozilla/5.0 Chrome/126.0'),
    'https://steampy.com/hotGameDetail?gameId=' + id,
  )
  assert.throws(() => purchaseUrl('123&bad', 'key', 'Valve Steam Client'))
})
