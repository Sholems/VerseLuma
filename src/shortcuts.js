// Keyboard shortcuts for running a service without the mouse.
export const SHORTCUTS = [
  { keys: ['Enter'], action: 'go-live', label: 'Send the preview to the projector' },
  { keys: ['→', '↓', 'Space', 'Page Down'], action: 'next', label: 'Next slide on the projector' },
  { keys: ['←', '↑', 'Page Up'], action: 'previous', label: 'Previous slide on the projector' },
  { keys: ['Ctrl + ↓', 'Ctrl + ↑'], action: 'next-item', label: 'Preview the next or previous item in the service' },
  { keys: ['B'], action: 'black', label: 'Black screen (press again to return)' },
  { keys: ['C'], action: 'clear', label: 'Clear text, keep the background' },
  { keys: ['L'], action: 'logo', label: 'Logo screen' },
  { keys: ['Ctrl + F', '/'], action: 'search', label: 'Search for a passage' },
  { keys: ['Esc'], action: 'cancel', label: 'Cancel the countdown or close this panel' },
  { keys: ['?'], action: 'help', label: 'Show keyboard shortcuts' }
]

export const OUTPUT_ACTIONS = new Set(['next', 'previous', 'black', 'clear', 'logo'])

function isTypingTarget(target) {
  if (!target) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true
}

export function shortcutAction(event) {
  const { key } = event
  const command = event.ctrlKey || event.metaKey
  if (command && key.toLowerCase() === 'f') return 'search'
  if (key === 'Escape') return 'cancel'
  if (event.altKey || isTypingTarget(event.target)) return null
  if (command && key === 'ArrowDown') return 'next-item'
  if (command && key === 'ArrowUp') return 'previous-item'
  if (command) return null

  switch (key) {
    case 'Enter': return 'go-live'
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': return 'next'
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': return 'previous'
    case 'b': case 'B': return 'black'
    case 'c': case 'C': return 'clear'
    case 'l': case 'L': return 'logo'
    case '/': return 'search'
    case '?': return 'help'
    default: return null
  }
}
