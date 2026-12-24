export {}
import type { Checked } from './live.ts'
import { stages, type Stage } from './progress.ts'

const silent = new URL(location.href).searchParams.has('pylpSilent')
const job = new URL(location.href).searchParams.get(silent ? 'pylpSilent' : 'pylpOnce')
if (job && /^[0-9a-f-]{36}$/.test(job)) {
  const port = chrome.runtime.connect({ name: silent ? 'pylp-silent' : 'pylp-manual' })
  function manualStatus() {
    const badge = document.createElement('div')
    const shadow = badge.attachShadow({ mode: 'closed' })
    const style = document.createElement('style')
    style.textContent = `
 :host{all:initial;position:fixed;z-index:2147483647;right:14px;bottom:14px;pointer-events:none;max-width:calc(100vw - 28px);font:14px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;color:#edf7ff}
 main{box-sizing:border-box;width:min(314px,100vw - 28px);border:1px solid #b1dcff40;border-radius:10px;background:rgb(12 32 49 / 80%);backdrop-filter:blur(6px);padding:13px 16px;box-shadow:0 5px 20px #030b1638}
 header,section{display:flex;align-items:baseline;gap:10px}
 strong{font:bold italic 18px "Segoe UI",sans-serif;letter-spacing:-.6px}b{color:#79d7ff}
 h2{font-size:14px;margin:0}p{color:#c4dbea;font-size:12px;margin:0}
 section{justify-content:space-between;margin:8px 0 3px}
 span{color:#91dcff}small{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
 .track{display:flex;margin:14px -8px 10px}
 .node{flex:1;min-width:0;position:relative;display:grid;justify-items:center;gap:5px;color:#b3c4d2;font-size:12px}
 .node + .node:before{content:"";position:absolute;top:7px;right:calc(50% + 8px);width:calc(100% - 16px);height:2px;background:#698295}
 .dot{box-sizing:border-box;width:16px;height:16px;border-radius:50%;border:2px solid #7891a4;background:#173248;display:grid;place-items:center}
 .current{color:#91dcff;font-weight:600}
 .current .dot{border-color:#91dcff;box-shadow:0 0 0 3px #79d7ff26}
 .current .dot:after{content:"";width:6px;height:6px;border-radius:50%;background:#91dcff}
 .complete{color:#beec40}
 .node.complete:before,.complete .dot{background:#beec40;border-color:#beec40}
 .complete .dot:after{content:"";width:7px;height:4px;border:solid #193747;border-width:0 0 2px 2px;transform:translateY(-1px) rotate(-45deg)}
 button{display:none;margin-top:9px;padding:5px 10px;border:1px solid #91dcff80;border-radius:5px;background:#173e56;color:#edf7ff;font:inherit;font-size:12px;cursor:pointer}
 button:hover{background:#205473}button:focus-visible{outline:2px solid #beec40;outline-offset:2px}
 :host([data-retry]) button{display:block;pointer-events:auto}
 :host([data-result]) small{display:none}
 :host([data-result]) span{font-size:18px;font-weight:600;color:#beec40}
 :host([data-login]) main{padding:10px 16px;width:auto}
 :host([data-login]) header,:host([data-login]) .track,:host([data-login]) section{display:none}
 `
    const main = document.createElement('main')
    main.innerHTML = `<header><strong>Steam<b>PY</b></strong><h2>正在查 CDKey 最低价</h2></header>
      <div class="track" role="progressbar" aria-label="查价进度" aria-valuemin="0" aria-valuemax="${stages.length}"></div>
      <section><span role="status"></span><small></small></section><p></p>
      <button type="button">重新查询</button>`
    shadow.append(style, main)
    const track = main.querySelector('.track')!
    const nodes = stages.map((name) => {
      const node = document.createElement('div')
      node.className = 'node'
      const dot = document.createElement('div')
      dot.className = 'dot'
      node.append(dot, name)
      track.append(node)
      return node
    })
    function setProgress(completed: number) {
      track.setAttribute('aria-valuenow', String(completed))
      track.setAttribute('aria-valuetext', completed === stages.length ? '查价完成' : `当前步骤 ${stages[completed]}`)
      nodes.forEach((node, index) => {
        node.classList.toggle('complete', index < completed)
        node.classList.toggle('current', index === completed)
      })
    }
    const step = main.querySelector('span')!
    const elapsed = main.querySelector('small')!
    const label = main.querySelector('p')!
    const retry = main.querySelector('button')!
    let started = performance.now()
    let retryShown = false
    function update(text: string, stage?: Stage) {
      if (stage) setProgress(stages.indexOf(stage))
      if (step.textContent === text) return
      step.textContent = text
      started = performance.now()
      retryShown = false
      badge.removeAttribute('data-retry')
      elapsed.textContent = '本步 0 秒'
    }
    update('等待扩展发送查价请求', '请求')
    function onProgress(event: Event) {
      const detail = (event as CustomEvent).detail
      if (typeof detail?.step === 'string' && detail.step.length <= 60 && stages.includes(detail.stage))
        update(detail.step, detail.stage)
    }
    document.addEventListener('pylp:progress', onProgress)
    function showRetry() {
      retryShown = true
      badge.setAttribute('data-retry', '')
    }
    document.addEventListener('pylp:retry-available', showRetry)
    retry.onclick = () => {
      retryShown = false
      badge.removeAttribute('data-retry')
      update('正在从头重新查询', '首页')
      document.dispatchEvent(new CustomEvent('pylp:retry'))
    }
    const sync = () => {
      const login =
        location.pathname === '/login' ||
        !!document.querySelector<HTMLElement>('input[type=password]')?.offsetWidth
      badge.toggleAttribute('data-login', login)
      label.textContent = login ? '请先登录 SteamPY，登录后会继续查价。' : '查完后，窗口会自动关闭。'
      const age = performance.now() - started
      const time = '本步 ' + Math.floor(age / 1000) + ' 秒'
      if (elapsed.textContent !== time) elapsed.textContent = time
      if (!login && !retryShown && age >= 20000) showRetry()
    }
    // Show the current step even if a script delays DOMContentLoaded.
    const observer = new MutationObserver(attach)
    function attach() {
      if (!document.body) return
      observer.disconnect()
      document.body.append(badge)
    }
    observer.observe(document, { childList: true, subtree: true })
    attach()
    sync()
    const timer = setInterval(sync, 250)
    function done(key?: Checked['key']) {
      if (retry.disabled) return
      clearInterval(timer)
      retry.disabled = true
      badge.removeAttribute('data-retry')
      document.removeEventListener('pylp:progress', onProgress)
      document.removeEventListener('pylp:retry-available', showRetry)
      if (key !== undefined) {
        setProgress(stages.length)
        badge.removeAttribute('data-login')
        badge.setAttribute('data-result', '')
        main.querySelector('h2')!.textContent = '查价完成'
        step.textContent = key === null ? 'CDKey 缺货' : 'CDKey 最低价 ¥' + (key.amount / 100).toFixed(2)
        label.textContent = '窗口即将自动关闭。'
        return
      }
      badge.setAttribute('data-login', '')
      label.textContent = '查完了，可以关闭此页'
    }
    return { done, update }
  }
  const status = silent ? undefined : manualStatus()
  const ready =
    document.readyState === 'loading'
      ? new Promise<void>((resolve) =>
          document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
        )
      : Promise.resolve()
  port.onMessage.addListener((msg) => {
    if (msg.type === 'check') {
      if (document.readyState === 'loading') status?.update('等待 SteamPY 首页加载完成', '首页')
      document.addEventListener(
        'pylp:checked',
        (event) => {
          try {
            const result = JSON.parse((event as CustomEvent).detail)
            status?.update('正在回传查价结果', typeof result === 'string' ? undefined : '完成')
            port.postMessage(result)
          } catch {
            port.postMessage('error')
          }
        },
        { once: true },
      )
      void ready.then(() => {
        status?.update('等待 SteamPY 查价脚本响应', '首页')
        document.dispatchEvent(
          new CustomEvent('pylp:check', { detail: JSON.stringify({ id: msg.id, app: msg.app }) }),
        )
      })
    }
    if (msg.type === 'done') {
      status?.done(msg.key)
      if (silent || location.pathname !== '/home') return
      if (msg.key === undefined) window.close()
      else window.setTimeout(() => {
        if (location.pathname === '/home') window.close()
      }, 1500)
    }
  })
  port.onDisconnect.addListener(() => {
    status?.done()
  })
}
