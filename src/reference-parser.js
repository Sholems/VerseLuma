// [canonical name, chapter count, spoken/written aliases]
const BOOK_DATA = [
  ['Genesis', 50, ['genesis', 'gen']], ['Exodus', 40, ['exodus', 'ex']], ['Leviticus', 27, ['leviticus', 'lev']],
  ['Numbers', 36, ['numbers', 'num']], ['Deuteronomy', 34, ['deuteronomy', 'deut', 'deutoronomy', 'deuteronomi']], ['Joshua', 24, ['joshua', 'josh']],
  ['Judges', 21, ['judges', 'judg']], ['Ruth', 4, ['ruth']], ['1 Samuel', 31, ['1 samuel', 'first samuel']],
  ['2 Samuel', 24, ['2 samuel', 'second samuel']], ['1 Kings', 22, ['1 kings', 'first kings']],
  ['2 Kings', 25, ['2 kings', 'second kings']], ['1 Chronicles', 29, ['1 chronicles', 'first chronicles']],
  ['2 Chronicles', 36, ['2 chronicles', 'second chronicles']], ['Ezra', 10, ['ezra']], ['Nehemiah', 13, ['nehemiah']],
  ['Esther', 10, ['esther']], ['Job', 42, ['job']], ['Psalms', 150, ['psalms', 'psalm']],
  ['Proverbs', 31, ['proverbs', 'proverb', 'prov']], ['Ecclesiastes', 12, ['ecclesiastes', 'ecclesiastics']],
  ['Song of Solomon', 8, ['song of solomon', 'songs of solomon', 'song of songs', 'solomons song', 'song solomon', 'songs solomon', 'song songs']],
  ['Isaiah', 66, ['isaiah']], ['Jeremiah', 52, ['jeremiah']], ['Lamentations', 5, ['lamentations']],
  ['Ezekiel', 48, ['ezekiel']], ['Daniel', 12, ['daniel']], ['Hosea', 14, ['hosea']], ['Joel', 3, ['joel']],
  ['Amos', 9, ['amos']], ['Obadiah', 1, ['obadiah']], ['Jonah', 4, ['jonah']], ['Micah', 7, ['micah']],
  ['Nahum', 3, ['nahum']], ['Habakkuk', 3, ['habakkuk']], ['Zephaniah', 3, ['zephaniah']],
  ['Haggai', 2, ['haggai']], ['Zechariah', 14, ['zechariah']], ['Malachi', 4, ['malachi']],
  ['Matthew', 28, ['matthew', 'matt']], ['Mark', 16, ['mark']], ['Luke', 24, ['luke']], ['John', 21, ['john']],
  ['Acts', 28, ['acts', 'acts of the apostles']], ['Romans', 16, ['romans', 'roman']],
  ['1 Corinthians', 16, ['1 corinthians', 'first corinthians']], ['2 Corinthians', 13, ['2 corinthians', 'second corinthians']],
  ['Galatians', 6, ['galatians']], ['Ephesians', 6, ['ephesians']], ['Philippians', 4, ['philippians', 'phillipians', 'philipians']],
  ['Colossians', 4, ['colossians']], ['1 Thessalonians', 5, ['1 thessalonians', 'first thessalonians']],
  ['2 Thessalonians', 3, ['2 thessalonians', 'second thessalonians']], ['1 Timothy', 6, ['1 timothy', 'first timothy']],
  ['2 Timothy', 4, ['2 timothy', 'second timothy']], ['Titus', 3, ['titus']], ['Philemon', 1, ['philemon']],
  ['Hebrews', 13, ['hebrews']], ['James', 5, ['james']], ['1 Peter', 5, ['1 peter', 'first peter']],
  ['2 Peter', 3, ['2 peter', 'second peter']], ['1 John', 5, ['1 john', 'first john']],
  ['2 John', 1, ['2 john', 'second john']], ['3 John', 1, ['3 john', 'third john']], ['Jude', 1, ['jude']],
  ['Revelation', 22, ['revelation', 'revelations']]
]

// Book names missing from the speech model's vocabulary, spelled with similar-sounding words it does know.
const SOUND_ALIKES = {
  habakkuk: ['ha back cook'],
  haggai: ['hagai', 'hag eye'],
  zechariah: ['zachariah', 'zacharias'],
  galatians: ['ga lay shuns', 'gal lay shuns', 'ga lotions'],
  philippians: ['philippi ans', 'philippi ins'],
  colossians: ['co lotions', 'kalash ins'],
  thessalonians: [
    'tessa lonnie ans', 'this lonnie ans', 'tess salon ions', 'tessa salon ions', 'the salon ions', 'this salon ions',
    'thessaloniki', 'thessalonika', 'thessaloniki ins', 'thessaloniki ans', 'thessalonika ins', 'thessalonika ans'
  ]
}

// Abbreviations and misspellings that only make sense in typed searches.
const TYPED_ONLY_ALIASES = new Set(['gen', 'ex', 'lev', 'num', 'deut', 'josh', 'judg', 'prov', 'matt', 'phillipians', 'philipians', 'solomons song', 'deutoronomy', 'deuteronomi', 'ecclesiastics'])

const BOOKS = BOOK_DATA.map(([canonical, , aliases]) => [canonical, aliases])
const MAX_VERSE = 176
const CARDINAL_BOOK_PREFIXES = { 1: 'one', 2: 'two', 3: 'three' }

// The speech model hears the "-ians" ending as either "ans" or "ins", whatever the rest of the name sounded like.
function withEndingVariants(option) {
  if (/ (ans|ins)$/.test(option)) return [option.replace(/ (ans|ins)$/, ' ans'), option.replace(/ (ans|ins)$/, ' ins')]
  return [option]
}

function withSoundAlikes(alias) {
  return alias.split(' ').reduce(
    (variants, word) => variants.flatMap(prefix => [word, ...(SOUND_ALIKES[word] || []).flatMap(withEndingVariants)]
      .map(option => [...prefix, ...option.split(' ')])),
    [[]]
  )
}

function bookAliases(canonical, aliases) {
  const numbered = canonical.match(/^([123]) (.+)$/)
  if (!numbered) return aliases
  return [...new Set([...aliases, `${CARDINAL_BOOK_PREFIXES[numbered[1]]} ${numbered[2].toLowerCase()}`])]
}

// Books that come in numbered pairs are often cited without "first" or "second" ("Corinthians thirteen").
// The chapter usually decides which one is meant; when both have it, the sermon's context decides later.
const AMBIGUOUS_BOOKS = {
  samuel: ['1 Samuel', '2 Samuel'], kings: ['1 Kings', '2 Kings'], chronicles: ['1 Chronicles', '2 Chronicles'],
  corinthians: ['1 Corinthians', '2 Corinthians'], thessalonians: ['1 Thessalonians', '2 Thessalonians'],
  timothy: ['1 Timothy', '2 Timothy'], peter: ['1 Peter', '2 Peter']
}
const CHAPTER_COUNTS = new Map(BOOK_DATA.map(([canonical, chapters]) => [canonical, chapters]))

// Aliases as word lists, longest first so "1 john" wins over "john" at the same position.
const ALIASES = [
  ...BOOK_DATA.flatMap(([canonical, chapters, aliases]) => bookAliases(canonical, aliases).flatMap(alias => withSoundAlikes(alias).map(words => ({ canonical, chapters, alias, words, soundAlike: words.join(' ') !== alias })))),
  ...Object.entries(AMBIGUOUS_BOOKS).flatMap(([alias, candidates]) => withSoundAlikes(alias).map(words => ({
    canonical: candidates[0], candidates, chapters: Math.max(...candidates.map(name => CHAPTER_COUNTS.get(name))), alias, words, soundAlike: words.join(' ') !== alias
  })))
].sort((a, b) => b.words.length - a.words.length)

const COMPACT_BOOK_WORDS = new Map()
for (const alias of ALIASES) {
  if (alias.words.length === 1 && /^[a-z]+$/.test(alias.words[0]) && !COMPACT_BOOK_WORDS.has(alias.words[0])) {
    COMPACT_BOOK_WORDS.set(alias.words[0], alias.chapters)
  }
}

const UNITS = new Map(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].map((word, value) => [word, value]))
const TEENS = new Map(['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'].map((word, index) => [word, index + 10]))
const TENS = new Map(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].map((word, index) => [word, (index + 2) * 10]))
const CHAPTER_WORDS = new Set(['chapter', 'chapters'])
const VERSE_WORDS = new Set(['verse', 'verses', 'v', 'vs', ':'])
const RANGE_WORDS = new Set(['to', 'through', 'thru', 'till', 'until'])

export function tokenize(input) {
  if (!input?.trim()) return []
  const tokens = input.toLowerCase()
    .replace(/\b1st\b/g, 'first').replace(/\b2nd\b/g, 'second').replace(/\b3rd\b/g, 'third')
    .replace(/['’]/g, '')
    .replace(/(\d)\s*[-–—]\s*(\d)/g, '$1 to $2')
    .replace(/[-–—]/g, ' ')
    .replace(/:/g, ' : ')
    .replace(/[^a-z0-9: ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  return tokens.flatMap(expandCompactReferenceToken)
}

function expandCompactReferenceToken(token) {
  const match = token.match(/^([a-z]+)(\d{3,6})$/)
  if (!match) return [token]
  const [, bookWord, digits] = match
  const chapters = COMPACT_BOOK_WORDS.get(bookWord)
  if (!chapters) return [token]
  const compact = readCompactChapterVerse(digits, chapters)
  if (compact) return [bookWord, String(compact.chapter), String(compact.startVerse)]
  return [token]
}

function readCompactChapterVerse(token, chapters) {
  if (!/^\d{3,6}$/.test(token || '')) return null
  for (let chapterLength = 1; chapterLength <= Math.min(3, token.length - 1); chapterLength++) {
    const chapter = Number(token.slice(0, chapterLength))
    const verse = Number(token.slice(chapterLength))
    if (chapter >= 1 && chapter <= chapters && verse >= 1 && verse <= MAX_VERSE) return { chapter, startVerse: verse, endVerse: verse }
  }
  return null
}

const SPEECH_NUMBER_ALIASES = new Map([
  ['won', 'one'], ['too', 'two'], ['tree', 'three'], ['free', 'three'], ['for', 'four'], ['fore', 'four'],
  ['fife', 'five'], ['sex', 'six'], ['seeks', 'six'], ['sever', 'seven'], ['ate', 'eight'], ['mine', 'nine']
])

// Speech engines often produce real words for spoken numbers. Correct those only where a number is expected,
// so ordinary sermon text such as "for the church" cannot become a reference by accident.
export function tokenizeSpeech(input) {
  const source = tokenize(input).map(token => token === 'versus' ? 'verses' : token)
  const afterBook = new Set()
  for (let index = 0; index < source.length; index++) {
    const alias = matchBookAt(source, index)
    if (alias) afterBook.add(index + alias.words.length)
  }
  const output = []
  for (let index = 0; index < source.length; index++) {
    const token = source[index]
    const previous = output.at(-1)
    if (token === 'number' && (CHAPTER_WORDS.has(previous) || VERSE_WORDS.has(previous))) continue
    const next = source[index + 1]
    const spokenChapterAfterBook = afterBook.has(index) && (VERSE_WORDS.has(next) || UNITS.has(next) || TEENS.has(next) || TENS.has(next) || /^\d+$/.test(next || ''))
    const expectsNumber = CHAPTER_WORDS.has(previous) || VERSE_WORDS.has(previous) || TENS.has(previous) ||
      previous === 'hundred' || previous === 'and' || RANGE_WORDS.has(previous) || spokenChapterAfterBook
    output.push(expectsNumber && SPEECH_NUMBER_ALIASES.has(token) ? SPEECH_NUMBER_ALIASES.get(token) : token)
  }
  return output
}

function readBelowHundred(tokens, index) {
  const token = tokens[index]
  if (TENS.has(token)) {
    const unit = UNITS.get(tokens[index + 1])
    return unit ? { value: TENS.get(token) + unit, next: index + 2 } : { value: TENS.get(token), next: index + 1 }
  }
  if (TEENS.has(token)) return { value: TEENS.get(token), next: index + 1 }
  if (UNITS.has(token)) return { value: UNITS.get(token), next: index + 1 }
  return null
}

// Reads one number ("16", "sixteen", "twenty three", "one hundred and nineteen") starting at index.
export function readNumber(tokens, index) {
  const token = tokens[index]
  if (token === undefined) return null
  if (/^\d+$/.test(token)) return { value: Number(token), next: index + 1 }

  let hundreds = null
  if ((UNITS.has(token) || token === 'a') && tokens[index + 1] === 'hundred') {
    hundreds = { value: (token === 'a' ? 1 : UNITS.get(token)) * 100, next: index + 2 }
  } else if (token === 'hundred') {
    hundreds = { value: 100, next: index + 1 }
  }
  if (!hundreds) return readBelowHundred(tokens, index)

  const tailStart = tokens[hundreds.next] === 'and' ? hundreds.next + 1 : hundreds.next
  const tail = readBelowHundred(tokens, tailStart)
  return tail ? { value: hundreds.value + tail.value, next: tail.next } : hundreds
}

function readVerseRange(tokens, index, { implicitRange = false } = {}) {
  const start = readNumber(tokens, index)
  if (!start || start.value < 1 || start.value > MAX_VERSE) return null
  // Speech engines often hear "four to seven" as "four two seven".
  const heardAsTwo = (tokens[start.next] === 'two' || tokens[start.next] === 'too') && (readNumber(tokens, start.next + 1)?.value ?? 0) > start.value
  if (RANGE_WORDS.has(tokens[start.next]) || heardAsTwo) {
    const endIndex = VERSE_WORDS.has(tokens[start.next + 1]) ? start.next + 2 : start.next + 1
    const end = readNumber(tokens, endIndex)
    if (end && end.value > start.value && end.value <= MAX_VERSE) {
      return { startVerse: start.value, endVerse: end.value, next: end.next }
    }
  }
  if (implicitRange) {
    const end = readNumber(tokens, start.next)
    if (end && end.value > start.value && end.value <= MAX_VERSE) {
      return { startVerse: start.value, endVerse: end.value, next: end.next }
    }
  }
  return { startVerse: start.value, endVerse: start.value, next: start.next }
}

function formatReference(book, chapter, startVerse, endVerse) {
  if (endVerse === null) return `${book} ${chapter}`
  return `${book} ${chapter}:${startVerse}${endVerse !== startVerse ? `–${endVerse}` : ''}`
}

function readReferenceAfterBook(tokens, index, book) {
  let position = index
  const saidChapter = CHAPTER_WORDS.has(tokens[position])
  if (saidChapter) position++

  // "Jude verse three" — single-chapter books are often cited by verse alone.
  if (book.chapters === 1 && !saidChapter && VERSE_WORDS.has(tokens[position])) {
    const verses = readVerseRange(tokens, position + 1, { implicitRange: tokens[position] === 'verses' })
    return verses && { chapter: 1, ...verses, saidChapter, saidVerse: true }
  }

  const compact = readNumber(tokens, position + 1) ? null : readCompactChapterVerse(tokens[position], book.chapters)
  if (compact) return { ...compact, next: position + 1, saidChapter, saidVerse: false }

  const chapter = readNumber(tokens, position)
  if (!chapter || chapter.value < 1) return null
  position = chapter.next

  let versePosition = tokens[position] === 'from' && VERSE_WORDS.has(tokens[position + 1]) ? position + 1 : position
  const implicitRange = tokens[versePosition] === 'verses'
  const saidVerse = VERSE_WORDS.has(tokens[versePosition])
  if (saidVerse) versePosition++
  const verses = readVerseRange(tokens, versePosition, { implicitRange })

  if (!verses && book.chapters === 1 && !saidChapter && chapter.value > 1) {
    // "Jude 3" means Jude 1:3.
    if (chapter.value > MAX_VERSE) return null
    return { chapter: 1, startVerse: chapter.value, endVerse: chapter.value, next: chapter.next, saidChapter, saidVerse: false }
  }
  if (chapter.value > book.chapters) return null
  if (!verses) return { chapter: chapter.value, startVerse: 1, endVerse: null, next: chapter.next, saidChapter, saidVerse: false }
  return { chapter: chapter.value, ...verses, saidChapter, saidVerse }
}

function toResult({ book, chapter, startVerse, endVerse }) {
  return { book, chapter, startVerse, endVerse, reference: formatReference(book, chapter, startVerse, endVerse) }
}

function matchBookAt(tokens, index) {
  return ALIASES.find(alias => alias.words.every((word, offset) => tokens[index + offset] === word)) || null
}

// Finds every Bible reference in a token list, in spoken order, with token positions.
export function findReferencesInTokens(tokens) {
  const found = []
  for (let index = 0; index < tokens.length; index++) {
    const alias = matchBookAt(tokens, index)
    if (!alias) continue
    const afterBook = index + alias.words.length
    const parsed = readReferenceAfterBook(tokens, afterBook, alias)
    if (parsed) {
      // For "Corinthians 15", only 1 Corinthians has the chapter; for "Corinthians 13" both do.
      const candidates = alias.candidates?.filter(name => parsed.chapter <= CHAPTER_COUNTS.get(name)) || null
      const book = candidates?.[0] || alias.canonical
      // How it was heard, for judging how sure the detection is (removed from the plain result).
      const meta = { heard: alias.words.join(' '), soundAlike: alias.soundAlike, saidChapter: parsed.saidChapter, saidVerse: parsed.saidVerse, ...(candidates?.length > 1 ? { candidates } : {}) }
      found.push({ ...toResult({ book, ...parsed }), start: index, end: parsed.next, meta })
      index = parsed.next - 1
    } else {
      index = afterBook - 1
    }
  }
  return found
}

// Finds "go back to verse thirty three" style commands relative to the current passage.
// True when a word after a reference could still extend it ("four to seven", "four two seven", "twenty eight").
export function canExtendReference(word, previousWord) {
  if (word === 'and') return previousWord === 'hundred'
  return RANGE_WORDS.has(word) || VERSE_WORDS.has(word) || word === 'two' || word === 'too' ||
    word === 'hundred' || UNITS.has(word) || TEENS.has(word) || TENS.has(word) || /^\d+$/.test(word ?? '')
}

// Words that introduce a spoken jump such as "go back to verse four" or "read verse four".
// Words before "verse" that mean the same chapter: "look at verse twenty", "same chapter verse five", "and verse six".
const RELATIVE_LEAD_WORDS = new Set(['to', 'at', 'read', 'from', 'see', 'chapter', 'and', 'also', 'then', 'down', 'in', 'now', 'skip', 'unto'])

// With requireLead, a bare "verse four" is ignored: in live speech it is often a misheard phrase.
export function findRelativeVersesInTokens(tokens, current, { requireLead = false } = {}) {
  if (!current) return []
  const found = []
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index] !== 'verse' && tokens[index] !== 'verses') continue
    if (requireLead && !RELATIVE_LEAD_WORDS.has(tokens[index - 1])) continue
    const verses = readVerseRange(tokens, index + 1, { implicitRange: tokens[index] === 'verses' })
    if (!verses) continue
    found.push({
      ...toResult({ book: current.book, chapter: current.chapter, startVerse: verses.startVerse, endVerse: verses.endVerse }),
      start: index,
      end: verses.next
    })
    index = verses.next - 1
  }
  return found
}

function withoutPosition(match) {
  if (!match) return null
  const { start, end, meta, ...reference } = match
  return reference
}

// Returns the most recently spoken reference in the text.
export function parseReference(input) {
  return withoutPosition(findReferencesInTokens(tokenize(input)).at(-1))
}

export function parseRelativeVerse(input, current) {
  return withoutPosition(findRelativeVersesInTokens(tokenize(input), current).at(-1))
}

// Short words the speech engine would match to other sounds ("five" heard as "of"); book names work without them.
const FILLER_WORDS = new Set(['of', 'the'])

// Every word a speaker can use in a reference, for speech engines that listen for a fixed vocabulary.
export function getSpokenVocabulary() {
  const words = new Set([...UNITS.keys(), ...TEENS.keys(), ...TENS.keys(), ...CHAPTER_WORDS, 'verse', 'verses',
    'to', 'through', 'till', 'until', 'from', 'hundred', 'and'])
  for (const { alias, words: aliasWords } of ALIASES) {
    if (TYPED_ONLY_ALIASES.has(alias)) continue
    for (const word of aliasWords) if (/^[a-z]+$/.test(word) && !(word in SOUND_ALIKES) && !FILLER_WORDS.has(word)) words.add(word)
  }
  words.delete('zero')
  return [...words].sort()
}

export { BOOKS, BOOK_DATA }
