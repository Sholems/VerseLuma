// MIDI controllers (a pad controller, a keyboard, a MIDI Stream Deck profile): each operator action can be given a
// note or a controller button with "Learn", then that button runs it. Set up in Lower thirds → Controllers.
import { escapeHtml } from '../html.js'

const STORAGE_KEY = 'spoken-word-midi'

export const MIDI_ACTIONS = [
  ['go-live', 'Go live (send the preview)'],
  ['next', 'Next slide'],
  ['previous', 'Previous slide'],
  ['next-item', 'Next service item'],
  ['previous-item', 'Previous service item'],
  ['black', 'Black screen'],
  ['clear', 'Clear text'],
  ['logo', 'Logo screen'],
  ['lower-third', 'Livestream caption on or off'],
  ['lt-take', 'Lower third: Take'],
  ['lt-next', 'Lower third: Next graphic'],
  ['lt-clear', 'Lower third: Hide graphic'],
  ['lt-take-caption', 'Lower third: Take caption']
]
const ACTION_IDS = MIDI_ACTIONS.map(([id]) => id)

let app = null
let access = null
let learning = null
let onChange = () => {}

export function register(context) {
  app = context
  Object.defineProperties(app, {
    midiSection: { get: () => midiSection, enumerable: true },
    bindMidiSection: { get: () => bindMidiSection, enumerable: true }
  })
}

// "note:1:60" (a note on channel 1) or "cc:1:20" (controller 20 on channel 1).
export function midiSignal(data) {
  const [status, number, value] = data
  const type = status & 0xf0
  const channel = (status & 0x0f) + 1
  if (type === 0x90 && value > 0) return `note:${channel}:${number}`
  if (type === 0xb0 && value >= 64) return `cc:${channel}:${number}`
  return null
}

export function describeSignal(signal) {
  const [type, channel, number] = String(signal).split(':')
  if (type === 'note') return `Note ${number} (channel ${channel})`
  if (type === 'cc') return `Button CC ${number} (channel ${channel})`
  return 'Not set'
}

export function normalizeMidiMap(value) {
  const map = {}
  const input = value && typeof value === 'object' ? value : {}
  for (const id of ACTION_IDS) if (/^(note|cc):\d{1,2}:\d{1,3}$/.test(String(input[id] || ''))) map[id] = input[id]
  return map
}

function readMap() {
  try { return normalizeMidiMap(JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch { return {} }
}

function saveMap(map) {
  app.state.midiMap = normalizeMidiMap(map)
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(app.state.midiMap)) } catch {}
  onChange()
}

// Controllers can be plugged in at any time; listen to all of them.
function listen() {
  if (!access) return
  for (const input of access.inputs.values()) input.onmidimessage = event => received(event.data)
}

function received(data) {
  const signal = midiSignal(data)
  if (!signal) return
  if (learning) {
    const map = { ...app.state.midiMap }
    // One button, one action: learning a button takes it away from any other action.
    for (const [id, bound] of Object.entries(map)) if (bound === signal) delete map[id]
    map[learning] = signal
    learning = null
    saveMap(map)
    return
  }
  const action = Object.entries(app.state.midiMap).find(([, bound]) => bound === signal)?.[0]
  if (action) app.runAction(action)
}

export async function setupMidi() {
  app.state.midiMap = readMap()
  if (!navigator.requestMIDIAccess) return
  try {
    access = await navigator.requestMIDIAccess({ sysex: false })
    access.onstatechange = () => {
      listen()
      onChange()
    }
    listen()
  } catch {
    access = null
  }
}

function deviceNames() {
  return access ? [...access.inputs.values()].map(input => input.name).filter(Boolean) : []
}

// The Controllers section of the Lower thirds dialog.
function midiSection() {
  const devices = deviceNames()
  return `<section class="lt-section"><h3 class="dialog-section">MIDI controller</h3>
    <p class="hint first">${access ? (devices.length ? `Connected: ${escapeHtml(devices.join(', '))}.` : 'No MIDI controller is plugged in.') : 'MIDI is not available on this computer.'} Press Learn, then the button on your controller.</p>
    <div class="midi-map">${MIDI_ACTIONS.map(([id, label]) => `<div class="midi-row"><span>${escapeHtml(label)}</span><small>${learning === id ? 'Press a button on the controller…' : escapeHtml(describeSignal(app.state.midiMap[id]))}</small><button type="button" class="button" data-midi-learn="${id}"${access ? '' : ' disabled'}>${learning === id ? 'Cancel' : 'Learn'}</button>${app.state.midiMap[id] ? `<button type="button" class="icon-button small" data-midi-clear="${id}" aria-label="Clear">×</button>` : '<span></span>'}</div>`).join('')}</div>
  </section>`
}

// rerender: redraws the dialog when a button is learned or a controller comes or goes.
function bindMidiSection(container, rerender) {
  onChange = rerender
  container.addEventListener('click', event => {
    const learn = event.target.closest('[data-midi-learn]')?.dataset.midiLearn
    const clear = event.target.closest('[data-midi-clear]')?.dataset.midiClear
    if (learn) {
      learning = learning === learn ? null : learn
      rerender()
    }
    if (clear) {
      const map = { ...app.state.midiMap }
      delete map[clear]
      saveMap(map)
    }
  })
}
