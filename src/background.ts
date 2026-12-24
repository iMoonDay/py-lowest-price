import { silentCheck, retrySilent } from './silent.ts'
import { pruneCache, readCache, writeCache } from './cache.ts'
import { waitForRequest } from './sales.ts'
import { readHistory, recordCheck } from './history.ts'
import type { CheckResult, Entry } from './live.ts'
import { digits, parseQuote, productKey, validProduct } from './prices.ts'
import type { Product, Quote } from './prices.ts'

const running = new Map<string, Promise<Quote>>()
const cleanup = pruneCache().catch(() => {})
const minute = 60000
let failures = 0,
  stoppedUntil = 0
async function query(product: Product, force: boolean, keyOnly: boolean): Promise<Quote> {
  const key = productKey(product)
  await cleanup
  if (!force) {
    const saved = await readCache('public', key)
    if (saved?.state === 'unknown') return saved
    if (saved && keyOnly)
      return { state: 'ok', id: saved.id, at: saved.at, key: saved.key, keyOnly: true }
    if (saved && !saved.keyOnly) return saved
  }
  if (!force && Date.now() < stoppedUntil) return { state: 'paused' }
  await waitForRequest()
  if (!force && Date.now() < stoppedUntil) return { state: 'paused' }
  if (force || stoppedUntil) {
    stoppedUntil = 0
    failures = 0
  }
  try {
    const args = new URLSearchParams({
      appId: product.appId,
      subId: product.subId,
      type: product.type,
    })
    const response = await fetch('https://steampy.com/xboot/common/plugIn/getGame?' + args, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) throw Error('public price unavailable')
    const raw = await response.text()
    // The switch may have changed while a version waited in the request queue.
    const hidden =
      keyOnly ||
      (await chrome.storage.local.get('hideDai').catch(() => undefined))?.hideDai === true
    const quote = parseQuote(raw, product, hidden)
    if (quote.state === 'error') throw Error('invalid public price')
    if (quote.state === 'ok') await writeCache('public', key, quote)
    if (quote.state === 'unknown')
      await writeCache('public', key, { state: 'unknown', at: Date.now() })
    failures = 0
    return quote
  } catch {
    if (++failures >= 3) stoppedUntil = Date.now() + minute
    return { state: 'error' }
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.origin !== 'https://store.steampowered.com' ||
    (msg?.type !== 'quote' && msg?.type !== 'history') ||
    !validProduct(msg.product)
  )
    return
  if (msg.type === 'history') {
    readHistory(productKey(msg.product)).then(reply, () => reply(null))
    return true
  }
  const keyOnly = msg.hideDai === true
  const force = msg.force === true
  const key = productKey(msg.product) + ':' + keyOnly + ':' + force
  let call = running.get(key)
  if (!call) {
    call = query(msg.product, force, keyOnly).finally(() => running.delete(key))
    running.set(key, call)
  }
  call.then(reply, () => reply({ state: 'error' }))
  return true
})

// Match results to a single request. Offscreen frames cannot claim manual jobs.
type Task = { silent: boolean; id: string; app: string; resolve: (v: CheckResult) => void }
const tasks = new Map<string, Task>()
const ports = new Map<string, chrome.runtime.Port>()
function cleanEntry(value: Entry | null) {
  if (value === null) return null
  if (!value || !Number.isSafeInteger(value.amount) || value.amount <= 0)
    throw Error('Invalid offer')
  if (value.second != null && Number.isSafeInteger(value.second) && value.second >= value.amount)
    return { amount: value.amount, second: value.second }
  return { amount: value.amount }
}
function dispatch(job: string) {
  const task = tasks.get(job),
    port = ports.get(job)
  if (task && port && task.silent === (port.name === 'pylp-silent'))
    port.postMessage({ type: 'check', app: task.app, id: task.id })
}
chrome.runtime.onConnect.addListener((port) => {
  const sender = port.sender
  const silent = port.name === 'pylp-silent'
  if (
    (!silent && port.name !== 'pylp-manual') ||
    sender?.origin !== 'https://steampy.com' ||
    (!silent && sender.frameId !== 0) ||
    !sender.url ||
    sender.id !== chrome.runtime.id
  )
    return
  const url = new URL(sender.url),
    job = url.searchParams.get(silent ? 'pylpSilent' : 'pylpOnce')
  if (url.pathname !== '/home' || !job || !/^[0-9a-f-]{36}$/.test(job) || ports.has(job)) return
  if (silent && !tasks.get(job)?.silent) return
  ports.set(job, port)
  port.onDisconnect.addListener(() => {
    if (ports.get(job) === port) {
      ports.delete(job)
      tasks.get(job)?.resolve('closed')
    }
  })
  port.onMessage.addListener((value) => {
    const task = tasks.get(job)
    if (!task || task.silent !== silent || ports.get(job) !== port) return
    try {
      task.resolve(value === 'login' || value === 'error' ? value : { key: cleanEntry(value.key) })
    } catch {
      task.resolve('error')
    }
  })
  dispatch(job)
})
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    (msg?.type !== 'manual' && msg?.type !== 'silent') ||
    sender.origin !== 'https://store.steampowered.com' ||
    sender.id !== chrome.runtime.id ||
    !digits(msg.id) ||
    !validProduct(msg.product)
  )
    return
  const appId = msg.product.appId
  const key = appId + ':' + msg.id
  async function complete(result: CheckResult) {
    if (typeof result === 'string') return reply(result)
    const checked = await recordCheck(productKey(msg.product), result)
    await writeCache('live', key, checked)
    reply(checked)
  }
  if (msg.type === 'silent') {
    if (msg.force === true) retrySilent()
    const tab = sender.tab
    const windowId =
      msg.allowInactiveTab === true && sender.frameId === 0 && tab && tab.windowId >= 0
        ? tab.windowId
        : undefined
    async function check() {
      await cleanup
      const saved = !msg.force && (await readCache('live', key))
      if (saved) return reply(saved)
      const result = await silentCheck(msg.id, appId, windowId, (job, id, app, done, useTab) =>
        begin(job, id, app, true, done, useTab),
      )
      await complete(result)
    }
    void check().catch(() => reply('error'))
  } else {
    if (!/^[0-9a-f-]{36}$/.test(msg.job) || tasks.has(msg.job)) return
    begin(msg.job, msg.id, appId, false, complete)
  }
  return true
})
function begin(
  job: string,
  id: string,
  app: string,
  silent: boolean,
  reply: (value: CheckResult) => void,
  useTab = false,
) {
  const timer = setTimeout(() => finish('timeout'), silent ? 15000 : 120000)
  const launch = setTimeout(() => {
    if (!ports.has(job)) finish('closed')
  }, 15000)
  function finish(value: CheckResult) {
    if (!tasks.delete(job)) return
    clearTimeout(timer)
    clearTimeout(launch)
    if (!silent && typeof value !== 'string') retrySilent()
    reply(value)
    const port = ports.get(job)
    ports.delete(job)
    try {
      const key = !silent && typeof value !== 'string' ? value.key : undefined
      port?.postMessage({ type: 'done', key })
    } catch {
      /* user closed the page */
    }
  }
  tasks.set(job, { id, app, silent, resolve: finish })
  if (silent && !useTab) {
    void chrome.runtime.sendMessage({ target: 'price-frame', type: 'start', job }).then(
      (ok) => {
        if (!ok) finish('closed')
      },
      () => finish('closed'),
    )
  } else dispatch(job)
}
