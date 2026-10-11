// Auto-follow: moving on as the reader reads or the congregation sings.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { Follower, slideWords, textWords } from '../follow.js'
import { neighbouringVerses } from '../bible.js'
import { CommandGate, parseVoiceCommand } from '../voice-commands.js'

let app = null
let follower
let followKey
let commands
// Where the reader is on the live slide, shown on the stage display: { key, word } or null.
let reading = null

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    hearFollowTranscript: { get: () => hearFollowTranscript, enumerable: true },
    updateFollow: { get: () => updateFollow, enumerable: true },
    readingPosition: { get: () => () => reading, enumerable: true }
  })
}

// Auto-follow: move on as the reader reads or the congregation sings: runs where this section used to be in src/main.js.
export function setupFollow() {
  follower = new Follower()
  followKey = ''
  commands = new CommandGate()

  app.$('#followToggle').addEventListener('click', () => {
    app.state.followEnabled = !app.state.followEnabled
    localStorage.setItem('spoken-word-follow', app.state.followEnabled ? '1' : '')
    updateFollow()
    app.showToast(app.state.followEnabled
      ? (app.voice.listening ? 'Auto-follow is on: slides move on as they are read or sung.' : 'Auto-follow will start when you click Start listening.')
      : 'Auto-follow is off.')
  })

  app.voice.initialize()
}

function hearFollowTranscript(text, final = false) {
  if (!app.voice.listening || app.show.mode !== 'content' || !app.show.live) return
  // Spoken navigation works whenever a passage is live; it does not need Auto-follow.
  if (final && hearCommand(text)) return
  if (!app.state.followEnabled) return
  const moved = follower.hear(text, { final })
  if (moved) app.show.step(1)
  else showReading()
}

// "Read on", "next verse", "previous verse": moves the live passage, and says so in the voice log.
function hearCommand(text) {
  if (app.show.live.kind !== 'scripture') return false
  const command = parseVoiceCommand(text)
  if (!command || !commands.allow()) return false
  const moved = app.show.step(command.action === 'next' ? 1 : -1)
  app.voiceCommandHeard?.(text, command, moved)
  return true
}

// Sends the reading position to the stage display when it moves.
function showReading() {
  const word = follower.position
  const key = followKey
  if (!key || (reading?.key === key && reading.word === word)) return
  reading = word ? { key, word } : null
  app.sendStage()
}

function followTargets() {
  const live = app.show.live
  const slide = app.show.liveSlide
  if (!live || !slide || !['scripture', 'lyrics'].includes(slide.kind)) return null
  const following = live.slides[live.index + 1]
  let next = slideWords(following)
  // At the end of a passage, listen for the next verse of the chapter, which reading on will add.
  if (!following && live.kind === 'scripture') next = textWords(neighbouringVerses(live.parsed, 1, 1, live.translation)[0]?.text || '')
  return { key: `${live.key}|${live.index}`, current: slideWords(slide), next }
}

function updateFollow() {
  const active = app.state.followEnabled && app.voice.listening && app.show.mode === 'content'
  const targets = active ? followTargets() : null
  app.$('#followToggle').classList.toggle('active', app.state.followEnabled)
  app.$('#followToggle').title = app.state.followEnabled
    ? (app.voice.listening ? 'Following: slides move on as they are read or sung. Click to stop.' : 'Auto-follow is on and starts when you Start listening.')
    : 'Move to the next verse or line automatically as it is read or sung (needs Start listening)'
  if (!targets) {
    followKey = ''
    if (reading) {
      reading = null
      app.sendStage()
    }
    return
  }
  if (targets.key === followKey) return
  followKey = targets.key
  reading = null
  follower.setTargets(targets)
}
