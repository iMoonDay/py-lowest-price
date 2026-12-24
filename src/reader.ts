// Both modes read the same site-rendered table. Only a manual check waits for login.
const silent = new URL(location.href).searchParams.has('pylpSilent')
import { Lowest } from './live.ts'
import { detailUrl, digits } from './prices.ts'
import type { Stage } from './progress.ts'

type Row = Record<string, unknown>
interface Detail {
  $options: { name?: string }
  $parent?: Detail
  loading: boolean
  showResult: boolean
  data: Row[]
  total: number
  searchForm: Record<string, unknown>
  gameData: Row
  areas: string
  changePage: (n: number) => void
}
function locate(doc: Document, name: string) {
  for (const el of doc.querySelectorAll(
    '.ivu-table-wrapper,.ivu-table,.gameName,#app,.ivu-row,body > div',
  )) {
    let vm = (el as Element & { __vue__?: Detail }).__vue__
    while (vm) {
      if (vm.$options?.name === name) return vm
      vm = vm.$parent
    }
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
let lastStep = ''
function progress(step: string, stage: Stage) {
  if (silent || step === lastStep) return
  lastStep = step
  document.dispatchEvent(new CustomEvent('pylp:progress', { detail: { step, stage } }))
}

// SteamPY can still be mounting its home route after load, or redirect to login.
async function waitForHome(current: number) {
  const deadline = performance.now() + 60000
  let stableSince: number | undefined
  while (current === generation && performance.now() < deadline) {
    const login =
      location.pathname !== '/home' ||
      !!document.querySelector<HTMLElement>('input[type=password]')?.offsetWidth
    if (login || document.readyState !== 'complete' || document.querySelector('.page-loading-wrap')) {
      stableSince = undefined
      progress(login ? '等待登录后返回 SteamPY 首页' : '等待 SteamPY 首页加载完成', '首页')
    } else {
      stableSince ??= performance.now()
      if (performance.now() - stableSince >= 1000) return
      progress('等待 SteamPY 首页就绪', '首页')
    }
    await wait(200)
  }
  throw Error(location.pathname === '/home' ? 'timeout' : 'login')
}

function hasLoadError(doc: Document) {
  return Array.from(doc.querySelectorAll('.ivu-notice-title, .ivu-notice-notice')).some(
    (notice) => /网络加载页面超时\s*[,，]\s*请尝试刷新页面/.test(notice.textContent ?? ''),
  )
}

// Background tabs throttle timers. Wake on table changes or navigation;
// the timer also covers data changes without a corresponding DOM update.
function waitForTable(frame: HTMLIFrameElement) {
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(wake)
    const timer = setTimeout(wake, 250)
    function wake() {
      clearTimeout(timer)
      observer.disconnect()
      frame.removeEventListener('load', wake)
      resolve()
    }
    frame.addEventListener('load', wake)
    const root = frame.contentDocument?.body
    if (root) observer.observe(root, { childList: true, subtree: true, characterData: true })
  })
}
async function readCDKey(id: string, app: string, current: number) {
  progress('正在加载 CDKey 详情页', '详情')
  const frame = document.createElement('iframe')
  frame.src = detailUrl(id, 'key')
  // Keep SteamPY's desktop table layout even in a narrow manual popup.
  function fitDetail() {
    const scale = Math.min(1, window.innerWidth / 1320)
    frame.style.setProperty('--scale', String(scale))
  }
  if (silent) {
    frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:1320px;height:850px;pointer-events:none'
    frame.tabIndex = -1
  } else {
    frame.title = 'SteamPY CDKey 详情页'
    frame.style.cssText = `position:fixed;inset:0;z-index:2147483646;border:0;background:white;
      width:calc(100% / var(--scale));height:calc(100% / var(--scale));
      transform-origin:top left;transform:scale(var(--scale))`
    fitDetail()
    window.addEventListener('resize', fitDetail)
  }
  document.body.append(frame)
  let keepDetail = false
  try {
    let page = 1,
      total: number | undefined,
      size: number | undefined
    const book = new Lowest()
    const limit = Date.now() + 25000
    let lastFlip = 0
    let previousRows: Row[] | undefined
    while (Date.now() < limit) {
      if (current !== generation) throw Error('retry')
      await waitForTable(frame)
      if (current !== generation) throw Error('retry')
      const doc = frame.contentDocument
      if (location.pathname === '/login' || doc?.location.pathname === '/login') throw Error('login')
      if (!doc) continue
      if (!silent && hasLoadError(doc)) throw Error('detail-load')
      if (doc.location.pathname !== '/cdkDetail') continue
      const vm = locate(doc, 'cdkDetail')
      if (!vm) {
        progress('等待报价表初始化', '报价表')
        continue
      }
      if (
        vm.loading !== false ||
        !Array.isArray(vm.data) ||
        vm.data === previousRows ||
        (!vm.data.length && !vm.showResult)
      ) {
        progress(`等待第 ${page} 页报价`, '库存')
        continue
      }
      const form = vm.searchForm,
        game = vm.gameData
      if (!game?.id || Number(form.pageNumber) !== page) {
        progress(!game?.id ? '等待游戏信息' : `等待第 ${page} 页报价`, '库存')
        continue
      }
      progress(`正在核对第 ${page} 页价格和库存`, '库存')
      if (
        String(game.id) !== id ||
        String(game.appId) !== app ||
        form.order !== 'asc' ||
        form.sort !== 'keyPrice' ||
        vm.areas !== 'cn' ||
        String(form.gameId) !== id
      )
        throw Error('mismatch')
      total ??= Number(vm.total)
      size ??= Number(form.pageSize)
      if (
        !Number.isSafeInteger(total) ||
        total < 0 ||
        total !== Number(vm.total) ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > 100 ||
        size !== Number(form.pageSize) ||
        vm.data.length !== Math.min(size, total - (page - 1) * size)
      )
        throw Error('incomplete')
      const best = book.add(vm.data, page * size >= total)
      if (best !== undefined) {
        // Keep the final table visible until the popup closes, even for an empty result.
        keepDetail = !silent
        return best
      }
      // Limit page turns to two per second without adding network time twice.
      progress(`第 ${page} 页未找到有货报价，准备翻页`, '库存')
      const pause = lastFlip + 500 - Date.now()
      if (pause > 0) await wait(pause)
      previousRows = vm.data
      lastFlip = Date.now()
      vm.changePage(++page)
      progress(`等待第 ${page} 页报价`, '库存')
    }
    throw Error('timeout')
  } finally {
    if (!silent) window.removeEventListener('resize', fitDetail)
    if (!keepDetail) frame.remove()
  }
}
let generation = 0
let product: { id: string; app: string } | undefined
async function runCheck(current: number, retried = false) {
  if (!product) return
  const { id, app } = product
  try {
    if (!silent) await waitForHome(current)
    if (current !== generation) return
    if (location.pathname !== '/home') throw Error('login')
    const key = await readCDKey(id, app, current)
    if (current === generation)
      document.dispatchEvent(new CustomEvent('pylp:checked', { detail: JSON.stringify({ key }) }))
  } catch (error) {
    if (current !== generation) return
    if (error instanceof Error && error.message === 'detail-load') {
      if (retried) {
        progress('详情页加载超时，请重新查询', '详情')
        document.dispatchEvent(new CustomEvent('pylp:retry-available'))
        return
      }
      progress('详情页加载超时，正在重试', '详情')
      await wait(1000)
      if (current === generation) await runCheck(current, true)
      return
    }
    document.dispatchEvent(
      new CustomEvent('pylp:checked', {
        detail: JSON.stringify(error instanceof Error && error.message === 'login' ? 'login' : 'error'),
      }),
    )
  }
}
document.addEventListener('pylp:check', (event) => {
  product = JSON.parse((event as CustomEvent).detail)
  if (product && digits(product.id) && digits(product.app)) void runCheck(++generation)
})
document.addEventListener('pylp:retry', () => {
  if (product) {
    lastStep = ''
    void runCheck(++generation)
  }
})
