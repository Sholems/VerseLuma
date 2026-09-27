import test from 'node:test'
import assert from 'node:assert/strict'
import { matchBooks, suggest } from '../src/scripture-search.js'
import { getPassage, loadTranslation, neighbouringVerses, searchVerses, translationInfo, chapterCount } from '../src/bible.js'
import { parseReference } from '../src/reference-parser.js'
import { ShowController } from '../src/show-controller.js'

const labels = items => items.map(item => item.label)

test('suggests books as you type', () => {
  assert.deepEqual(matchBooks('Jo').map(book => book.name), ['Joshua', 'Job', 'Joel', 'Jonah', 'John', '1 John', '2 John', '3 John'])
  assert.deepEqual(matchBooks('1 jo').map(book => book.name), ['1 John'])
  assert.deepEqual(matchBooks('1jn').map(book => book.name), ['1 John'])
  assert.deepEqual(matchBooks('first cor').map(book => book.name), ['1 Corinthians'])
  assert.deepEqual(matchBooks('ps').map(book => book.name), ['Psalms'])
  assert.deepEqual(matchBooks('phil').map(book => book.name), ['Philippians', 'Philemon'])
  const items = suggest('jo')
  assert.equal(items[0].kind, 'book')
  assert.equal(items[4].label, 'John')
  assert.equal(items[4].detail, '21 chapters')
  assert.equal(items[4].completion, 'John ')
})

test('suggests chapters, then verses with a preview of the text', () => {
  assert.deepEqual(labels(suggest('John 1')), ['John 1', 'John 10', 'John 11', 'John 12', 'John 13', 'John 14', 'John 15', 'John 16'])
  const verses = suggest('John 3:1')
  assert.deepEqual(labels(verses).slice(0, 3), ['John 3:1', 'John 3:10', 'John 3:11'])
  const [verse] = suggest('jn 3 16')
  assert.equal(verse.label, 'John 3:16')
  assert.match(verse.detail, /^For God so loved the world/)
  assert.deepEqual(verse.parsed, parseReference('John 3:16'))
  assert.equal(suggest('Romans 8:28-30')[0].label, 'Romans 8:28–30')
  assert.equal(suggest('John 3')[0].detail, 'Whole chapter · 36 verses')
})

test('offers the same chapter in each matching book', () => {
  assert.deepEqual(labels(suggest('jo 3')), ['Joshua 3', 'Job 3', 'Joel 3', 'Jonah 3', 'John 3', '1 John 3'])
})

test('understands spoken-style references', () => {
  assert.equal(suggest('first corinthians thirteen four to seven')[0].label, '1 Corinthians 13:4–7')
})

test('falls back to searching the words of the Bible', () => {
  const results = suggest('god so loved')
  assert.equal(results[0].kind, 'text')
  assert.equal(results[0].label, 'John 3:16')
  assert.ok(results[0].total >= 1)
  const { results: shepherd } = searchVerses('lord is my shep')
  assert.equal(shepherd[0].parsed.reference, 'Psalms 23:1')
  assert.deepEqual(suggest('zzqx'), [])
})

test('loads the bundled World English Bible and American Standard Version', async () => {
  const web = await loadTranslation('web')
  assert.equal(web.abbreviation, 'WEB')
  assert.match(getPassage(parseReference('John 3:16'), 'web')[0].text, /one and only Son|only born Son/)
  await loadTranslation('asv')
  assert.match(getPassage(parseReference('Psalm 23:1'), 'asv')[0].text, /Jehovah is my shepherd/)
  assert.equal(chapterCount('Psalms', 'web'), 150)
  assert.deepEqual(getPassage(parseReference('Acts 8:36-38'), 'web').map(verse => verse.number), [36, 38], 'verses a translation omits are skipped')
  assert.equal(translationInfo('missing').abbreviation, 'KJV')
})

test('reads on past the end of a passage, verse by verse', () => {
  const parsed = parseReference('John 3:16')
  const show = new ShowController({ readOn: (item, direction) => neighbouringVerses(item.parsed, direction, 1, item.translation || 'kjv') })
  show.setScripture(parsed, getPassage(parsed), 'kjv')
  show.goLive()
  assert.equal(show.step(1), true)
  assert.equal(show.liveSlide.reference, 'John 3:17')
  assert.equal(show.live.parsed.reference, 'John 3:16–17')
  assert.equal(show.previewSlide.reference, 'John 3:17', 'the preview follows along')
  show.step(-1)
  show.step(-1)
  assert.equal(show.liveSlide.reference, 'John 3:15')
  assert.equal(show.live.slides.length, 3)
  const last = parseReference('John 3:36')
  show.setScripture(last, getPassage(last), 'kjv')
  show.goLive()
  assert.equal(show.step(1), false, 'stops at the end of the chapter')
})
