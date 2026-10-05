// The Service tab: the order of service, run from top to bottom during the service.
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

const KIND_LABELS = { scripture: 'Scripture', song: 'Song', text: 'Text', points: 'Points', giving: 'Giving', connect: 'Connect', media: 'Media', section: 'Section' }
const EDITABLE = new Set(['text', 'points', 'giving', 'connect'])

export function createServicePanel(container, api) {
  container.innerHTML = `
    <section class="group">
      <label class="field"><span class="field-label">Service</span>
        <div class="service-head"><input id="serviceName" maxlength="80" autocomplete="off" aria-label="Service name"><select id="serviceSwitch" aria-label="Open another service"></select></div>
      </label>
      <div class="service-schedule">
        <label class="field"><span class="field-label">Date</span><input id="serviceDate" type="date"></label>
        <label class="field"><span class="field-label">Starts</span><input id="serviceTime" type="time"></label>
      </div>
      <label class="field"><span class="field-label">Team notes</span><textarea id="serviceNotes" rows="2" maxlength="500" placeholder="Theme, leader, special instructions…"></textarea></label>
      <div class="panel-actions compact service-tools">
        <button type="button" class="button" data-duplicate-service>Duplicate</button>
        <button type="button" class="button" data-save-template>Save as template</button>
      </div>
      <div class="service-template-row" data-template-row hidden>
        <div class="row"><select id="serviceTemplate" aria-label="Service template"></select><button type="button" class="button" data-use-template>Use template</button></div>
        <div class="panel-actions compact template-actions">
          <button type="button" class="link-button" data-rename-template>Rename</button>
          <button type="button" class="link-button" data-update-template>Update from service</button>
          <button type="button" class="link-button danger" data-remove-template>Delete</button>
        </div>
      </div>
      <p class="hint service-summary" data-service-summary></p>
    </section>
    <ol class="service-list" aria-label="Order of service"></ol>
    <section class="group service-add">
      <div class="panel-actions">
        <button type="button" class="button accent" data-add-preview>+ Add what's on Preview</button>
      </div>
      <div class="panel-actions compact">
        <button type="button" class="button" data-add-type="text">+ Text</button>
        <button type="button" class="button" data-birthdays>🎂 Birthdays</button>
        <button type="button" class="button" data-add-type="points">+ Sermon points</button>
        <button type="button" class="button" data-add-type="giving">+ Giving</button>
        <button type="button" class="button" data-add-type="connect">+ Connect</button>
        <button type="button" class="button" data-add-section>+ Section</button>
        <button type="button" class="button" data-add-media>+ Media</button>
      </div>
      <div class="panel-actions compact">
        <button type="button" class="button" data-loop>▶ Pre-service loop</button>
        <button type="button" class="button" data-summary>Scripture summary</button>
        <button type="button" class="button" data-print-sheets>Print / PDF…</button>
      </div>
      <p class="hint">Click an item to preview it, double-click to send it live. Drag to reorder.
      <kbd>Ctrl</kbd><kbd>↓</kbd> and <kbd>Ctrl</kbd><kbd>↑</kbd> preview the next or previous item.</p>
    </section>`

  const nameInput = container.querySelector('#serviceName')
  const switcher = container.querySelector('#serviceSwitch')
  const dateInput = container.querySelector('#serviceDate')
  const timeInput = container.querySelector('#serviceTime')
  const notesInput = container.querySelector('#serviceNotes')
  const templateSelect = container.querySelector('#serviceTemplate')
  const templateRow = container.querySelector('[data-template-row]')
  const list = container.querySelector('.service-list')
  let dragIndex = null

  function render() {
    const { service, services, templates } = api.state()
    if (document.activeElement !== nameInput) nameInput.value = service.name
    if (document.activeElement !== dateInput) dateInput.value = service.date || ''
    if (document.activeElement !== timeInput) timeInput.value = service.startTime || ''
    if (document.activeElement !== notesInput) notesInput.value = service.notes || ''
    switcher.innerHTML = services.map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('') +
      '<option disabled>──────</option><option value="__new">+ New service</option>' +
      (services.length > 1 ? '<option value="__delete">Delete this service…</option>' : '')
    switcher.value = service.id
    templateRow.hidden = !templates.length
    templateSelect.innerHTML = templates.map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')
    const planned = service.items.reduce((total, item) => total + (Number(item.plannedMinutes) || 0), 0)
    container.querySelector('[data-service-summary]').textContent = `${service.items.filter(item => item.type !== 'section').length} items${planned ? ` · ${planned} minutes planned` : ''}`

    if (!service.items.length) {
      list.innerHTML = `<li class="empty-state">This service is empty.<br>Find a passage or song, then choose “+ Add what's on Preview” or “+ Service”.</li>`
      return
    }
    const previewId = api.previewEntryId()
    const liveId = api.liveEntryId()
    list.innerHTML = service.items.map((item, index) => {
      const { title, detail, missing } = api.describe(item)
      const classes = ['service-item', `kind-${item.type}`, item.id === previewId ? 'on-preview' : '', item.id === liveId ? 'on-air' : '', missing ? 'missing' : ''].filter(Boolean).join(' ')
      if (item.type === 'section') return `<li class="${classes}" data-index="${index}" draggable="true">
        <span class="grip" aria-hidden="true">⋮⋮</span><strong class="service-section-title">${escapeHtml(title)}</strong>
        <span class="row-actions"><button type="button" class="icon-button small" data-edit-section aria-label="Rename section">✎</button><button type="button" class="icon-button small" data-remove aria-label="Remove">×</button></span>
      </li>`
      return `<li class="${classes}" data-index="${index}" draggable="true">
        <span class="grip" aria-hidden="true">⋮⋮</span>
        <button type="button" class="service-main" data-preview>
          <span class="service-number">${index + 1}</span>
          <span class="service-text"><strong>${escapeHtml(title)}</strong><small><i>${KIND_LABELS[item.type]}</i>${detail ? ` · ${escapeHtml(detail)}` : ''}${item.plannedMinutes ? ` · ${item.plannedMinutes} min` : ''}</small></span>
          ${item.id === liveId ? '<em class="badge-live">Live</em>' : ''}
        </button>
        <span class="row-actions">
          <button type="button" class="icon-button small" data-move="-1" aria-label="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon-button small" data-move="1" aria-label="Move down" ${index === service.items.length - 1 ? 'disabled' : ''}>↓</button>
          ${EDITABLE.has(item.type) ? '<button type="button" class="icon-button small" data-edit aria-label="Edit">✎</button>' : ''}
          ${item.type === 'song' ? '<button type="button" class="icon-button small" data-arrangement aria-label="Song order and key" title="Song order and key for this service">♫</button>' : ''}
          <button type="button" class="icon-button small${item.lookId || item.stageLayoutId || item.stageNotes || item.stageOnly || item.streamOnly || item.streamTemplate ? ' has-look' : ''}" data-look aria-label="Item options" title="Look, stage layout, stage notes and private slide">◐</button>
          <button type="button" class="icon-button small" data-duration aria-label="Set planned duration" title="Planned duration">◷</button>
          <button type="button" class="icon-button small" data-remove aria-label="Remove">×</button>
        </span>
      </li>`
    }).join('')
  }

  nameInput.addEventListener('input', () => api.rename(nameInput.value))
  nameInput.addEventListener('blur', render)
  for (const input of [dateInput, timeInput, notesInput]) input.addEventListener('change', () => api.updateDetails({ date: dateInput.value, startTime: timeInput.value, notes: notesInput.value }))
  switcher.addEventListener('change', () => {
    const value = switcher.value
    if (value === '__new') api.create()
    else if (value === '__delete') api.remove()
    else api.open(value)
    render()
  })

  list.addEventListener('click', event => {
    const row = event.target.closest('.service-item')
    if (!row) return
    const index = Number(row.dataset.index)
    const move = event.target.closest('[data-move]')
    if (move) return api.move(index, index + Number(move.dataset.move))
    if (event.target.closest('[data-remove]')) return api.removeItem(index)
    if (event.target.closest('[data-edit-section]')) return api.renameSection(index)
    if (event.target.closest('[data-edit]')) return api.editEntry(index)
    if (event.target.closest('[data-duration]')) return api.setDuration(index)
    if (event.target.closest('[data-look]')) return api.chooseLook(index)
    if (event.target.closest('[data-arrangement]')) return api.setArrangement(index)
    if (event.target.closest('[data-preview]')) api.preview(index)
  })
  list.addEventListener('dblclick', event => {
    const row = event.target.closest('.service-item')
    if (row && event.target.closest('[data-preview]')) api.goLive(Number(row.dataset.index))
  })

  list.addEventListener('dragstart', event => {
    const row = event.target.closest('.service-item')
    if (!row) return
    dragIndex = Number(row.dataset.index)
    row.classList.add('dragging')
    event.dataTransfer.effectAllowed = 'move'
  })
  list.addEventListener('dragover', event => {
    const row = event.target.closest('.service-item')
    if (dragIndex === null || !row) return
    event.preventDefault()
    for (const item of list.querySelectorAll('.drop-before, .drop-after')) item.classList.remove('drop-before', 'drop-after')
    const { top, height } = row.getBoundingClientRect()
    row.classList.add(event.clientY < top + height / 2 ? 'drop-before' : 'drop-after')
  })
  list.addEventListener('drop', event => {
    const row = event.target.closest('.service-item')
    if (dragIndex === null || !row) return
    event.preventDefault()
    let target = Number(row.dataset.index) + (row.classList.contains('drop-after') ? 1 : 0)
    if (target > dragIndex) target--
    const from = dragIndex
    dragIndex = null
    api.move(from, target)
  })
  list.addEventListener('dragend', () => {
    dragIndex = null
    render()
  })

  container.querySelector('[data-add-preview]').addEventListener('click', () => api.addPreview())
  container.addEventListener('click', event => {
    const type = event.target.closest('[data-add-type]')?.dataset.addType
    if (type) api.newEntry(type)
    if (event.target.closest('[data-add-section]')) api.addSection()
    if (event.target.closest('[data-birthdays]')) api.birthdays?.()
    if (event.target.closest('[data-add-media]')) api.addMedia()
    if (event.target.closest('[data-loop]')) api.openLoop()
    if (event.target.closest('[data-summary]')) api.openSummary()
    if (event.target.closest('[data-print-sheets]')) api.openPrint()
    if (event.target.closest('[data-duplicate-service]')) api.duplicateService()
    if (event.target.closest('[data-save-template]')) api.saveTemplate()
    if (event.target.closest('[data-use-template]')) api.useTemplate(templateSelect.value)
    if (event.target.closest('[data-rename-template]')) api.renameTemplate(templateSelect.value)
    if (event.target.closest('[data-update-template]')) api.updateTemplate(templateSelect.value)
    if (event.target.closest('[data-remove-template]')) api.removeTemplate(templateSelect.value)
  })

  return { render }
}
