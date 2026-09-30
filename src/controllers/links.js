// The church's links (social media, website, contact): entered once in the Links dialog, saved with the branding,
// and used by every Connect slide. Opened from Design → Church branding and from the Connect slide editor.
import { escapeHtml } from '../html.js'
import { qrSvg } from '../qr.js'
import { MAX_LINKS, PLATFORMS, linkText, linkUrl, normalizeLink, normalizeLinks, platformIcon, platformInfo } from '../social-links.js'

let app = null
let dialog = null
// Rows being edited, including ones still empty (those are not saved until they have a handle).
let draft = []

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    openLinksManager: { get: () => openLinksManager, enumerable: true }
  })
}

export function setupLinks() {
  dialog = document.createElement('dialog')
  dialog.className = 'dialog links-dialog'
  dialog.innerHTML = `
    <header><h2>Church links</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="padded">
      <p class="hint first">Add your social media, website and contact details once. Connect slides show them as QR codes or handles, and a change here updates every slide.</p>
      <div class="links-list" data-links-list></div>
      <div class="panel-actions compact"><button type="button" class="button" data-add-link>+ Add a link</button></div>
    </div>
    <footer class="dialog-foot"><span class="spacer"></span><button type="button" class="button accent" data-close>Done</button></footer>`
  document.body.append(dialog)
  for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())

  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-add-link]')) {
      if (draft.length >= MAX_LINKS) return app.showToast(`Up to ${MAX_LINKS} links.`)
      const used = new Set(draft.map(link => link.platform))
      const platform = PLATFORMS.map(([id]) => id).find(id => !used.has(id)) || 'custom'
      draft.push({ ...normalizeLink({ platform }), handle: '' })
      renderList()
      dialog.querySelector('.link-row:last-child [data-field=handle]')?.focus()
      return
    }
    const row = event.target.closest('.link-row')
    if (!row) return
    const index = Number(row.dataset.index)
    if (event.target.closest('[data-remove-link]')) draft.splice(index, 1)
    else if (event.target.closest('[data-move]')) {
      const to = index + Number(event.target.closest('[data-move]').dataset.move)
      if (to < 0 || to >= draft.length) return
      ;[draft[index], draft[to]] = [draft[to], draft[index]]
    } else return
    renderList()
    save()
  })

  dialog.addEventListener('input', event => {
    const field = event.target.dataset.field
    const row = event.target.closest('.link-row')
    if (!field || !row) return
    const link = draft[Number(row.dataset.index)]
    link[field] = event.target.value
    if (field === 'platform') {
      renderList()
    } else {
      renderRowPreview(row, link)
    }
    save()
  })

  // Anything with data-open-links opens this dialog (the button in Design → Church branding, the Connect editor).
  document.addEventListener('click', event => {
    if (event.target.closest('[data-open-links]')) openLinksManager()
  })
}

function openLinksManager() {
  draft = app.state.branding.links.map(link => ({ ...link }))
  if (!draft.length) draft.push({ ...normalizeLink({ platform: 'youtube' }), handle: '' })
  renderList()
  dialog.showModal()
}

function rowMarkup(link, index) {
  const info = platformInfo(link.platform)
  return `
    <div class="link-row" data-index="${index}">
      <span class="link-row-icon" style="--platform:${info.color}">${platformIcon(link.platform)}</span>
      <select data-field="platform" aria-label="Platform">${PLATFORMS.map(([id, name]) => `<option value="${id}"${id === link.platform ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select>
      <input data-field="handle" value="${escapeHtml(link.handle)}" placeholder="${escapeHtml(info.placeholder)}" maxlength="200" autocomplete="off" aria-label="Handle or address">
      <input data-field="label" value="${escapeHtml(link.label)}" placeholder="Text on screen (optional)" maxlength="40" autocomplete="off" aria-label="Text on screen">
      <span class="link-row-qr" data-row-qr></span>
      <span class="link-row-tools">
        <button type="button" class="icon-button small" data-move="-1" aria-label="Move up"${index === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="icon-button small" data-move="1" aria-label="Move down"${index === draft.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="icon-button small" data-remove-link aria-label="Remove">×</button>
      </span>
      <small class="link-row-url" data-row-url></small>
    </div>`
}

function renderRowPreview(row, link) {
  const clean = normalizeLink(link)
  const url = clean.handle ? linkUrl(clean) : ''
  row.querySelector('[data-row-url]').textContent = url ? `Shows "${linkText(clean)}" · opens ${url}` : 'Type a handle or address.'
  row.querySelector('[data-row-qr]').innerHTML = url ? qrSvg(url, { size: 44 }) : ''
}

function renderList() {
  const list = dialog.querySelector('[data-links-list]')
  list.innerHTML = draft.length ? draft.map(rowMarkup).join('') : '<p class="hint">No links yet.</p>'
  list.querySelectorAll('.link-row').forEach((row, index) => renderRowPreview(row, draft[index]))
}

function save() {
  const links = normalizeLinks(draft.map(link => ({ ...link })))
  app.setBranding({ links })
  // Connect slides on preview or live pick up the new handles straight away.
  for (const entry of app.currentService().items) if (entry.type === 'connect') app.refreshServiceEntry(entry.id)
  document.dispatchEvent(new CustomEvent('verseluma:links'))
}
