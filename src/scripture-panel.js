// The Scripture tab's finder: search with suggestions, a book → chapter → verse browser, recent passages
// and the Bible version picker.
import { BOOK_DATA, parseReference, parseRelativeVerse } from './reference-parser.js'
import { chapterCount, verseCount } from './bible.js'
import { suggest } from './scripture-search.js'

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

export function createScripturePanel(container, api) {
  container.innerHTML = `
    <div class="finder">
      <div class="finder-row">
        <div class="finder-input" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-owns="finderResults">
          <span class="finder-icon" aria-hidden="true"></span>
          <input id="referenceInput" placeholder="Book, reference or words…" autocomplete="off" spellcheck="false"
            aria-label="Find a passage" aria-autocomplete="list" aria-controls="finderResults">
          <button id="findButton" class="finder-go" type="button" aria-label="Preview">↵</button>
        </div>
        <label class="version-picker" title="Bible version"><span class="sr-only">Bible version</span><select id="translation"></select></label>
      </div>
      <div id="finderResults" class="finder-results" role="listbox" hidden></div>
      <p class="hint finder-hint">Try “jo”, “jn 3 16”, “ps 23” or a phrase like “lord is my shepherd”. <kbd>Ctrl</kbd><kbd>F</kbd> jumps here.</p>
    </div>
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

  let items = []
  let active = -1
  let browse = { testament: 'old', book: null, chapter: null }

  // ——— Search ———

  function closeResults() {
    results.hidden = true
    combobox.setAttribute('aria-expanded', 'false')
    active = -1
  }

  function renderResults() {
    if (!items.length) {
      const text = input.value.trim()
      results.innerHTML = text.length >= 2 ? `<p class="finder-empty">No book, reference or verse matches “${escapeHtml(text)}”.</p>` : ''
      results.hidden = text.length < 2
      combobox.setAttribute('aria-expanded', String(!results.hidden))
      return
    }
    const total = items[0].total
    results.innerHTML = `
      ${items[0].kind === 'text' ? `<p class="finder-summary">${total} verse${total === 1 ? '' : 's'} contain these words${total > items.length ? ` · showing ${items.length}` : ''}</p>` : ''}
      ${items.map((item, index) => `
        <button type="button" role="option" class="finder-item kind-${item.kind}${index === active ? ' active' : ''}" data-index="${index}" aria-selected="${index === active}">
          <span class="finder-kind" aria-hidden="true">${ICONS[item.kind]}</span>
          <span class="finder-text"><strong>${escapeHtml(item.label)}</strong><small>${item.kind === 'text' ? highlight(item.detail, item.words) : escapeHtml(item.detail)}</small></span>
          ${item.kind === 'book' ? '<kbd>Tab</kbd>' : ''}
        </button>`).join('')}
      <p class="finder-keys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> preview · <kbd>Tab</kbd> complete · <kbd>Esc</kbd> close</p>`
    results.hidden = false
    combobox.setAttribute('aria-expanded', 'true')
    results.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }

  function refreshSuggestions() {
    items = suggest(input.value, { translation: api.translation() })
    active = items.length ? 0 : -1
    renderResults()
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
    api.pick(item.parsed)
    return true
  }

  function submit() {
    if (active >= 0 && !results.hidden) return choose(items[active])
    const text = input.value
    const found = parseReference(text) || parseRelativeVerse(text, api.currentPassage())
    if (found) {
      closeResults()
      return api.pick(found)
    }
    refreshSuggestions()
    return choose(items[0])
  }

  input.addEventListener('input', refreshSuggestions)
  input.addEventListener('focus', () => { if (input.value.trim()) refreshSuggestions() })
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!items.length) return
      event.preventDefault()
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      renderResults()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      submit()
    } else if (event.key === 'Tab' && !results.hidden && items[active]?.kind === 'book') {
      event.preventDefault()
      choose(items[active])
    } else if (event.key === 'Escape' && !results.hidden) {
      event.stopPropagation()
      closeResults()
    }
  })
  results.addEventListener('mousedown', event => event.preventDefault())
  results.addEventListener('click', event => {
    const option = event.target.closest('[data-index]')
    if (option) choose(items[Number(option.dataset.index)])
  })
  container.querySelector('#findButton').addEventListener('click', submit)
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
    crumbs.innerHTML = `${crumb('Books', 'books')}<i>›</i>${crumb(browse.book, 'book')}<i>›</i>${crumb(`Chapter ${browse.chapter}`, 'chapter', true)}`
    const verses = verseCount(browse.book, browse.chapter, translation)
    browseBody.className = 'browse-body numbers'
    browseBody.innerHTML = `<button type="button" class="whole-chapter" data-whole>Whole chapter</button>` +
      Array.from({ length: verses }, (_, index) => `<button type="button" class="number-tile" data-verse="${index + 1}">${index + 1}</button>`).join('')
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
      renderBrowse()
      return api.pick({ book: browse.book, chapter: browse.chapter, startVerse: 1, endVerse: null, reference: `${browse.book} ${browse.chapter}` })
    }
    const reference = `${browse.book} ${browse.chapter}`
    if (target.dataset.whole !== undefined) return api.pick({ book: browse.book, chapter: browse.chapter, startVerse: 1, endVerse: null, reference })
    if (target.dataset.verse) {
      const verse = Number(target.dataset.verse)
      for (const tile of browseBody.querySelectorAll('.number-tile')) tile.classList.toggle('active', tile === target)
      api.pick({ book: browse.book, chapter: browse.chapter, startVerse: verse, endVerse: verse, reference: `${reference}:${verse}` })
    }
  })

  // ——— Recent ———

  recent.addEventListener('click', event => {
    if (event.target.closest('[data-clear-recent]')) return api.clearRecent()
    const entry = event.target.closest('[data-recent]')
    if (entry) api.pickRecent(Number(entry.dataset.recent))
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
    focusSearch() {
      input.focus()
      input.select()
    },
    showInvalid() {
      input.classList.add('invalid')
      setTimeout(() => input.classList.remove('invalid'), 1200)
    },
    setTranslations(translations, current, { canManage }) {
      translationSelect.innerHTML = translations.map(info => `<option value="${escapeHtml(info.id)}" title="${escapeHtml(info.name)}">${escapeHtml(info.abbreviation)}</option>`).join('') +
        (canManage ? '<option disabled>──────</option><option value="__manage">Manage versions…</option>' : '')
      translationSelect.value = current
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
