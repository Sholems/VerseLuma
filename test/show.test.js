import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSlides, findSlideForVerse } from '../src/slides.js'
import { ShowController } from '../src/show-controller.js'
import { shortcutAction } from '../src/shortcuts.js'
import { BUILT_IN_BACKGROUNDS, DEFAULT_STYLE, normalizeStyle, resolveBackground, resolveStyleColor, resolveTextColor } from '../src/look.js'
import { getPassage } from '../src/bible.js'
import { parseReference } from '../src/reference-parser.js'

const romans8 = parseReference('Romans 8')
const romans8Verses = getPassage(romans8)

test('splits a long chapter into readable slides instead of one crowded screen', () => {
  const slides = buildSlides(romans8, romans8Verses)
  assert.ok(slides.length >= 13, `${slides.length} slides`)
  assert.equal(slides[0].reference.startsWith('Romans 8:1'), true)
  assert.equal(slides.flatMap(slide => slide.verses).length, 39)
  for (const slide of slides) {
    const length = slide.verses.reduce((sum, verse) => sum + verse.text.length, 0)
    assert.ok(slide.verses.length === 1 || length <= 300, `${slide.reference} has ${length} characters`)
  }
})

test('honours a fixed number of verses per slide', () => {
  const slides = buildSlides(romans8, romans8Verses, { versesPerSlide: '2' })
  assert.equal(slides.length, 20)
  assert.equal(slides[0].reference, 'Romans 8:1–2')
  assert.equal(slides.at(-1).reference, 'Romans 8:39')
  assert.equal(findSlideForVerse(slides, 28), 13)
})

test('a single verse is a single slide', () => {
  const parsed = parseReference('John 3:16')
  const slides = buildSlides(parsed, getPassage(parsed))
  assert.deepEqual(slides.map(slide => slide.reference), ['John 3:16'])
})

test('preview, go live and step through slides', () => {
  const changes = []
  const show = new ShowController({ versesPerSlide: '1', onChange: change => changes.push(change) })
  assert.equal(show.goLive(), false)
  show.setScripture(romans8, romans8Verses)
  show.selectPreviewSlide(27)
  assert.equal(show.previewSlide.reference, 'Romans 8:28')
  assert.equal(show.liveSlide, null)

  show.goLive()
  assert.equal(show.mode, 'content')
  assert.equal(show.liveSlide.reference, 'Romans 8:28')
  show.step(1)
  assert.equal(show.liveSlide.reference, 'Romans 8:29')
  assert.equal(show.previewSlide.reference, 'Romans 8:29', 'preview follows the live passage')
  show.step(-100)
  assert.equal(show.liveSlide.reference, 'Romans 8:1')
  assert.equal(show.step(-1), false)
  assert.deepEqual(changes, ['preview', 'preview', 'live', 'live', 'live'])
})

test('a new preview does not disturb what is live', () => {
  const show = new ShowController()
  show.setScripture(romans8, romans8Verses)
  show.goLive()
  const john = parseReference('John 3:16')
  show.setScripture(john, getPassage(john))
  assert.equal(show.liveSlide.reference.startsWith('Romans 8:1'), true)
  assert.equal(show.previewSlide.reference, 'John 3:16')
  show.step(1)
  assert.equal(show.previewSlide.reference, 'John 3:16')
})

test('black, clear and logo toggle back to the live slide', () => {
  const show = new ShowController()
  assert.equal(show.mode, 'clear')
  show.toggleMode('logo')
  assert.equal(show.mode, 'logo')
  show.toggleMode('logo')
  assert.equal(show.mode, 'clear', 'nothing is live, so the screen stays clear')

  show.setScripture(romans8, romans8Verses)
  show.goLive()
  show.toggleMode('black')
  assert.equal(show.mode, 'black')
  show.toggleMode('clear')
  assert.equal(show.mode, 'clear')
  show.toggleMode('clear')
  assert.equal(show.mode, 'content')
})

test('changing verses per slide keeps the same verse on screen', () => {
  const show = new ShowController({ versesPerSlide: '1' })
  show.setScripture(romans8, romans8Verses)
  show.goLive(27)
  show.setVersesPerSlide('3')
  assert.equal(show.liveSlide.reference, 'Romans 8:28–30')
})

const key = (key, extra = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, target: { tagName: 'BODY' }, ...extra })

test('maps presentation keys to actions and leaves typing alone', () => {
  assert.equal(shortcutAction(key('Enter')), 'go-live')
  assert.equal(shortcutAction(key('ArrowRight')), 'next')
  assert.equal(shortcutAction(key(' ')), 'next')
  assert.equal(shortcutAction(key('PageUp')), 'previous')
  assert.equal(shortcutAction(key('b')), 'black')
  assert.equal(shortcutAction(key('C')), 'clear')
  assert.equal(shortcutAction(key('l')), 'logo')
  assert.equal(shortcutAction(key('?')), 'help')
  assert.equal(shortcutAction(key('f', { ctrlKey: true })), 'search')
  assert.equal(shortcutAction(key('b', { target: { tagName: 'INPUT' } })), null)
  assert.equal(shortcutAction(key('Enter', { target: { tagName: 'INPUT' } })), null)
  assert.equal(shortcutAction(key('Escape', { target: { tagName: 'INPUT' } })), 'cancel')
  assert.equal(shortcutAction(key('b', { ctrlKey: true })), null)
  assert.equal(shortcutAction(key('ArrowDown', { ctrlKey: true })), 'next-item')
  assert.equal(shortcutAction(key('ArrowUp', { ctrlKey: true })), 'previous-item')
  assert.equal(shortcutAction(key('ArrowDown', { ctrlKey: true, target: { tagName: 'TEXTAREA' } })), null)
  const activeInput = { tagName: 'INPUT' }
  assert.equal(shortcutAction(key('b', { target: { tagName: 'BODY', ownerDocument: { activeElement: activeInput } } })), null)
})

test('normalizes saved style settings and migrates the old theme choice', () => {
  assert.deepEqual(normalizeStyle(undefined), DEFAULT_STYLE)
  assert.equal(normalizeStyle({}, { legacyTheme: 'warm' }).backgroundId, 'parchment')
  const style = normalizeStyle({ size: 999, effect: 'sparkle', align: 'left', versesPerSlide: 2, verseNumbers: false, dim: -5 })
  assert.equal(style.size, 140)
  assert.equal(style.effect, 'shadow')
  assert.equal(style.align, 'left')
  assert.equal(style.versesPerSlide, '2')
  assert.equal(style.verseNumbers, false)
  assert.equal(style.dim, 0)
  assert.equal(style.referenceColor, 'auto')
  assert.equal(style.outlineSize, 4)
  assert.equal(style.outlineColor, '#000000')
  assert.equal(style.shadowBlur, 20)
  assert.equal(style.shadowDistance, 8)
  assert.equal(style.shadowAngle, 90)
  assert.equal(style.shadowOpacity, 70)
  assert.equal(normalizeStyle({ referenceColor: '#12abEF', titleColor: 'not-a-colour' }).referenceColor, '#12abef')
  assert.equal(normalizeStyle({ referenceColor: '#12abEF', titleColor: 'not-a-colour' }).titleColor, 'auto')
  assert.equal(normalizeStyle({ headingFont: 'garamond' }).headingFont, 'garamond')
})

test('bounds advanced outline and shadow controls', () => {
  const style = normalizeStyle({
    outlineSize: 99,
    outlineColor: '#ABCDEF',
    outlineOpacity: -10,
    shadowBlur: 99,
    shadowDistance: -3,
    shadowAngle: 999,
    shadowColor: 'not-a-colour',
    shadowOpacity: 150
  })
  assert.equal(style.outlineSize, 12)
  assert.equal(style.outlineColor, '#abcdef')
  assert.equal(style.outlineOpacity, 0)
  assert.equal(style.shadowBlur, 40)
  assert.equal(style.shadowDistance, 0)
  assert.equal(style.shadowAngle, 360)
  assert.equal(style.shadowColor, '#000000')
  assert.equal(style.shadowOpacity, 100)
})

test('resolves backgrounds and text colour', () => {
  assert.equal(resolveBackground('missing').id, BUILT_IN_BACKGROUNDS[0].id)
  const picture = { id: 'media:abc.jpg', name: 'Cross', kind: 'image', url: 'sw-media://backgrounds/abc.jpg', text: '#ffffff' }
  assert.equal(resolveBackground('media:abc.jpg', [picture]), picture)
  const parchment = resolveBackground('parchment')
  assert.equal(resolveTextColor(DEFAULT_STYLE, parchment), '#2d2214')
  assert.equal(resolveTextColor({ ...DEFAULT_STYLE, textColor: 'gold' }, parchment), '#f2cf78')
  assert.equal(resolveStyleColor('#23aabb', parchment), '#23aabb')
  assert.equal(resolveStyleColor('auto', parchment), '#2d2214')
})

test('songs and text slides preview and go live like scripture', async () => {
  const { songItem, textItem } = await import('../src/show-controller.js')
  const show = new ShowController()
  const song = { id: 'song-1', title: 'Amazing Grace', updatedAt: '1', lyrics: 'Verse 1\nAmazing grace\n\nChorus\nMy chains are gone\n\nVerse 2\nTwas grace\n\nChorus' }
  show.setPreview(songItem(song))
  assert.deepEqual(show.preview.slides.map(slide => slide.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  show.goLive(1)
  assert.equal(show.liveSlide.lines[0], 'My chains are gone')
  show.step(10)
  assert.equal(show.liveSlide.label, 'Chorus')
  assert.equal(show.step(1), false, 'songs do not read on past their last slide')

  show.refreshItem(item => item.songId === 'song-1', () => songItem({ ...song, updatedAt: '2', lyrics: 'Verse 1\nAmazing grace, edited' }))
  assert.equal(show.liveSlide.lines[0], 'Amazing grace, edited')

  const announcement = textItem({ id: 'text-1', title: 'Welcome', body: 'Welcome to church\n\nPlease switch off your phones' })
  show.setPreview(announcement)
  assert.equal(show.preview.slides.length, 2)
  assert.equal(show.previewIsLive(), false)
})
