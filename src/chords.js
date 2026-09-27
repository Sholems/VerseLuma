// Chords written in lyrics as [G]Amazing [C]grace (the ChordPro style): hidden on the projector, shown above
// the words on the stage display for the band, in any key.
const CHORD = /\[([A-G][#b]?[^\]\s]{0,12}(?:\/[A-G][#b]?)?)\]/g
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'])

export function hasChords(text) {
  CHORD.lastIndex = 0
  return CHORD.test(String(text))
}

export function stripChords(line) {
  return String(line).replace(CHORD, '').replace(/ {2,}/g, ' ').trim()
}

// "[G]Amazing [C]grace" → [{ chord: 'G', text: 'Amazing ' }, { chord: 'C', text: 'grace' }]
export function chordSegments(line) {
  const segments = []
  let last = 0
  let chord = ''
  for (const match of String(line).matchAll(CHORD)) {
    if (match.index > last || chord) segments.push({ chord, text: line.slice(last, match.index) })
    chord = match[1]
    last = match.index + match[0].length
  }
  segments.push({ chord, text: line.slice(last) })
  return segments.filter(segment => segment.chord || segment.text)
}

function noteIndex(note) {
  const index = SHARPS.indexOf(note)
  return index !== -1 ? index : FLATS.indexOf(note)
}

function shiftNote(note, semitones, useFlats) {
  const index = noteIndex(note)
  if (index === -1) return note
  const shifted = (index + semitones + 120) % 12
  return (useFlats ? FLATS : SHARPS)[shifted]
}

// Moves a chord (including slash chords like G/B and suffixes like m7, sus4, add9) by some semitones.
export function transposeChord(chord, semitones, { flats } = {}) {
  if (!semitones) return chord
  const match = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(chord)
  if (!match) return chord
  const [, root, quality, bass] = match
  const useFlats = flats ?? (root.includes('b') || FLAT_KEYS.has(shiftNote(root, semitones, true) + (quality.startsWith('m') && !quality.startsWith('maj') ? 'm' : '')))
  return `${shiftNote(root, semitones, useFlats)}${quality}${bass ? `/${shiftNote(bass, semitones, useFlats)}` : ''}`
}

export function transposeKey(key, semitones) {
  return key ? transposeChord(key, semitones) : ''
}

// Semitones between two keys, choosing the smaller move (up to 6 either way).
export function semitonesBetween(fromKey, toKey) {
  const from = noteIndex(/^[A-G][#b]?/.exec(fromKey || '')?.[0])
  const to = noteIndex(/^[A-G][#b]?/.exec(toKey || '')?.[0])
  if (from === -1 || to === -1) return 0
  const difference = (to - from + 12) % 12
  return difference > 6 ? difference - 12 : difference
}
