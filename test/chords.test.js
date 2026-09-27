import test from 'node:test'
import assert from 'node:assert/strict'
import { chordSegments, hasChords, semitonesBetween, stripChords, transposeChord, transposeKey } from '../src/chords.js'
import { firstLine, normalizeSong, parseLyrics, searchSongs, songSlides } from '../src/songs.js'

test('splits a lyric line into chords and words', () => {
  assert.deepEqual(chordSegments('[G]Amazing [C]grace how [G]sweet'), [
    { chord: 'G', text: 'Amazing ' }, { chord: 'C', text: 'grace how ' }, { chord: 'G', text: 'sweet' }
  ])
  assert.deepEqual(chordSegments('How [D7]sweet the sound'), [{ chord: '', text: 'How ' }, { chord: 'D7', text: 'sweet the sound' }])
  assert.equal(stripChords('[G]Amazing [C/E]grace'), 'Amazing grace')
  assert.equal(hasChords('Amazing grace'), false)
  assert.equal(hasChords('[Am7]Amazing'), true)
})

test('transposes chords, slash chords and keys', () => {
  assert.equal(transposeChord('G', 2), 'A')
  assert.equal(transposeChord('C/E', 2), 'D/F#')
  assert.equal(transposeChord('Em7', -2), 'Dm7')
  assert.equal(transposeChord('G', 3), 'Bb', 'flat keys use flats')
  assert.equal(transposeChord('Bb', 2), 'C')
  assert.equal(transposeChord('Dsus4', 0), 'Dsus4')
  assert.equal(transposeKey('G', 5), 'C')
  assert.equal(semitonesBetween('G', 'A'), 2)
  assert.equal(semitonesBetween('G', 'E'), -3)
  assert.equal(semitonesBetween('', 'A'), 0)
})

test('the projector shows words only; the band gets the chords', () => {
  const song = normalizeSong({ title: 'Amazing Grace', key: 'G', lyrics: 'Verse 1\n[G]Amazing [C]grace how [G]sweet the sound\n[G]That saved a [D]wretch like me\n\n[C]\n\nChorus\nMy chains are gone' })
  const [verse, chorus] = songSlides(song)
  assert.deepEqual(verse.lines, ['Amazing grace how sweet the sound', 'That saved a wretch like me'])
  assert.equal(verse.chordLines[0], '[G]Amazing [C]grace how [G]sweet the sound')
  assert.equal(verse.key, 'G')
  assert.equal(chorus.chordLines, undefined)
  assert.deepEqual(parseLyrics(song.lyrics).map(section => section.label), ['Verse 1', 'Chorus'], '"[C]" on its own is a chord, not the chorus')
  assert.equal(firstLine(song), 'Amazing grace how sweet the sound')
  assert.deepEqual(searchSongs([song], 'amazing grace how').map(entry => entry.title), ['Amazing Grace'])
})
