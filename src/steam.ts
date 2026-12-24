import type { Checked, CheckResult } from './live.ts'
import { readCache, readStorePrices, writeCache } from './cache.ts'
import type { CachedPrice, TimedCheck } from './cache.ts'
import css from './panel.css?inline'
import { purchaseUrl, suspect, productKey } from './prices.ts'
import type { Quote } from './prices.ts'
import { markBase, purchase, wishlist, wishlistSlot, versions } from './store.ts'
import type { Item } from './store.ts'
import { el, money } from './ui.ts'
import { priceGap, gapLabels } from './gap.ts'
import { bindHistory, closeHistory } from './chart.ts'
import { closeTooltip, installTooltips, setTip } from './tooltip.ts'

function shell(kind: string) {
  const host = el('div')
  host.dataset.pylp = kind
  const root = host.attachShadow({ mode: 'open' })
  installTooltips(root)
  root.append(el('style', css))
  return { host, root }
}
function link(url: string, name: string, cls = '') {
  const a = el('a', name, cls)
  a.href = url
  if (url.startsWith('https:')) a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function steamComparison(steam: number, amount: number) {
  const saved = steam - amount
  const base = 'Steam 售价 ' + money(steam) + '\n'
  if (saved === 0) return base + '与 Steam 同价'
  if (saved < 0) return base + '比 Steam 贵 ' + money(-saved)
  const pct = (100 * saved) / steam
  const percent = pct < 0.1 ? '不足0.1' : pct > 99.9 ? '超过99.9' : pct.toFixed(1)
  return base + '节省 ' + money(saved) + '（' + percent + '%）'
}

type SteamFlags = {
  IN_CLIENT?: boolean
  IN_MOBILE_WEBVIEW?: boolean
  IN_STEAMUI?: boolean
}
function isDesktop(flags?: SteamFlags) {
  return flags?.IN_CLIENT === false && !flags.IN_MOBILE_WEBVIEW && !flags.IN_STEAMUI
}

// The wishlist removes its initial JSON before DOMContentLoaded. Keep only
// the browser decision, never the rest of the server-rendered page data.
let wishlistFlags: SteamFlags | undefined
if (location.pathname.startsWith('/wishlist/')) {
  const startup = new MutationObserver(() => {
    const data = document.getElementById('valve-ssr-data')?.textContent
    if (!data) return
    try {
      const { IN_CLIENT, IN_MOBILE_WEBVIEW, IN_STEAMUI } = JSON.parse(data).Config
      wishlistFlags = { IN_CLIENT, IN_MOBILE_WEBVIEW, IN_STEAMUI }
      startup.disconnect()
    } catch {
      // A streamed JSON script may still be incomplete.
    }
  })
  startup.observe(document, { childList: true, subtree: true })
  document.addEventListener('DOMContentLoaded', () => startup.disconnect(), { once: true })
}

function steamFlags(): SteamFlags | undefined {
  const config = document.querySelector('#application_config')?.getAttribute('data-config')
  if (!config) return wishlistFlags
  try {
    return JSON.parse(config)
  } catch {
    return undefined
  }
}
function inSteam() {
  return /Valve Steam|SteamClient/i.test(navigator.userAgent) || steamFlags()?.IN_CLIENT === true
}
// Steam can turn inactive tabs into foreground windows. Never fall back to
// a tab in a client, webview or unrecognised environment.
function desktopBrowser() {
  const ua = navigator.userAgent
  if (!/Chrome\//.test(ua) || /Valve Steam|SteamClient|\bCEF\b/i.test(ua)) return false
  return isDesktop(steamFlags())
}
const labels = {
  unknown: 'SteamPY 暂未收录',
  error: '暂时查不到价格',
  paused: '连续失败，已暂停 1 分钟',
  mismatch: '商品或价格不匹配',
}
const names = { key: 'CDKey', dai: '代购' }
let hideDai = false
let gapAlerts = true
const applySetting = new WeakMap<HTMLElement, (gapOnly: boolean) => void>()
let openSettings: HTMLElement | undefined
function closeSettings() {
  if (openSettings?.matches(':popover-open')) openSettings.hidePopover()
}
window.addEventListener('scroll', closeSettings, true)
window.addEventListener('resize', closeSettings)

function brandName() {
  const name = el('div', '', 'name')
  const logo = el('button', '', 'logo')
  logo.type = 'button'
  const settingsLabel = 'SteamPY 设置'
  setTip(logo, settingsLabel, 'aria-label')
  const word = el('strong', 'Steam')
  word.append(el('b', 'PY'))
  logo.append(word)

  // The top layer keeps settings outside the clipped, fixed-height wishlist row.
  const settings = el('div', '', 'settings')
  settings.popover = 'auto'
  settings.setAttribute('role', 'group')
  settings.setAttribute('aria-label', settingsLabel)
  logo.popoverTargetElement = settings
  const label = el('label', '隐藏代购')
  const toggle = el('input')
  toggle.type = 'checkbox'
  toggle.setAttribute('role', 'switch')
  label.append(toggle)
  const note = el('p')
  note.setAttribute('role', 'status')
  const gapLabel = el('label', '断层低价提醒')
  const alerts = el('input')
  alerts.type = 'checkbox'
  alerts.className = 'gap-alerts'
  alerts.setAttribute('role', 'switch')
  gapLabel.append(alerts)
  settings.append(label, gapLabel, note)
  alerts.onchange = async () => {
    try {
      await chrome.storage.local.set({ gapAlerts: alerts.checked })
      note.textContent = ''
    } catch {
      alerts.checked = gapAlerts
      note.textContent = '保存失败，请重试'
    }
  }
  settings.addEventListener('beforetoggle', (event) => {
    closeTooltip()
    if ((event as ToggleEvent).newState === 'closed') {
      settings.querySelector('iframe')?.remove()
      if (openSettings === settings) openSettings = undefined
      return
    }
    closeHistory()
    openSettings = settings
    toggle.checked = hideDai
    alerts.checked = gapAlerts
    // Keep the password field and its keyboard/paste events off the host page.
    const frame = el('iframe')
    frame.title = 'SteamPY Token 设置'
    frame.src = chrome.runtime.getURL('token.html') + (inSteam() ? '#steam' : '')
    settings.append(frame)
    const rect = logo.getBoundingClientRect()
    settings.style.left = Math.max(8, Math.min(rect.left, innerWidth - 292)) + 'px'
    const below = innerHeight - rect.bottom
    const above = below < 174 && rect.top > below
    settings.style.maxHeight = Math.max(0, (above ? rect.top : below) - 14) + 'px'
    settings.style.top = above ? 'auto' : rect.bottom + 6 + 'px'
    settings.style.bottom = above ? innerHeight - rect.top + 6 + 'px' : 'auto'
  })
  toggle.onchange = async () => {
    try {
      await chrome.storage.local.set({ hideDai: toggle.checked })
      note.textContent = ''
    } catch {
      toggle.checked = hideDai
      note.textContent = '保存失败，请重试'
    }
  }
  name.append(logo, settings)
  return name
}

type PriceResult = TimedCheck | Exclude<CheckResult, Checked>
type Public = Extract<Quote, { state: 'ok' }>
function updateGap(price: HTMLElement, checked?: TimedCheck) {
  const gap = priceGap(checked?.key)
  const level = gapAlerts && !price.hasAttribute('data-stale') && gap?.level
  price.querySelector('.gap-flame')?.remove()
  delete price.dataset.gap
  if (checked?.key) price.setAttribute('aria-label', 'CDKey ' + money(checked.key.amount))
  if (!level || !checked?.key) return
  price.dataset.gap = level
  price.setAttribute('aria-label', 'CDKey ' + money(checked.key.amount) + '，' + gapLabels[level] +
    (checked.matchesLow ? '，历史最低' : ''))
  if (checked.matchesLow) {
    const flame = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    flame.setAttribute('viewBox', '0 0 16 20')
    flame.setAttribute('class', 'gap-flame')
    flame.setAttribute('aria-hidden', 'true')
    flame.innerHTML = '<path fill="currentColor" d="M6 0c5 3 7 6 6 10 1-1 2-2 2-4 5 9-1 14-6 14C1 20-2 13 3 7c0 2 1 3 2 3C4 6 9 5 6 0Z"/><path fill="#fff3b0" d="M8 10c0 3-4 4-3 7 1 3 6 2 6-1 0-2-1-4-3-6Z"/>'
    price.append(flame)
  }
}

function fill(body: HTMLElement, q: Public, item: Item, checked?: TimedCheck) {
  const channels = hideDai || q.keyOnly ? (['key'] as const) : (['key', 'dai'] as const)
  if (channels.length === 1) body.querySelector('[data-channel="dai"]')?.remove()
  const priceFor = (ch: 'key' | 'dai') => (checked && ch === 'key' ? checked.key?.amount : q[ch])
  const unusual = (ch: 'key' | 'dai', amount: number) =>
    !(checked && ch === 'key') && suspect(amount, item.steam)
  const best = Math.min(
    ...channels.map((ch) => {
      const amount = priceFor(ch)
      return amount && !unusual(ch, amount) ? amount : Infinity
    }),
  )
  for (const ch of channels) {
    const amount = priceFor(ch)
    const channel = el('div', '', 'channel')
    channel.dataset.channel = ch
    const discount = el('span', '', 'discount')
    const verified = !!checked && ch === 'key'
    const caution = amount && unusual(ch, amount)
    const pct = item.steam && amount ? Math.round((100 * (item.steam - amount)) / item.steam) : 0
    if (caution) {
      discount.textContent = '异常低价'
      discount.className = 'notice'
    } else if (pct > 0) {
      discount.textContent = pct === 100 ? '省超99%' : '−' + pct + '%'
      setTip(discount, '相对 Steam 当前折后价')
    }
    const price = amount
      ? link(purchaseUrl(q.id, ch, navigator.userAgent), money(amount), 'price')
      : el('span', verified ? '缺货' : '暂无报价', 'price')
    if (caution) price.classList.add('warn')
    else if (amount === best && (item.steam == null || amount < item.steam))
      price.classList.add('best')
    const at = verified ? checked.at : q.at
    const time = '查询时间 ' + new Date(at).toLocaleString('zh-CN')
    const kind = verified ? (amount ? '有货最低价' : '缺货') : (amount ? '参考价' : '暂无报价')
    const status = names[ch] + ' · ' + kind
    const comparison = caution ? '异常低价' :
      amount && item.steam != null ? steamComparison(item.steam, amount) : ''
    const external = amount ? '外部浏览器打开' : ''
    const title = [status, comparison, time, external].filter(Boolean).join('\n')
    if (amount) price.setAttribute('aria-label', names[ch] + ' ' + price.textContent)
    if (ch === 'key') {
      price.setAttribute('aria-description', title)
      if (!amount) price.tabIndex = 0
      updateGap(price, checked)
      bindHistory(price, item, { checked, status, at, amount, steam: item.steam })
    } else setTip(price, title)
    channel.append(discount, price, el('span', names[ch], 'label'))
    const old = body.querySelector('.channel[data-channel="' + ch + '"]')
    if (!old) body.append(channel)
    else if (!old.isEqualNode(channel)) {
      closeHistory(old)
      old.replaceWith(channel)
    }
  }
}
const refreshIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10a8.2 8.2 0 1 0-.65 6M20 4v6h-6"/></svg>'
function panel(item: Item, mini: boolean, onResolved?: () => void, cached?: CachedPrice) {
  const product = { appId: item.appId, type: item.type, subId: item.subId }
  const box = el('section', '', 'panel')
  box.hidden = !item.base
  const row = el('div', '', 'row')
  const brand = el('div', '', 'brand')
  const name = brandName()
  brand.append(name)
  setTip(brand, 'App ' + item.appId + ' · ' + item.type + ' ' + item.subId)
  const result = el('div', '', 'result'),
    body = el('div'),
    feedback = el('div', '', 'feedback')
  feedback.setAttribute('role', 'status')
  body.setAttribute('aria-live', 'polite')
  const refresh = el('button', '', 'refresh'),
    live = el('button', '', 'live')
  live.type = refresh.type = 'button'
  live.innerHTML =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle class="ring" cx="10" cy="10" r="8"/><path class="arc" d="M10 2a8 8 0 0 1 8 8"/><path class="tick" d="m6 10 2.7 2.7 5.5-5.5" stroke-linejoin="round"/></svg>'
  refresh.innerHTML = refreshIcon
  let restoreDai = false
  function status(phase?: string) {
    const found = live.classList.contains('verified')
    refresh.disabled = !!phase
    live.disabled = !!phase || found || !!live.hidden
    refresh.setAttribute('aria-busy', String(!!phase))
    setTip(refresh, phase ?? '刷新价格', 'aria-label')
    live.setAttribute('aria-busy', String(!!phase))
    const action = phase ?? (found ? '已查到有货最低价' : '点击手动查 CDKey 最低价')
    const notice = !phase && mini && feedback.textContent ? feedback.textContent + ' · ' : ''
    setTip(live, notice + action, 'aria-label')
    if (!phase && restoreDai) {
      restoreDai = false
      if (!hideDai && current?.keyOnly) void update(false)
    }
  }
  name.append(refresh)
  result.append(body, live)
  row.append(brand, result)
  box.append(row)
  if (mini) row.insertBefore(feedback, result)
  else box.append(feedback)
  let current: Public | undefined
  let lastChecked: TimedCheck | undefined
  function render(checked?: TimedCheck, pending = false) {
    if (!current) return
    result.classList.remove('pending')
    body.classList.remove('pending')
    lastChecked = checked
    if (!pending) live.classList.toggle('verified', !!checked?.key)
    if (!body.querySelector('.channel')) body.replaceChildren()
    fill(body, current, item, checked)
  }
  function markStale() {
    const price = body.querySelector<HTMLElement>('[data-channel="key"] .price')
    if (!lastChecked || !price || price.hasAttribute('data-stale')) return
    closeHistory(price)
    price.dataset.stale = ''
    price.setAttribute('aria-description', '上次查询 · ' + price.getAttribute('aria-description'))
    updateGap(price, lastChecked)
  }
  let revision = 0
  async function trySilent(quote: Public, force: boolean, version: number) {
    let updated = false
    try {
      const result: PriceResult = await chrome.runtime.sendMessage({
        type: 'silent',
        allowInactiveTab: desktopBrowser(),
        id: quote.id,
        product,
        force,
      })
      if (version !== revision) return
      if (result && typeof result !== 'string') {
        updated = true
        render(result)
      }
    } catch {
      // Keep the last known CDKey price and its original timestamp.
    } finally {
      if (version === revision) {
        if (!updated) {
          // Do not briefly reveal the public quote while the automatic
          // lowest-price check is still in flight. Show it as a fallback only
          // when that check finishes without a result.
          if (!lastChecked) render()
          live.classList.remove('verified')
          markStale()
        }
        status()
      }
    }
  }
  applySetting.set(box, (gapOnly) => {
    if (gapOnly) {
      const price = body.querySelector<HTMLElement>('[data-channel="key"] .price')
      if (price) updateGap(price, lastChecked)
      return
    }
    if (!current) return
    const stale = !!body.querySelector('[data-stale]')
    fill(body, current, item, lastChecked)
    if (stale) markStale()
    if (!hideDai && current.keyOnly) {
      // Let an in-progress manual or forced stock check finish first.
      if (refresh.disabled) restoreDai = true
      else void update(false)
    }
  })
  async function update(force: boolean) {
    closeHistory(box)
    const version = ++revision
    const keyOnly = hideDai
    status('正在查参考价')
    feedback.textContent = ''
    if (!current) body.replaceChildren(el('span', '查价中…', 'hint'))
    let checking = false
    try {
      const quote: Quote = await chrome.runtime.sendMessage({
        type: 'quote',
        product,
        force,
        hideDai: keyOnly,
      })
      if (version !== revision) return
      if (quote.state === 'unknown' && !item.base) {
        box.hidden = true
        box.remove()
        onResolved?.()
        return
      }
      if (quote.state === 'ok') {
        const previous = current?.id === quote.id ? lastChecked : undefined
        current = quote
        if (!previous) {
          closeHistory(box)
          result.classList.add('pending')
          body.classList.add('pending')
          body.replaceChildren(el('span', '正在查 CDKey 最低价', 'hint'))
        } else render(previous, true)
        if (!hideDai && keyOnly) restoreDai = true
        checking = box.isConnected
      } else if (quote.state === 'unknown' || quote.state === 'mismatch') {
        closeHistory(box)
        current = undefined
        lastChecked = undefined
        live.classList.remove('verified')
        body.replaceChildren(el('span', labels[quote.state], 'hint'))
      } else if (current) feedback.textContent = labels[quote.state] + '，保留上次结果'
      else body.replaceChildren(el('span', labels[quote.state], 'hint'))
    } catch {
      if (current) feedback.textContent = '刷新失败，保留上次结果'
      else body.replaceChildren(el('span', labels.error, 'hint'))
    }
    live.hidden = !current
    if (!checking) markStale()
    if (checking && current) {
      status('正在后台查 CDKey 最低价')
      void trySilent(current, force, version)
    } else status()
    box.hidden = false
    onResolved?.()
  }
  live.hidden = true
  live.onclick = async (event) => {
    if (!event.isTrusted || !current || live.disabled) return
    event.preventDefault()
    event.stopPropagation()
    ++revision
    const job = crypto.randomUUID()
    status('正在查 CDKey 最低价')
    feedback.textContent = ''
    try {
      window.open(
        'https://steampy.com/home?pylpOnce=' + job,
        '_blank',
        'noopener,noreferrer,popup,width=860,height=660',
      )
      const result: PriceResult = await chrome.runtime.sendMessage({
        type: 'manual',
        job,
        id: current.id,
        product,
      })
      if (!result) throw Error()
      if (typeof result === 'string') {
        markStale()
        feedback.textContent =
          {
            closed: '窗口已关闭或被拦截',
            timeout: '查价超时',
            error: '暂时查不到 CDKey 价格',
            login: '请先登录 SteamPY',
          }[result] + (lastChecked ? '，保留上次结果' : '，仍显示参考价')
      } else render(result)
    } catch {
      markStale()
      feedback.textContent = '查价失败，保留上次结果'
    } finally {
      status()
    }
  }
  refresh.onclick = () => void update(true)
  if (cached) {
    current = cached.quote
    live.hidden = false
    render(cached.checked)
    status()
  } else void update(false)
  return box
}

// Steam recycles rows. Remember the selection, but recheck price expiry on remount.
const selectedEditions = new Map<string, string>()
function newBar(appId: string) {
  const { host, root } = shell(appId)
  host.dataset.pylpWishlist = ''
  const bar = el('div', '', 'mini')
  root.append(bar)
  for (const type of ['click', 'pointerdown', 'mousedown', 'keydown', 'dblclick'])
    host.addEventListener(type, (e) => e.stopPropagation())

  const idle = el('section', '', 'panel idle')
  const start = el('button', '', 'row search')
  const name = brandName()
  start.type = 'button'
  setTip(start, '查询 SteamPY 价格', 'aria-label')
  const hint = el('span', '点击查询', 'hint')
  hint.setAttribute('role', 'status')
  const spinner = el('span', '', 'refresh')
  spinner.innerHTML = refreshIcon
  start.append(hint)
  idle.append(start, name)
  bar.append(idle)

  const select = el('select', '', 'editions')
  select.setAttribute('aria-label', '选择游戏版本')
  const choices = new Map<string, { box: HTMLElement; item: Item }>()
  const retry = (text: string) => {
    hint.textContent = text + '，点击重试'
    spinner.remove()
    start.disabled = false
    setTip(start, '重新查询', 'aria-label')
    start.setAttribute('aria-busy', 'false')
    bar.replaceChildren(idle)
  }
  function display() {
    const selected = choices.get(select.value)
    if (!selected) return
    for (const value of choices.values()) {
      if (value !== selected) closeHistory(value.box)
      value.box.hidden = value !== selected
    }
    setTip(select, selected.item.title || selected.item.type + ' ' + selected.item.subId)
    select.hidden = select.options.length < 2 && !!selected.item.base
    const brand = selected.box.querySelector('.brand')!
    if (brand.nextElementSibling !== select) brand.after(select)
  }
  function populate(entries: { item: Item; cached?: CachedPrice }[]) {
    let remaining = entries.length
    function settled(item: Item, box: HTMLElement) {
      const id = productKey(item)
      if (choices.has(id)) {
        if (!bar.contains(box)) {
          choices.delete(id)
          select.querySelector('option[value="' + id + '"]')?.remove()
        }
      } else {
        remaining--
        if (bar.contains(box)) {
          choices.set(id, { box, item })
          const opt = el('option', item.base ? '本体' : item.title || item.type + ' ' + item.subId)
          opt.value = id
          if (item.title) opt.setAttribute('aria-description', item.title)
          select.append(opt)
          if (selectedEditions.get(appId) === id) select.value = id
        }
      }
      if (choices.size) {
        idle.remove()
        display()
      } else if (!remaining) retry('暂无报价')
    }
    entries.sort((a, b) => Number(!!b.item.base) - Number(!!a.item.base))
    for (const { item, cached } of entries) {
      const resolved = () => {
        // A refresh can finish after the user has requested all editions.
        if (cached && choices.get(productKey(item))?.box !== box) return
        settled(item, box)
      }
      const box = panel(item, true, resolved, cached)
      box.hidden = true
      bar.append(box)
      if (cached) settled(item, box)
    }
  }
  select.onchange = () => {
    closeTooltip()
    if (select.value === '') {
      closeHistory(bar)
      choices.clear()
      bar.replaceChildren(idle)
      void load()
      return
    }
    selectedEditions.delete(appId)
    selectedEditions.set(appId, select.value)
    if (selectedEditions.size > 80) selectedEditions.delete(selectedEditions.keys().next().value!)
    display()
    select.focus({ preventScroll: true })
  }
  async function load(saved?: Item[]) {
    if (start.disabled) return
    start.disabled = true
    name.append(spinner)
    spinner.setAttribute('aria-busy', 'true')
    start.setAttribute('aria-busy', 'true')
    setTip(start, '正在查价', 'aria-label')
    hint.textContent = '查价中…'
    try {
      const items = saved ?? (await versions(appId))
      if (!items.length) return retry('暂无可购买版本')
      if (!saved) await writeCache('wishlist', appId, { at: Date.now(), items })
      select.replaceChildren()
      populate(items.map((item) => ({ item })))
    } catch {
      retry('暂时查不到价格')
    }
  }
  start.onclick = () => void load()
  async function restore() {
    const saved = await readCache('wishlist', appId)
    if (!host.isConnected || start.disabled) return
    if (saved) return load(saved.items)
    const prices = await readStorePrices(appId)
    if (!prices.length || !host.isConnected || start.disabled) return
    populate(prices)
    const more = el('option', '查询全部版本')
    more.value = ''
    select.append(more)
    display()
  }
  void restore()
  return host
}

function positionBar(card: Element, host: HTMLElement) {
  const slot = wishlistSlot(card)
  host.toggleAttribute('data-pylp-inline', !!slot)
  if (slot) {
    for (const [key, value] of Object.entries(slot))
      host.style.setProperty('--pylp-' + key, value + 'px')
    if (host.parentElement !== card) card.append(host)
  } else {
    if (card.hasAttribute('data-index') && getComputedStyle(card).display !== 'grid') {
      if (host.parentElement !== card) card.append(host)
    } else if (card.nextElementSibling !== host) card.after(host)
  }
}

let lastStoreEditions = ''
const placed = new Map<Element, { host: HTMLElement; key: string }>()
const resized = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const entry = placed.get(target)
    if (entry && target.isConnected) positionBar(target, entry.host)
  }
})
function scan() {
  const app = location.pathname.match(/^\/app\/(\d+)/)?.[1]
  const candidates = new Map<Element, { key: string; item?: Item }>()
  if (app) {
    for (const section of document.querySelectorAll('.game_area_purchase_game')) {
      const item = purchase(section, app)
      if (item) candidates.set(section, { key: productKey(item) + ':' + item.steam, item })
    }
    const editions = [...candidates.values()].map((c) => c.item!)
    markBase(editions, document)
    const unique = new Map<string, Item>()
    for (const item of editions) {
      const key = productKey(item)
      if (!unique.has(key) || item.base) unique.set(key, item)
    }
    const items = [...unique.values()]
    const snapshot = JSON.stringify(items)
    if (items.length && snapshot !== lastStoreEditions) {
      lastStoreEditions = snapshot
      void writeCache('store', app, { at: Date.now(), items })
    }
    for (const candidate of candidates.values()) if (candidate.item?.base) candidate.key += ':base'
  } else if (location.pathname.startsWith('/wishlist/')) {
    for (const [row, key] of wishlist()) candidates.set(row, { key })
  }
  for (const [node, prev] of placed) {
    if (node.isConnected && prev.host.isConnected && prev.key === candidates.get(node)?.key) {
      if (!app) positionBar(node, prev.host)
      continue
    }
    resized.unobserve(node)
    closeHistory(prev.host.shadowRoot!)
    prev.host.remove()
    placed.delete(node)
  }
  for (const [node, { key, item }] of candidates) {
    if (placed.has(node)) continue
    if (item) {
      const { host, root } = shell(key)
      placed.set(node, { host, key })
      node.after(host)
      const syncJoined = () => {
        host.toggleAttribute('data-pylp-joined', !!root.querySelector('.panel:not([hidden])'))
      }
      root.append(panel(item, false, syncJoined))
      syncJoined()
    } else {
      const host = newBar(key)
      positionBar(node, host)
      resized.observe(node)
      placed.set(node, { host, key })
    }
  }
}
let pending: number
function schedule() {
  clearTimeout(pending)
  pending = window.setTimeout(scan, 250)
}
const observer = new MutationObserver(schedule)
async function init() {
  const settings = await chrome.storage.local.get(['hideDai', 'gapAlerts']).catch(() => undefined)
  hideDai = settings?.hideDai === true
  gapAlerts = settings?.gapAlerts !== false
  chrome.storage.local.onChanged.addListener((changes) => {
    if (!changes.hideDai && !changes.gapAlerts) return
    if (changes.gapAlerts) {
      gapAlerts = changes.gapAlerts.newValue !== false
      const alerts = openSettings?.querySelector<HTMLInputElement>('.gap-alerts')
      if (alerts) alerts.checked = gapAlerts
      closeHistory()
    }
    if (changes.hideDai) hideDai = changes.hideDai.newValue === true
    const toggle = openSettings?.querySelector('input')
    if (toggle) toggle.checked = hideDai
    for (const { host } of placed.values())
      for (const box of host.shadowRoot!.querySelectorAll<HTMLElement>('.panel'))
        applySetting.get(box)?.(!changes.hideDai)
  })
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      'href',
      'data-appid',
      'data-ds-appid',
      'data-app-id',
      'data-price-final',
      'value',
      'data-ds-bundleid',
    ],
  })
  window.addEventListener('popstate', schedule)
  scan()
}
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', init, { once: true })
else void init()
