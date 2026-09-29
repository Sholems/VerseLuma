// Auto-follow: moving on as the reader reads or the congregation sings.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { FollowRecognizer } from '../vosk-recognition.js'
import { Follower, slideWords, textWords } from '../follow.js'
import { neighbouringVerses } from '../bible.js'

let app = null
let follower
let followRecognizer
let followKey

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    followRecognizer: { get: () => followRecognizer, set: value => { followRecognizer = value }, enumerable: true },
    updateFollow: { get: () => updateFollow, enumerable: true }
  })
}

// Auto-follow: move on as the reader reads or the congregation sings: runs where this section used to be in src/main.js.
export function setupFollow() {
  follower = new Follower()

  followRecognizer = new FollowRecognizer({
    onPhrase: (text, final) => {
      if (!app.state.followEnabled || !app.voice.listening || app.show.mode !== 'content') return
      if (follower.hear(text, { final })) app.show.step(1)
    }
  })

  followKey = ''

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
    followRecognizer.setVocabulary([])
    return
  }
  if (targets.key === followKey) return
  followKey = targets.key
  follower.setTargets(targets)
  followRecognizer.setVocabulary(follower.vocabulary())
}
