import test from 'node:test'
import assert from 'node:assert/strict'
import { firstLine, normalizeSong, parseLyrics, searchSongs, songFromText, songSlides } from '../src/songs.js'
import { STARTER_HYMNS, mergeStarterHymns } from '../src/starter-hymns.js'

const AMAZING_GRACE = `Verse 1
Amazing grace how sweet the sound
That saved a wretch like me
I once was lost but now am found
Was blind but now I see

Chorus
My chains are gone
I've been set free

Verse 2
'Twas grace that taught my heart to fear
And grace my fears relieved

Chorus`

test('reads sections, and a label on its own repeats that section', () => {
  const sections = parseLyrics(AMAZING_GRACE)
  assert.deepEqual(sections.map(section => section.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  assert.equal(sections[3].repeat, true)
  assert.deepEqual(sections[3].blocks, sections[1].blocks)
})

test('accepts bracketed, lower-case and short labels', () => {
  const labels = text => parseLyrics(text).map(section => section.label)
  assert.deepEqual(labels('[verse 1]\nOne\n\n[pre-chorus]\nTwo\n\nBRIDGE:\nThree\n\nC\nFour\n\nv2\nFive'), ['Verse 1', 'Pre-Chorus', 'Bridge', 'Chorus', 'Verse 2'])
})

test('songs without labels become numbered verses, one per block', () => {
  assert.deepEqual(parseLyrics('Line one\nLine two\n\nLine three\n\n\nLine four').map(section => section.label), ['Verse 1', 'Verse 2', 'Verse 3'])
})

test('builds slides, splitting long sections evenly', () => {
  const song = normalizeSong({ title: 'Amazing Grace', author: 'John Newton', ccli: '4768151', lyrics: AMAZING_GRACE })
  const slides = songSlides(song)
  assert.deepEqual(slides.map(slide => slide.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  assert.equal(slides[0].lines.length, 4)
  assert.equal(slides[0].footer, 'John Newton · CCLI 4768151')
  assert.equal(slides[3].index, 3)

  const long = songSlides({ title: 'Long', lyrics: `Verse 1\n${Array.from({ length: 10 }, (_, index) => `Line ${index + 1}`).join('\n')}` })
  assert.deepEqual(long.map(slide => [slide.label, slide.lines.length]), [['Verse 1 (1/2)', 5], ['Verse 1 (2/2)', 5]])
  assert.equal(firstLine(song), 'Amazing grace how sweet the sound')
})

test('finds songs by title first, then by lyrics', () => {
  const songs = [
    normalizeSong({ title: 'Way Maker', lyrics: 'You are here moving in our midst' }),
    normalizeSong({ title: 'Amazing Grace', lyrics: AMAZING_GRACE }),
    normalizeSong({ title: 'Grace Alone', lyrics: 'Every promise we can make' })
  ]
  assert.deepEqual(searchSongs(songs, 'grace').map(song => song.title), ['Grace Alone', 'Amazing Grace'])
  assert.deepEqual(searchSongs(songs, 'moving in').map(song => song.title), ['Way Maker'])
  assert.deepEqual(searchSongs(songs, '').map(song => song.title), ['Amazing Grace', 'Grace Alone', 'Way Maker'])
})

test('imports SongSelect text downloads', () => {
  const song = songFromText(`10,000 Reasons (Bless The Lord)

Chorus 1
Bless the Lord O my soul
O my soul

Verse 1
The sun comes up it's a new day dawning

Jonas Myrin | Matt Redman
CCLI Song # 6016351
© 2011 Atlas Mountain Songs
For use solely with the SongSelect® Terms of Use.  All rights reserved.
CCLI License # 123456`, 'ignored.txt')
  assert.equal(song.title, '10,000 Reasons (Bless The Lord)')
  assert.equal(song.author, 'Jonas Myrin | Matt Redman')
  assert.equal(song.ccli, '6016351')
  assert.equal(song.copyright, '2011 Atlas Mountain Songs')
  assert.deepEqual(parseLyrics(song.lyrics).map(section => section.label), ['Chorus 1', 'Verse 1'])
})

test('uses the file name as the title when the text starts with lyrics', () => {
  const song = songFromText('Verse 1\nHoly holy holy\nLord God Almighty', 'Holy Holy Holy.txt')
  assert.equal(song.title, 'Holy Holy Holy')
  assert.equal(song.author, '')
})

test('includes a searchable public-domain starter hymnal without replacing church copies', () => {
  // A useful built-in set; whole hymnals come in through "Import a folder…" (OpenLyrics, OpenLP or text files).
  assert.ok(STARTER_HYMNS.length >= 22)
  assert.ok(STARTER_HYMNS.every(song => song.builtIn && song.publicDomain && song.collection && song.source))
  assert.ok(STARTER_HYMNS.some(song => song.title === 'Amazing Grace'))
  assert.ok(STARTER_HYMNS.some(song => song.title === 'Holy, Holy, Holy'))
  assert.ok(STARTER_HYMNS.some(song => song.title === 'Blessed Assurance'))
  assert.ok(STARTER_HYMNS.some(song => song.title === 'It Is Well with My Soul'))
  assert.ok(STARTER_HYMNS.some(song => song.title === 'What a Friend We Have in Jesus'))
  const customized = { ...STARTER_HYMNS[0], title: 'Our arrangement' }
  const merged = mergeStarterHymns([customized, normalizeSong({ title: 'Church original', lyrics: 'Verse 1\nOur own song' })])
  assert.equal(merged.find(song => song.id === customized.id).title, 'Our arrangement')
  assert.equal(merged.filter(song => song.builtIn).length, STARTER_HYMNS.length)
  assert.ok(searchSongs(merged, 'starter hymnal').length >= 10)
})
