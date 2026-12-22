// Only one site document is needed at a time. Never allow it to spawn windows.
export {}
let active: HTMLIFrameElement | undefined
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.tab ||
    msg?.target !== 'price-frame' ||
    !/^[0-9a-f-]{36}$/.test(msg.job)
  )
    return
  if (msg.type === 'start') {
    active?.remove()
    const frame = document.createElement('iframe')
    frame.dataset.job = msg.job
    frame.width = '1320'
    frame.height = '850'
    frame.sandbox.add('allow-scripts', 'allow-same-origin')
    frame.src = 'https://steampy.com/home?pylpSilent=' + msg.job
    active = frame
    document.body.append(frame)
    setTimeout(() => {
      if (active === frame) {
        frame.remove()
        active = undefined
      }
    }, 20000)
  } else if (msg.type === 'stop' && active && active.dataset.job === msg.job) {
    active.remove()
    active = undefined
  }
  reply(true)
})
