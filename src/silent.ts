import type { CheckResult } from './live.ts'
import { tokenCheck } from './sales.ts'
type Begin = (
  job: string,
  id: string,
  app: string,
  resolve: (value: CheckResult) => void,
  useTab?: boolean,
) => void
let tail = Promise.resolve()
let pauseUntil = 0
let preferTabUntil = 0
let closeTimer: ReturnType<typeof setTimeout> | undefined
let closing: Promise<void> | undefined
const running = new Map<string, Promise<CheckResult>>()

async function prepare() {
  clearTimeout(closeTimer)
  await closing
  const url = chrome.runtime.getURL('offscreen.html')
  if (!(await chrome.runtime.getContexts({ documentUrls: [url] })).length) {
    await chrome.offscreen.createDocument({
      url,
      reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING],
      justification: '在不弹窗的情况下检查 SteamPY 公开报价对应的实际在售库存',
    })
  }
}

async function offscreenCheck(id: string, app: string, begin: Begin): Promise<CheckResult> {
  if (!chrome.offscreen) return 'closed'
  const job = crypto.randomUUID()
  try {
    await prepare()
    const result = await new Promise<CheckResult>((resolve) => {
      begin(job, id, app, resolve)
    })
    return result
  } catch {
    return 'closed'
  } finally {
    await chrome.runtime.sendMessage({ target: 'price-frame', type: 'stop', job }).catch(() => {})
    closeTimer = setTimeout(() => {
      closing = chrome.offscreen.closeDocument().catch(() => {})
    }, 2000)
  }
}

// Chromium can partition storage for an embedded website. A normal inactive
// tab lets the site use its own first-party login, without copying credentials.
async function tabCheck(id: string, app: string, windowId: number, begin: Begin): Promise<CheckResult> {
  const job = crypto.randomUUID()
  const url = 'https://steampy.com/home?pylpSilent=' + job
  let tabId: number | undefined
  let selected = false
  const onSelected = ({ tabId: active }: chrome.tabs.OnActivatedInfo) => {
    if (active === tabId) selected = true
  }
  try {
    if ((await chrome.windows.get(windowId)).type !== 'normal') return 'closed'
    // Register the job before the new page connects, even on a warm cache.
    let complete!: (value: CheckResult) => void
    const result = new Promise<CheckResult>((resolve) => {
      complete = resolve
      begin(job, id, app, resolve, true)
    })
    try {
      const tab = await chrome.tabs.create({ url, windowId, active: false })
      tabId = tab.id
      if (tabId == null || tab.active) {
        complete('closed')
        return 'closed'
      }
      chrome.tabs.onActivated.addListener(onSelected)
      return await result
    } catch {
      complete('closed')
      return 'closed'
    }
  } catch {
    return 'closed'
  } finally {
    chrome.tabs.onActivated.removeListener(onSelected)
    if (tabId != null && !selected) {
      try {
        const tab = await chrome.tabs.get(tabId)
        if (
          !tab.active &&
          tab.windowId === windowId &&
          !tab.pinned &&
          !tab.pendingUrl &&
          (tab.url === url || tab.url === 'https://steampy.com/login')
        )
          await chrome.tabs.remove(tabId)
      } catch {
        /* Already closed. */
      }
    }
  }
}

async function check(
  id: string,
  app: string,
  windowId: number | undefined,
  begin: Begin,
): Promise<CheckResult> {
  const direct = await tokenCheck(id, app).catch(() => undefined)
  if (direct) return direct
  if (Date.now() < pauseUntil) return 'closed'
  const desktop = windowId != null
  let result: CheckResult =
    desktop && Date.now() < preferTabUntil ? 'closed' : await offscreenCheck(id, app, begin)
  if (windowId != null && typeof result === 'string') {
    result = await tabCheck(id, app, windowId, begin)
    if (typeof result !== 'string') preferTabUntil = Date.now() + 60000
  }
  if (result === 'login' || result === 'timeout' || result === 'closed') pauseUntil = Date.now() + 60000
  return result
}

export function retrySilent() {
  pauseUntil = 0
}
export function silentCheck(id: string, app: string, windowId: number | undefined, begin: Begin) {
  const key = (windowId ?? 'embedded') + ':' + app + ':' + id
  const existing = running.get(key)
  if (existing) return existing
  // Serialize stock checks. Drop work that has been waiting too long.
  const deadline = Date.now() + 15000
  const next = tail.then((): CheckResult | Promise<CheckResult> =>
    Date.now() > deadline ? 'timeout' : check(id, app, windowId, begin),
  )
  running.set(key, next)
  tail = next
    .then(
      () => {},
      () => {},
    )
    .finally(() => running.delete(key))
  return next
}
