import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const require = createRequire(import.meta.url)
const { parseBibleFiles, resolveBook } = require('../electron/bible-import.cjs')

const GENESIS = 'In the beginning God created the heaven and the earth.'
const JOHN = 'For God so loved the world, that he gave his only begotten Son.'

function withFile(name, contents, check) {
  const directory = mkdtempSync(join(tmpdir(), 'bible-import-'))
  try {
    const file = join(directory, name)
    if (typeof contents === 'function') contents(file)
    else writeFileSync(file, contents)
    return check(file)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

// Repeats a verse so the sample passes the "is this really a Bible" check.
function padded(builder) {
  return Array.from({ length: 25 }, (_, index) => builder(index + 1)).join('\n')
}

function assertSample(bible) {
  assert.equal(bible.books.Genesis[0][0], GENESIS)
  assert.equal(bible.books.John[2][15], JOHN)
  assert.ok(bible.verseCount >= 20)
}

test('resolves book names, numbers and codes from every format', () => {
  assert.equal(resolveBook('JHN'), 'John')
  assert.equal(resolveBook('JOH'), 'John')
  assert.equal(resolveBook('1Cor'), '1 Corinthians')
  assert.equal(resolveBook('I Samuel'), '1 Samuel')
  assert.equal(resolveBook('2nd Kings'), '2 Kings')
  assert.equal(resolveBook('Song of Songs'), 'Song of Solomon')
  assert.equal(resolveBook('Psalm'), 'Psalms')
  assert.equal(resolveBook(43), 'John')
  assert.equal(resolveBook('Isaiah'), 'Isaiah')
  assert.equal(resolveBook('Tobit'), null)
})

test('imports Zefania XML', () => withFile('nkjv.xml', `<?xml version="1.0"?>
<XMLBIBLE biblename="Sample"><INFORMATION><title>Sample Version</title><identifier>SMP</identifier></INFORMATION>
<BIBLEBOOK bnumber="1" bname="Genesis"><CHAPTER cnumber="1">${padded(v => `<VERS vnumber="${v}">${v === 1 ? GENESIS : `Verse ${v}`}</VERS>`)}</CHAPTER></BIBLEBOOK>
<BIBLEBOOK bnumber="43" bname="John"><CHAPTER cnumber="3"><VERS vnumber="16">For God so loved the world, that he gave his <STYLE css="x">only begotten</STYLE> Son.<NOTE>a note</NOTE></VERS></CHAPTER></BIBLEBOOK>
</XMLBIBLE>`, file => {
  const bible = parseBibleFiles([file])
  assertSample(bible)
  assert.equal(bible.name, 'Sample Version')
  assert.equal(bible.abbreviation, 'SMP')
}))

test('imports OSIS XML with container and milestone verses', () => withFile('sample.osis.xml', `<osis><osisText osisIDWork="OSM"><header><work><title>OSIS Sample</title></work></header>
<div type="book" osisID="Gen"><chapter osisID="Gen.1">${padded(v => `<verse osisID="Gen.1.${v}">${v === 1 ? GENESIS : `Verse ${v}`}</verse>`)}</chapter></div>
<div type="book" osisID="John"><chapter sID="John.3"/><verse sID="John.3.16" osisID="John.3.16"/>For God so loved the world, that he gave his only begotten Son.<note>x</note><verse eID="John.3.16"/><chapter eID="John.3"/></div>
</osisText></osis>`, file => {
  const bible = parseBibleFiles([file])
  assertSample(bible)
  assert.equal(bible.name, 'OSIS Sample')
}))

test('imports USFM', () => withFile('43JHN.usfm', `\\id GEN\n\\c 1\n\\p\n${padded(v => `\\v ${v} ${v === 1 ? 'In the beginning \\add God\\add* created the heaven and the earth.\\f + \\ft A note.\\f*' : `Verse ${v}`}`)}
\\id JHN\n\\c 3\n\\s1 God's love\n\\p\n\\v 16 For God so loved the world, that he gave his \\w only|strong="G3439"\\w* begotten Son.`, file => {
  assertSample(parseBibleFiles([file]))
}))

test('imports verse-per-line text and CSV', () => {
  withFile('bible.txt', `${padded(v => `GEN 1:${v} ${v === 1 ? GENESIS : `Verse ${v}`}`)}\nJohn 3:16 ${JOHN}`, file => assertSample(parseBibleFiles([file])))
  withFile('bible.csv', `Book,Chapter,Verse,Text\n${padded(v => `Genesis,1,${v},"${v === 1 ? GENESIS : `Verse ${v}, with a comma`}"`)}\nJohn,3,16,"For God so loved the world, that he gave his only begotten Son."`, file => {
    const bible = parseBibleFiles([file])
    assertSample(bible)
    assert.equal(bible.books.Genesis[0][1], 'Verse 2, with a comma')
  })
})

test('imports JSON in the common book-and-chapters shape', () => withFile('en_bible.json', JSON.stringify([
  { abbrev: 'gn', name: 'Genesis', chapters: [Array.from({ length: 25 }, (_, index) => index === 0 ? GENESIS : `Verse ${index + 1}`)] },
  ...Array.from({ length: 41 }, () => ({ abbrev: 'x', name: 'Skip', chapters: [] })),
  { abbrev: 'jo', name: 'John', chapters: [[], [], Array.from({ length: 16 }, (_, index) => index === 15 ? JOHN : `Verse ${index + 1}`)] }
]), file => assertSample(parseBibleFiles([file]))))

function sqliteModule(file, schema, rows) {
  const database = new DatabaseSync(file)
  database.exec(schema)
  for (const [sql, values] of rows) database.prepare(sql).run(...values)
  database.close()
}

test('imports e-Sword modules with RTF text', () => withFile('NKJV.bblx', file => sqliteModule(file,
  'CREATE TABLE Bible (Book INT, Chapter INT, Verse INT, Scripture TEXT); CREATE TABLE Details (Description TEXT, Abbreviation TEXT);',
  [
    ['INSERT INTO Details VALUES (?, ?)', ['Sample e-Sword Bible', 'ESW']],
    ...Array.from({ length: 25 }, (_, index) => ['INSERT INTO Bible VALUES (?, ?, ?, ?)', [1, 1, index + 1, index === 0 ? '{\\cf2 In the beginning}\\cf0  God created the heaven and the earth.' : `Verse ${index + 1}`]]),
    ['INSERT INTO Bible VALUES (?, ?, ?, ?)', [43, 3, 16, 'For God so loved the world, that he gave his only begotten Son.\\par ']]
  ]), file => {
  const bible = parseBibleFiles([file])
  assertSample(bible)
  assert.equal(bible.abbreviation, 'ESW')
}))

test('imports MySword and MyBible modules', () => {
  withFile('niv.bbl.mybible', file => sqliteModule(file,
    'CREATE TABLE Bible (Book INT, Chapter INT, Verse INT, Scripture TEXT); CREATE TABLE Details (Title TEXT, Abbreviation TEXT);',
    [
      ['INSERT INTO Details VALUES (?, ?)', ['Sample MySword Bible', 'MSW']],
      ...Array.from({ length: 25 }, (_, index) => ['INSERT INTO Bible VALUES (?, ?, ?, ?)', [1, 1, index + 1, index === 0 ? 'In the beginning God<WH430> created<RF>a note<Rf> the heaven and the earth.' : `Verse ${index + 1}`]]),
      ['INSERT INTO Bible VALUES (?, ?, ?, ?)', [43, 3, 16, '<FI>For<Fi> God so loved the world, that he gave his only begotten Son.']]
    ]), file => assertSample(parseBibleFiles([file])))

  withFile('NLT.SQLite3', file => sqliteModule(file,
    'CREATE TABLE verses (book_number INT, chapter INT, verse INT, text TEXT); CREATE TABLE info (name TEXT, value TEXT);',
    [
      ['INSERT INTO info VALUES (?, ?)', ['description', 'Sample MyBible']],
      ...Array.from({ length: 25 }, (_, index) => ['INSERT INTO verses VALUES (?, ?, ?, ?)', [10, 1, index + 1, index === 0 ? GENESIS : `Verse ${index + 1}`]]),
      ['INSERT INTO verses VALUES (?, ?, ?, ?)', [500, 3, 16, `<pb/>${JOHN}`]]
    ]), file => {
    const bible = parseBibleFiles([file])
    assertSample(bible)
    assert.equal(bible.name, 'Sample MyBible')
  })
})

test('explains locked modules and files that are not Bibles', () => {
  withFile('locked.bblx', file => sqliteModule(file, 'CREATE TABLE Bible (Book INT, Chapter INT, Verse INT, Scripture BLOB);',
    Array.from({ length: 30 }, (_, index) => ['INSERT INTO Bible VALUES (?, ?, ?, ?)', [1, 1, index + 1, new Uint8Array([1, 2, 3])]])),
  file => assert.throws(() => parseBibleFiles([file]), /locked or encrypted/))
  withFile('notes.txt', 'Shopping list\nMilk\nBread', file => assert.throws(() => parseBibleFiles([file]), /No Bible verses/))
})

test('keeps imported Bibles in a library with unique abbreviations', async () => {
  const { BibleLibrary } = require('../electron/bible-library.cjs')
  const root = mkdtempSync(join(tmpdir(), 'bible-library-'))
  try {
    const file = join(root, 'kjv.txt')
    writeFileSync(file, `${padded(v => `GEN 1:${v} ${v === 1 ? GENESIS : `Verse ${v}`}`)}\nJohn 3:16 ${JOHN}`)
    const library = new BibleLibrary(join(root, 'library'))
    const first = await library.import([file])
    const second = await library.import([file])
    assert.equal(first.abbreviation, 'KJV2', 'KJV is reserved for the built-in version')
    assert.equal(second.abbreviation, 'KJV3')
    assert.equal((await library.load(first.id)).books.John[2][15], JOHN)
    await assert.rejects(library.rename(first.id, { abbreviation: 'kjv3' }), /already used/)
    const renamed = await library.rename(first.id, { abbreviation: 'nkjv', name: 'New King James Version' })
    assert.deepEqual(renamed.map(entry => entry.abbreviation), ['NKJV', 'KJV3'])
    assert.deepEqual((await library.remove(second.id)).map(entry => entry.abbreviation), ['NKJV'])
    await assert.rejects(library.load('../../secrets'), /Unknown/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('chooses a sensible short name for an imported Bible', () => {
  const sample = `${padded(v => `GEN 1:${v} ${v === 1 ? GENESIS : `Verse ${v}`}`)}\nJohn 3:16 ${JOHN}`
  withFile('NKJV.txt', sample, file => assert.equal(parseBibleFiles([file]).abbreviation, 'NKJV'))
  withFile('New Living Translation.txt', sample, file => assert.equal(parseBibleFiles([file]).abbreviation, 'NLT'))
  withFile('Sample Import.txt', sample, file => assert.equal(parseBibleFiles([file]).abbreviation, 'SI'))
})

// Builds a small EasyWorship 7 (.ewb) file the same way EasyWorship stores its Bibles.
function easyWorshipModule(file, books) {
  const zlib = require('node:zlib')
  const database = new DatabaseSync(file)
  database.exec(`CREATE TABLE header (rowid INTEGER PRIMARY KEY, name TEXT, abbrev_name TEXT);
    CREATE TABLE books (rowid INTEGER PRIMARY KEY, name TEXT, abbrev_name TEXT, verse_info BLOB);
    CREATE TABLE streams (rowid INTEGER PRIMARY KEY, stream BLOB)`)
  database.prepare('INSERT INTO header VALUES (1, ?, ?)').run('New Sample Version', 'NSV')
  for (const [bookNumber, name, verses] of books) {
    let text = '\u0001'
    const info = Buffer.alloc(verses.length * 8)
    verses.forEach(([chapter, verse, words], index) => {
      const entry = `${index === 0 ? '\u001e' : ' '}${words}`
      info.writeUInt32LE(((text.length - 1) << 10) | entry.length, index * 8)
      info.writeUInt32LE(((bookNumber << 18) | (chapter << 10) | (verse << 2)) >>> 0, index * 8 + 4)
      text += entry
    })
    database.prepare('INSERT INTO books VALUES (?, ?, ?, ?)').run(bookNumber, name, name.slice(0, 2), info)
    database.prepare('INSERT INTO streams VALUES (?, ?)').run(bookNumber, zlib.deflateSync(Buffer.from(text, 'utf8')))
  }
  database.close()
}

test('imports EasyWorship Bibles, counting positions in characters', () => withFile('nsv.ewb', file => easyWorshipModule(file, [
  [1, 'Genesis', Array.from({ length: 25 }, (_, index) => [1, index + 1, index === 0 ? GENESIS : `God’s “verse” ${index + 1}`])],
  [19, 'Psalm', [[23, 1, 'A psalm of David. 1The LORD is my shepherd; I have all that I need.'], [23, 2, 'He lets me rest in green meadows.']]],
  [43, 'John', [[3, 15, 'so that everyone who believes in him will have eternal life.'], [3, 16, JOHN]]]
]), file => {
  const bible = parseBibleFiles([file])
  assertSample(bible)
  assert.equal(bible.name, 'New Sample Version')
  assert.equal(bible.abbreviation, 'NSV')
  assert.equal(bible.books.Genesis[0][24], 'God’s “verse” 25', 'curly quotes do not shift later verses')
  assert.equal(bible.books.Psalms[22][0], 'A psalm of David. The LORD is my shepherd; I have all that I need.')
  assert.equal(bible.books.Psalms[22][1], 'He lets me rest in green meadows.')
}))

test('keeps the primary EasyWorship text when a module repeats verse keys', () => withFile('parallel.ewb', file => easyWorshipModule(file, [
  [1, 'Genesis', Array.from({ length: 25 }, (_, index) => [
    1,
    index + 1,
    index === 0 ? 'In the beginning God created the heavens and the earth.' : `Primary verse ${index + 1}`
  ]).flatMap(entry => [entry, [entry[0], entry[1], `Fallback KJV verse ${entry[1]}`]])]
]), file => {
  const bible = parseBibleFiles([file])
  assert.equal(bible.books.Genesis[0][0], 'In the beginning God created the heavens and the earth.')
  assert.equal(bible.books.Genesis[0][24], 'Primary verse 25')
}))

// Garbles text the way it happens in practice: UTF-8 bytes read back as Windows-1252.
function garble(text) {
  const cp1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' }
  return [...Buffer.from(text, 'utf8')].map(byte => cp1252[byte] || String.fromCharCode(byte)).join('')
}

test('repairs local-language text that was garbled by a wrong encoding', () => {
  const hausa = '“Gama Allah ya ƙaunaci duniya, makaɗaicin Ɗansa.'
  const yoruba = 'Ní àtètèkọ́ṣe ni Ọ̀rọ̀ wà'
  withFile('garbled.tsv', `Book\tChapter\tVerse\tText\n${padded(v => `Genesis\t1\t${v}\t${v === 1 ? garble(yoruba) : `Verse ${v}`}`)}\nJohn\t3\t16\t${garble(hausa)}\nJohn\t3\t17\tSÃO PAULO stays as written`, file => {
    const bible = parseBibleFiles([file])
    assert.equal(bible.books.John[2][15], hausa)
    assert.equal(bible.books.Genesis[0][0], yoruba)
    assert.equal(bible.books.John[2][16], 'SÃO PAULO stays as written')
  })
})
