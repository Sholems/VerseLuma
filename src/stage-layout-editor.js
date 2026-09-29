// The stage layout editor: drag and resize the parts of the stage display, choose which are shown, and decide
// which layout each kind of service item uses. Changes reach the stage display as they are made.
import { STAGE_ITEM_TYPES, STAGE_REGIONS, newLayoutFrom, normalizeLayout, normalizeStageSettings, DEFAULT_STAGE_LAYOUTS } from './stage-layouts.js'
import { escapeHtml } from './html.js'

const SNAP = 1

export function createStageLayoutEditor({ getSettings, onChange, askText }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'dialog layout-editor'
  dialog.setAttribute('aria-label', 'Stage layouts')
  dialog.innerHTML = `
    <header><h2>Stage layouts</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="layout-editor-body">
      <aside class="layout-list">
        <div class="layout-items" data-layout-list></div>
        <div class="panel-actions compact">
          <button type="button" class="button" data-layout-new>Duplicate</button>
          <button type="button" class="button" data-layout-rename>Rename</button>
          <button type="button" class="link-button danger" data-layout-delete>Delete</button>
        </div>
      </aside>
      <section class="layout-stage">
        <div class="layout-canvas" data-canvas></div>
        <p class="hint">Drag a box to move it, or its corner to resize it. The stage display changes as you go.</p>
        <div class="region-controls" data-regions></div>
      </section>
      <aside class="layout-settings">
        <h3 class="dialog-section">Use it for</h3>
        <label class="field"><span class="field-label">Everything else</span><select data-default-layout></select></label>
        <div data-type-layouts></div>
        <h3 class="dialog-section">Sermon timer warnings</h3>
        <label class="field"><span class="field-label">Warn when this many minutes are left</span><input type="number" min="0" max="30" data-timer="warnMinutes"></label>
        <label class="field effect-color-field"><span class="field-label">Warning colour</span><input type="color" data-timer="warnColor"></label>
        <label class="field effect-color-field"><span class="field-label">Over time colour</span><input type="color" data-timer="overColor"></label>
        <label class="switch"><input type="checkbox" data-timer="flash"><span></span>Flash when over time</label>
      </aside>
    </div>
    <footer class="dialog-foot"><button type="button" class="link-button" data-layout-reset>Reset this layout</button><span class="spacer"></span><button type="button" class="button accent" data-close>Done</button></footer>`
  document.body.append(dialog)

  const canvas = dialog.querySelector('[data-canvas]')
  let selectedLayoutId = null
  let selectedRegion = 'current'
  let drag = null

  const settings = () => getSettings()
  const layout = () => settings().layouts.find(entry => entry.id === selectedLayoutId) || settings().layouts[0]

  function commit(next) {
    onChange(normalizeStageSettings(next))
    render()
  }

  function updateLayout(change) {
    const current = settings()
    commit({ ...current, layouts: current.layouts.map(entry => (entry.id === layout().id ? normalizeLayout(change(structuredClone(entry)), entry) : entry)) })
  }

  function renderCanvas(regions = layout().regions) {
    canvas.innerHTML = STAGE_REGIONS.map(([id, label]) => {
      const region = regions[id]
      return `<div class="layout-box${region.visible ? '' : ' off'}${id === selectedRegion ? ' selected' : ''}" data-box="${id}" style="left:${region.x}%;top:${region.y}%;width:${region.w}%;height:${region.h}%">
        <span>${escapeHtml(label)}</span><i class="layout-handle" data-handle="${id}" aria-hidden="true"></i></div>`
    }).join('')
  }

  function render() {
    const current = settings()
    if (!current.layouts.some(entry => entry.id === selectedLayoutId)) selectedLayoutId = current.defaultId
    const active = layout()
    dialog.querySelector('[data-layout-list]').innerHTML = current.layouts.map(entry =>
      `<button type="button" class="layout-item${entry.id === active.id ? ' active' : ''}" data-layout="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}${entry.id === current.defaultId ? ' <small>default</small>' : ''}</button>`).join('')
    dialog.querySelector('[data-layout-delete]').disabled = current.layouts.length < 2
    dialog.querySelector('[data-layout-reset]').hidden = !DEFAULT_STAGE_LAYOUTS.some(entry => entry.id === active.id)
    renderCanvas()
    const region = active.regions[selectedRegion]
    dialog.querySelector('[data-regions]').innerHTML = `
      <div class="region-toggles">${STAGE_REGIONS.map(([id, label]) => `<label class="region-toggle${id === selectedRegion ? ' selected' : ''}"><input type="checkbox" data-visible="${id}" ${active.regions[id].visible ? 'checked' : ''}><span data-pick="${id}">${escapeHtml(label)}</span></label>`).join('')}</div>
      <label class="field range-field"><span class="field-label">Text size in “${escapeHtml(STAGE_REGIONS.find(([id]) => id === selectedRegion)[1])}”</span><input type="range" min="50" max="200" step="5" data-scale value="${region.scale}"><output>${region.scale}%</output></label>`
    const options = current.layouts.map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')
    const defaultSelect = dialog.querySelector('[data-default-layout]')
    defaultSelect.innerHTML = options
    defaultSelect.value = current.defaultId
    dialog.querySelector('[data-type-layouts]').innerHTML = STAGE_ITEM_TYPES.map(([type, label]) =>
      `<label class="field"><span class="field-label">${escapeHtml(label)}</span><select data-type="${type}"><option value="">The default</option>${options}</select></label>`).join('')
    for (const select of dialog.querySelectorAll('[data-type]')) select.value = current.byType[select.dataset.type] || ''
    for (const input of dialog.querySelectorAll('[data-timer]')) {
      const value = current.timer[input.dataset.timer]
      if (input.type === 'checkbox') input.checked = Boolean(value)
      else input.value = String(value)
    }
  }

  // ——— Dragging and resizing ———
  canvas.addEventListener('pointerdown', event => {
    const box = event.target.closest('[data-box]')
    if (!box) return
    event.preventDefault()
    selectedRegion = box.dataset.box
    const start = structuredClone(layout().regions)
    drag = { id: box.dataset.box, resize: Boolean(event.target.closest('[data-handle]')), x: event.clientX, y: event.clientY, start, regions: start }
    canvas.setPointerCapture(event.pointerId)
    render()
  })
  canvas.addEventListener('pointermove', event => {
    if (!drag) return
    const rect = canvas.getBoundingClientRect()
    const dx = Math.round(((event.clientX - drag.x) / rect.width) * 100 / SNAP) * SNAP
    const dy = Math.round(((event.clientY - drag.y) / rect.height) * 100 / SNAP) * SNAP
    const origin = drag.start[drag.id]
    const moved = { ...origin }
    if (drag.resize) {
      moved.w = Math.min(100 - origin.x, Math.max(5, origin.w + dx))
      moved.h = Math.min(100 - origin.y, Math.max(5, origin.h + dy))
    } else {
      moved.x = Math.min(100 - origin.w, Math.max(0, origin.x + dx))
      moved.y = Math.min(100 - origin.h, Math.max(0, origin.y + dy))
    }
    drag.regions = { ...drag.start, [drag.id]: moved }
    renderCanvas(drag.regions)
  })
  const endDrag = () => {
    if (!drag) return
    const { regions } = drag
    drag = null
    updateLayout(entry => ({ ...entry, regions }))
  }
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)

  // ——— Everything else ———
  dialog.addEventListener('click', async event => {
    if (event.target.closest('[data-close]')) return dialog.close()
    const layoutButton = event.target.closest('[data-layout]')
    if (layoutButton) {
      selectedLayoutId = layoutButton.dataset.layout
      return render()
    }
    const pick = event.target.closest('[data-pick]')
    if (pick) {
      event.preventDefault()
      selectedRegion = pick.dataset.pick
      return render()
    }
    if (event.target.closest('[data-layout-new]')) {
      const name = await askText({ title: 'New stage layout', label: 'Layout name', value: `${layout().name} copy`, confirm: 'Create layout' })
      if (!name?.trim()) return
      const copy = newLayoutFrom(layout(), name.trim())
      selectedLayoutId = copy.id
      commit({ ...settings(), layouts: [...settings().layouts, copy] })
    }
    if (event.target.closest('[data-layout-rename]')) {
      const name = await askText({ title: 'Rename stage layout', label: 'Layout name', value: layout().name, confirm: 'Rename' })
      if (name?.trim()) updateLayout(entry => ({ ...entry, name: name.trim() }))
    }
    if (event.target.closest('[data-layout-delete]')) {
      const current = settings()
      if (current.layouts.length < 2 || !window.confirm(`Delete the “${layout().name}” stage layout?`)) return
      commit({ ...current, layouts: current.layouts.filter(entry => entry.id !== layout().id) })
    }
    if (event.target.closest('[data-layout-reset]')) {
      const original = DEFAULT_STAGE_LAYOUTS.find(entry => entry.id === layout().id)
      if (original) updateLayout(entry => ({ ...entry, regions: structuredClone(original.regions) }))
    }
  })
  dialog.addEventListener('input', event => {
    const target = event.target
    if (target.dataset.visible) updateLayout(entry => { entry.regions[target.dataset.visible].visible = target.checked; return entry })
    else if (target.dataset.scale !== undefined) updateLayout(entry => { entry.regions[selectedRegion].scale = Number(target.value); return entry })
    else if (target.dataset.defaultLayout !== undefined) commit({ ...settings(), defaultId: target.value })
    else if (target.dataset.type) commit({ ...settings(), byType: { ...settings().byType, [target.dataset.type]: target.value } })
    else if (target.dataset.timer) {
      const value = target.type === 'checkbox' ? target.checked : target.type === 'number' ? Number(target.value) : target.value
      commit({ ...settings(), timer: { ...settings().timer, [target.dataset.timer]: value } })
    }
  })

  return {
    open(layoutId = null) {
      selectedLayoutId = layoutId || settings().defaultId
      render()
      dialog.showModal()
    }
  }
}
