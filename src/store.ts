import { digits, productKey } from './prices.ts'
import type { Product } from './prices.ts'
export type Item = Product & { title: string; steam?: number; base?: boolean }

// Titles only decide where the missing-product hint belongs. Product lookup
// always uses the exact purchase ID. Localized app and package names may differ.
export function markBase(items: Item[], scope: ParentNode, app?: { name?: string; type?: string }) {
  if (
    (app?.type && app.type !== 'game') ||
    scope.querySelector('.game_area_dlc_bubble,.game_area_soundtrack_bubble')
  )
    return
  const packages = items.filter((i) => i.type === 'subid')
  const title = (scope.querySelector('.apphub_AppName')?.textContent || app?.name || '')
    .trim()
    .toLowerCase()
  const first = packages.find((i) => title && i.title.toLowerCase() === title) ?? packages[0]
  if (first) first.base = true
}
const clean = (s: string) =>
  s
    .replace(/^(购买\s*|Buy\s+)/i, '')
    .replace(/\s+/g, ' ')
    .trim()

export function purchase(section: Element, appId: string): Item | undefined {
  const bundle =
    section.querySelector<HTMLInputElement>('input[name="bundleid"]')?.value ||
    section.getAttribute('data-ds-bundleid')
  const sub =
    section.querySelector<HTMLInputElement>('input[name="subid"]')?.value ||
    section.getAttribute('data-ds-packageid')
  const subId = bundle || sub
  if (!digits(subId)) return
  const title = clean(section.querySelector('.title,h1,h2')?.textContent || '')
  const block = section.querySelector(
    '.game_purchase_discount[data-price-final],.game_purchase_price[data-price-final],[data-price-final]',
  )
  const raw = block?.getAttribute('data-price-final')
  const scope = section.getRootNode() as Document | DocumentFragment
  const currency =
    section.querySelector('[itemprop="priceCurrency"]')?.getAttribute('content') ??
    scope.querySelector('[itemprop="priceCurrency"]')?.getAttribute('content')
  const currencyText =
    section.querySelector('.discount_final_price,.game_purchase_price')?.textContent || ''
  const config = scope.querySelector('#application_config')?.getAttribute('data-config')
  const region = config?.match(/"COUNTRY"\s*:\s*"([A-Z]{2})"/)?.[1]
  const cny =
    currency === 'CNY' ||
    (!currency &&
      (region === 'CN' || /CNY|[¥￥]\s*\d[\d,]*\.\d{2}/.test(currencyText)) &&
      (!region || region === 'CN'))
  const steam = cny && raw && /^\d+$/.test(raw) ? Number(raw) : undefined
  return { appId, subId, type: bundle ? 'bundleid' : 'subid', steam, title }
}
async function load(path: string) {
  const resp = await fetch('https://store.steampowered.com' + path, {
    credentials: 'omit',
    signal: AbortSignal.timeout(9000),
  })
  if (!resp.ok) throw Error('store')
  return resp
}

export async function versions(appId: string) {
  const items = new Map<string, Item>()
  const template = document.createElement('template')
  // The store page can contain bundles absent from appdetails.package_groups.
  const [html, api] = await Promise.allSettled([
    load('/app/' + appId + '/?cc=cn&l=schinese').then((r) => r.text()),
    load('/api/appdetails?appids=' + appId + '&cc=cn&l=schinese').then((r) => r.json()),
  ])
  if (html.status === 'fulfilled') {
    template.innerHTML = html.value
    for (const section of template.content.querySelectorAll('.game_area_purchase_game')) {
      const item = purchase(section, appId)
      if (item) items.set(productKey(item), item)
    }
  }
  if (api.status === 'fulfilled') {
    const data = api.value[appId]?.data
    const subs = data?.package_groups?.flatMap((g: { subs: unknown[] }) => g.subs ?? []) ?? []
    if (!subs.length) for (const packageid of data?.packages ?? []) subs.push({ packageid })
    for (const sub of subs) {
      const bundle = digits(String(sub.bundleid))
      const subId = String(bundle ? sub.bundleid : sub.packageid)
      if (!digits(subId) || sub.is_free_license === true) continue
      const title = clean(
        (sub.option_text || data.name || '').split(' - <')[0].replace(/\s+-\s+[¥￥].*$/, ''),
      )
      const cents = sub.price_in_cents_with_discount
      const steam =
        data.price_overview?.currency === 'CNY' && Number.isSafeInteger(cents) ? cents : undefined
      const item: Item = { appId, subId, type: bundle ? 'bundleid' : 'subid', title, steam }
      const key = productKey(item),
        prev = items.get(key)
      if (prev) prev.steam ??= steam
      else items.set(key, item)
    }
  }
  if (!items.size && html.status === 'rejected' && api.status === 'rejected') throw Error('store')
  const results = [...items.values()]
  markBase(
    results,
    template.content,
    api.status === 'fulfilled' ? api.value[appId]?.data : undefined,
  )
  return results
}

export function wishlist() {
  const found = new Map<Element, string>()
  for (const node of document.querySelectorAll(
    'a[href*="/app/"],[data-ds-appid],[data-appid],[data-app-id]',
  )) {
    if (
      node.closest(
        'header,nav,footer,[role="dialog"],[class*="uggest"],[class*="opover"],#global_header',
      )
    )
      continue
    const app =
      node.getAttribute('href')?.match(/\/app\/(\d+)/)?.[1] ??
      node.getAttribute('data-ds-appid') ??
      node.getAttribute('data-appid') ??
      node.getAttribute('data-app-id')
    if (!digits(app)) continue
    let row = node.closest('[data-index],[role="listitem"],.wishlist_row')
    if (!row) {
      let cur = node.parentElement
      for (let depth = 0; cur && depth < 7; depth++, cur = cur.parentElement) {
        const rect = cur.getBoundingClientRect()
        if (
          rect.height >= 48 &&
          rect.height <= 260 &&
          rect.width >= 260 &&
          cur.querySelector('img,picture') &&
          (cur.textContent?.trim().length ?? 0) > 10
        ) {
          row = cur
          break
        }
      }
    }
    if (!row) continue
    // Steam measures the outer data-index wrapper. Find the actual card grid inside it.
    let card = row
    for (let cur = node.parentElement; cur && row.contains(cur); cur = cur.parentElement) {
      if (
        getComputedStyle(cur).display === 'grid' &&
        cur.querySelector('a[href*="/app/"]') &&
        cur.getBoundingClientRect().width >= 250
      )
        card = cur
      if (cur === row) break
    }
    if (!found.has(card)) found.set(card, app)
  }
  return found
}

// Desktop cards leave a gap between the date/remove controls and the cart.
// Steam's named grid areas are stable across builds, unlike its CSS class names.
export function wishlistSlot(card: Element) {
  const style = getComputedStyle(card)
  if (style.position === 'static' || !style.gridTemplateAreas.includes('title remove')) return
  const areas = new Map([...card.children].map((el) => [getComputedStyle(el).gridArea, el]))
  const remove = areas.get('remove')?.getBoundingClientRect()
  const purchase = areas.get('purchase')?.getBoundingClientRect()
  if (!remove || !purchase) return
  const bounds = card.getBoundingClientRect()
  const right = parseFloat(style.paddingRight)
  const width = 196
  const left = bounds.right - parseFloat(style.borderRightWidth) - right - width
  const title = areas.get('title')?.getBoundingClientRect()
  const start = title && title.right > left ? Math.max(title.bottom, remove.bottom) : remove.bottom
  const gap = purchase.top - start
  if (gap < 58) return
  const height = gap < 64 ? 54 : 60
  // Align the last price with the cart, leaving clearance for the remove button above.
  const top = purchase.top - height - Math.min(6, gap - height - 2)
  // Categories and user tags can extend into the gap on some cards.
  for (const area of [areas.get('mid'), areas.get('lower')]) {
    if (!area || area.getBoundingClientRect().right <= left) continue
    for (const child of area.querySelectorAll('a, button, span, img, [role="button"], div')) {
      if (child.childElementCount && child.tagName === 'DIV') continue
      const r = child.getBoundingClientRect()
      if (r.width && r.height && r.right > left && r.bottom > top && r.top < top + height) return
    }
  }
  return { top: top - bounds.top - card.clientTop, right, width, height }
}
