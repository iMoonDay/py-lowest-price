import { installTooltips, setTip } from './tooltip.ts'

const input = document.querySelector('input')!
const openSite = document.querySelector<HTMLAnchorElement>('#open')!
const save = document.querySelector<HTMLButtonElement>('#save')!
const clear = document.querySelector<HTMLButtonElement>('#clear')!
const note = document.querySelector('span')!

async function sync() {
  try {
    const { steamPyToken, steamPyTokenExpired } = await chrome.storage.local.get([
      'steamPyToken',
      'steamPyTokenExpired',
    ])
    clear.hidden = !steamPyToken
    input.placeholder = steamPyTokenExpired ? '已失效' : steamPyToken ? '已保存' : '选填'
    input.classList.toggle('expired', !!steamPyTokenExpired)
    note.textContent = ''
  } catch {
    note.textContent = '读取失败'
  }
}

async function change(token: string) {
  if (token && !/^[\x21-\x7e]+$/.test(token)) {
    note.textContent = '格式有误'
    return
  }
  input.disabled = save.disabled = clear.disabled = true
  try {
    if (token) await chrome.storage.local.set({ steamPyToken: token, steamPyTokenExpired: false })
    else await chrome.storage.local.remove(['steamPyToken', 'steamPyTokenExpired'])
    input.value = ''
    await sync()
  } catch {
    note.textContent = token ? '保存失败' : '清除失败'
  } finally {
    input.disabled = clear.disabled = false
    save.disabled = !input.value.trim()
  }
}

installTooltips(document.body)
if (location.hash === '#steam') {
  openSite.href = 'steam://openurl_external/' + openSite.href
  openSite.target = '_top'
  setTip(openSite, '在默认浏览器打开 SteamPY')
} else {
  setTip(openSite, '在新窗口打开 SteamPY')
  openSite.onclick = (event) => {
    event.preventDefault()
    window.open(openSite.href, '_blank', 'noopener,noreferrer,popup,width=1160,height=800')
  }
}
input.oninput = () => {
  note.textContent = ''
  save.disabled = !input.value.trim()
}
input.onkeydown = (event) => {
  if (event.key === 'Enter' && !event.isComposing) save.click()
}
save.onclick = () => void change(input.value.trim())
clear.onclick = () => void change('')
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.steamPyToken || changes.steamPyTokenExpired) void sync()
})
void sync()
