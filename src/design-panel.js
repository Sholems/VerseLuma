// The Design tab: backgrounds, text style and slide layout. Controls are built once and kept in sync,
// so a slider being dragged is never replaced mid-drag.
import { BUILT_IN_BACKGROUNDS, FONT_OPTIONS, TEXT_COLORS } from './look.js'
import { CORNER_POSITIONS, LOGO_LAYOUTS } from './branding.js'

const SEGMENTS = {
  effect: [['none', 'None'], ['shadow', 'Shadow'], ['strong-shadow', 'Deep'], ['outline', 'Outline'], ['glow', 'Glow'], ['panel', 'Panel']],
  align: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']],
  versesPerSlide: [['auto', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3']],
  referencePosition: [['below', 'Below'], ['top', 'Top'], ['bottom', 'Bottom'], ['hidden', 'Hidden']]
}

function segmented(setting, label) {
  const buttons = SEGMENTS[setting].map(([value, text]) => `<button type="button" data-value="${value}">${text}</button>`).join('')
  return `<div class="field"><span class="field-label">${label}</span><div class="segmented" role="group" aria-label="${label}" data-setting="${setting}">${buttons}</div></div>`
}

function colorControl(setting, label) {
  return `<div class="field color-field"><span class="field-label">${label}</span><div class="color-control"><div class="swatches" data-setting="${setting}">${TEXT_COLORS.map(color => `<button type="button" data-value="${color.id}" title="${color.label}" aria-label="${color.label}" style="${color.value ? `--swatch:${color.value}` : ''}" class="${color.value ? '' : 'auto'}"></button>`).join('')}</div><label class="custom-color" title="Choose a custom colour"><input type="color" data-setting="${setting}" aria-label="Custom ${label.toLowerCase()}"><span>Custom</span></label></div></div>`
}

function swatch(background) {
  if (background.kind === 'image') return `<span class="bg-swatch" style="background-image:url('${background.url}')"></span>`
  if (background.kind === 'video') return `<span class="bg-swatch"><video src="${background.url}#t=1" muted preload="metadata"></video><i class="bg-badge">Video</i></span>`
  return `<span class="bg-swatch${background.kind === 'animated' ? ' animated' : ''}" style="background:${background.css}"></span>`
}

const brandSegments = (setting, options, label) => `<div class="field"><span class="field-label">${label}</span><div class="segmented" role="group" aria-label="${label}" data-brand="${setting}">${options.map(([value, text]) => `<button type="button" data-value="${value}">${text}</button>`).join('')}</div></div>`

export function createDesignPanel(container, { canImport, canUploadLogo, onStyle, onImport, onRemove, onBranding, onUploadLogo }) {
  container.innerHTML = `
    <section class="group">
      <div class="group-head"><h3>Background</h3>${canImport ? '<button type="button" class="link-button" data-action="import">+ Add picture or video</button>' : ''}</div>
      <div class="background-grid" data-role="backgrounds"></div>
      <label class="field range-field"><span class="field-label">Darken pictures and videos</span><input type="range" min="0" max="80" step="5" data-setting="dim"><output data-for="dim"></output></label>
    </section>
    <section class="group">
      <h3>Text</h3>
      <label class="field"><span class="field-label">Font</span><select data-setting="font">${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>
      <label class="field"><span class="field-label">Titles and references font</span><select data-setting="headingFont">${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>
      <label class="field range-field"><span class="field-label">Largest text size</span><input type="range" min="60" max="140" step="5" data-setting="size"><output data-for="size"></output></label>
      ${colorControl('textColor', 'Main text colour')}
      ${colorControl('titleColor', 'Titles colour')}
      ${colorControl('referenceColor', 'Scripture reference colour')}
      ${colorControl('verseNumberColor', 'Verse number colour')}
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
      <h3>Church branding</h3>
      ${canUploadLogo ? `<div class="logo-picker">
        <div class="logo-preview" data-role="logoPreview"><span>No logo yet</span></div>
        <div class="logo-actions">
          <button type="button" class="button" data-action="upload-logo">Upload logo</button>
          <button type="button" class="link-button" data-action="remove-logo" hidden>Remove</button>
          <small>A PNG with a see-through background looks best.</small>
        </div>
      </div>` : ''}
      <label class="field"><span class="field-label">Church or ministry name</span><input id="churchName" data-brand="name" maxlength="60" autocomplete="off" placeholder="e.g. Grace Community Church"></label>
      <label class="field"><span class="field-label">Line under the name</span><input data-brand="line" maxlength="80" autocomplete="off" placeholder="e.g. Welcome"></label>
      ${canUploadLogo ? `${brandSegments('layout', LOGO_LAYOUTS, 'Logo screen shows')}
      <div class="switches"><label class="switch"><input type="checkbox" data-brand="logoCard"><span></span>White card behind the logo (for dark logos)</label></div>
      <label class="field"><span class="field-label">Logo in the corner of every slide</span><select data-brand="corner">${CORNER_POSITIONS.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>
      <label class="field range-field" data-corner-only><span class="field-label">Corner logo size</span><input type="range" min="4" max="25" step="1" data-brand="cornerSize"><output data-for="cornerSize"></output></label>
      <label class="field range-field" data-corner-only><span class="field-label">Corner logo strength</span><input type="range" min="20" max="100" step="5" data-brand="cornerOpacity"><output data-for="cornerOpacity"></output></label>
      <p class="hint" data-role="brandHint"></p>` : ''}
    </section>`

  const grid = container.querySelector('[data-role="backgrounds"]')
  let current = { style: null, backgrounds: [] }
  let branding = null

  container.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.action === 'import') return onImport()
    if (target.dataset.action === 'upload-logo') return onUploadLogo()
    if (target.dataset.action === 'remove-logo') return onBranding({ logoFile: null })
    const brandGroup = target.closest('[data-brand]')
    if (brandGroup && target.dataset.value !== undefined) return onBranding({ [brandGroup.dataset.brand]: target.dataset.value })
    if (target.dataset.remove) return onRemove(target.dataset.remove)
    if (target.dataset.background) return onStyle({ backgroundId: target.dataset.background })
    const group = target.closest('[data-setting]')
    if (group && target.dataset.value !== undefined) onStyle({ [group.dataset.setting]: target.dataset.value })
  })

  container.addEventListener('input', event => {
    const setting = event.target.dataset.setting
    const brand = event.target.dataset.brand
    if (brand) return onBranding({ [brand]: event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'range' ? Number(event.target.value) : event.target.value })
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
    setBranding(next, logoUrl) {
      branding = next
      for (const control of container.querySelectorAll('input[data-brand], select[data-brand]')) {
        if (document.activeElement === control && control.type !== 'range') continue
        if (control.type === 'checkbox') control.checked = Boolean(next[control.dataset.brand])
        else control.value = String(next[control.dataset.brand] ?? '')
      }
      for (const group of container.querySelectorAll('.segmented[data-brand]')) {
        for (const button of group.querySelectorAll('button')) {
          const active = next[group.dataset.brand] === button.dataset.value
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        }
      }
      for (const output of container.querySelectorAll('output[data-for^="corner"]')) {
        output.textContent = output.dataset.for === 'cornerSize' ? `${next.cornerSize}%` : `${next.cornerOpacity}%`
      }
      const preview = container.querySelector('[data-role="logoPreview"]')
      if (!preview) return
      preview.replaceChildren()
      if (logoUrl) {
        const image = document.createElement('img')
        image.src = logoUrl
        image.alt = 'Your logo'
        preview.append(image)
      } else preview.innerHTML = '<span>No logo yet</span>'
      container.querySelector('[data-action="remove-logo"]').hidden = !logoUrl
      container.querySelector('[data-action="upload-logo"]').textContent = logoUrl ? 'Change logo' : 'Upload logo'
      for (const row of container.querySelectorAll('[data-corner-only]')) row.hidden = !logoUrl || next.corner === 'off'
      container.querySelector('[data-brand="corner"]').disabled = !logoUrl
      container.querySelector('[data-role="brandHint"]').textContent = logoUrl
        ? 'Press L (or Logo) to show the logo screen. The corner logo hides itself during pictures, videos and black screens.'
        : 'Upload a logo to show it on the logo screen, in a corner of every slide and on the phone pages.'
    },
    update({ style, backgrounds = current.backgrounds }) {
      const backgroundsChanged = backgrounds !== current.backgrounds || style.backgroundId !== current.style?.backgroundId
      current = { style, backgrounds }
      if (backgroundsChanged) renderBackgrounds()

      for (const control of container.querySelectorAll('input[data-setting], select[data-setting]')) {
        const value = style[control.dataset.setting]
        if (control.type === 'checkbox') control.checked = Boolean(value)
        else if (control.type === 'color') control.value = /^#[0-9a-f]{6}$/i.test(String(value)) ? value : '#ffffff'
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
    }
  }
}
