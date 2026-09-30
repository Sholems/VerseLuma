// The livestream lower third. In the desktop app it is the "VerseLuma Livestream" window, drawn over a key
// colour for OBS or vMix to capture. Served by the built-in web server at /overlay it is a transparent
// Browser source that follows the live slide over the network.
import { createLowerThird } from './lower-third/render.js'
import { OUTPUT_ACTIONS, shortcutAction } from './shortcuts.js'

const desktop = window.spokenWordDesktop
const overlay = !desktop?.isDesktop
const root = document.getElementById('root')
const hint = document.getElementById('hint')
const lowerThird = createLowerThird(root, { transparent: overlay })

function render(message) {
  if (!message) return
  hint.hidden = true
  lowerThird.render(message)
}

if (overlay) {
  hint.hidden = true
  // The web server streams the live slide; the overlay reconnects by itself if the connection drops.
  const events = new EventSource('/events')
  events.addEventListener('feed', event => {
    try { render(JSON.parse(event.data).lowerThird) } catch {}
  })
} else {
  desktop.onStreamMessage(payload => render(payload?.lowerThird))
  document.addEventListener('keydown', event => {
    const action = shortcutAction(event)
    if (!OUTPUT_ACTIONS.has(action)) return
    event.preventDefault()
    desktop.sendControl(action)
  })
}
