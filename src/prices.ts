export type Channel = 'key' | 'dai'
export type Product = { appId: string; type: 'subid' | 'bundleid'; subId: string }
export type Quote =
  | { state: 'ok'; id: string; at: number; key?: number; dai?: number; keyOnly?: true }
  | { state: 'unknown' | 'error' | 'paused' | 'mismatch' }

export function digits(x: unknown): x is string {
  return typeof x === 'string' && /^[1-9]\d{0,24}$/.test(x)
}
export function validProduct(x: Product) {
  return x && digits(x.appId) && digits(x.subId) && ['subid', 'bundleid'].includes(x.type)
}
export const productKey = (p: Product) => [p.appId, p.type, p.subId].join(':')
export function detailUrl(id: string, ch: Channel) {
  if (!digits(id)) throw Error('商品编号无效')
  return (
    'https://steampy.com/' +
    (ch === 'key' ? 'cdkDetail?name=cn&' : 'hotGameDetail?') +
    'gameId=' +
    id
  )
}

export function purchaseUrl(id: string, ch: Channel, userAgent: string) {
  const https = detailUrl(id, ch)
  return /Valve Steam (?:Client|GameOverlay|Tenfoot)\b/i.test(userAgent)
    ? 'steam://openurl_external/' + https
    : https
}

// Price fields are decimal yuan. Reject non-positive or sub-cent values.
export function cents(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return
  const match = /^(\d{1,10})(?:\.(\d{1,2})0*)?$/.exec(String(value).trim())
  if (!match) return
  const n = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return n > 0 ? n : undefined
}

export function parseSteamPy(raw: string) {
  // Game IDs can exceed the safe JS integer range.
  return JSON.parse(raw.replace(/("(?:id|gameId)"\s*:\s*)(\d+)(?=[,}\s])/g, '$1"$2"'))
}

export function parseQuote(raw: string, product: Product, keyOnly = false): Quote {
  const { success, code, result: r } = parseSteamPy(raw)
  if (success === false && Number(code) === 203) return { state: 'unknown' }
  const id = r?.id ?? r?.gameId
  if (success !== true || !digits(id)) return { state: 'error' }
  if (
    (r.appId != null && String(r.appId) !== product.appId) ||
    (r.subId != null && String(r.subId) !== product.subId) ||
    (r.type != null && r.type !== product.type) ||
    (r.ccy != null && r.ccy !== 'CNY')
  )
    return { state: 'mismatch' }
  const quote = { state: 'ok' as const, id, at: Date.now(), key: cents(r.keyPrice) }
  return keyOnly ? { ...quote, keyOnly: true } : { ...quote, dai: cents(r.daiPrice) }
}

// The public endpoint can return token amounts such as ¥0.10 and ¥1.
// Preserve the original price, but don't highlight these as the best deal.
export function suspect(price: number, steam?: number) {
  return price <= 100 && (steam == null || steam >= 1000)
}
