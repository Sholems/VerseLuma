import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSong, songSlides } from '../src/songs.js'
import { normalizeStyle } from '../src/look.js'
import { captionParts } from '../src/lower-third/settings.js'

const hymn = normalizeSong({
  title: 'Blessed Assurance', author: 'Fanny Crosby', number: '245', tune: 'ASSURANCE', repeatChorus: true,
  lyrics: 'Verse 1\nBlessed assurance, Jesus is mine\n\nChorus\nThis is my story, this is my song\n\nVerse 2\nPerfect submission\n\nVerse 3\nPerfect submission, all is at rest'
})

test('a hymn can sing its refrain after every verse', () => {
  assert.deepEqual(songSlides(hymn).map(slide => slide.section), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Verse 3', 'Chorus'])
  assert.equal(songSlides({ ...hymn, repeatChorus: false }).length, 4)
})

test('song slides carry what formatting needs', () => {
  const slides = songSlides(hymn)
  assert.equal(slides[0].hymnNumber, '245')
  assert.equal(slides[0].tune, 'ASSURANCE')
  assert.equal(slides[0].next, 'This is my story, this is my song')
  assert.equal(slides[1].chorus, true)
  assert.equal(slides.at(-1).last, true)
  assert.equal(normalizeSong({ number: ' 1234567890123 ' }).number, '1234567890')
})

test('song format options are kept', () => {
  const style = normalizeStyle({ songFormat: 'hymnbook', chorusHighlight: true, sectionBadge: true, nextLine: true, repeatMarks: false, amenEnding: true })
  assert.deepEqual([style.songFormat, style.chorusHighlight, style.sectionBadge, style.nextLine, style.repeatMarks, style.amenEnding], ['hymnbook', true, true, true, false, true])
  assert.equal(normalizeStyle({ songFormat: 'nonsense' }).songFormat, 'standard')
})

test('the livestream shows the hymn number with the title', () => {
  const parts = captionParts({ mode: 'content', slide: songSlides(hymn)[0] })
  assert.equal(parts.title, 'Hymn 245 · Blessed Assurance')
})

test('seasonal one-click styles set background, Scripture layout and song format together', async () => {
  const { STYLE_PACKS, applyStylePack } = await import('../src/text-presets.js')
  const { BUILT_IN_BACKGROUNDS } = await import('../src/look.js')
  for (const id of ['easter-sunrise', 'pentecost-fire', 'christmas-night', 'living-water', 'cathedral', 'youth-night', 'comfort']) {
    const pack = STYLE_PACKS.find(entry => entry.id === id)
    assert.ok(pack, id)
    assert.ok(BUILT_IN_BACKGROUNDS.some(background => background.id === pack.backgroundId), id + ' background')
  }
  const cathedral = applyStylePack(normalizeStyle({}), 'cathedral')
  assert.deepEqual([cathedral.backgroundId, cathedral.scriptureLayout, cathedral.songFormat, cathedral.amenEnding], ['motion-glass', 'verses', 'hymnbook', true])
  const back = applyStylePack(cathedral, 'royal')
  assert.deepEqual([back.scriptureLayout, back.songFormat, back.amenEnding], ['standard', 'standard', false])
})
