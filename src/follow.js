// Follows the reader or the singing: listens for the words of the slide on screen and the next one, and moves on
// when the next verse or line begins (or the current one ends).
import { stripChords } from './chords.js'

export function normalizeWord(word) {
  return String(word).toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]/g, '')
}

export function textWords(text) {
  return String(text).split(/\s+/).map(normalizeWord).filter(Boolean)
}

export function slideWords(slide) {
  if (!slide) return []
  if (slide.kind === 'scripture') return textWords(slide.verses.map(verse => verse.text).join(' '))
  if (slide.kind === 'lyrics') return textWords(slide.lines.map(stripChords).join(' '))
  if (slide.kind === 'text') return textWords(slide.body)
  return []
}

// Two words match if they are the same, or long words differ by one letter (speech engines mishear endings).
function similar(a, b) {
  if (a === b) return true
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false
  let differences = 0
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++differences > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return true
}

// Longest run of words from `target` heard in order within `heard` (gaps allowed).
function matchedInOrder(heard, target) {
  const table = Array.from({ length: heard.length + 1 }, () => new Array(target.length + 1).fill(0))
  for (let i = 1; i <= heard.length; i++) {
    for (let j = 1; j <= target.length; j++) {
      table[i][j] = similar(heard[i - 1], target[j - 1]) ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1])
    }
  }
  return table[heard.length][target.length]
}

export class Follower {
  constructor({ minimumMatch = 3, minimumSeconds = 1.5, now = () => Date.now() } = {}) {
    this.minimumMatch = minimumMatch
    this.minimumMs = minimumSeconds * 1000
    this.now = now
    this.setTargets({ current: [], next: [] })
  }

  setTargets({ current, next }) {
    this.current = current || []
    this.next = next || []
    this.heard = []
    this.settled = ''
    this.shownAt = this.now()
  }

  // Every word the engine has heard for this slide: finished phrases plus the phrase in progress.
  vocabulary() {
    return [...new Set([...this.current, ...this.next])]
  }

  // Takes the words recognised so far in the current phrase; `final` when the phrase is complete.
  // Returns true when it is time to move to the next slide.
  hear(text, { final = false } = {}) {
    if (!this.next.length) return false
    const words = textWords(text)
    const recent = [...this.heard, ...words].slice(-10)
    if (final) this.heard = recent
    if (this.now() - this.shownAt < this.minimumMs) return false

    const nextStart = this.next.slice(0, 5)
    const needed = Math.min(this.minimumMatch, nextStart.length)
    const beganNext = matchedInOrder(recent.slice(-6), nextStart) >= needed
    const currentEnd = this.current.slice(-4)
    const endedCurrent = currentEnd.length >= this.minimumMatch && matchedInOrder(recent.slice(-5), currentEnd) >= this.minimumMatch
    return beganNext || endedCurrent
  }
}
