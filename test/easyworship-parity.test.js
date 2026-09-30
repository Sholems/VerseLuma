import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangementCodes, normalizeSong, parseArrangement, songSectionLabels, songSlides } from '../src/songs.js'
import { lookIdFor, newLook, normalizeLooks, styleForLook } from '../src/looks.js'
import { DEFAULT_STYLE } from '../src/look.js'
import { logSongUse, normalizeUsage, usageCsv, usageReport } from '../src/song-usage.js'
import { captionFor, normalizeStreamSettings } from '../src/stream-settings.js'
import { runSheetHtml, songSheetsHtml, usageReportHtml } from '../src/print-sheets.js'
import { sectionShortcut } from '../src/shortcuts.js'

const song = normalizeSong({
  id: 'song-1',
  title: 'Test Song',
  key: 'G',
  ccli: '1234567',
  lyrics: ['Verse 1', '[G]Amazing [C]grace', 'How sweet', '', 'Chorus', '[D]My chains are gone', '', 'Verse 2', 'Second verse', '', 'Bridge', 'Bridge line'].join('\n')
})

test('reads song orders written as codes or names', () => {
  assert.deepEqual(parseArrangement('V1 C V2 C B C'), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Bridge', 'Chorus'])
  assert.deepEqual(parseArrangement('Verse 2, pre-chorus, Chorus 2, tag, E'), ['Verse 2', 'Pre-Chorus', 'Chorus 2', 'Tag', 'Ending'])
  assert.deepEqual(parseArrangement('v c'), ['Verse 1', 'Chorus'])
  assert.equal(arrangementCodes(['Verse 1', 'Chorus', 'Pre-Chorus', 'Bridge', 'Chorus 2']), 'V1 C P B C2')
  assert.deepEqual(parseArrangement(''), [])
})

test('sings a song in the order its arrangement gives', () => {
  assert.deepEqual(songSectionLabels(song), ['Verse 1', 'Chorus', 'Verse 2', 'Bridge'])
  assert.deepEqual(songSlides(song).map(slide => slide.section), ['Verse 1', 'Chorus', 'Verse 2', 'Bridge'])
  const arranged = songSlides(song, { arrangement: parseArrangement('V1 C V2 C B C C') })
  assert.deepEqual(arranged.map(slide => slide.section), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Bridge', 'Chorus', 'Chorus'])
  assert.deepEqual(arranged.map(slide => slide.index), [0, 1, 2, 3, 4, 5, 6])
  // Sections the song does not have are skipped; an order with none of its sections falls back to the written order.
  assert.deepEqual(songSlides(song, { arrangement: ['Verse 1', 'Tag', 'Chorus'] }).map(slide => slide.section), ['Verse 1', 'Chorus'])
  assert.equal(songSlides(song, { arrangement: ['Tag'] }).length, 4)
  // A song keeps its usual order.
  assert.deepEqual(songSlides(normalizeSong({ ...song, arrangement: 'C V1' })).map(slide => slide.section), ['Chorus', 'Verse 1'])
})

test('jumps to song sections with number keys and Shift letters, but not while typing', () => {
  const key = (value, extra = {}) => ({ key: value, target: { tagName: 'BODY' }, ...extra })
  assert.equal(sectionShortcut(key('2')), 'Verse 2')
  assert.equal(sectionShortcut(key('0')), 'Chorus')
  assert.equal(sectionShortcut(key('B', { shiftKey: true })), 'Bridge')
  assert.equal(sectionShortcut(key('C', { shiftKey: true })), 'Chorus')
  assert.equal(sectionShortcut(key('b')), null, 'plain B stays the black screen')
  assert.equal(sectionShortcut(key('2', { target: { tagName: 'INPUT' } })), null)
  assert.equal(sectionShortcut(key('2', { ctrlKey: true })), null)
})

test('shows each item with its own look, keeping the slide settings from Design', () => {
  const base = { ...DEFAULT_STYLE, versesPerSlide: '2', secondVersion: 'web' }
  const worship = newLook('Worship', { ...DEFAULT_STYLE, backgroundId: 'royal', font: 'segoe', versesPerSlide: '1' })
  const looks = normalizeLooks([worship, { id: '', name: 'broken' }, worship])
  assert.equal(looks.length, 1)
  const style = styleForLook(base, looks, worship.id)
  assert.equal(style.backgroundId, 'royal')
  assert.equal(style.font, 'segoe')
  assert.equal(style.versesPerSlide, '2')
  assert.equal(style.secondVersion, 'web')
  assert.equal(styleForLook(base, looks, 'deleted-look'), base)
  assert.equal(lookIdFor({ lookId: 'service-look' }, { lookId: 'song-look' }), 'service-look')
  assert.equal(lookIdFor({}, { lookId: 'song-look' }), 'song-look')
})

test('counts each song once a day for the CCLI report and exports it', () => {
  let usage = normalizeUsage(null)
  usage = logSongUse(usage, song, { date: '2026-09-27', service: 'Sunday' })
  const same = logSongUse(usage, song, { date: '2026-09-27' })
  assert.equal(same, usage, 'a second showing on the same day is not counted again')
  usage = logSongUse(usage, song, { date: '2026-10-04' })
  usage = logSongUse(usage, normalizeSong({ id: 'song-2', title: 'No Number, "Quoted"' }), { date: '2026-10-04' })
  const rows = usageReport(usage, { from: '2026-09-01', to: '2026-12-31' })
  assert.deepEqual(rows.map(row => [row.title, row.times]), [['Test Song', 2], ['No Number, "Quoted"', 1]])
  assert.equal(usageReport(usage, { from: '2026-10-01', to: '2026-10-31' })[0].times, 1)
  const csv = usageCsv(rows)
  assert.match(csv, /^Title,CCLI song number,Writers,Copyright,Times used,Dates used\r\n/)
  assert.match(csv, /Test Song,1234567,,,2,2026-09-27 2026-10-04/)
  assert.match(csv, /"No Number, ""Quoted"""/)
  assert.match(usageReportHtml(rows, { from: '2026-09-01', to: '2026-12-31', church: 'Grace' }), /1234567/)
})

test('captions the live words for the livestream window', () => {
  const settings = normalizeStreamSettings({ key: 'purple', size: 'large', lyrics: false, template: 'broadcast', accentColor: '#12ABEF', bandOpacity: 150, safeMargin: 20 })
  assert.equal(settings.key, 'green')
  assert.equal(settings.textHeight, 5.4, 'the old "large" size becomes a share of the picture height')
  assert.equal(settings.template, 'broadcast')
  assert.equal(settings.accentColor, '#12abef')
  assert.equal(settings.bandOpacity, 100)
  assert.equal(settings.safeMargin, 40)
  assert.equal(normalizeStreamSettings({ template: 'unknown', accentColor: 'red' }).template, 'classic')
  const scripture = { mode: 'content', slide: { kind: 'scripture', reference: 'John 3:16', translation: 'KJV', verses: [{ number: 16, text: 'For God <so> loved' }] } }
  assert.deepEqual(captionFor(scripture, settings), { html: 'For God &lt;so&gt; loved', reference: 'John 3:16 · KJV' })
  assert.equal(captionFor({ ...scripture, mode: 'black' }, settings), null)
  assert.equal(captionFor({ mode: 'content', slide: { kind: 'lyrics', lines: ['a'] } }, settings), null, 'lyrics were switched off')
  assert.equal(captionFor({ mode: 'content', slide: { kind: 'lyrics', lines: ['a', 'b'] } }).html, 'a<br>b')
  assert.equal(captionFor({ mode: 'content', slide: { kind: 'image', url: 'x' } }), null)
})

test('prints a run sheet, lyric sheets and chord charts in the band’s key', () => {
  const service = { name: 'Sunday Service', date: '2026-09-27', startTime: '10:00', notes: 'Communion today', items: [] }
  const sheet = runSheetHtml(service, [
    { type: 'section', title: 'Worship' },
    { type: 'song', title: 'Test Song', detail: 'V1 C · in A', kind: 'Song', minutes: 5 },
    { type: 'scripture', title: 'John 3:16', detail: 'KJV', kind: 'Scripture', minutes: 2 }
  ])
  assert.match(sheet, /Sunday Service/)
  assert.match(sheet, /7 minutes planned/)
  assert.match(sheet, /Communion today/)
  assert.match(sheet, /<td class="num">2<\/td>/)

  const lyrics = songSheetsHtml('Lyrics', [{ song, arrangement: ['Verse 1', 'Chorus'] }])
  assert.match(lyrics, /Order: V1 C/)
  assert.match(lyrics, /Amazing grace/)
  assert.doesNotMatch(lyrics, /\[G\]/)

  const chart = songSheetsHtml('Charts', [{ song, playKey: 'A' }], { chords: true })
  assert.match(chart, /Key: A \(written in G\)/)
  assert.match(chart, /<b>A<\/b>Amazing /)
  assert.match(chart, /<b>D<\/b>grace/)
  assert.match(chart, /<b>E<\/b>My chains are gone/)
})
