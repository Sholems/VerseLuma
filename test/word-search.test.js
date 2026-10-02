import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTranslation, searchVerses } from '../src/bible.js'
import { suggest } from '../src/scripture-search.js'

const first = (query, translation = 'kjv') => searchVerses(query, translation).results[0]?.parsed.reference

test('a paraphrased quote still finds the verse', () => {
  const found = searchVerses('god loved the world so much he gave his son')
  assert.equal(found.loose, true)
  assert.ok(found.results.slice(0, 3).some(result => result.parsed.reference === 'John 3:16'))
  assert.equal(first('i can do all things through christ'), 'Philippians 4:13')
})

test('misspelt words are understood', () => {
  assert.equal(first('hunger and thirst after rightousness'), 'Matthew 5:6')
  assert.equal(first('all things work togather for good'), 'Romans 8:28')
})

test('well-known verses and words close together rank first', () => {
  assert.equal(first('lord is my shepherd'), 'Psalms 23:1')
  assert.equal(first('weapon formed against thee'), 'Isaiah 54:17')
})

test('a quote from another version is found there and offered in the chosen one', async () => {
  await loadTranslation('web')
  const results = suggest('the lord is my shepherd i shall not want', { translation: 'web' })
  assert.equal(results[0].label, 'Psalms 23:1')
  assert.equal(results[0].foundIn, 'KJV')
})

test('word search stays quick', () => {
  searchVerses('warm up')
  const started = performance.now()
  for (const query of ['god loved world much', 'rightousness exalteth nation', 'the lord bless thee and keep thee']) searchVerses(query)
  assert.ok(performance.now() - started < 600, `took ${Math.round(performance.now() - started)} ms`)
})
