// The stage display window: the live slide in large print, what comes next, the clock, the sermon timer
// and messages from the operator. Timers tick here, so the operator only sends changes.
import { formatClock, formatDuration, remaining } from './timers.js'
import { OUTPUT_ACTIONS, shortcutAction } from './shortcuts.js'
import { chordSegments, semitonesBetween, transposeChord } from './chords.js'

const $ = selector => document.querySelector(selector)
let feed = null

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

// Chords sit above the syllable they belong to, moved into the key the band is playing in.
function chordHtml(summary, chords) {
  const semitones = chords.key && summary.key ? semitonesBetween(summary.key, chords.key) : 0
  return summary.chordLines.map(line => '<div class="chord-line">' + chordSegments(line).map(segment =>
    '<span class="segment"><b>' + escapeHtml(segment.chord ? transposeChord(segment.chord, semitones) : '') + '</b><span>' + (escapeHtml(segment.text) || '&nbsp;') + '</span></span>'
  ).join('') + '</div>').join('')
}

function body(summary) {
  if (summary.chordLines && feed?.chords?.show) return chordHtml(summary, feed.chords)
  if (summary.verses) return summary.verses.map(verse => `<sup>${verse.number}</sup>${escapeHtml(verse.text)}`).join(' ')
  return (summary.lines || []).map(escapeHtml).join('<br>')
}

// Shrinks the current slide's text until it fits, like the projector does.
function fitCurrent() {
  const box = $('#currentText')
  let size = Math.round(window.innerWidth * 0.048)
  box.style.fontSize = `${size}px`
  while (size > 18 && box.scrollHeight > box.clientHeight) {
    size -= 2
    box.style.fontSize = `${size}px`
  }
}

function render(next) {
  if (!next) return
  feed = next
  const playKey = feed.chords?.show && feed.current?.key
    ? ` · key ${feed.chords.key ? transposeChord(feed.current.key, semitonesBetween(feed.current.key, feed.chords.key)) : feed.current.key}`
    : ''
  $('#currentHeading').textContent = (feed.current?.heading || '') + playKey
  $('#currentText').innerHTML = feed.current ? body(feed.current) : '<p class="waiting">Nothing on the projector.</p>'
  fitCurrent()

  $('#next').hidden = !feed.next
  if (feed.next) {
    $('#nextHeading').textContent = feed.next.kind === 'note' ? 'Next' : `Next · ${feed.next.heading}`
    $('#nextText').innerHTML = feed.next.kind === 'note' ? escapeHtml(feed.next.heading) : body(feed.next)
  }
  $('#screen').hidden = !feed.screen
  $('#screen').textContent = feed.screen || ''
  $('#message').hidden = !feed.message
  $('#message').textContent = feed.message?.text || ''
  const focus = $('#focus')
  focus.hidden = !feed.focus
  focus.className = `focus${feed.focus ? ` ${feed.focus.kind}` : ''}`
  if (feed.focus?.kind === 'message') {
    $('#focusLabel').textContent = 'Message from the operator'
    $('#focusValue').textContent = feed.focus.text
  } else if (feed.focus?.kind === 'timer') {
    $('#focusLabel').textContent = feed.focus.timer.label || 'Sermon'
    $('#focusValue').textContent = ''
  }
  tick()
}

function tick() {
  $('#clock').textContent = formatClock()
  const timer = feed?.timer
  $('#timerBlock').hidden = !timer
  if (timer) {
    const now = Date.now()
    const left = timer.kind === 'countdown' ? timer.endsAt - now : null
    $('#timerLabel').textContent = timer.kind === 'countdown' ? `${timer.label || 'Sermon'} · time left` : `${timer.label || 'Sermon'} · elapsed`
    $('#timer').textContent = timer.kind === 'countdown' ? formatDuration(left) : formatDuration(now - timer.startedAt)
    $('#timer').classList.toggle('over', left !== null && left < 0)
    $('#timer').classList.toggle('warning', left !== null && left >= 0 && left < 5 * 60_000)
    if (feed?.focus?.kind === 'timer') {
      $('#focusValue').textContent = timer.kind === 'countdown' ? formatDuration(left) : formatDuration(now - timer.startedAt)
      $('#focusValue').classList.toggle('over', left !== null && left < 0)
      $('#focusValue').classList.toggle('warning', left !== null && left >= 0 && left < 5 * 60_000)
    }
  }
  $('#countdownBlock').hidden = !feed?.countdown
  if (feed?.countdown) $('#countdown').textContent = formatDuration(remaining(feed.countdown.endsAt))
}

tick()
setInterval(tick, 250)
window.addEventListener('resize', fitCurrent)
window.spokenWordDesktop?.onStageMessage?.(render)
document.addEventListener('dblclick', () => window.spokenWordDesktop?.toggleFullscreen())
document.addEventListener('keydown', event => {
  const action = shortcutAction(event)
  if (!OUTPUT_ACTIONS.has(action)) return
  event.preventDefault()
  window.spokenWordDesktop?.sendControl(action)
})
