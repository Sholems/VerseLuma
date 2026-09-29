// Toast notifications along the bottom of the operator window.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { escapeHtml } from '../html.js'

let app = null
let toastTimer

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    showToast: { get: () => showToast, enumerable: true }
  })
}

// Toast notifications: runs where this section used to be in src/main.js.
export function setupToast() {
  toastTimer = null
}

function showToast(message, { actions = [], duration = 6000 } = {}) {
  const toast = app.$('#toast')
  clearTimeout(toastTimer)
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${actions.map((action, index) => `<button type="button" class="link-button" data-toast-action="${index}">${escapeHtml(action.label)}</button>`).join('')}<button type="button" class="icon-button small" data-toast-close aria-label="Dismiss">×</button>`
  toast.hidden = false
  toast.onclick = event => {
    const index = event.target.closest('[data-toast-action]')?.dataset.toastAction
    if (index !== undefined) actions[Number(index)].run()
    if (index !== undefined || event.target.closest('[data-toast-close]')) toast.hidden = true
  }
  if (duration) toastTimer = setTimeout(() => { toast.hidden = true }, duration)
}
