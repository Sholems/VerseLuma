// The livestream window: the live scripture, lyrics or text as a caption over a key colour, laid out on a
// 1920 × 1080 canvas scaled to the window, for streaming software to capture and key out.
import { fontStack } from './look.js'
import { OUTPUT_ACTIONS, shortcutAction } from './shortcuts.js'
import { captionFor, normalizeStreamSettings, STREAM_KEY_COLORS, STREAM_SIZES } from './stream-settings.js'

const desktop = window.spokenWordDesktop
const canvas = document.getElementById('canvas')
const caption = document.getElementById('caption')
const title = document.getElementById('captionTitle')
const text = document.getElementById('captionText')
const reference = document.getElementById('captionReference')
const hint = document.getElementById('hint')
let shownKey = ''

function layout() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
  canvas.style.transform = `translate(${(window.innerWidth - 1920 * scale) / 2}px, ${(window.innerHeight - 1080 * scale) / 2}px) scale(${scale})`
}

function render(payload) {
  if (!payload?.mode) return
  const settings = normalizeStreamSettings(payload.stream)
  document.body.style.setProperty('--key', STREAM_KEY_COLORS[settings.key])
  document.body.style.setProperty('--size', `${STREAM_SIZES[settings.size]}px`)
  document.body.style.setProperty('--font', fontStack(payload.style?.font))
  document.body.style.setProperty('--accent', settings.accentColor)
  document.body.style.setProperty('--band-opacity', String(settings.bandOpacity / 100))
  document.body.style.setProperty('--safe-margin', `${settings.safeMargin}px`)
  for (const template of ['classic', 'broadcast', 'minimal', 'glass']) document.body.classList.toggle(`template-${template}`, settings.template === template)
  document.body.classList.toggle('top', settings.position === 'top')
  document.body.classList.toggle('no-band', !settings.band)
  hint.hidden = true

  const content = captionFor(payload, settings)
  const key = JSON.stringify(content)
  if (key === shownKey) return
  shownKey = key
  if (!content) {
    caption.classList.remove('on')
    return
  }
  title.hidden = !content.title
  title.textContent = content.title || ''
  text.innerHTML = content.html
  reference.hidden = !content.reference
  reference.textContent = content.reference || ''
  caption.classList.remove('on')
  requestAnimationFrame(() => requestAnimationFrame(() => caption.classList.add('on')))
}

window.addEventListener('resize', layout)
layout()
desktop?.onStreamMessage(render)

document.addEventListener('keydown', event => {
  const action = shortcutAction(event)
  if (!OUTPUT_ACTIONS.has(action)) return
  event.preventDefault()
  desktop?.sendControl(action)
})
