// The Scripture tab's finder: search with suggestions, a book → chapter → verse browser, recent passages
// and the Bible version picker.
import { BOOK_DATA, parseReference, parseRelativeVerse } from './reference-parser.js'
import { chapterCount, getChapter, translationInfo, verseCount } from './bible.js'
import { findWrittenReferences, suggest } from './scripture-search.js'

const SHORT_NAMES = ['Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1 Sam', '2 Sam', '1 Kgs', '2 Kgs', '1 Chr', '2 Chr', 'Ezra', 'Neh',
  'Esth', 'Job', 'Ps', 'Prov', 'Eccl', 'Song', 'Isa', 'Jer', 'Lam', 'Ezek', 'Dan', 'Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab',
  'Zeph', 'Hag', 'Zech', 'Mal', 'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1 Cor', '2 Cor', 'Gal', 'Eph', 'Phil', 'Col', '1 Thes', '2 Thes',
  '1 Tim', '2 Tim', 'Titus', 'Phlm', 'Heb', 'Jas', '1 Pet', '2 Pet', '1 John', '2 John', '3 John', 'Jude', 'Rev']
// [first book index, section] — used to colour the book tiles.
const SECTIONS = [[0, 'law'], [5, 'history'], [17, 'poetry'], [22, 'prophets'], [27, 'minor'], [39, 'gospels'], [43, 'history'], [44, 'letters'], [57, 'general'], [65, 'prophecy']]
const SECTION_LABELS = { law: 'Law', history: 'History', poetry: 'Poetry & wisdom', prophets: 'Major prophets', minor: 'Minor prophets', gospels: 'Gospels', letters: "Paul's letters", general: 'General letters', prophecy: 'Prophecy' }

function sectionOf(index) {
  return SECTIONS.filter(([start]) => index >= start).at(-1)[1]
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

function highlight(text, words = []) {
  let html = escapeHtml(text)
  for (const word of words) {
    html = html.replace(new RegExp(`\\b(${word.replace(/[^a-z0-9]/gi, '')}[a-z]*)`, 'gi'), '<mark>$1</mark>')
  }
  return html
}

const ICONS = { book: '📖', chapter: '▦', verse: '❝', text: '🔎' }
const SEARCH_DELAY_MS = 90

export function createScripturePanel(container, api) {
  container.innerHTML = `
    <div class="finder">
      <div class="finder-row">
        <div class="finder-input" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-owns="finderResults">
          <span class="finder-icon" aria-hidden="true"></span>
          <span class="finder-field">
            <span class="finder-ghost" aria-hidden="true"><span class="ghost-typed"></span><span class="ghost-rest"></span></span>
            <input id="referenceInput" placeholder="Book, reference or words…" autocomplete="off" spellcheck="false"
              aria-label="Find a passage" aria-autocomplete="both" aria-controls="finderResults">
          </span>
          <button id="findButton" class="finder-go" type="button" aria-label="Preview">↵</button>
        </div>
        <label class="version-picker" title="Bible version"><span class="sr-only">Bible version</span><select id="translation"></select></label>
      </div>
      <div id="finderResults" class="finder-results" role="listbox" hidden></div>
      <div class="version-chips" role="group" aria-label="Bible version"></div>
      <p class="hint finder-hint">Try “jo”, “jn316”, “ps 23” or words like “lord is my shepherd”. <kbd>Space</kbd> accepts the grey book name. <span data-hint-normal><kbd>Enter</kbd> previews, <kbd>Enter</kbd> again goes live, <kbd>Shift</kbd><kbd>Enter</kbd> goes straight to live.</span><span data-hint-instant hidden><b>Instant:</b> <kbd>Enter</kbd> or a click sends the passage straight to the projector.</span> Press <kbd>/</kbd> from anywhere to search. <button type="button" class="link-button" data-open-notes>Paste sermon notes…</button></p>
      <label class="switch instant-switch" title="When on, a passage you pick goes straight to the projector, without stopping on Preview"><input type="checkbox" data-instant><span></span>Instant — skip Preview</label>
    </div>
    <dialog class="dialog notes-dialog" aria-labelledby="notesTitle">
      <header><h2 id="notesTitle">Scriptures from sermon notes</h2><button type="button" class="icon-button" data-close-notes aria-label="Close">×</button></header>
      <div class="notes-body">
        <textarea data-notes-text rows="7" placeholder="Paste the preacher’s notes or outline here. Every reference in it (John 3:16, Ps 23, 1 Cor. 13:4-7…) is listed below."></textarea>
        <div class="notes-found" data-notes-found></div>
      </div>
      <footer class="dialog-foot"><p class="hint" data-notes-count></p><button type="button" class="button accent" data-notes-add disabled>Add all to the service</button></footer>
    </dialog>
    <div class="browse">
      <div class="browse-head">
        <nav class="crumbs" aria-label="Browse the Bible"></nav>
        <div class="testament-toggle segmented" role="group" aria-label="Testament"><button type="button" data-testament="old" class="active">Old</button><button type="button" data-testament="new">New</button></div>
      </div>
      <div class="browse-body"></div>
    </div>
    <div class="recent" hidden>
      <div class="group-head"><h3>Recent</h3><button type="button" class="link-button" data-clear-recent>Clear</button></div>
      <div class="recent-list"></div>
    </div>`

  const input = container.querySelector('#referenceInput')
  const results = container.querySelector('#finderResults')
  const combobox = container.querySelector('.finder-input')
  const translationSelect = container.querySelector('#translation')
  const crumbs = container.querySelector('.crumbs')
  const browseBody = container.querySelector('.browse-body')
  const testamentToggle = container.querySelector('.testament-toggle')
  const recent = container.querySelector('.recent')
  const ghost = container.querySelector('.finder-ghost')

  let items = []
  let active = -1
  let searchPending = false
  let searchTimer = null
  let searchRevision = 0
  let browse = { testament: 'old', book: null, chapter: null }
  // The verses picked in the chapter list (highlighted), as [first, last].
  let selected = null
  // What the search box last sent to preview, so pressing Enter again sends it live.
  let lastPicked = null
  // Instant mode: a passage picked here goes straight to the projector. Remembered on this computer.
  const INSTANT_KEY = 'spoken-word-scripture-instant'
  let instant = false
  try { instant = localStorage.getItem(INSTANT_KEY) === '1' } catch {}
  const instantBox = container.querySelector('[data-instant]')
  function setInstant(value) {
    instant = value
    instantBox.checked = value
    container.querySelector('[data-hint-normal]').hidden = value
    container.querySelector('[data-hint-instant]').hidden = !value
    container.querySelector('.instant-switch').classList.toggle('on', value)
    try { localStorage.setItem(INSTANT_KEY, value ? '1' : '0') } catch {}
  }
  instantBox.addEventListener('change', () => setInstant(instantBox.checked))
  setInstant(instant)
  // Puts a passage on Preview, and straight on the projector in instant mode.
  function show(parsed) {
    const shown = api.pick(parsed)
    if (shown && instant) api.goLive()
    return shown
  }
  // The verse clicked first in the verse grid; Shift-clicking another selects everything between.
  let anchorVerse = null

  // ——— Search ———

  function closeResults() {
    results.hidden = true
    ghost.hidden = true
    combobox.setAttribute('aria-expanded', 'false')
    active = -1
  }

  function renderResults() {
    if (!items.length) {
      const text = input.value.trim()
      results.innerHTML = searchPending
        ? `<p class="finder-empty">Searching Bible words for “${escapeHtml(text)}”…</p>`
        : text.length >= 2 ? `<p class="finder-empty">No book, reference or verse matches “${escapeHtml(text)}”.</p>` : ''
      results.hidden = text.length < 2
      combobox.setAttribute('aria-expanded', String(!results.hidden))
      return
    }
    const total = items[0].total
    let group = ''
    results.innerHTML = `
      ${items[0].kind === 'text' ? `<p class="finder-summary">${items[0].loose ? `No verse has every word · closest ${Math.min(total, items.length)}` : `${total} verse${total === 1 ? '' : 's'} contain these words${total > items.length ? ` · showing ${items.length}` : ''}`}${items[0].foundIn ? ` · found in ${escapeHtml(items[0].foundIn)}, shown in ${escapeHtml(translationInfo(api.translation()).abbreviation)}` : ''}</p>` : ''}
      ${items.map((item, index) => {
        const heading = item.group && item.group !== group ? `<p class="finder-group">${escapeHtml(item.group)}</p>` : ''
        group = item.group || group
        return `${heading}
        <button type="button" role="option" class="finder-item kind-${item.kind}${index === active ? ' active' : ''}" data-index="${index}" aria-selected="${index === active}">
          <span class="finder-kind" aria-hidden="true">${ICONS[item.kind]}</span>
          <span class="finder-text"><strong>${escapeHtml(item.label)}</strong><small>${item.kind === 'text' ? highlight(item.detail, item.words) : escapeHtml(item.detail)}</small>${item.context ? `<em>From ${escapeHtml(item.context)}</em>` : ''}</span>
          <span class="finder-hotkey">${index < 9 ? `Alt+${index + 1}` : ''}</span>
          ${item.kind === 'book' ? '<kbd>Tab</kbd>' : ''}
        </button>`
      }).join('')}
      <p class="finder-keys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Alt</kbd><kbd>1</kbd> quick pick · <kbd>Enter</kbd> preview · <kbd>Shift</kbd><kbd>Enter</kbd> live · <kbd>Esc</kbd> close</p>`
    results.hidden = false
    combobox.setAttribute('aria-expanded', 'true')
    results.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }

  // The book the grey completion offers: the highlighted suggestion when it is a book whose name starts with
  // exactly what was typed ("jo" → "John"), and only while the cursor is at the end.
  function ghostBook() {
    const typed = input.value
    const item = items[active]
    if (!typed.trim() || document.activeElement !== input || input.selectionStart !== typed.length || item?.kind !== 'book') return null
    if (!item.label.toLowerCase().startsWith(typed.toLowerCase()) || item.label.length === typed.length) return null
    return item
  }

  function renderGhost() {
    const item = ghostBook()
    ghost.hidden = !item
    if (!item) return
    ghost.style.font = getComputedStyle(input).font
    ghost.querySelector('.ghost-typed').textContent = input.value
    ghost.querySelector('.ghost-rest').textContent = item.label.slice(input.value.length)
  }

  function readSuggestions({ includeTextSearch = false } = {}) {
    return suggest(input.value, { translation: api.translation(), currentPassage: api.currentPassage(), includeTextSearch })
  }

  function refreshSuggestions({ includeTextSearch = false } = {}) {
    const revision = ++searchRevision
    if (searchTimer) clearTimeout(searchTimer)
    searchPending = false
    items = readSuggestions({ includeTextSearch })
    active = items.length ? 0 : -1
    renderResults()
    renderGhost()
    if (!includeTextSearch && !items.length && input.value.trim().length >= 3) {
      searchPending = true
      renderResults()
      searchTimer = setTimeout(() => {
        if (revision !== searchRevision) return
        searchPending = false
        items = readSuggestions({ includeTextSearch: true })
        active = items.length ? 0 : -1
        renderResults()
        renderGhost()
      }, SEARCH_DELAY_MS)
    }
  }

  function pick(parsed) {
    const shown = show(parsed)
    lastPicked = shown ? input.value : null
    if (shown) openChapter(parsed)
    return shown
  }

  function choose(item) {
    if (!item) return false
    if (item.kind === 'book') {
      input.value = item.completion
      refreshSuggestions()
      openBrowseBook(item.label)
      return true
    }
    closeResults()
    input.value = item.label
    pick(item.parsed)
    return true
  }

  function submit({ live = false } = {}) {
    // Enter on what is already on preview sends it live.
    if (lastPicked !== null && input.value === lastPicked && results.hidden) return api.goLive()
    let shown
    if (active >= 0 && !results.hidden) shown = choose(items[active])
    else {
      const text = input.value
      const found = parseReference(text) || parseRelativeVerse(text, api.currentPassage())
      if (found) {
        closeResults()
        shown = pick(found)
      } else {
        refreshSuggestions({ includeTextSearch: true })
        shown = choose(items[0])
      }
    }
    if (live && !instant && shown && lastPicked !== null) api.goLive()
    return shown
  }

  input.addEventListener('input', refreshSuggestions)
  input.addEventListener('focus', () => { if (input.value.trim() && input.value !== lastPicked) refreshSuggestions() })
  input.addEventListener('blur', () => { ghost.hidden = true })
  input.addEventListener('click', renderGhost)
  input.addEventListener('keydown', event => {
    if (event.altKey && /^[1-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      const item = items[Number(event.key) - 1]
      if (item && !results.hidden) {
        event.preventDefault()
        choose(item)
      }
      return
    }
    const completion = ghostBook()
    if (completion && (event.key === ' ' || event.key === 'ArrowRight' || event.key === 'Tab') && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      choose(completion)
      return
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && results.hidden && browse.chapter && selected) {
      event.preventDefault()
      stepVerse(event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!items.length) return
      event.preventDefault()
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      renderResults()
      renderGhost()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      submit({ live: event.shiftKey || event.ctrlKey })
    } else if (event.key === 'Tab' && !results.hidden && items[active]?.kind === 'book') {
      event.preventDefault()
      choose(items[active])
    } else if (event.key === 'Escape' && !results.hidden) {
      event.stopPropagation()
      closeResults()
      ghost.hidden = true
    }
  })
  results.addEventListener('mousedown', event => event.preventDefault())
  results.addEventListener('click', event => {
    const option = event.target.closest('[data-index]')
    if (option) choose(items[Number(option.dataset.index)])
  })
  container.querySelector('#findButton').addEventListener('click', () => submit())
  document.addEventListener('click', event => { if (!container.querySelector('.finder').contains(event.target)) closeResults() })

  // ——— Browse ———

  function crumb(label, action, current = false) {
    return current ? `<span aria-current="page">${escapeHtml(label)}</span>` : `<button type="button" data-crumb="${action}">${escapeHtml(label)}</button>`
  }

  function renderBrowse() {
    const translation = api.translation()
    testamentToggle.hidden = Boolean(browse.book)
    for (const button of testamentToggle.querySelectorAll('button')) button.classList.toggle('active', button.dataset.testament === browse.testament)

    if (!browse.book) {
      crumbs.innerHTML = crumb('Books', 'books', true)
      const range = browse.testament === 'old' ? [0, 39] : [39, 66]
      let lastSection = null
      browseBody.className = 'browse-body books'
      browseBody.innerHTML = BOOK_DATA.slice(...range).map(([name], offset) => {
        const index = range[0] + offset
        const section = sectionOf(index)
        const heading = section !== lastSection ? `<span class="book-section">${SECTION_LABELS[section]}</span>` : ''
        lastSection = section
        const available = chapterCount(name, translation) > 0
        return `${heading}<button type="button" class="book-tile section-${section}" data-book="${escapeHtml(name)}" title="${escapeHtml(name)}" ${available ? '' : 'disabled'}>${SHORT_NAMES[index]}</button>`
      }).join('')
      return
    }
    if (!browse.chapter) {
      crumbs.innerHTML = `${crumb('Books', 'books')}<i>›</i>${crumb(browse.book, 'book', true)}`
      const chapters = chapterCount(browse.book, translation)
      browseBody.className = 'browse-body numbers'
      browseBody.innerHTML = Array.from({ length: chapters }, (_, index) => `<button type="button" class="number-tile" data-chapter="${index + 1}">${index + 1}</button>`).join('')
      return
    }
    const chapters = chapterCount(browse.book, translation)
    crumbs.innerHTML = `${crumb('Books', 'books')}<i>›</i>${crumb(browse.book, 'book')}<i>›</i>${crumb(`Chapter ${browse.chapter}`, 'chapter', true)}` +
      `<span class="chapter-steps"><button type="button" data-step-chapter="-1" aria-label="Previous chapter" title="Previous chapter" ${browse.chapter > 1 ? '' : 'disabled'}>‹</button><button type="button" data-step-chapter="1" aria-label="Next chapter" title="Next chapter" ${browse.chapter < chapters ? '' : 'disabled'}>›</button></span>`
    const text = getChapter(browse.book, browse.chapter, translation)
    if (text.length) {
      // The whole chapter as a list: click a verse to preview it, double-click to send it live, Shift-click a range.
      browseBody.className = 'browse-body verse-list'
      browseBody.innerHTML = `<div class="verse-list-head"><button type="button" class="whole-chapter" data-whole>Whole chapter</button><span class="browse-tip">Click to preview · double-click to go live · Shift-click a range · <kbd>↑</kbd><kbd>↓</kbd> in the search box</span></div>` +
        text.map(verse => `<button type="button" class="verse-row${selected && verse.number >= selected[0] && verse.number <= selected[1] ? ' active' : ''}" data-verse="${verse.number}"><sup>${verse.number}</sup><span>${escapeHtml(verse.text)}</span></button>`).join('')
      // Scroll only the list (not the whole panel), so the search box stays in view.
      const row = browseBody.querySelector('.verse-row.active')
      if (row) browseBody.scrollTop = Math.max(0, row.offsetTop - browseBody.clientHeight / 3)
      return
    }
    const verses = verseCount(browse.book, browse.chapter, translation)
    browseBody.className = 'browse-body numbers'
    browseBody.innerHTML = `<button type="button" class="whole-chapter" data-whole>Whole chapter</button>` +
      Array.from({ length: verses }, (_, index) => `<button type="button" class="number-tile" data-verse="${index + 1}">${index + 1}</button>`).join('') +
      `<p class="browse-tip">Shift-click a second verse to show a range.</p>`
  }

  // Shows the chapter of a passage that was just picked, with its verses highlighted.
  function openChapter(parsed) {
    if (!parsed?.book || !parsed.chapter) return
    const index = BOOK_DATA.findIndex(([name]) => name === parsed.book)
    browse = { testament: index >= 39 ? 'new' : 'old', book: parsed.book, chapter: parsed.chapter }
    const first = parsed.startVerse || 1
    selected = [first, parsed.endVerse || first]
    anchorVerse = first
    renderBrowse()
  }

  // ↑ / ↓ in the search box: the next or previous verse of the chapter list goes on Preview, and Enter sends it live.
  function stepVerse(direction) {
    const last = verseCount(browse.book, browse.chapter, api.translation())
    const verse = Math.min(Math.max(1, (direction > 0 ? selected[1] : selected[0]) + direction), last)
    const reference = `${browse.book} ${browse.chapter}:${verse}`
    input.value = reference
    pick({ book: browse.book, chapter: browse.chapter, startVerse: verse, endVerse: verse, reference })
  }

  function openBrowseBook(book) {
    const index = BOOK_DATA.findIndex(([name]) => name === book)
    browse = { testament: index >= 39 ? 'new' : 'old', book, chapter: null }
    renderBrowse()
  }

  testamentToggle.addEventListener('click', event => {
    const button = event.target.closest('[data-testament]')
    if (!button) return
    browse = { testament: button.dataset.testament, book: null, chapter: null }
    renderBrowse()
  })
  crumbs.addEventListener('click', event => {
    const step = event.target.closest('[data-step-chapter]')?.dataset.stepChapter
    if (step) {
      const chapter = browse.chapter + Number(step)
      browse = { ...browse, chapter }
      anchorVerse = 1
      selected = [1, 1]
      renderBrowse()
      return show({ book: browse.book, chapter, startVerse: 1, endVerse: null, reference: `${browse.book} ${chapter}` })
    }
    const action = event.target.closest('[data-crumb]')?.dataset.crumb
    if (action === 'books') browse = { ...browse, book: null, chapter: null }
    if (action === 'book') browse = { ...browse, chapter: null }
    renderBrowse()
  })
  browseBody.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.book) {
      browse = { ...browse, book: target.dataset.book, chapter: null }
      return renderBrowse()
    }
    if (target.dataset.chapter) {
      browse = { ...browse, chapter: Number(target.dataset.chapter) }
      anchorVerse = 1
      selected = [1, 1]
      renderBrowse()
      return show({ book: browse.book, chapter: browse.chapter, startVerse: 1, endVerse: null, reference: `${browse.book} ${browse.chapter}` })
    }
    const reference = `${browse.book} ${browse.chapter}`
    if (target.dataset.whole !== undefined) return show({ book: browse.book, chapter: browse.chapter, startVerse: 1, endVerse: null, reference })
    if (target.dataset.verse) {
      const verse = Number(target.dataset.verse)
      const [first, last] = event.shiftKey && anchorVerse ? [Math.min(anchorVerse, verse), Math.max(anchorVerse, verse)] : [verse, verse]
      if (!event.shiftKey || !anchorVerse) anchorVerse = verse
      selected = [first, last]
      for (const tile of browseBody.querySelectorAll('[data-verse]')) {
        const number = Number(tile.dataset.verse)
        tile.classList.toggle('active', number >= first && number <= last)
      }
      const label = first === last ? `${reference}:${first}` : `${reference}:${first}–${last}`
      if (show({ book: browse.book, chapter: browse.chapter, startVerse: first, endVerse: last, reference: label })) {
        // The search box follows, so Enter there sends this passage live.
        input.value = label
        lastPicked = label
      }
    }
  })

  browseBody.addEventListener('dblclick', event => {
    if (event.target.closest('.verse-row') && !instant) api.goLive()
  })

  // ——— Recent ———

  recent.addEventListener('click', event => {
    if (event.target.closest('[data-clear-recent]')) return api.clearRecent()
    const entry = event.target.closest('[data-recent]')
    if (entry) api.pickRecent(Number(entry.dataset.recent))
  })

  // ——— Versions ———

  const chips = container.querySelector('.version-chips')
  chips.addEventListener('click', event => {
    const chip = event.target.closest('[data-version]')
    if (chip && chip.dataset.version !== api.translation()) api.changeTranslation(chip.dataset.version)
  })

  // ——— Scriptures from sermon notes ———

  const notesDialog = container.querySelector('.notes-dialog')
  const notesText = notesDialog.querySelector('[data-notes-text]')
  const notesFound = notesDialog.querySelector('[data-notes-found]')
  let noteItems = []

  function renderNotes() {
    noteItems = findWrittenReferences(notesText.value, { translation: api.translation() })
    notesFound.innerHTML = noteItems.length
      ? noteItems.map((item, index) => `<button type="button" class="notes-item" data-note="${index}"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></button>`).join('')
      : `<p class="hint">${notesText.value.trim() ? 'No Bible references found yet.' : ''}</p>`
    notesDialog.querySelector('[data-notes-count]').textContent = noteItems.length
      ? `${noteItems.length} reference${noteItems.length === 1 ? '' : 's'} found. Click one to preview it, double-click to send it live.`
      : ''
    notesDialog.querySelector('[data-notes-add]').disabled = !noteItems.length
  }

  container.querySelector('[data-open-notes]').addEventListener('click', () => {
    renderNotes()
    notesDialog.showModal()
    notesText.focus()
  })
  notesText.addEventListener('input', renderNotes)
  notesDialog.querySelector('[data-close-notes]').addEventListener('click', () => notesDialog.close())
  notesFound.addEventListener('click', event => {
    const item = noteItems[Number(event.target.closest('[data-note]')?.dataset.note)]
    if (!item) return
    for (const button of notesFound.querySelectorAll('.notes-item')) button.classList.toggle('active', button.dataset.note === event.target.closest('[data-note]').dataset.note)
    api.pick(item.parsed)
  })
  notesFound.addEventListener('dblclick', event => {
    const item = noteItems[Number(event.target.closest('[data-note]')?.dataset.note)]
    if (item && api.pick(item.parsed)) api.goLive()
  })
  notesDialog.querySelector('[data-notes-add]').addEventListener('click', () => {
    api.addToService(noteItems.map(item => item.parsed))
    notesDialog.close()
  })

  translationSelect.addEventListener('change', () => {
    if (translationSelect.value === '__manage') {
      translationSelect.value = api.translation()
      return api.manageVersions()
    }
    api.changeTranslation(translationSelect.value)
  })

  renderBrowse()

  return {
    focusSearch(value = '') {
      if (value) input.value = value
      input.focus()
      input.select()
      if (value) refreshSuggestions()
    },
    showInvalid() {
      input.classList.add('invalid')
      setTimeout(() => input.classList.remove('invalid'), 1200)
    },
    setTranslations(translations, current, { canManage }) {
      translationSelect.innerHTML = translations.map(info => `<option value="${escapeHtml(info.id)}" title="${escapeHtml(info.name)}">${escapeHtml(info.abbreviation)}</option>`).join('') +
        (canManage ? '<option disabled>──────</option><option value="__manage">Manage versions…</option>' : '')
      translationSelect.value = current
      chips.innerHTML = translations.map(info => `<button type="button" class="version-chip${info.id === current ? ' active' : ''}" data-version="${escapeHtml(info.id)}" title="${escapeHtml(info.name)}" aria-pressed="${info.id === current}">${escapeHtml(info.abbreviation)}</button>`).join('')
      chips.hidden = translations.length < 2
    },
    refresh() {
      renderBrowse()
      if (!results.hidden) refreshSuggestions()
    },
    setRecent(entries) {
      recent.hidden = !entries.length
      recent.querySelector('.recent-list').innerHTML = entries.map((entry, index) =>
        `<button type="button" class="recent-item" data-recent="${index}"><span>${escapeHtml(entry.reference)}</span><small>${escapeHtml(entry.abbreviation)}</small></button>`).join('')
    }
  }
}
