export {}
const silent = new URL(location.href).searchParams.has('pylpSilent')
const job = new URL(location.href).searchParams.get(silent ? 'pylpSilent' : 'pylpOnce')
if (job && /^[0-9a-f-]{36}$/.test(job)) {
  const port = chrome.runtime.connect({ name: silent ? 'pylp-silent' : 'pylp-manual' })
  function manualStatus() {
    const badge = document.createElement('div')
    const shadow = badge.attachShadow({ mode: 'closed' })
    const style = document.createElement('style')
    style.textContent = `
 :host{all:initial;position:fixed;z-index:2147483647;inset:0;display:grid;place-items:center;background:radial-gradient(ellipse at 25% 10%,#213f57,#101d2a 76%);font:15px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;color:#edf7ff}
 main{width:min(400px,78vw);border-top:2px solid #72caff;background:#172b3c;padding:30px 34px;box-shadow:0 16px 58px #030b165c}
 strong{font:bold italic 27px "Segoe UI",sans-serif;letter-spacing:-1px}b{color:#79d7ff}
 h2{font-size:19px;margin:18px 0 5px}p{color:#b4d1e5;font-size:13px;margin:0}
 i{display:block;height:3px;margin:22px 0 0;background:#31495c;overflow:hidden}
 i:after{content:"";display:block;width:36%;height:100%;background:#beec40;animation:run 1.6s ease-in-out infinite alternate}
 @keyframes run{from{transform:translateX(0)}to{transform:translateX(180%)}}
 :host([data-login]){inset:auto auto 10px 10px;pointer-events:none}
 :host([data-login]) main{padding:10px 16px;width:auto}
 :host([data-login]) strong,:host([data-login]) i,:host([data-login]) h2{display:none}
 `
    const main = document.createElement('main')
    main.innerHTML = '<strong>Steam<b>PY</b></strong><h2>正在查 CDKey 最低价</h2><p></p><i></i>'
    shadow.append(style, main)
    const label = main.querySelector('p')!
    const sync = () => {
      const login =
        location.pathname === '/login' ||
        !!document.querySelector<HTMLElement>('input[type=password]')?.offsetWidth
      badge.toggleAttribute('data-login', login)
      label.textContent = login ? '请先登录 SteamPY，登录后会继续查价。' : '查完后，窗口会自动关闭。'
    }
    sync()
    const timer = setInterval(sync, 250)
    function done() {
      clearInterval(timer)
      badge.setAttribute('data-login', '')
      label.textContent = '查完了，可以关闭此页'
    }
    return {
      done,
      attach: () => {
        document.body.append(badge)
        sync()
      },
    }
  }
  const status = silent ? undefined : manualStatus()
  const ready =
    document.readyState === 'loading'
      ? new Promise<void>((resolve) =>
          document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
        )
      : Promise.resolve()
  void ready.then(() => status?.attach())
  port.onMessage.addListener((msg) => {
    if (msg.type === 'check') {
      document.addEventListener(
        'pylp:checked',
        (event) => {
          try {
            port.postMessage(JSON.parse((event as CustomEvent).detail))
          } catch {
            port.postMessage('error')
          }
        },
        { once: true },
      )
      void ready.then(() =>
        document.dispatchEvent(
          new CustomEvent('pylp:check', { detail: JSON.stringify({ id: msg.id, app: msg.app }) }),
        ),
      )
    }
    if (msg.type === 'done') {
      status?.done()
      if (!silent && location.pathname === '/home') window.close()
    }
  })
  port.onDisconnect.addListener(() => {
    status?.done()
  })
}
