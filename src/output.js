import { createStage } from './stage.js'
import { OUTPUT_ACTIONS, shortcutAction } from './shortcuts.js'

const CURRENT_PAYLOAD_KEY = 'spoken-word-current'
const desktop = window.spokenWordDesktop
const channel = !desktop?.isDesktop && 'BroadcastChannel' in window ? new BroadcastChannel('spoken-word-presenter') : null
const stage = createStage(document.querySelector('#output'))

function render(payload) {
  if (payload?.mode) stage.render(payload)
}

if (desktop?.isDesktop) desktop.onOutputMessage(render)
else if (location.pathname === '/projector') {
  // The network projector: another computer or TV on the church network shows the live slide in a browser.
  new EventSource('/events').addEventListener('projector', event => {
    try { render(JSON.parse(event.data)) } catch {}
  })
} else if (channel) channel.onmessage = event => render(event.data?.payload)

try { render(JSON.parse(localStorage.getItem(CURRENT_PAYLOAD_KEY))) } catch {}

document.addEventListener('dblclick', () => {
  if (desktop?.isDesktop) desktop.toggleFullscreen()
  else document.documentElement.requestFullscreen?.()
})

document.addEventListener('keydown', event => {
  const action = shortcutAction(event)
  if (!OUTPUT_ACTIONS.has(action)) return
  event.preventDefault()
  if (desktop?.isDesktop) desktop.sendControl(action)
  else channel?.postMessage({ control: action })
})
