// Messages between the operator window and the projector window.
const CHANNEL = 'spoken-word-presenter'
export const CURRENT_PAYLOAD_KEY = 'spoken-word-current'
const channel = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL) : null
const desktop = window.spokenWordDesktop

export function openOutput(displayId) {
  if (desktop?.isDesktop) return desktop.openOutput(displayId)
  return window.open('./output.html', 'spoken-word-output', 'popup=yes,width=1280,height=720')
}

export function sendToOutput(payload) {
  try { localStorage.setItem(CURRENT_PAYLOAD_KEY, JSON.stringify(payload)) } catch {}
  if (desktop?.isDesktop) desktop.sendToOutput(payload)
  else channel?.postMessage({ payload })
}

// Keyboard shortcuts pressed while the projector window has focus.
export function onOutputControl(callback) {
  if (desktop?.isDesktop) return desktop.onControl(callback)
  const listener = event => { if (event.data?.control) callback(event.data.control) }
  channel?.addEventListener('message', listener)
  return () => channel?.removeEventListener('message', listener)
}
