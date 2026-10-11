// The stage display window: the live slide in large print, what comes next, the clock, the sermon timer, stage
// notes and messages from the operator — each in a box placed by the current stage layout. Timers tick here, so
// the operator only sends changes.
import { formatClock, formatDuration, remaining } from './timers.js'
import { OUTPUT_ACTIONS, shortcutAction } from './shortcuts.js'
import { chordSegments, semitonesBetween, transposeChord } from './chords.js'
import { DEFAULT_STAGE_LAYOUTS, DEFAULT_TIMER_WARNINGS } from './stage-layouts.js'
import { escapeHtml } from './html.js'
import { normalizeWord } from './follow.js'

const $ = selector => document.querySelector(selector)
let feed = null
let layoutKey = ''

// Chords sit above the syllable they belong to, moved into the key the band is playing in.
function chordHtml(summary, chords) {
  const semitones = chords.key && summary.key ? semitonesBetween(summary.key, chords.key) : 0
  return summary.chordLines.map(line => '<div class="chord-line">' + chordSegments(line).map(segment =>
    '<span class="segment"><b>' + escapeHtml(segment.chord ? transposeChord(segment.chord, semitones) : '') + '</b><span>' + (escapeHtml(segment.text) || '&nbsp;') + '</span></span>'
  ).join('') + '</div>').join('')
}

function body(summary) {
  if (summary.chordLines && feed?.chords?.show) return chordHtml(summary, feed.chords)
  if (summary.verses) return readingHtml(summary.verses, feed?.reading?.word || 0)
  return (summary.lines || []).map(escapeHtml).join('<br>')
}

// Scripture word by word, so the words already read can be dimmed and the phrase being read marked. Words are
// counted the way the operator window follows the reading (punctuation-only pieces are not words).
function readingHtml(verses, position) {
  if (!position) return verses.map(verse => `<sup>${verse.number}</sup>${escapeHtml(verse.text)}`).join(' ')
  let count = 0
  return verses.map(verse => `<sup>${verse.number}</sup>` + String(verse.text).split(/(\s+)/).map(piece => {
    if (!piece.trim() || !normalizeWord(piece)) return escapeHtml(piece)
    const index = count++
    const state = index < position - 3 ? 'read' : index < position ? 'reading' : ''
    return state ? `<span class="${state}">${escapeHtml(piece)}</span>` : escapeHtml(piece)
  }).join('')).join(' ')
}

// Largest text that fits its box, starting from a size set by the box's height.
function fit(element, startRatio) {
  if (!element || element.closest('[hidden]')) return
  const region = element.closest('.region')
  const scale = Number(region?.style.getPropertyValue('--scale')) || 1
  let size = Math.max(14, Math.round((region?.clientHeight || window.innerHeight) * startRatio * scale))
  element.style.fontSize = `${size}px`
  while (size > 14 && (element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1)) {
    size -= Math.max(1, Math.round(size * 0.06))
    element.style.fontSize = `${size}px`
  }
}

function fitAll() {
  fit($('#currentText'), 0.16)
  fit($('#nextText'), 0.16)
  fit($('#message'), 0.4)
  fit($('#notesText'), 0.12)
}

// Places every box where the layout says; boxes the layout hides stay hidden.
function applyLayout(layout) {
  const key = JSON.stringify(layout)
  if (key === layoutKey) return
  layoutKey = key
  for (const element of document.querySelectorAll('[data-region]')) {
    const region = layout.regions[element.dataset.region]
    if (!region) continue
    Object.assign(element.style, { left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%` })
    element.style.setProperty('--scale', String(region.scale / 100))
    element.dataset.layoutVisible = String(region.visible)
  }
}

function showRegion(id, hasContent) {
  const element = document.querySelector(`[data-region="${id}"]`)
  element.hidden = element.dataset.layoutVisible === 'false' || !hasContent
}

function render(next) {
  if (!next) return
  feed = next
  applyLayout(feed.layout || DEFAULT_STAGE_LAYOUTS[0])
  const warnings = feed.timerWarnings || DEFAULT_TIMER_WARNINGS
  const stage = $('#stage')
  stage.style.setProperty('--warn-color', warnings.warnColor)
  stage.style.setProperty('--over-color', warnings.overColor)
  stage.classList.toggle('flash', warnings.flash)
  document.body.style.setProperty('--warn-color', warnings.warnColor)
  document.body.style.setProperty('--over-color', warnings.overColor)

  const playKey = feed.chords?.show && feed.current?.key
    ? ` · key ${feed.chords.key ? transposeChord(feed.current.key, semitonesBetween(feed.current.key, feed.chords.key)) : feed.current.key}`
    : ''
  $('#currentHeading').textContent = (feed.current?.heading || '') + playKey
  $('#currentText').innerHTML = feed.current ? body(feed.current) : '<p class="waiting">Nothing on the projector.</p>'
  $('#privateNote').hidden = !feed.privateSlide
  showRegion('current', true)

  showRegion('next', Boolean(feed.next))
  if (feed.next) {
    $('#nextHeading').textContent = feed.next.kind === 'note' ? 'Next' : `Next · ${feed.next.heading}`
    $('#nextText').innerHTML = feed.next.kind === 'note' ? escapeHtml(feed.next.heading) : body(feed.next)
  }
  showRegion('screen', Boolean(feed.screen))
  $('#screen').textContent = feed.screen || ''
  showRegion('message', Boolean(feed.message))
  $('#message').textContent = feed.message?.text || ''
  const notes = [feed.notes?.item, feed.notes?.general].filter(Boolean)
  showRegion('notes', notes.length > 0)
  $('#notesHeading').textContent = feed.notes?.item ? `Notes · ${feed.notes.itemTitle || 'this item'}` : 'Notes'
  $('#notesText').textContent = notes.join('\n\n')
  showRegion('clock', true)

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
  fitAll()
}

function tick() {
  $('#clock').textContent = formatClock()
  const timer = feed?.timer
  showRegion('timer', Boolean(timer))
  if (timer) {
    const warnMs = (feed?.timerWarnings?.warnMinutes ?? DEFAULT_TIMER_WARNINGS.warnMinutes) * 60_000
    const now = Date.now()
    const left = timer.kind === 'countdown' ? timer.endsAt - now : null
    $('#timerLabel').textContent = timer.kind === 'countdown' ? `${timer.label || 'Sermon'} · time left` : `${timer.label || 'Sermon'} · elapsed`
    $('#timer').textContent = timer.kind === 'countdown' ? formatDuration(left) : formatDuration(now - timer.startedAt)
    $('#timer').classList.toggle('over', left !== null && left < 0)
    $('#timer').classList.toggle('warning', left !== null && left >= 0 && left < warnMs)
    if (feed?.focus?.kind === 'timer') {
      $('#focusValue').textContent = timer.kind === 'countdown' ? formatDuration(left) : formatDuration(now - timer.startedAt)
      $('#focusValue').classList.toggle('over', left !== null && left < 0)
      $('#focusValue').classList.toggle('warning', left !== null && left >= 0 && left < warnMs)
    }
  }
  showRegion('countdown', Boolean(feed?.countdown))
  if (feed?.countdown) $('#countdown').textContent = formatDuration(remaining(feed.countdown.endsAt))
}

applyLayout(DEFAULT_STAGE_LAYOUTS[0])
tick()
setInterval(tick, 250)
window.addEventListener('resize', fitAll)
window.spokenWordDesktop?.onStageMessage?.(render)
document.addEventListener('dblclick', () => window.spokenWordDesktop?.toggleFullscreen())
document.addEventListener('keydown', event => {
  const action = shortcutAction(event)
  if (!OUTPUT_ACTIONS.has(action)) return
  event.preventDefault()
  window.spokenWordDesktop?.sendControl(action)
})
