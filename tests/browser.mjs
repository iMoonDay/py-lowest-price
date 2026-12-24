// Browser fallback can create an inactive tab, never a foreground window.
import { chromium } from 'playwright'
import path from 'node:path'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const dir = path.resolve('dist')
const ctx = await chromium.launchPersistentContext('', {
  channel: process.env.BROWSER || 'msedge',
  executablePath: process.env.BROWSER_PATH,
  headless: true,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
})
const store = 'https://store.steampowered.com'
const product = (id, kind = 'subid') =>
  '<div class="game_area_purchase_game"><h2>购买 Test ' +
  id +
  '</h2><input name="' +
  kind +
  '" value="' +
  id +
  '"><div class="game_purchase_action"><div data-price-final="3420" class="game_purchase_price">¥ 34.20</div><button>Cart</button></div></div>'
const html = (body) => ({
  contentType: 'text/html; charset=utf-8',
  body:
    `<!doctype html><style>
    .game_area_purchase_game{position:relative;background:#435465;border-radius:4px;height:85px}
    .game_purchase_action{position:absolute;bottom:-17px;right:16px;display:flex;height:34px}
  </style><body style="width:600px;background:#182735;color:white">` +
    body +
    '</body>',
})
let calls = 0
const id = '9001092473744136859648'
const unexpected = []
let manualRequests = 0
let manualTimeouts = 1
let silentRuns = 0
let silentMode = 'ok'
const saleRequests = []
let saleMode = 'ok'
const firstPublic = Promise.withResolvers()
const firstLive = Promise.withResolvers()
const firstManual = Promise.withResolvers()
const homeLoaded = Promise.withResolvers()
const manualStock = Promise.withResolvers()
let state = 'ok'
function fixture(paginated = false) {
  const game = { id, appId: state === 'wrong' ? '999' : '123', gamePrice: 34.2 }
  const vm = {
    $options: { name: 'cdkDetail' },
    areas: 'cn',
    loading: false,
    showResult: false,
    searchForm: {
      gameId: id,
      pageNumber: 1,
      pageSize: 2,
      sort: 'keyPrice',
      order: 'asc',
      txAmount: 34.2,
    },
    bean: game,
    gameData: game,
    total: 2,
    data: [
      { ccy: 'CNY', stock: 0, keyPrice: 0.1 },
      { ccy: 'CNY', stock: state === 'empty' ? 0 : 3, keyPrice: 35.3 },
    ],
  }
  return html(
    '<div id="app"></div><script>const vm=' +
      JSON.stringify(vm) +
      ';const init = () => document.getElementById("app").__vue__ = vm;' +
      (paginated ? `
        document.body.style.cssText = 'background:repeating-linear-gradient(#fff 0 69px,#e1e8ef 69px 70px);font:22px sans-serif;color:#344a62;margin:24px'
        const app = document.getElementById('app')
        app.textContent = 'CDKey 详情页 · 模拟报价表加载中'
        const button = document.createElement('button')
        button.style.cssText = 'position:fixed;bottom:60px;right:60px;font:inherit'
        button.textContent = '继续加载'
        button.onclick = () => { button.remove(); init() }
        document.body.append(button)
        const offers = vm.data
        vm.total = 4
        vm.data = offers.map(row => ({ ...row, stock: 0 }))
        vm.changePage = page => {
          app.textContent = 'CDKey 详情页 · 正在加载第 ' + page + ' 页模拟报价'
          vm.searchForm.pageNumber = page
          vm.loading = true
        }
        window.finishPage = () => { vm.data = offers; vm.loading = false }
      ` : 'init()') + '</script>',
  )
}
try {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'))
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest())
  assert.deepEqual(manifest.permissions, ['offscreen', 'storage'])
  assert.equal(manifest.content_scripts.length, 3)
  const p = ctx.pages()[0]
  p.setDefaultTimeout(8000)
  const wishStart = Promise.withResolvers()
  const wishRefresh = Promise.withResolvers()
  let holdRefresh = false
  let wishLoads = 0,
    inWish = false
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.protocol === 'chrome-extension:') return route.continue()
    const token = route.request().headers().accesstoken
    if (u.origin === 'https://steampy.com' && u.pathname === '/xboot/steamKeySale/listSale') {
      saleRequests.push({ token, params: Object.fromEntries(u.searchParams) })
      if (saleMode === 'expired') return route.fulfill({ json: { success: false, code: 401 } })
      if (saleMode === 'empty') return route.fulfill({ json: { success: true, result: [] } })
      const content = u.searchParams.get('pageNumber') === '1'
        ? [...Array(19).fill({ stock: 0, ccy: 'CNY', keyPrice: 1 }), { gameId:id, stock: 2, ccy: 'CNY', keyPrice: '24.87' }]
        : [{ gameId: id, stock: '2', ccy: 'CNY', keyPrice: '39.99' }]
      return route.fulfill({ json: { success: true, result: { totalElements: 21, content } } })
    }
    assert.equal(token, undefined)
    if (u.href === 'https://steampy.com/cdKey/cdKey')
      return route.fulfill(html('<h1>SteamPY</h1>'))
    if (u.origin === store) {
      if (u.pathname.startsWith('/wishlist/'))
        return route.fulfill(
          html(
            '<script type="application/json" id="valve-ssr-data">{"Config":{"IN_CLIENT":false,"IN_MOBILE_WEBVIEW":false,"IN_STEAMUI":false}}</script>' +
              '<script>document.getElementById("valve-ssr-data").remove()</script>' +
              '<style>body{--item-gap:14px}.card{display:grid;height:110px;background:#20374d;margin-bottom:var(--item-gap);padding:14px;grid-template-columns:165px 1fr;gap:14px;box-sizing:border-box}.card a{color:#f0f5f8;text-decoration:none;font:18px Arial}.cover{background:linear-gradient(120deg,#315879,#112437);display:grid;place-items:center;color:#a4d4eb;font:italic 700 16px Georgia}.info{font:12px Arial;color:#a9bdca;margin:12px 0}</style>' +
              ['123', '456']
                .map(
                  (id, i) =>
                    '<div data-index="' +
                    i +
                    '"><div><div class="card"><div class="cover">STEAM</div><div><a href="/app/' +
                    id +
                    '/">' +
                    (i ? 'Stardew Valley' : 'Shift At Midnight') +
                    '</a><div class="info">Windows　·　好评如潮</div></div></div></div></div>',
                )
                .join(''),
          ),
        )
      if (inWish && (u.pathname.startsWith('/api/') || u.pathname.startsWith('/app/'))) {
        wishLoads++
        await wishStart.promise
      }
      if (u.pathname.startsWith('/api/'))
        return route.fulfill({
          json: {
            123: { data: { name: 'Test', package_groups: [{ subs: [{ packageid: 567 }] }] } },
          },
        })
      if (inWish && u.pathname === '/app/123/')
        return route.fulfill(html(product('567') + product('568') + product('569', 'bundleid')))
      if (u.pathname === '/app/777/')
        return route.fulfill(
          html(
            '<div class="apphub_AppName">Test 202</div>' +
              product('101') +
              product('202') +
              product('303') +
              product('404', 'bundleid'),
          ),
        )
      if (u.pathname === '/app/888/')
        return route.fulfill(html('<div class="game_area_dlc_bubble"></div>' + product('101')))
      return route.fulfill(html(product('567') + product('567') + product('567', 'bundleid')))
    }
    if (u.origin === 'https://steampy.com' && u.pathname === '/xboot/common/plugIn/getGame') {
      calls++
      if (holdRefresh) await wishRefresh.promise
      if (calls === 1) await firstPublic.promise
      if (u.searchParams.get('subId') === '568')
        return route.fulfill({
          json: { success: true, result: { id: '111222333444', keyPrice: 29.2, daiPrice: 31.99 } },
        })
      if (u.searchParams.get('subId') === '303') return route.fulfill({ status: 503, body: '' })
      if (
        u.searchParams.get('type') === 'bundleid' ||
        ['101', '202'].includes(u.searchParams.get('subId'))
      )
        return route.fulfill({ json: { success: false, code: 203 } })
      return route.fulfill({
        json: { success: true, result: { id, keyPrice: 0.1, marketPrice: 30, daiPrice: 32.15 } },
      })
    }
    if (u.hostname === 'steampy.com' && u.pathname === '/home' && u.searchParams.has('pylpOnce')) {
      manualRequests++
      if (manualRequests === 1) {
        await firstManual.promise
        return route.fulfill(html('<div id="app"><div class="page-loading-wrap"></div></div><img src="/slow.svg">'))
      }
      return route.fulfill(html('SteamPY'))
    }
    if (u.hostname === 'steampy.com' && u.pathname === '/slow.svg') {
      await homeLoaded.promise
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    }
    if (
      u.hostname === 'steampy.com' &&
      u.pathname === '/home' &&
      u.searchParams.has('pylpSilent')
    ) {
      silentRuns++
      if (silentRuns === 1) await firstLive.promise
      return route.fulfill(
        html(
          silentMode === 'login' && route.request().frame().parentFrame()
            ? '<script>history.replaceState({}, "", "/login")</script>'
            : 'SteamPY',
        ),
      )
    }
    if (u.hostname === 'steampy.com' && u.pathname === '/cdkDetail') {
      if (!route.request().frame().parentFrame()?.url().includes('pylpSilent')) {
        manualRequests++
        await manualStock.promise
        if (manualTimeouts > 0) {
          manualTimeouts--
          return route.fulfill(html('<div class="ivu-notice-title">网络加载页面超时, 请尝试刷新页面-或者重新登录</div>'))
        }
        return route.fulfill(fixture(manualRequests === 3))
      }
      return route.fulfill(fixture())
    }
    unexpected.push(u.pathname)
    return route.abort()
  })
  // An extension test page allows interception of the private iframe's
  // fixture requests, which Playwright cannot do for an offscreen target.
  const host = await ctx.newPage()
  await host.goto(new URL('offscreen.html', sw.url()).href)
  await p.bringToFront()
  const panels = p.locator('[data-pylp] .panel')
  const box = panels.first()
  const refreshStyle = async (panel) => {
    const button = panel.locator('button.refresh')
    const read = () =>
      button.evaluate((el) => {
        const style = getComputedStyle(el)
        const svg = getComputedStyle(el.querySelector('svg'))
        return [
          style.width,
          style.height,
          style.color,
          style.backgroundColor,
          svg.width,
          svg.height,
        ]
      })
    await p.mouse.move(0, 0)
    const normal = await read()
    await button.hover()
    const hovered = await read()
    await p.mouse.move(0, 0)
    return [normal, hovered]
  }
  const checkTextHighlight = async (target) => {
    const style = await target.evaluate((el) => {
      const s = getComputedStyle(el)
      return [s.backgroundColor, s.boxShadow, s.textShadow]
    })
    assert.deepEqual(style.slice(0, 2), ['rgba(0, 0, 0, 0)', 'none'])
    assert.notEqual(style[2], 'none')
  }
  const ready = () => box.locator('.refresh:enabled').waitFor()
  const spinning = async (phase) => {
    const btn = box.locator('.refresh[aria-busy="true"]')
    await btn.waitFor()
    assert(await btn.isDisabled())
    assert(await box.locator('.live').isDisabled())
    assert.match(await btn.getAttribute('aria-label'), phase)
    assert.equal(
      await btn.locator('svg').evaluate((svg) => getComputedStyle(svg).animationName),
      'pylp-spin',
    )
  }
  const checkCircle = async (found) => {
    const button = box.locator('.live')
    assert(await button.isVisible())
    assert.equal(await button.isDisabled(), found)
    assert.equal(
      await button.getAttribute('aria-label'),
      found ? '已查到有货最低价' : '点击手动查 CDKey 最低价',
    )
    if (found) {
      await button.evaluate((el) => el.focus())
      assert.equal(await button.evaluate((el) => el.matches(':focus')), false)
      await button.click({ force: true })
      assert.equal(await button.evaluate((el) => getComputedStyle(el).cursor), 'default')
    }
    assert.equal(await button.getAttribute('aria-busy'), 'false')
    assert.equal(await button.locator('.tick').isVisible(), found)
    assert.equal(await button.locator('.arc').isVisible(), false)
    assert.equal(await button.textContent(), '')
    assert.equal(await button.evaluate((e) => !!e.closest('a')), false)
    assert.doesNotMatch(
      await box.locator('.row').innerText(),
      /查最低价|再查一次|CDKey 现价|参考价/,
    )
  }
  const checkAnimation = async () => {
    const arc = box.locator('.live[aria-busy="true"] .arc')
    assert(await arc.isVisible())
    assert.equal(await arc.evaluate((n) => getComputedStyle(n).animationName), 'pylp-spin')
    assert.equal(await box.locator('.tick').isVisible(), false)
  }
  const stopped = async () => {
    const icon = box.locator('.refresh[aria-busy="false"] svg')
    await icon.waitFor()
    assert.equal(await icon.evaluate((svg) => getComputedStyle(svg).animationName), 'none')
  }
  const surface = (locator) => locator.evaluate((node) => {
    const css = getComputedStyle(node)
    return [css.backgroundColor, css.backdropFilter, css.borderColor, css.borderRadius, css.boxShadow]
  })
  const tip = p.locator('.pylp-tip:popover-open')
  const checkTip = async (target, expected) => {
    await target.hover()
    await tip.waitFor()
    assert.match(await tip.innerText(), expected)
    assert.equal(await target.getAttribute('title'), null)
    assert(await tip.evaluate((node) => {
      const r = node.getBoundingClientRect()
      return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
    }))
  }
  await p.goto(store + '/app/123/')
  await spinning(/参考价/)
  await checkTip(box.locator('.refresh'), /正在查参考价/)
  firstPublic.resolve()
  await panels.nth(2).waitFor({ state: 'detached' })
  await box.locator('.live:visible').waitFor()
  assert.equal(calls, 2)
  assert.equal(await panels.count(), 2)
  const geometry = await box.evaluate((box) => {
    const host = box.getRootNode().host
    const steam = host.previousElementSibling,
      section = steam.getBoundingClientRect()
    const panel = host.shadowRoot.querySelector('.panel').getBoundingClientRect()
    const cart = steam.querySelector('.game_purchase_action button')
    const rect = cart.getBoundingClientRect()
    return [
      panel.top - section.bottom,
      panel.width - section.width,
      getComputedStyle(steam).borderBottomLeftRadius,
      cart.contains(document.elementFromPoint(rect.left + 3, rect.bottom - 2)),
      host.shadowRoot.querySelector('.result').getBoundingClientRect().top >= rect.bottom,
    ]
  })
  assert.deepEqual(geometry, [0, 0, '0px', true, true])
  assert.equal(
    await p
      .locator('.game_area_purchase_game')
      .last()
      .evaluate((el) => getComputedStyle(el).borderBottomLeftRadius),
    '4px',
  )
  assert.doesNotMatch(await p.locator('body').innerText(), /暂未收录/)
  assert.equal(await box.locator('.price').count(), 0)
  assert.equal(await box.locator('.hint').textContent(), '正在查 CDKey 最低价')
  assert(
    await box.evaluate((panel) => {
      const hint = panel.querySelector('.hint').getBoundingClientRect()
      const live = panel.querySelector('.live').getBoundingClientRect()
      return Math.abs(hint.top + hint.height / 2 - live.top - live.height / 2) < 1 && hint.right < live.left
    }),
  )
  await spinning(/后台/)
  assert.match(await tip.innerText(), /后台/)
  await p.mouse.move(0, 0)
  await tip.waitFor({ state: 'detached' })
  await checkAnimation()
  await box.screenshot({ path: 'output/playwright/check-loading.png' })
  firstLive.resolve()
  await box.locator('.verified').waitFor()
  await stopped()
  assert.deepEqual(await box.locator('.price').allTextContents(), ['¥35.30', '¥32.15'])
  assert.match(
    await box.locator('a.price').nth(1).getAttribute('aria-description'),
    /代购 · 参考价\nSteam 售价 ¥34\.20\n节省 ¥2\.05（6\.0%）\n查询时间 /,
  )
  assert.match(
    await box.locator('a.price').first().getAttribute('aria-description'),
    /CDKey · 有货最低价\nSteam 售价 ¥34\.20\n比 Steam 贵 ¥1\.10\n查询时间 /,
  )
  assert.equal(await box.locator('.best').textContent(), '¥32.15')
  assert.equal(
    await box.locator('a.price.best').getAttribute('href'),
    'https://steampy.com/hotGameDetail?gameId=' + id,
  )
  assert.equal(await box.locator('a.price.best').getAttribute('target'), '_blank')
  assert.equal(await box.locator('.mark,.external,a:not(.price)').count(), 0)
  await box.locator('.discount:not(:empty)').click()
  await box.locator('.label').first().click()
  await box
    .locator('.channel')
    .first()
    .click({ position: { x: 1, y: 14 } })
  assert.equal(ctx.pages().length, 2)
  await box.locator('a.price.best').hover()
  assert.equal(
    await box.locator('a.price.best').evaluate((el) => getComputedStyle(el).textDecorationLine),
    'underline',
  )
  await p.mouse.move(0, 0)
  await checkCircle(true)
  await p.mouse.move(0, 0)
  await checkTip(box.locator('.verified'), /已查到有货最低价/)
  await checkTip(box.locator('.discount:not(:empty)'), /相对 Steam 当前折后价/)
  await checkTip(box.locator('.logo'), /SteamPY 设置/)
  await checkTip(box.locator('.refresh'), /刷新价格/)
  await checkTip(box.locator('a.price.best'), /代购 · 参考价/)
  const tooltipStyle = await surface(tip)
  assert.equal(tooltipStyle[0], 'rgba(13, 26, 37, 0.91)')
  assert.equal(tooltipStyle[1], 'blur(10px)')
  await p.screenshot({path: 'output/playwright/price-tooltip.png', clip: { x: 8, y: 8, width: 600, height: 310 }})
  await p.keyboard.press('Escape')
  await tip.waitFor({ state: 'detached' })
  await box.locator('.refresh').focus()
  await tip.waitFor()
  assert.equal(await tip.innerText(), '刷新价格')
  await box.locator('.refresh').blur()
  await tip.waitFor({ state: 'detached' })
  assert.equal(silentRuns, 1)
  assert.equal(ctx.pages().length, 2)
  const keyPrice = box.locator('[data-channel="key"] .price')
  const chart = p.locator('.history:popover-open')
  const infoIcon = chart.getByRole('img', { name: '报价详情' })
  const details = chart.locator('.history-details')
  const hoverInfo = async () => {
    const before = await chart.boundingBox()
    await infoIcon.hover()
    await chart.getByRole('tooltip').waitFor()
    assert.deepEqual(await surface(details), tooltipStyle)
    assert.deepEqual(await chart.boundingBox(), before)
    assert(await details.evaluate((e) => {
      const r = e.getBoundingClientRect()
      return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth
    }))
  }
  const inspect = async (price, count) => {
    await price.hover()
    await details.getByText(count + ' 次记录', { exact: true }).waitFor({ state: 'attached' })
    assert.equal(await details.isVisible(), false)
    assert.equal(await price.getAttribute('title'), null)
    const rect = await chart.boundingBox()
    const viewport = p.viewportSize()
    assert(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= viewport.width &&
      rect.y + rect.height <= viewport.height)
    assert(await chart.evaluate((e) => e.scrollWidth <= e.clientWidth))
  }
  await inspect(keyPrice, 1)
  const cardStyle = await surface(chart)
  assert.equal(cardStyle[0], 'rgba(25, 41, 54, 0.78)')
  assert.match(cardStyle[1], /blur\(14px\)/)
  assert.equal(await chart.locator('.history-low').count(), 1)
  assert.match(await chart.innerText(), /首次记录/)
  assert.match(await chart.innerText(), /当前史低/)
  assert.doesNotMatch(await chart.innerText(), /查询时间|比 Steam 贵/)
  await hoverInfo()
  assert.match(await details.innerText(), /贵 ¥1\.10/)
  assert.match(await details.innerText(), /史低 \d{4}\//)
  await infoIcon.click()
  await chart.locator('.history-plot').hover()
  await details.waitFor({ state: 'hidden' })
  assert.match(await chart.locator('.history-axis:visible').innerText(), /\d+:\d+:\d+/)
  await p.mouse.move(0, 0)
  await chart.waitFor({ state: 'detached' })
  const firstTitle = await keyPrice.getAttribute('aria-description')
  await p.reload()
  await box.locator('.verified').waitFor()
  assert.equal(await keyPrice.getAttribute('aria-description'), firstTitle)
  await inspect(keyPrice, 1)
  assert.equal(calls, 2)
  assert.equal(silentRuns, 1)
  inWish = true
  const preview = await ctx.newPage()
  preview.setDefaultTimeout(8000)
  const cached = preview.locator('[data-pylp="123"] .panel:visible')
  await preview.goto(store + '/wishlist/id/example/')
  await cached.locator('.verified').waitFor()
  assert.deepEqual(await cached.locator('.price').allTextContents(), ['¥35.30', '¥32.15'])
  assert.equal(await cached.locator('.price').first().getAttribute('aria-description'), firstTitle)
  // Expiring just the live record must not trigger a public lookup.
  await sw.evaluate(async (id) => {
    const key = 'live:123:' + id
    const record = (await chrome.storage.local.get(key))[key]
    await chrome.storage.local.set({ [key]: { ...record, at: Date.now() - 600000 } })
  }, id)
  await preview.reload()
  await cached.locator('.warn').waitFor()
  assert.deepEqual(await cached.locator('.price').allTextContents(), ['¥0.10', '¥32.15'])
  assert.equal(await cached.locator('.verified').count(), 0)
  assert.equal(wishLoads, 0)
  assert.equal(calls, 2)
  assert.equal(silentRuns, 1)
  await preview.close()
  inWish = false
  console.log('OK: wishlist restores store prices and timestamps without network checks')
  await p.reload()
  await box.locator('.verified').waitFor()
  assert.equal(calls, 2)
  assert.equal(silentRuns, 2)
  console.log('OK: reload reuses original timestamps and only checks inventory after ten minutes')
  const previousPrice = await box.locator('.price').first().elementHandle()
  const checkedTitle = await keyPrice.getAttribute('aria-description')
  await inspect(keyPrice, 2)
  assert.match(await chart.innerText(), /持平/)
  await p.keyboard.press('Escape')
  await chart.waitFor({ state: 'detached' })
  silentMode = 'login'
  await box.locator('.refresh').click()
  await ready()
  await stopped()
  await host.locator('iframe').waitFor({ state: 'detached' })
  assert.equal(silentRuns, 3)
  assert(await previousPrice.evaluate((el) => el.isConnected))
  assert.equal(
    await keyPrice.getAttribute('aria-description'),
    '上次查询 · ' + checkedTitle,
  )
  await checkCircle(false)
  assert.equal(await box.locator('.feedback').innerText(), '')
  assert.deepEqual(await box.locator('.price').allTextContents(), ['¥35.30', '¥32.15'])
  assert.equal(ctx.pages().length, 2)
  // Playwright cannot intercept a tabs.create navigation until it has
  // attached to the target, so attach to about:blank before fixture loading.
  await sw.evaluate(() => {
    globalThis.opened = []
    const create = chrome.tabs.create.bind(chrome.tabs)
    chrome.tabs.create = async (args) => {
      globalThis.opened.push(args.active)
      const tab = await create({ ...args, url: 'about:blank' })
      await new Promise((resolve) => setTimeout(resolve, 300))
      return chrome.tabs.update(tab.id, { url: args.url })
    }
  })
  const setClient = async (inClient) =>
    p.evaluate((flag) => {
      const config = document.querySelector('#application_config') ?? document.createElement('div')
      config.id = 'application_config'
      config.setAttribute('data-config', JSON.stringify({ IN_CLIENT: flag }))
      document.body.append(config)
    }, inClient)
  await setClient(false)
  await box.locator('.refresh').click()
  await box.locator('.verified').waitFor()
  assert.deepEqual(await box.locator('.price').allTextContents(), ['¥35.30', '¥32.15'])
  assert.equal(silentRuns, 5)
  assert.equal(ctx.pages().length, 2)
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), [false])
  assert.equal(await p.evaluate(() => document.visibilityState), 'visible')
  await setClient(true)
  await box.locator('.refresh').click()
  await ready()
  await stopped()
  await host.locator('iframe').waitFor({ state: 'detached' })
  await checkCircle(false)
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), [false])
  console.log('OK: login in hidden frame falls back to one inactive tab only outside Steam')
  await host.close()
  await sw.evaluate(() => {
    chrome.offscreen.createDocument = async () => {
      throw Error('unsupported')
    }
  })
  assert.equal(calls, 5)
  await mkdir('output/playwright', { recursive: true })
  await box.screenshot({ path: 'output/playwright/public-fixture.png' })
  assert.equal(manualRequests, 0)
  assert.equal(ctx.pages().length, 1)
  const check = async () => {
    const created = ctx.waitForEvent('page')
    if (state === 'ok') await box.locator('.live').press('Enter')
    else await box.locator('.live').click()
    if (state === 'ok') {
      await spinning(/CDKey/)
      await checkAnimation()
      firstManual.resolve()
    }
    const win = await created
    await win.waitForLoadState('domcontentloaded')
    if (state === 'ok') {
      // Read the visible text inside the extension's closed shadow root.
      const session = await ctx.newCDPSession(win)
      const waitForStep = async (expected, completed) => {
        let text
        for (let i = 0; i < 50; i++) {
          const { nodes } = await session.send('Accessibility.getFullAXTree')
          text = nodes.filter(n => n.role.value === 'StaticText').map(n => n.name.value).join(' ')
          if (expected.test(text)) {
            const bar = nodes.find(n => n.role.value === 'progressbar' && n.name.value === '查价进度')
            assert.equal(bar?.value.value, completed)
            return
          }
          await win.waitForTimeout(100)
        }
        assert.match(text, expected)
      }
      await waitForStep(/等待 SteamPY 首页加载完成/, 1)
      await win.waitForTimeout(800)
      assert.equal(manualRequests, 1, 'should not open detail while home is still loading')
      homeLoaded.resolve()
      await win.waitForLoadState('load')
      await win.waitForTimeout(1600)
      assert.equal(manualRequests, 1, 'should wait for the SteamPY loading screen to clear')
      await win.locator('.page-loading-wrap').evaluate(el => el.remove())
      await waitForStep(/正在加载 CDKey 详情页/, 2)
      manualStock.resolve()
      await waitForStep(/详情页加载超时，正在重试/, 2)
      await waitForStep(/等待报价表初始化/, 3)
      assert.equal(await win.locator('iframe').count(), 1)
      const detail = win.frame({ url: /cdkDetail/ })
      const frame = await detail.frameElement()
      const bounds = await frame.boundingBox()
      const { width, height } = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }))
      assert.equal(bounds.x, 0)
      assert.equal(bounds.y, 0)
      assert(Math.abs(bounds.width - width) < 1 && Math.abs(bounds.height - height) < 1)
      // The status card must let clicks reach the detail page underneath.
      await detail.getByRole('button', { name: '继续加载' }).click({ timeout: 3000 })
      await waitForStep(/等待第 2 页报价 本步 [1-9]\d* 秒/, 4)
      await win.screenshot({ path: 'output/playwright/temporary.png' })
      await detail.evaluate(() => window.finishPage())
    } else if (state === 'empty') {
      // Two consecutive failures should offer a retry immediately in the same popup.
      await win.locator('[data-retry]').waitFor({ timeout: 6000 })
      assert.equal(manualRequests, 6)
      assert.equal(await win.locator('iframe').count(), 0)
      await win.keyboard.press('Tab')
      await win.keyboard.press('Enter')
    }
    await ready()
    await stopped()
    if (state === 'ok' || state === 'empty') {
      // Steam already has the result while the popup still shows the final table.
      const expected = state === 'ok' ? 'CDKey 最低价 ¥35.30' : 'CDKey 缺货'
      await win.locator('[data-result]').waitFor({ timeout: 1000 })
      const resultSession = await ctx.newCDPSession(win)
      const { nodes } = await resultSession.send('Accessibility.getFullAXTree')
      const bar = nodes.find(n => n.role.value === 'progressbar' && n.name.value === '查价进度')
      assert.equal(bar?.value.value, 6)
      const labels = nodes.filter(n => n.role.value === 'StaticText').map(n => n.name.value)
      assert(labels.includes(expected), labels.join(' '))
      assert(labels.includes('查价完成'))
      assert(!labels.some(label => label.includes('本步')))
      assert.equal(await box.locator('.price').first().textContent(), state === 'ok' ? '¥35.30' : '缺货')
      await win.waitForTimeout(800)
      assert(await win.locator('iframe[title="SteamPY CDKey 详情页"]').isVisible())
    }
    if (!win.isClosed()) await win.waitForEvent('close', { timeout: 5000 })
    assert.equal(ctx.pages().length, 1)
  }
  await check()
  assert.equal(manualRequests, 3)
  await checkCircle(true)
  await inspect(keyPrice, 4)
  const storeRefresh = await refreshStyle(box)
  assert.deepEqual(await box.locator('.price').allTextContents(), ['¥35.30', '¥32.15'])
  await p.mouse.move(0, 0)
  await box.screenshot({ path: 'output/playwright/manual-fixture.png' })
  for (const w of [600, 566, 510, 451, 390, 320]) {
    await p.evaluate((width) => (document.body.style.width = width + 'px'), w)
    const rect = await box.evaluate((panel) => {
      const get = (selector) => panel.querySelector(selector).getBoundingClientRect()
      const label = get('.label'),
        circle = get('.live'),
        channel = get('.channel'),
        logo = get('strong'),
        refresh = get('.refresh')
      return {
        aligned: Math.abs(circle.top + circle.height / 2 - label.top - label.height / 2) < 1,
        after: circle.left >= label.left + 38 && circle.right <= channel.right,
        sameLine:
          refresh.left >= logo.right &&
          Math.abs(refresh.y + refresh.height / 2 - logo.y - logo.height / 2) < 2,
        fits: panel.scrollWidth <= panel.clientWidth,
      }
    })
    assert.deepEqual(rect, { aligned: true, after: true, sameLine: true, fits: true })
  }
  await p.evaluate(() => (document.body.style.width = '600px'))
  // After a successful manual lookup the check is inert. Refresh is the
  // only retry entry, and a failed background check enables manual lookup.
  await box.locator('.refresh').click()
  await ready()
  await checkCircle(false)
  state = 'empty'
  manualTimeouts = 2
  await check()
  await checkCircle(false)
  assert.deepEqual(await box.locator('.price').allTextContents(), ['缺货', '¥32.15'])
  assert.equal(await box.locator('[data-channel="key"] a').count(), 0)
  await inspect(keyPrice, 4)
  assert.match(await chart.innerText(), /CDKey · 缺货/)
  assert.doesNotMatch(await chart.innerText(), /当前史低/)
  await box.getByText('缺货').click()
  assert.equal(ctx.pages().length, 1)
  state = 'wrong'
  await check()
  await checkCircle(false)
  assert.match(await box.innerText(), /保留上次结果/)
  assert.deepEqual(await box.locator('.price').allTextContents(), ['缺货', '¥32.15'])
  await box.locator('.refresh').click()
  await ready()
  assert.equal(manualRequests, 9)
  console.log('OK: slow manual home, automatic detail retry, repeated timeout and manual recovery')
  assert.equal(await box.locator('.feedback').innerText(), '')
  // Simulate Steam's browser identifier and capture the user's actual click
  // before the operating system hands the URI to the running desktop client.
  const session = await ctx.newCDPSession(p)
  await session.send('Network.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 Valve Steam Client Chrome/126.0',
  })
  const beforeWishlist = silentRuns
  inWish = true
  await p.goto(store + '/wishlist/id/example/')
  await setClient(false)
  const bar = p.locator('[data-pylp="123"]')
  const shown = bar.locator('.panel:visible')
  const other = p.locator('[data-pylp="456"]')
  await shown.locator('.price').first().waitFor()
  assert.deepEqual(await shown.locator('.price').allTextContents(), ['缺货', '¥32.15'])
  assert.deepEqual(await shown.locator('option').allTextContents(), ['本体', '查询全部版本'])
  assert.equal(await shown.locator('select').inputValue(), '123:subid:567')
  assert.equal(silentRuns, beforeWishlist)
  assert.equal(wishLoads, 0)
  assert.equal(calls, 7)
  const unqueried = other.locator('.panel')
  assert.equal(await unqueried.locator('.hint').textContent(), '点击查询')
  assert.doesNotMatch(await unqueried.innerText(), /🔍|未查询/)
  const settingsButton = shown.getByRole('button', { name: 'SteamPY 设置' })
  const toggle = shown.getByRole('switch', { name: '隐藏代购' })
  await checkTip(unqueried.locator('.search'), /查询 SteamPY 价格/)
  await checkTip(shown.locator('select'), /Test 567/)
  await checkTip(settingsButton, /SteamPY 设置/)
  await settingsButton.click()
  await toggle.waitFor()
  await tip.waitFor({ state: 'detached' })
  assert.deepEqual(await surface(shown.locator('.settings')), cardStyle)
  await p.mouse.move(0, 0)
  await checkTextHighlight(settingsButton)
  assert.match(await shown.locator('.settings').innerText(), /隐藏代购\s*断层低价提醒/)
  const clientLink = shown.frameLocator('.settings iframe').getByRole('link', { name: '获取' })
  assert.equal(await clientLink.getAttribute('href'), 'steam://openurl_external/https://steampy.com/cdKey/cdKey')
  assert.equal(await clientLink.getAttribute('target'), '_top')
  await clientLink.hover()
  const clientTip = shown.frameLocator('.settings iframe').getByRole('tooltip')
  await clientTip.waitFor()
  assert.equal(await clientTip.innerText(), '在默认浏览器打开 SteamPY')
  assert.deepEqual(await surface(clientTip), tooltipStyle)
  await p.mouse.move(0, 0)
  assert.equal(await toggle.isChecked(), false)
  await p.keyboard.press('Escape')
  await toggle.waitFor({ state: 'hidden' })
  assert.equal(wishLoads, 0)
  assert(
    await unqueried.evaluate((panel) => {
      const rect = panel.getBoundingClientRect()
      const hint = panel.querySelector('.hint').getBoundingClientRect()
      const logo = panel.querySelector('.name').getBoundingClientRect()
      return (
        Math.abs(hint.left + hint.width / 2 - rect.left - rect.width / 2) < 1 &&
        Math.abs(logo.top + logo.height / 2 - rect.top - rect.height / 2) < 1
      )
    }),
  )
  const initialHeight = await unqueried.evaluate((e) => e.offsetHeight)
  assert.equal(initialHeight, 34)
  // Steam places the footer after the sum of the measured virtual row heights.
  // Collapsed margins between rows move cards without increasing that sum.
  const footerGap = () =>
    p.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-index]')]
      const footerTop =
        rows[0].getBoundingClientRect().top +
        rows.reduce((height, row) => height + row.getBoundingClientRect().height, 0)
      const last = rows
        .at(-1)
        .querySelector('[data-pylp-wishlist]')
        .shadowRoot.querySelector('.mini')
      return footerTop - last.getBoundingClientRect().bottom
    })
  assert.equal(await footerGap(), 14)
  assert.equal(
    await bar.evaluate(
      (e) =>
        e.getBoundingClientRect().top - e.previousElementSibling.getBoundingClientRect().bottom,
    ),
    0,
  )
  await shown.locator('select').selectOption({ label: '查询全部版本' })
  assert.equal(
    await bar.locator('.refresh svg').evaluate((e) => getComputedStyle(e).animationName),
    'pylp-spin',
  )
  assert(await bar.locator('.search').isDisabled())
  wishStart.resolve()
  await shown.locator('a.price').first().waitFor()
  await bar.locator('option').nth(1).waitFor({ state: 'attached' })
  await p.waitForFunction(
    () =>
      document.querySelector('[data-pylp="123"]').shadowRoot.querySelectorAll('.panel').length ===
      2,
  )
  assert.equal(wishLoads, 2)
  assert.equal(await p.locator('dialog').count(), 0)
  assert.equal(await shown.count(), 1)
  assert.equal(await bar.locator('option').count(), 2)
  assert.match(await other.locator('.panel').innerText(), /点击查询/)
  assert.equal(await shown.evaluate((e) => e.offsetHeight), initialHeight)
  assert.equal(await footerGap(), 14)
  assert.equal(calls, 9)
  await shown.locator('select').selectOption({ index: 1 })
  assert.equal(await shown.locator('.price').first().textContent(), '¥29.20')
  const wishPrice = shown.locator('[data-channel="key"] .price')
  await inspect(wishPrice, 0)
  assert.match(await chart.innerText(), /暂无历史记录/)
  await shown.locator('select').selectOption({ index: 0 })
  await chart.waitFor({ state: 'detached' })
  await inspect(wishPrice, 4)
  assert.equal(await footerGap(), 14)
  await shown.locator('.refresh:enabled').waitFor()
  assert.equal(await shown.locator('.price').first().textContent(), '缺货')
  state = 'ok'
  const popup = ctx.waitForEvent('page')
  await shown.locator('.live:enabled').click()
  const win = await popup
  await shown.locator('.verified').waitFor()
  if (!win.isClosed()) await win.waitForEvent('close', { timeout: 5000 })
  assert.equal(await shown.locator('.price').first().textContent(), '¥35.30')
  holdRefresh = true
  await shown.locator('.refresh').click()
  await shown.locator('.refresh[aria-busy="true"]').waitFor()
  assert.equal(await shown.locator('.price').first().textContent(), '¥35.30')
  wishRefresh.resolve()
  await shown.locator('.refresh:enabled').waitFor()
  assert.equal(await shown.locator('.price').first().textContent(), '¥35.30')
  await p.mouse.move(0, 0)
  for (const width of [920, 631, 620, 511, 475, 386, 375, 320]) {
    await p.evaluate((w) => (document.body.style.width = w + 'px'), width)
    const info = await shown.evaluate((el) => {
      const row = el.querySelector('.row')
      const centers = Array.from(
        el.querySelectorAll('.price,.label,.refresh,.logo,.live,select'),
      ).map((n) => {
        let r = n.getBoundingClientRect()
        return r.y + r.height / 2
      })
      return [
        row.scrollWidth - row.clientWidth,
        Math.round(Math.max(...centers) - Math.min(...centers)),
        row.offsetHeight,
      ]
    })
    assert.deepEqual(info, [0, 0, 34])
    if (width === 920 || width === 375)
      await p.locator('body').screenshot({ path: 'output/playwright/wishlist-' + width + '.png' })
  }
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), [false])
  await p.evaluate(() => {
    window.clicked = []
    document.addEventListener(
      'click',
      (event) => {
        const a = event.composedPath().find((n) => n.tagName === 'A')
        if (a) {
          event.preventDefault()
          window.clicked.push([a.href, a.target])
        }
      },
      true,
    )
  })
  assert.deepEqual(await refreshStyle(shown), storeRefresh)
  await p.evaluate(() => (document.body.style.width = '920px'))
  for (const label of await shown.locator('.label').all()) await label.click()
  await shown.locator('.discount:not(:empty)').click()
  assert.deepEqual(await p.evaluate(() => window.clicked), [])
  for (const link of await shown.locator('a.price').all()) await link.click()
  assert.deepEqual(await p.evaluate(() => window.clicked), [
    ['steam://openurl_external/https://steampy.com/cdkDetail?name=cn&gameId=' + id, ''],
    ['steam://openurl_external/https://steampy.com/hotGameDetail?gameId=' + id, ''],
  ])
  // Steam's wide grid has space between the remove and purchase controls.
  const layout = await p.addStyleTag({
    content: `
    @media (min-width: 960px) {
      [data-index] .card { position:relative; height:160px; padding:12px; gap:2px 12px;
        grid-template: "capsule title remove" 30px "capsule mid mid" 32px
                       "capsule lower purchase" 1fr / 220px 1fr 245px; }
      .cover { grid-area:capsule }
      .card > div:nth-child(2) { grid-area:title }
      .remove { grid-area:remove; justify-self:end; align-self:start; height:24px }
      .purchase { grid-area:purchase; justify-self:end; align-self:end; height:40px }
      .categories { grid-area:mid; display:flex; justify-content:flex-end }
    }`,
  })
  await p.locator('.card').evaluateAll((cards) => {
    for (const card of cards)
      card.insertAdjacentHTML(
        'beforeend',
        '<button class="remove">移除</button><div class="categories"></div><button class="purchase">加入购物车</button>',
      )
  })
  await p.locator('.card [data-pylp-inline]').first().waitFor()
  const checkSlot = async (host) => {
    assert.deepEqual(
      await host.evaluate((el) => {
        const card = el.parentElement
        const rect = el.getBoundingClientRect()
        const top = card.querySelector('.remove').getBoundingClientRect()
        const bottom = card.querySelector('.purchase').getBoundingClientRect()
        const panel = el.shadowRoot.querySelector('.panel:not([hidden])')
        const row = panel.querySelector('.row')
        const style = getComputedStyle(panel)
        return {
          clear: rect.top > top.bottom && bottom.top - panel.getBoundingClientRect().bottom === 6,
          plain:
            style.backgroundImage === 'none' &&
            style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
            style.boxShadow === 'none',
          offset: Math.round(rect.right - top.right),
          height: card.offsetHeight,
          overflow: row.scrollWidth - row.clientWidth,
          extra: Math.max(0, row.offsetHeight - rect.height),
        }
      }),
      { clear: true, plain: true, offset: 0, height: 160, overflow: 0, extra: 0 },
    )
  }
  await checkSlot(bar)
  await checkSlot(other)
  await shown.locator('select').selectOption({ index: 1 })
  assert.equal(await shown.locator('.price').first().textContent(), '¥29.20')
  await shown.locator('select').selectOption({ index: 0 })
  await shown.locator('a.price').first().hover()
  await chart.waitFor()
  await checkSlot(bar)
  assert.equal(
    await shown
      .locator('a.price')
      .first()
      .evaluate((el) => getComputedStyle(el).textDecorationLine),
    'underline',
  )
  await settingsButton.click()
  await toggle.waitFor()
  await p.keyboard.press('Escape')
  await p
    .locator('.categories')
    .first()
    .evaluate((e) => (e.innerHTML = '<button>分类</button>'))
  await p.locator('.card + [data-pylp="123"]').waitFor()
  await p
    .locator('.categories')
    .first()
    .evaluate((e) => e.replaceChildren())
  await p.locator('.card [data-pylp="123"]').waitFor()
  await p.setViewportSize({ width: 800, height: 720 })
  await p.locator('.card + [data-pylp="123"]').waitFor()
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.locator('.card [data-pylp="123"]').waitFor()
  await checkSlot(bar)
  assert.equal(wishLoads, 2)
  assert.equal(calls, 10)
  await layout.evaluate((e) => e.remove())
  await p.locator('.card + [data-pylp="123"]').waitFor()
  console.log(
    'OK: inline wishlist actions, native control clearance, price underline and responsive fallback',
  )
  await p.locator('[data-index="0"] .card a').evaluate((a) => (a.href = '/app/999/'))
  await p.locator('[data-pylp="999"]').waitFor()
  assert.equal(await p.locator('[data-pylp="123"]').count(), 0)
  await p.locator('[data-index="0"] .card a').evaluate((a) => (a.href = '/app/123/'))
  await shown.locator('.verified').waitFor()
  assert.equal(wishLoads, 2)
  assert.equal(calls, 10)
  assert.equal(await shown.locator('.price').first().textContent(), '¥35.30')
  console.log(
    'OK: wishlist idle, first click, switching editions, manual price, refresh, row recycling and one-line layouts',
  )
  inWish = false
  assert.equal(ctx.pages().length, 1)
  const otherTab = await ctx.newPage()
  await otherTab.goto(store + '/app/123/')
  const storeBox = otherTab.locator('[data-pylp] .panel').first()
  await storeBox.locator('.verified').waitFor()
  await settingsButton.click()
  await toggle.click()
  await storeBox.locator('[data-channel="dai"]').waitFor({ state: 'detached' })
  assert.equal(await bar.locator('[data-channel="dai"]').count(), 0)
  assert.equal(await shown.locator('.best').count(), 0)
  assert.match(await shown.locator('a.price').getAttribute('aria-description'), /比 Steam 贵 ¥1\.10/)
  assert.equal(await storeBox.locator('.best').count(), 0)
  await storeBox.getByRole('button', { name: 'SteamPY 设置' }).click()
  assert(await storeBox.getByRole('switch', { name: '隐藏代购' }).isChecked())
  const storeSettings = storeBox.frameLocator('.settings iframe')
  await storeSettings.getByPlaceholder('选填').waitFor()
  assert.deepEqual(await surface(storeBox.locator('.settings')), cardStyle)
  assert.equal(await storeSettings.locator('body').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)')
  assert.equal(await storeSettings.locator('html').evaluate((e) => getComputedStyle(e).colorScheme), 'dark')
  assert.equal(await storeBox.locator('.settings iframe').evaluate((e) => getComputedStyle(e).colorScheme), 'dark')
  await storeBox.locator('.settings').screenshot({ path: 'output/playwright/settings-glass.png' })
  assert.equal(await storeSettings.getByRole('status').textContent(), '')
  await checkTextHighlight(storeBox.locator('.logo'))
  await otherTab.screenshot({
    path: 'output/playwright/brand-settings.png',
    clip: { x: 8, y: 8, width: 600, height: 340 },
  })
  const steamPrice = otherTab.locator('.game_purchase_price').first()
  await steamPrice.evaluate((el) => el.setAttribute('data-price-final', '3530'))
  await otherTab.locator('[data-pylp$=":3530:base"] .verified').waitFor()
  assert.equal(await storeBox.locator('.best').count(), 0)
  assert.match(await storeBox.locator('a.price').getAttribute('aria-description'), /与 Steam 同价/)
  await steamPrice.evaluate((el) => el.removeAttribute('data-price-final'))
  await otherTab.locator('[data-pylp$=":undefined:base"] .verified').waitFor()
  assert.equal(await storeBox.locator('.best').textContent(), '¥35.30')
  assert.doesNotMatch(await storeBox.locator('a.price').getAttribute('aria-description'), /Steam 售价|节省/)
  await otherTab.close()
  inWish = true
  await p.reload()
  await shown.locator('.verified').waitFor()
  await bar.locator('option').nth(1).waitFor({ state: 'attached' })
  await settingsButton.click()
  assert(await toggle.isChecked())
  await settingsButton.click()
  await toggle.waitFor({ state: 'hidden' })
  assert.equal(await bar.locator('[data-channel="dai"]').count(), 0)
  assert.equal(await shown.locator('.best').count(), 0)
  assert.equal(await shown.locator('a.price').textContent(), '¥35.30')
  assert.equal(wishLoads, 2)
  assert.equal(calls, 10)
  await shown.locator('.refresh').click()
  await shown.locator('.refresh:enabled').waitFor()
  const keyOnly = await sw.evaluate(async () => {
    const key = 'public:123:subid:567'
    return (await chrome.storage.local.get(key))[key]
  })
  assert.equal(keyOnly.keyOnly, true)
  assert(!('dai' in keyOnly))
  assert.equal(calls, 11)
  await settingsButton.click()
  await toggle.click()
  await shown.locator('[data-channel="dai"]').waitFor()
  await shown.locator('.verified').waitFor()
  assert.equal(await shown.locator('.best').textContent(), '¥32.15')
  assert.match(await shown.locator('.best').getAttribute('aria-description'), /节省 ¥2\.05（6\.0%）/)
  assert.equal(calls, 12)
  // Recycling a card must recheck the stored timestamp, even without a page reload.
  await p.locator('[data-index="0"] .card a').evaluate((a) => (a.href = '/app/999/'))
  await p.locator('[data-pylp="999"]').waitFor()
  const liveRecord = await sw.evaluate(async (id) => {
    const key = 'live:123:' + id
    const record = (await chrome.storage.local.get(key))[key]
    await chrome.storage.local.set({ [key]: { ...record, at: Date.now() - 600000 } })
    return { [key]: record }
  }, id)
  await p.locator('[data-index="0"] .card a').evaluate((a) => (a.href = '/app/123/'))
  await shown.locator('.refresh:enabled').waitFor()
  assert.equal(await shown.locator('.price').first().textContent(), '¥0.10')
  assert.match(await shown.locator('.warn').getAttribute('aria-description'), /异常低价/)
  assert.doesNotMatch(await shown.locator('.warn').getAttribute('aria-description'), /节省/)
  await wishPrice.hover()
  await chart.waitFor()
  assert.match(await chart.innerText(), /异常低价/)
  assert.doesNotMatch(await chart.innerText(), /史低 ¥0\.10/)
  assert.equal(calls, 12)
  await sw.evaluate((records) => chrome.storage.local.set(records), liveRecord)
  inWish = false
  // A new local calendar day invalidates only the public quote.
  await sw.evaluate(async () => {
    const key = 'public:123:subid:567'
    const record = (await chrome.storage.local.get(key))[key]
    const at = new Date().setHours(0, 0, 0, 0) - 1
    await chrome.storage.local.set({ [key]: { ...record, at } })
  })
  await p.goto(store + '/app/123/')
  await box.locator('.verified').waitFor()
  assert.equal(calls, 13)
  console.log(
    'OK: wishlist reload, shared hide switch, key-only refresh and midnight public expiry',
  )
  await p.goto(store + '/app/777/')
  await p.getByText('暂时查不到价格').waitFor()
  await p.locator('[data-pylp*="bundleid"] .panel').waitFor({ state: 'detached' })
  assert.equal(await panels.count(), 2)
  assert.match(await panels.first().innerText(), /暂未收录/)
  assert.match(await panels.first().locator('.brand').getAttribute('aria-description'), /202$/)
  await p.goto(store + '/app/888/')
  await p.locator('[data-pylp]').waitFor({ state: 'attached' })
  await panels.waitFor({ state: 'detached' })
  assert.equal(await panels.count(), 0)
  // Normal desktop wishlist, with neither a persistent config node nor an
  // available offscreen page. Refresh must still get stock without a popup.
  const desktop = await ctx.newPage()
  desktop.setDefaultTimeout(8000)
  await desktop.goto(store + '/wishlist/id/example/')
  const card = desktop.locator('[data-pylp="123"] .panel:visible')
  await card.locator('.verified').waitFor()
  assert.equal(await desktop.locator('#application_config,#valve-ssr-data').count(), 0)
  const manualBefore = manualRequests
  await card.locator('.refresh').click()
  await card.locator('.refresh:enabled').waitFor()
  assert.equal(await card.locator('.verified').count(), 1)
  assert.equal(await card.locator('.price').first().textContent(), '¥35.30')
  assert.equal(manualRequests, manualBefore)
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), [false, false])
  assert.equal(await desktop.evaluate(() => document.visibilityState), 'visible')
  assert.equal(saleRequests.length, 0)
  const beforeToken = silentRuns
  const settings = card.locator('.logo')
  const frame = card.frameLocator('.settings iframe')
  const field = frame.getByLabel(/SteamPY Token/)
  await settings.click()
  assert.equal(await field.getAttribute('type'), 'password')
  assert(await card.locator('iframe').evaluate((el) => el.contentDocument === null))
  await frame.getByRole('link', { name: '获取' }).hover()
  await frame.getByRole('tooltip').waitFor()
  assert.equal(await frame.getByRole('tooltip').innerText(), '在新窗口打开 SteamPY')
  await card.locator('.settings').screenshot({ path: 'output/playwright/settings-tip.png' })
  const [site] = await Promise.all([
    ctx.waitForEvent('page', { timeout: 8000 }),
    frame.getByRole('link', { name: '获取' }).click(),
  ])
  await site.waitForURL('https://steampy.com/cdKey/cdKey', { timeout: 8000 })
  assert.equal(await site.evaluate(() => window.opener === null), true)
  await site.close()
  await desktop.bringToFront()
  assert.equal(await frame.getByRole('status').textContent(), '')
  assert.equal(await field.inputValue(), '')
  assert.equal(await sw.evaluate(async () => 'steamPyToken' in await chrome.storage.local.get(null)), false)
  console.log('OK: 获取 opens the official SteamPY page in a separate window for manual use')
  await field.fill('  test-only-token  ')
  await frame.getByRole('button', { name: '保存' }).click()
  await frame.getByPlaceholder('已保存').waitFor()
  assert.equal(await field.inputValue(), '')
  await settings.click()
  const refreshCard = async () => {
    await card.locator('.refresh').click()
    await card.locator('.refresh:enabled').waitFor()
  }
  await refreshCard()
  assert.equal(await card.locator('.best').innerText(), '¥24.87')
  const gapPrice = card.locator('[data-channel="key"] .price')
  assert.equal(await gapPrice.getAttribute('data-gap'), 'extreme')
  assert.equal(await gapPrice.locator('.gap-flame').count(), 1)
  const gapHeight = (await card.boundingBox()).height
  await card.screenshot({path:'output/playwright/gap-wishlist.png'})
  await settings.click()
  const alertSwitch = card.getByRole('switch',{name:'断层低价提醒'})
  assert(await alertSwitch.isChecked())
  await alertSwitch.click()
  await card.locator('.price[data-gap]').waitFor({state:'detached'})
  await alertSwitch.click()
  await card.locator('.price[data-gap="extreme"]').waitFor()
  await settings.click()
  assert.equal((await card.boundingBox()).height,gapHeight)
  assert.equal(silentRuns, beforeToken)
  assert.deepEqual(saleRequests, ['1', '2'].map((pageNumber) => ({
    token: 'test-only-token',
    params: { gameId: id, pageNumber, pageSize: '20', sort: 'keyPrice', order: 'asc', startDate: '', endDate: '' },
  })))
  await p.goto(store + '/app/123/')
  await box.locator('.verified').waitFor()
  assert.equal(await box.locator('.best').innerText(), '¥24.87')
  await keyPrice.focus()
  await chart.getByText('当前史低').waitFor()
  assert.match(await chart.innerText(), /↓ 29\.55%/)
  assert.equal(await keyPrice.getAttribute('data-gap'),'extreme')
  assert.equal(await keyPrice.locator('.gap-flame').count(),1)
  await chart.screenshot({ path: 'output/playwright/history-current-low.png' })
  await p.keyboard.press('ArrowLeft')
  assert.equal(await chart.locator('.history-value strong').textContent(), '¥35.30')
  await p.keyboard.press('ArrowRight')
  assert.match(await chart.innerText(), /−¥10\.43/)
  await p.keyboard.press('Tab')
  await details.waitFor()
  assert.match(await details.innerText(), /省 ¥9\.33/)
  assert.match(await details.innerText(), /极端断层低价/)
  assert.match(await details.innerText(), /¥39\.99/)
  await p.screenshot({path:'output/playwright/gap-store.png',clip:{x:8,y:8,width:850,height:405}})
  await p.keyboard.press('Escape')
  await chart.waitFor({ state: 'detached' })
  assert(await keyPrice.evaluate((el) => el.matches(':focus')))
  assert.equal(saleRequests.length, 2)
  await box.locator('.logo').click()
  await box.frameLocator('iframe').getByPlaceholder('已保存').waitFor()
  assert.equal(await box.frameLocator('iframe').locator('input').inputValue(), '')
  await box.locator('.logo').click()
  saleMode = 'empty'
  await refreshCard()
  assert.equal(await card.locator('.price').first().textContent(), '缺货')
  assert.equal(silentRuns, beforeToken)
  saleMode = 'expired'
  await refreshCard()
  assert.equal(await card.locator('.price').first().textContent(), '¥35.30')
  assert.equal(saleRequests.length, 4)
  assert(silentRuns > beforeToken)
  await settings.click()
  await frame.getByPlaceholder('已失效').waitFor()
  await field.fill('replacement')
  await field.press('Enter')
  await frame.getByPlaceholder('已保存').waitFor()
  await settings.click()
  saleMode = 'ok'
  await refreshCard()
  assert.equal(saleRequests.at(-1).token, 'replacement')
  assert.equal(await card.locator('.best').innerText(), '¥24.87')
  await settings.click()
  await frame.getByRole('button', { name: '清除' }).click()
  await frame.getByPlaceholder('选填').waitFor()
  await settings.click()
  await refreshCard()
  assert.equal(saleRequests.length, 6)
  assert.equal(await card.locator('.price').first().textContent(), '¥35.30')
  assert.equal(await sw.evaluate(async () => 'steamPyToken' in await chrome.storage.local.get(null)), false)
  console.log('OK: isolated optional token, sale pagination, cache, empty, expired fallback, replace and clear')
  await desktop.close()
  console.log('OK: wishlist refresh uses the temporary Steam config for inactive-tab fallback')
  // Add older intraday and daily observations to the temporary test profile.
  await sw.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('pylp-history')
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('prices', 'readwrite')
      const values = [4200, 4100, 3820, 3820, 3980, 3470, 3040, 2790, 2250, 2990, 3240, 3170,
        3900, 3780, 3550, 3310, 2630, 2250, 2510, 2700, 3250]
      values.forEach((amount, index) => {
        const at = Date.now() - (values.length - index) * 86400000
        tx.objectStore('prices').add({ product: '123:subid:567', at, amount })
      })
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onabort = () => reject(tx.error)
    }
    request.onerror = () => reject(request.error)
  }))
  await p.bringToFront()
  await p.reload()
  await box.locator('.verified').waitFor()
  await keyPrice.hover()
  await chart.waitFor()
  assert.match(await chart.innerText(), /↑ 41\.94%/)
  assert.deepEqual(await surface(chart), cardStyle)
  const recordedCount = parseInt(await details.getByText(/次记录/).textContent())
  assert.equal(await chart.locator('.history-low').count(), 2)
  assert.match(await chart.innerText(), /史低 ¥22\.50/)
  const compact = await chart.boundingBox()
  assert(compact.width <= 280 && compact.height <= 170)
  await chart.screenshot({ path: 'output/playwright/history.png' })
  await hoverInfo()
  const bounds = await chart.boundingBox()
  const tipBounds = await details.boundingBox()
  assert(tipBounds.width <= 180 && tipBounds.height <= 76)
  await p.screenshot({
    path: 'output/playwright/history-tooltip.png',
    clip: { x: bounds.x - 12, y: bounds.y - 12, width: tipBounds.x + tipBounds.width - bounds.x + 24,
      height: bounds.height + 24 },
  })
  const graph = chart.locator('.history-plot')
  await graph.hover({ position: { x: 6, y: 20 } })
  assert.equal(await chart.locator('.history-value strong').textContent(), '¥42.00')
  assert.match(await chart.innerText(), /首次记录/)
  await graph.hover()
  await chart.screenshot({ path: 'output/playwright/history-inspect.png' })
  await chart.locator('.history-summary').hover()
  assert.equal(await chart.locator('.history-value strong').textContent(), '¥35.30')
  await p.setViewportSize({ width: 320, height: 568 })
  await p.evaluate(() => {
    document.body.style.width = '304px'
    document.body.style.minHeight = '1200px'
  })
  await chart.waitFor({ state: 'detached' })
  await inspect(keyPrice, recordedCount)
  const daiBounds = await box.locator('[data-channel="dai"] .price').boundingBox()
  assert((await chart.boundingBox()).y > daiBounds.y + daiBounds.height)
  await p.screenshot({ path: 'output/playwright/history-narrow.png' })
  await hoverInfo()
  assert(await chart.evaluate((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().bottom <= innerHeight))
  const narrowCard = await chart.boundingBox()
  const narrowTip = await details.boundingBox()
  assert(narrowTip.y > narrowCard.y + narrowCard.height)
  await p.screenshot({ path: 'output/playwright/history-tooltip-narrow.png' })
  await p.evaluate(() => window.scrollBy(0, 80))
  assert.equal(await p.evaluate(() => scrollY), 80)
  await chart.waitFor({ state: 'detached' })
  await sw.evaluate(() => {
    indexedDB.open = () => { throw new Error('unavailable') }
  })
  await keyPrice.hover()
  await chart.getByText('暂时无法读取历史记录').waitFor()
  await hoverInfo()
  assert.match(await details.innerText(), /Steam ¥34\.20/)
  assert.equal(await keyPrice.innerText(), '¥35.30')
  console.log('OK: local CDKey history, deduplication, editions, inspection, repeated lows and narrow viewport')
  assert.deepEqual(unexpected, [])
  console.log(
    'OK: background success / silent login, base title, unlisted DLC and bundle hidden, errors retained',
  )
  console.log(
    'OK: public default, manual checks, popup cleanup, edition mismatch, cache, refresh, external Steam click URLs, wishlist recycling, no automatic popups',
  )
} finally {
  await ctx.close()
}
