import { Lowest } from './live.ts'
import { parseSteamPy } from './prices.ts'

// The public game lookup and authenticated sale pages share one request budget.
let nextStart = 0
export async function waitForRequest() {
  const now = Date.now()
  const start = Math.max(now, nextStart)
  nextStart = start + 500
  if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now))
}

const pageSize = 20
export function salePage(raw: string, id: string, app: string, page: number) {
  const { success, code, message, result } = parseSteamPy(raw)
  if (Number(code) === 401 || /登录已失效|重新登录/.test(message)) return 'expired'
  const rows: Record<string, unknown>[] = Array.isArray(result) ? result : result?.content
  if (success !== true || !Array.isArray(rows) || rows.length > pageSize)
    throw Error('Invalid sale response')
  for (const row of rows) {
    if ((row.gameId != null && row.gameId !== id) || (row.appId != null && String(row.appId) !== app))
      throw Error('Unexpected sale product')
  }
  // Spring pages normally provide totals. Some responses are just a list.
  let last = rows.length < pageSize
  if (result.totalElements != null) {
    const total = Number(result.totalElements)
    const remaining = total - (page - 1) * pageSize
    if (!Number.isSafeInteger(total) || rows.length !== Math.min(pageSize, remaining))
      throw Error('Incomplete sale page')
    last = remaining <= pageSize
  } else if (result.totalPages != null) {
    const pages = Number(result.totalPages)
    if (!Number.isSafeInteger(pages) || pages < 0 || (pages === 0 && rows.length))
      throw Error('Invalid sale page count')
    last = page >= pages
  } else if (typeof result.last === 'boolean') last = result.last
  if ((!last && !rows.length) || (result.number != null && Number(result.number) !== page - 1))
    throw Error('Unexpected sale page')
  return { rows, last }
}

async function readToken() {
  const { steamPyToken: token, steamPyTokenExpired } = await chrome.storage.local.get([
    'steamPyToken',
    'steamPyTokenExpired',
  ])
  if (typeof token === 'string' && !steamPyTokenExpired) return token
}

export async function tokenCheck(id: string, app: string) {
  const token = await readToken()
  if (!token) return
  const book = new Lowest()
  const signal = AbortSignal.timeout(15000)
  for (let page = 1; ; page++) {
    await waitForRequest()
    // Clearing or replacing the token also stops queued requests and page turns.
    if ((await readToken()) !== token) return
    const params = new URLSearchParams({
      gameId: id,
      pageNumber: String(page),
      pageSize: String(pageSize),
      sort: 'keyPrice',
      order: 'asc',
      startDate: '',
      endDate: '',
    })
    const response = await fetch('https://steampy.com/xboot/steamKeySale/listSale?' + params, {
      headers: { Accesstoken: token, Accept: 'application/json, text/plain, */*' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
    if (!response.ok && response.status !== 401) return
    const data = response.status === 401 ? 'expired' : salePage(await response.text(), id, app, page)
    if (data === 'expired') {
      // A replacement may have been saved while this request was in flight.
      if ((await readToken()) === token)
        await chrome.storage.local.set({ steamPyTokenExpired: true })
      return
    }
    const key = book.add(data.rows, data.last)
    if (key !== undefined) return { key }
  }
}
