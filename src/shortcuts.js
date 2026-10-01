// Keyboard shortcuts for running a service without the mouse.
export const SHORTCUTS = [
  { keys: ['Enter'], action: 'go-live', label: 'Send the preview to the projector' },
  { keys: ['→', '↓', 'Space', 'Page Down'], action: 'next', label: 'Next slide on the projector' },
  { keys: ['←', '↑', 'Page Up'], action: 'previous', label: 'Previous slide on the projector' },
  { keys: ['Ctrl + ↓', 'Ctrl + ↑'], action: 'next-item', label: 'Preview the next or previous item in the service' },
  { keys: ['B'], action: 'black', label: 'Black screen (press again to return)' },
  { keys: ['C'], action: 'clear', label: 'Clear text, keep the background' },
  { keys: ['L'], action: 'logo', label: 'Logo screen' },
  { keys: ['G'], action: 'lower-third', label: 'Show or hide the livestream caption' },
  { keys: ['T'], action: 'lt-take', label: 'Livestream: take the lower third waiting in Preview' },
  { keys: ['N'], action: 'lt-next', label: 'Livestream: take the next graphic in the rundown' },
  { keys: ['H'], action: 'lt-clear', label: 'Livestream: hide the name or message graphic' },
  { keys: ['1–9', '0'], action: 'section', label: 'Songs: jump to verse 1–9, or 0 for the chorus' },
  { keys: ['Shift + C', 'B', 'P', 'T', 'E'], action: 'section', label: 'Songs: jump to the chorus, bridge, pre-chorus, tag or ending' },
  { keys: ['Ctrl + F', '/'], action: 'search', label: 'Search for a passage' },
  { keys: ['Ctrl + Z'], action: 'undo-live', label: 'Undo the last Go live: put back what was on the projector before' },
  { keys: ['Ctrl + K'], action: 'palette', label: 'Search everything: scripture, songs, services, slides and announcements' },
  { keys: ['Esc'], action: 'cancel', label: 'Cancel the countdown or close this panel' },
  { keys: ['?'], action: 'help', label: 'Show keyboard shortcuts' }
]

export const OUTPUT_ACTIONS = new Set(['next', 'previous', 'black', 'clear', 'logo'])

function isTypingElement(element) {
  if (!element) return false
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true
}

// A key counts as typing when it is aimed at a text box, or when a text box has the focus (some keys arrive
// addressed to the page itself).
function isTypingTarget(target) {
  return isTypingElement(target) || isTypingElement(target?.ownerDocument?.activeElement)
}

export function shortcutAction(event) {
  const { key } = event
  const command = event.ctrlKey || event.metaKey
  if (command && key.toLowerCase() === 'f') return 'search'
  if (key === 'Escape') return 'cancel'
  if (event.altKey || isTypingTarget(event.target)) return null
  if (command && key === 'ArrowDown') return 'next-item'
  if (command && key === 'ArrowUp') return 'previous-item'
  if (command && !event.shiftKey && key.toLowerCase() === 'z') return 'undo-live'
  if (command) return null

  switch (key) {
    case 'Enter': return 'go-live'
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': return 'next'
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': return 'previous'
    case 'b': case 'B': return 'black'
    case 'c': case 'C': return 'clear'
    case 'l': case 'L': return 'logo'
    case 'g': case 'G': return 'lower-third'
    case 't': return 'lt-take'
    case 'n': case 'N': return 'lt-next'
    case 'h': case 'H': return 'lt-clear'
    case '/': return 'search'
    case '?': return 'help'
    default: return null
  }
}

const SHIFT_SECTIONS = { C: 'Chorus', B: 'Bridge', P: 'Pre-Chorus', T: 'Tag', E: 'Ending' }

// The song section a key jumps to: 1–9 for verses, 0 for the chorus, Shift and a letter for the other sections.
export function sectionShortcut(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return null
  if (/^[1-9]$/.test(event.key) && !event.shiftKey) return `Verse ${event.key}`
  if (event.key === '0' && !event.shiftKey) return 'Chorus'
  if (event.shiftKey) return SHIFT_SECTIONS[event.key.toUpperCase()] || null
  return null
}
