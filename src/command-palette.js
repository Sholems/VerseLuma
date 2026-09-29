// The command palette (Ctrl+K): one search box for scripture, songs, services, templates, service slides,
// announcements and recently shown passages. Enter previews, Shift+Enter sends straight to the projector.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

const GROUPS = {
  passage: 'Scripture', words: 'Found in the Bible', song: 'Songs', service: 'Services', template: 'Service templates', item: 'Slides in services',
  announcement: 'Announcements', scripture: 'Shown recently'
}
const ORDER = ['passage', 'song', 'item', 'service', 'template', 'announcement', 'words', 'scripture']

// A search snippet marks matches as [word]; show them highlighted.
function snippetHtml(snippet) {
  return escapeHtml(snippet).replace(/\[([^\]]*)\]/g, '<mark>$1</mark>')
}

// search(query) → Promise<[{ kind, id, title, detail?, snippet? }]>; choose(result, { live }) acts on one.
export function createCommandPalette({ search, choose }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'dialog command-palette'
  dialog.setAttribute('aria-label', 'Search everything')
  dialog.innerHTML = `
    <div class="palette-input"><span class="finder-icon" aria-hidden="true"></span><input type="search" placeholder="Search scripture, songs, services, slides, announcements…" autocomplete="off" spellcheck="false" aria-label="Search everything" aria-controls="paletteResults"></div>
    <div class="palette-results" id="paletteResults" role="listbox"></div>
    <p class="palette-keys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> preview or open · <kbd>Shift</kbd><kbd>Enter</kbd> straight to the projector · <kbd>Esc</kbd> close</p>`
  document.body.append(dialog)
  const input = dialog.querySelector('input')
  const list = dialog.querySelector('.palette-results')
  let results = []
  let active = 0
  let token = 0

  function render() {
    if (!input.value.trim()) {
      list.innerHTML = '<p class="palette-empty">Type a reference ("jn 3 16"), a song title or words from it, a service name, or an announcement.</p>'
      return
    }
    if (!results.length) {
      list.innerHTML = `<p class="palette-empty">Nothing found for “${escapeHtml(input.value.trim())}”.</p>`
      return
    }
    let last = null
    list.innerHTML = results.map((result, index) => {
      const heading = result.kind !== last ? `<p class="palette-group">${GROUPS[result.kind] || ''}</p>` : ''
      last = result.kind
      const detail = result.snippet ? snippetHtml(result.snippet) : escapeHtml(result.detail || '')
      return `${heading}<button type="button" role="option" class="palette-item${index === active ? ' active' : ''}" data-index="${index}" aria-selected="${index === active}">
        <strong>${escapeHtml(result.title)}</strong>${detail ? `<small>${detail}</small>` : ''}</button>`
    }).join('')
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }

  async function refresh() {
    const query = input.value.trim()
    const mine = ++token
    if (!query) {
      results = []
      return render()
    }
    const found = await search(query).catch(() => [])
    if (mine !== token) return
    results = [...found].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    active = 0
    render()
  }

  function pick(index, live) {
    const result = results[index]
    if (!result) return
    dialog.close()
    choose(result, { live })
  }

  input.addEventListener('input', refresh)
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!results.length) return
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
      render()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      pick(active, event.shiftKey)
    }
  })
  list.addEventListener('click', event => {
    const item = event.target.closest('[data-index]')
    if (item) pick(Number(item.dataset.index), event.shiftKey)
  })
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })

  return {
    open(initial = '') {
      input.value = initial
      results = []
      render()
      dialog.showModal()
      input.focus()
      if (initial) refresh()
    },
    isOpen: () => dialog.open
  }
}
