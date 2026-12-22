import test from 'node:test'
import assert from 'node:assert/strict'
import { salePage, tokenCheck } from '../src/sales.ts'

const id = '9001092473744136859648'
const app = '123'
const row = { gameId: id, appId: app, ccy: 'CNY', keyPrice: '11.50', stock: 2 }
const parse = (result, page = 1) => salePage(JSON.stringify({ success: true, result }), id, app, page)

test('sale lists preserve long game ids and distinguish full pages from final pages', () => {
  const raw = JSON.stringify({ success: true, result: [row] }).replace('"' + id + '"', id)
  assert.deepEqual(salePage(raw, id, app, 1), { rows: [row], last: true })
  const content = Array(20).fill(row)
  assert.equal(parse(content).last, false)
  assert.equal(parse({ content, totalElements: 20 }).last, true)
  assert.equal(parse({ content, totalPages: 2 }).last, false)
  assert.equal(parse({ content: [row], number: 1, totalElements: 21 }, 2).last, true)
  assert.deepEqual(parse({ content: [], totalElements: 0 }), { rows: [], last: true })
})

test('failed, mismatched or incomplete responses cannot confirm missing stock', () => {
  for (const result of [
    null,
    {},
    [{ ...row, gameId: '1' }],
    [{ ...row, appId: '2' }],
    { content: [], totalElements: 5 },
    { content: [], last: false },
    { content: [row], number: 1 },
  ]) assert.throws(() => parse(result))
  assert.throws(() => salePage('{"success":false,"result":[]}', id, app, 1))
})

test('SteamPY expiration can be reported in the code or message', () => {
  for (const error of [{ code: '401' }, { message: '登录已失效' }, { message: '请重新登录' }])
    assert.equal(salePage(JSON.stringify({ success: false, ...error }), id, app, 1), 'expired')
})

test('clearing a token while waiting prevents further requests', async (t) => {
  const local = { steamPyToken: 'test-only-token' }
  globalThis.chrome = { storage: { local: { get: async () => ({ ...local }) } } }
  t.after(() => { delete globalThis.chrome })
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    delete local.steamPyToken
    return Response.json({
      success: true,
      result: { totalElements: 21, content: Array(20).fill({ ...row, stock: 0 }) },
    })
  })
  assert.equal(await tokenCheck(id, app), undefined)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(fetch.mock.calls[0].arguments[1].redirect, 'error')
})
