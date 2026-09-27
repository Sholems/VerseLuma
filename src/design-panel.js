// The Design tab: backgrounds, text style and slide layout. Controls are built once and kept in sync,
// so a slider being dragged is never replaced mid-drag.
import { BUILT_IN_BACKGROUNDS, FONT_OPTIONS, TEXT_COLORS } from './look.js'

const SEGMENTS = {
  effect: [['none', 'None'], ['shadow', 'Shadow'], ['outline', 'Outline']],
  align: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']],
  versesPerSlide: [['auto', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3']],
  referencePosition: [['below', 'Below'], ['top', 'Top'], ['bottom', 'Bottom'], ['hidden', 'Hidden']]
}

function segmented(setting, label) {
  const buttons = SEGMENTS[setting].map(([value, text]) => `<button type="button" data-value="${value}">${text}</button>`).join('')
  return `<div class="field"><span class="field-label">${label}</span><div class="segmented" role="group" aria-label="${label}" data-setting="${setting}">${buttons}</div></div>`
}

function swatch(background) {
  if (background.kind === 'image') return `<span class="bg-swatch" style="background-image:url('${background.url}')"></span>`
  if (background.kind === 'video') return `<span class="bg-swatch"><video src="${background.url}#t=1" muted preload="metadata"></video><i class="bg-badge">Video</i></span>`
  return `<span class="bg-swatch${background.kind === 'animated' ? ' animated' : ''}" style="background:${background.css}"></span>`
}

export function createDesignPanel(container, { canImport, onStyle, onImport, onRemove, onChurchName }) {
  container.innerHTML = `
    <section class="group">
      <div class="group-head"><h3>Background</h3>${canImport ? '<button type="button" class="link-button" data-action="import">+ Add picture or video</button>' : ''}</div>
      <div class="background-grid" data-role="backgrounds"></div>
      <label class="field range-field"><span class="field-label">Darken pictures and videos</span><input type="range" min="0" max="80" step="5" data-setting="dim"><output data-for="dim"></output></label>
    </section>
    <section class="group">
      <h3>Text</h3>
      <label class="field"><span class="field-label">Font</span><select data-setting="font">${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>
      <label class="field range-field"><span class="field-label">Largest text size</span><input type="range" min="60" max="140" step="5" data-setting="size"><output data-for="size"></output></label>
      <div class="field"><span class="field-label">Colour</span><div class="swatches" data-setting="textColor">${TEXT_COLORS.map(color => `<button type="button" data-value="${color.id}" title="${color.label}" aria-label="${color.label}" style="${color.value ? `--swatch:${color.value}` : ''}" class="${color.value ? '' : 'auto'}"></button>`).join('')}</div></div>
      ${segmented('effect', 'Effect')}
      ${segmented('align', 'Alignment')}
      <div class="switches">
        <label class="switch"><input type="checkbox" data-setting="bold"><span></span>Bold text</label>
        <label class="switch"><input type="checkbox" data-setting="verseNumbers"><span></span>Verse numbers</label>
      </div>
    </section>
    <section class="group">
      <h3>Slides</h3>
      ${segmented('versesPerSlide', 'Verses per slide')}
      <label class="field"><span class="field-label">Second version beside it</span><select data-setting="secondVersion"><option value="">None</option></select></label>
      ${segmented('referencePosition', 'Reference')}
    </section>
    <section class="group">
      <h3>Logo screen</h3>
      <label class="field"><span class="field-label">Church or ministry name</span><input id="churchName" maxlength="60" autocomplete="off"></label>
    </section>`

  const grid = container.querySelector('[data-role="backgrounds"]')
  let current = { style: null, backgrounds: [] }

  container.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.action === 'import') return onImport()
    if (target.dataset.remove) return onRemove(target.dataset.remove)
    if (target.dataset.background) return onStyle({ backgroundId: target.dataset.background })
    const group = target.closest('[data-setting]')
    if (group && target.dataset.value !== undefined) onStyle({ [group.dataset.setting]: target.dataset.value })
  })

  container.addEventListener('input', event => {
    const setting = event.target.dataset.setting
    if (event.target.id === 'churchName') return onChurchName(event.target.value)
    if (!setting) return
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'range' ? Number(event.target.value) : event.target.value
    onStyle({ [setting]: value })
  })

  function renderBackgrounds() {
    const all = [...BUILT_IN_BACKGROUNDS, ...current.backgrounds]
    grid.innerHTML = all.map(background => `
      <div class="bg-item${background.id === current.style.backgroundId ? ' selected' : ''}">
        <button type="button" class="bg-tile" data-background="${background.id}" aria-pressed="${background.id === current.style.backgroundId}">
          ${swatch(background)}<span class="bg-name">${background.name.replace(/[<>&"]/g, '')}</span>
        </button>
        ${background.id.startsWith('media:') ? `<button type="button" class="bg-remove" data-remove="${background.id}" aria-label="Remove ${background.name.replace(/[<>&"]/g, '')}">×</button>` : ''}
      </div>`).join('')
  }

  return {
    setVersions(versions) {
      const select = container.querySelector('select[data-setting="secondVersion"]')
      select.innerHTML = '<option value="">None</option>' + versions.map(version => `<option value="${version.id}">${version.abbreviation} — ${version.name.replace(/[<>&"]/g, '')}</option>`).join('')
      if (current.style) select.value = current.style.secondVersion
    },
    update({ style, backgrounds = current.backgrounds, churchName }) {
      const backgroundsChanged = backgrounds !== current.backgrounds || style.backgroundId !== current.style?.backgroundId
      current = { style, backgrounds }
      if (backgroundsChanged) renderBackgrounds()

      for (const control of container.querySelectorAll('input[data-setting], select[data-setting]')) {
        const value = style[control.dataset.setting]
        if (control.type === 'checkbox') control.checked = Boolean(value)
        else if (document.activeElement !== control || control.type !== 'range') control.value = String(value)
      }
      for (const group of container.querySelectorAll('.segmented[data-setting], .swatches[data-setting]')) {
        for (const button of group.querySelectorAll('button')) {
          const active = String(style[group.dataset.setting]) === button.dataset.value
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        }
      }
      container.querySelector('output[data-for="dim"]').textContent = `${style.dim}%`
      container.querySelector('output[data-for="size"]').textContent = `${style.size}%`
      const media = [...backgrounds].some(background => background.id === style.backgroundId)
      container.querySelector('input[data-setting="dim"]').disabled = !media
      const churchInput = container.querySelector('#churchName')
      if (churchName !== undefined && document.activeElement !== churchInput) churchInput.value = churchName
    }
  }
}
