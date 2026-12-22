// Both modes read the same site-rendered table. Only a manual check waits for login.
const silent = new URL(location.href).searchParams.has('pylpSilent')
import { Lowest } from './live.ts'
import { detailUrl, digits } from './prices.ts'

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
async function readCDKey(id: string, app: string) {
  const frame = document.createElement('iframe')
  frame.src = detailUrl(id, 'key')
  frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:1320px;height:850px;pointer-events:none'
  frame.tabIndex = -1
  document.body.append(frame)
  try {
    let page = 1,
      total: number | undefined,
      size: number | undefined
    const book = new Lowest()
    const limit = Date.now() + 25000
    let lastFlip = 0
    let previousRows: Row[] | undefined
    while (Date.now() < limit) {
      await waitForTable(frame)
      const doc = frame.contentDocument
      if (location.pathname === '/login' || doc?.location.pathname === '/login') throw Error('login')
      if (!doc || doc.location.pathname !== '/cdkDetail') continue
      const vm = locate(doc, 'cdkDetail')
      if (
        !vm ||
        vm.loading !== false ||
        !Array.isArray(vm.data) ||
        vm.data === previousRows ||
        (!vm.data.length && !vm.showResult)
      )
        continue
      const form = vm.searchForm,
        game = vm.gameData
      if (!game?.id || Number(form.pageNumber) !== page) continue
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
      if (best !== undefined) return best
      // Limit page turns to two per second without adding network time twice.
      const pause = lastFlip + 500 - Date.now()
      if (pause > 0) await wait(pause)
      previousRows = vm.data
      lastFlip = Date.now()
      vm.changePage(++page)
    }
    throw Error('timeout')
  } finally {
    frame.remove()
  }
}
document.addEventListener(
  'pylp:check',
  async (event) => {
    const { id, app } = JSON.parse((event as CustomEvent).detail)
    if (!digits(id) || !digits(app)) return
    const send = (result: unknown) =>
      document.dispatchEvent(new CustomEvent('pylp:checked', { detail: JSON.stringify(result) }))
    try {
      // Login may initially redirect to /login and then return to /home.
      if (!silent && document.readyState !== 'complete')
        await Promise.race([
          new Promise<void>((resolve) =>
            window.addEventListener('load', () => resolve(), { once: true }),
          ),
          wait(500),
        ])
      for (let n = 0; !silent && n < 120 && location.pathname !== '/home'; n++) await wait(500)
      if (location.pathname !== '/home') throw Error('login')
      send({ key: await readCDKey(id, app) })
    } catch (error) {
      send(error instanceof Error && error.message === 'login' ? 'login' : 'error')
    }
  },
  { once: true },
)
