// The Design tab: backgrounds, text style and slide layout. Controls are built once and kept in sync,
// so a slider being dragged is never replaced mid-drag.
import { BUILT_IN_BACKGROUNDS, FONT_OPTIONS, TEXT_COLORS, SCRIPTURE_LAYOUTS } from './look.js'
import { STYLE_PACKS, TEXT_PRESETS, presetStillApplies } from './text-presets.js'
import { CORNER_POSITIONS, LOGO_LAYOUTS } from './branding.js'

const SEGMENTS = {
  effect: [['none', 'None'], ['shadow', 'Shadow'], ['strong-shadow', 'Deep'], ['outline', 'Outline'], ['glow', 'Glow']],
  verticalPosition: [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']],
  align: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']],
  versesPerSlide: [['auto', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3']],
  referencePosition: [['above', 'Above'], ['below', 'Below'], ['top', 'Top edge'], ['bottom', 'Bottom edge'], ['hidden', 'Hidden']],
  textEntrance: [['none', 'None'], ['fade', 'Fade'], ['rise', 'Rise'], ['zoom', 'Zoom']],
  songLabel: [['none', 'Nothing'], ['section', 'Verse name'], ['title', 'Song title'], ['both', 'Both']],
  songFormat: [['standard', 'Standard'], ['hymnbook', 'Hymn book'], ['large', 'Large print']]
}

function segmented(setting, label) {
  const buttons = SEGMENTS[setting].map(([value, text]) => `<button type="button" data-value="${value}">${text}</button>`).join('')
  return `<div class="field"><span class="field-label">${label}</span><div class="segmented" role="group" aria-label="${label}" data-setting="${setting}">${buttons}</div></div>`
}

function colorControl(setting, label) {
  return `<div class="field color-field"><span class="field-label">${label}</span><div class="color-control"><div class="swatches" data-setting="${setting}">${TEXT_COLORS.map(color => `<button type="button" data-value="${color.id}" title="${color.label}" aria-label="${color.label}" style="${color.value ? `--swatch:${color.value}` : ''}" class="${color.value ? '' : 'auto'}"></button>`).join('')}</div><label class="custom-color" title="Choose a custom colour"><input type="color" data-setting="${setting}" aria-label="Custom ${label.toLowerCase()}"><span>Custom</span></label></div></div>`
}

function effectColorControl(setting, label) {
  return `<label class="field effect-color-field"><span class="field-label">${label}</span><input type="color" data-setting="${setting}" aria-label="${label}"></label>`
}

// A slider with its value shown beside it; unit is added to the number ("px", "%"…), or format(value) is used.
function rangeControl(setting, label, min, max, step = 1, unit = '') {
  return `<label class="field range-field"><span class="field-label">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" data-setting="${setting}"><output data-for="${setting}" data-unit="${unit}"></output></label>`
}

function fontSelect(setting, label, sameAs) {
  return `<label class="field"><span class="field-label">${label}</span><select data-setting="${setting}"><option value="">${sameAs}</option>${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>`
}

const OUTPUT_FORMATS = {
  lineSpacing: value => `${(value / 100).toFixed(2)}×`,
  maxLines: value => (Number(value) ? String(value) : 'Auto')
}

const DESIGN_MODE_KEY = 'spoken-word-design-mode'

function swatch(background) {
  if (background.kind === 'image') return `<span class="bg-swatch" style="background-image:url('${background.url}')"></span>`
  if (background.kind === 'video') return `<span class="bg-swatch"><video src="${background.url}#t=1" muted preload="metadata"></video><i class="bg-badge">Video</i></span>`
  if (background.frame) return `<span class="bg-swatch frame" style="background:${background.css};--flare:${background.flare}"><i></i><i></i></span>`
  return `<span class="bg-swatch${background.kind === 'animated' ? ' animated' : ''}" style="background:${background.css}"></span>`
}

const brandSegments = (setting, options, label) => `<div class="field"><span class="field-label">${label}</span><div class="segmented" role="group" aria-label="${label}" data-brand="${setting}">${options.map(([value, text]) => `<button type="button" data-value="${value}">${text}</button>`).join('')}</div></div>`

export function createDesignPanel(container, { canImport, canUploadLogo, onStyle, onImport, onRemove, onBranding, onUploadLogo, onPreset = () => {}, onView = () => {} }) {
  container.innerHTML = `
    <section class="group">
      <div class="group-head"><h3>Background</h3>${canImport ? '<button type="button" class="link-button" data-action="import">+ Add picture or video</button>' : ''}</div>
      <div class="background-grid" data-role="backgrounds"></div>
      <label class="field range-field"><span class="field-label">Darken pictures and videos</span><input type="range" min="0" max="80" step="5" data-setting="dim"><output data-for="dim"></output></label>
      <label class="switch"><input type="checkbox" data-setting="pictureMotion"><span></span>Gently move pictures (slow zoom and drift)</label>
    </section>
    <section class="group text-group">
      <div class="group-head"><h3>Text</h3>
        <div class="segmented mode-switch" role="group" aria-label="Text controls"><button type="button" data-design-mode="quick">Quick</button><button type="button" data-design-mode="advanced">Advanced</button></div>
      </div>
      <p class="field-label pack-label">Ready-made styles <small>background, fonts, colours and motion in one click</small></p>
      <div class="pack-grid" role="group" aria-label="Ready-made styles">${STYLE_PACKS.map(pack => {
        const background = BUILT_IN_BACKGROUNDS.find(entry => entry.id === pack.backgroundId)
        const font = FONT_OPTIONS.find(entry => entry.id === pack.font)
        return `<button type="button" class="pack-tile" data-style-pack="${pack.id}" title="${pack.hint}"><span class="pack-sample" style="background:${background.css}"><i style="color:${pack.referenceColor};font-family:${font.stack.replaceAll('"', "'")}">John 3:16</i><b style="font-family:${font.stack.replaceAll('"', "'")}">For God so loved</b></span><span>${pack.label}</span></button>`
      }).join('')}</div>
      <p class="field-label pack-label">Scripture layout <small>how the passage is presented</small></p>
      <div class="layout-grid segmented" data-setting="scriptureLayout" role="group" aria-label="Scripture layout">${SCRIPTURE_LAYOUTS.map(layout => `<button type="button" class="layout-tile layout-tile-${layout.id}" data-value="${layout.id}" title="${layout.hint}"><span class="layout-sample" aria-hidden="true"><i></i><i></i><i></i></span><span>${layout.label}</span></button>`).join('')}</div>
      <label class="field layout-words"><span class="field-label">Key words <small>for the Key words layout, separated by commas — empty picks God, LORD, Jesus, love, faith…</small></span><input type="text" data-setting="highlightWords" maxlength="160" placeholder="loved, strength, peace"></label>
      <p class="field-label">Text style</p>
      <div class="preset-grid" role="group" aria-label="Text style">${TEXT_PRESETS.map(preset => `<button type="button" class="preset-tile preset-${preset.id}" data-preset="${preset.id}" title="${preset.hint}"><span class="preset-sample">Aa</span><span>${preset.label}</span></button>`).join('')}</div>
      <p class="readability-note" data-role="readability" hidden></p>
      <label class="field"><span class="field-label">Font</span><select data-setting="font">${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>
      ${rangeControl('size', 'Largest text size', 60, 140, 5, '%')}
      ${colorControl('textColor', 'Main text colour')}
      ${segmented('align', 'Alignment')}
      <div class="switches">
        <label class="switch"><input type="checkbox" data-setting="bold"><span></span>Bold text</label>
        <label class="switch"><input type="checkbox" data-setting="verseNumbers"><span></span>Verse numbers</label>
        <label class="switch" title="Chooses light or dark text, strengthens the outline on busy video and dims behind the text only when needed"><input type="checkbox" data-setting="adaptive"><span></span>Adaptive Readability</label>
      </div>

      <div class="advanced-only">
        <details class="advanced-effects" open>
          <summary>Outline and shadow</summary>
          <div class="advanced-effects-grid">
            ${segmented('effect', 'Effect')}
            ${rangeControl('outlineSize', 'Outline width', 0, 12, 1, 'px')}
            ${rangeControl('outlineOpacity', 'Outline strength', 0, 100, 5, '%')}
            ${effectColorControl('outlineColor', 'Outline colour')}
            ${rangeControl('shadowBlur', 'Shadow softness', 0, 40, 1, 'px')}
            ${rangeControl('shadowDistance', 'Shadow distance', 0, 30, 1, 'px')}
            ${rangeControl('shadowAngle', 'Shadow direction', 0, 360, 15, '°')}
            ${rangeControl('shadowOpacity', 'Shadow strength', 0, 100, 5, '%')}
            ${effectColorControl('shadowColor', 'Shadow colour')}
          </div>
        </details>
        <details class="advanced-effects">
          <summary>Colours and fonts</summary>
          <div class="advanced-effects-grid">
            ${rangeControl('textOpacity', 'Text strength', 20, 100, 5, '%')}
            <label class="field"><span class="field-label">Titles and references font</span><select data-setting="headingFont">${FONT_OPTIONS.map(font => `<option value="${font.id}">${font.label}</option>`).join('')}</select></label>
            ${colorControl('titleColor', 'Titles colour')}
            ${colorControl('referenceColor', 'Scripture reference colour')}
            ${colorControl('verseNumberColor', 'Verse number colour')}
          </div>
        </details>
        <details class="advanced-effects">
          <summary>Spacing and fitting</summary>
          <div class="advanced-effects-grid">
            ${rangeControl('lineSpacing', 'Line spacing', 100, 200, 2)}
            ${rangeControl('paragraphSpacing', 'Space between verses', 0, 80, 2, 'px')}
            ${rangeControl('letterSpacing', 'Letter spacing', -2, 10, 0.5, 'px')}
            ${rangeControl('minTextSize', 'Smallest text allowed', 24, 90, 2, 'px')}
            <p class="hint">Text shrinks to fit the slide, but never below the smallest size. Longer text is flagged on the monitors.</p>
          </div>
        </details>
        <details class="advanced-effects">
          <summary>Position</summary>
          <div class="advanced-effects-grid">
            ${segmented('verticalPosition', 'Text sits at the')}
            ${rangeControl('boxWidth', 'Text box width', 50, 100, 2, '%')}
            ${rangeControl('safeMargin', 'Projector-safe margin', 0, 15, 1, '%')}
            <label class="switch"><input type="checkbox" data-view="safe"><span></span>Show the safe margin on the monitors</label>
          </div>
        </details>
        <details class="advanced-effects">
          <summary>Behind the text</summary>
          <div class="advanced-effects-grid">
            <label class="switch"><input type="checkbox" data-setting="textPanel"><span></span>Translucent panel behind the text</label>
            ${rangeControl('panelOpacity', 'Panel strength', 10, 95, 5, '%')}
            ${effectColorControl('panelColor', 'Panel colour')}
            ${rangeControl('backgroundBlur', 'Blur the background', 0, 20, 1, 'px')}
          </div>
        </details>
        <details class="advanced-effects">
          <summary>References and verse numbers</summary>
          <div class="advanced-effects-grid">
            ${fontSelect('referenceFont', 'Reference font', 'Same as titles')}
            ${rangeControl('referenceSize', 'Reference size', 50, 160, 5, '%')}
            ${fontSelect('verseNumberFont', 'Verse number font', 'Same as titles')}
            ${rangeControl('verseNumberSize', 'Verse number size', 20, 80, 2, '%')}
            ${rangeControl('verseNumberOpacity', 'Verse number strength', 20, 100, 5, '%')}
          </div>
        </details>
        <details class="advanced-effects">
          <summary>Songs and the second version</summary>
          <div class="advanced-effects-grid">
            ${rangeControl('titleSize', 'Song and slide title size', 50, 160, 5, '%')}
            ${fontSelect('lyricsFont', 'Lyrics font', 'Same as main text')}
            ${rangeControl('lyricsSize', 'Lyrics size', 50, 150, 5, '%')}
            ${fontSelect('parallelFont', 'Second version font', 'Same as main text')}
            ${colorControl('parallelColor', 'Second version colour')}
            ${rangeControl('parallelOpacity', 'Second version strength', 30, 100, 5, '%')}
            ${rangeControl('parallelSize', 'Second version size', 60, 120, 5, '%')}
          </div>
        </details>
      </div>
    </section>
    <section class="group">
      <h3>Slides</h3>
      ${segmented('versesPerSlide', 'Verses per slide')}
      <label class="field"><span class="field-label">Second version beside it</span><select data-setting="secondVersion"><option value="">None</option></select></label>
      ${segmented('referencePosition', 'Reference')}
      ${rangeControl('referenceGap', 'Space between passage and reference (Above / Below)', 0, 300, 10, '%')}
      ${segmented('textEntrance', 'Text entrance (the reference follows the words)')}
      ${segmented('songLabel', 'On song slides, show (where the reference goes)')}
      ${segmented('songFormat', 'Songs and hymns')}
      <div class="switches">
        <label class="switch"><input type="checkbox" data-setting="chorusHighlight"><span></span>Chorus stands out (bold, in the accent colour)</label>
        <label class="switch"><input type="checkbox" data-setting="sectionBadge"><span></span>Section badge in the corner (VERSE 2, CHORUS)</label>
        <label class="switch"><input type="checkbox" data-setting="nextLine"><span></span>Show the next line at the bottom</label>
        <label class="switch"><input type="checkbox" data-setting="repeatMarks"><span></span>Show repeated lines once with ×2</label>
        <label class="switch"><input type="checkbox" data-setting="amenEnding"><span></span>“Amen.” on the last slide</label>
      </div>
      ${rangeControl('maxLines', 'Max lines per slide', 0, 12, 1)}
      <p class="hint">"Auto" lets VerseLuma decide. Fewer lines means bigger text and more slides.</p>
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
      <div class="switches"><label class="switch"><input type="checkbox" data-brand="logoCard"><span></span>White card behind the logo (for dark logos)</label><label class="switch"><input type="checkbox" data-brand="logoBadge"><span></span>Corner logo as a round badge</label></div>
      <label class="field"><span class="field-label">Logo in the corner of every slide</span><select data-brand="corner">${CORNER_POSITIONS.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>
      <label class="field range-field" data-corner-only><span class="field-label">Corner logo size</span><input type="range" min="4" max="25" step="1" data-brand="cornerSize"><output data-for="cornerSize"></output></label>
      <label class="field range-field" data-corner-only><span class="field-label">Corner logo strength</span><input type="range" min="20" max="100" step="5" data-brand="cornerOpacity"><output data-for="cornerOpacity"></output></label>
      <p class="hint" data-role="brandHint"></p>` : ''}
      <div class="panel-actions compact"><button type="button" class="button" data-open-links>Social media &amp; links…</button></div>
      <p class="hint">Saved once, shown on Connect slides as QR codes or handles.</p>
    </section>`

  const grid = container.querySelector('[data-role="backgrounds"]')
  const textGroup = container.querySelector('.text-group')
  let mode = 'quick'
  try { mode = localStorage.getItem(DESIGN_MODE_KEY) === 'advanced' ? 'advanced' : 'quick' } catch {}
  function setMode(next) {
    mode = next
    textGroup.classList.toggle('advanced', mode === 'advanced')
    for (const button of textGroup.querySelectorAll('[data-design-mode]')) button.classList.toggle('active', button.dataset.designMode === mode)
    try { localStorage.setItem(DESIGN_MODE_KEY, mode) } catch {}
  }
  setMode(mode)
  let current = { style: null, backgrounds: [] }
  let branding = null

  container.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.designMode) return setMode(target.dataset.designMode)
    if (target.dataset.preset) return onPreset(target.dataset.preset)
    if (target.dataset.stylePack) return onPreset(`pack:${target.dataset.stylePack}`)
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
    if (event.target.dataset.view) return onView(event.target.dataset.view, event.target.checked)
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
    // How readable the preview is, from Adaptive Readability.
    setReadability(report) {
      const note = container.querySelector('[data-role="readability"]')
      if (!report) {
        note.hidden = true
        return
      }
      const labels = { good: 'Easy to read', fair: 'Readable, could be clearer', poor: 'Hard to read' }
      note.hidden = false
      note.className = `readability-note ${report.level}`
      note.textContent = `${labels[report.level]} · contrast ${report.contrast.toFixed(1)}:1${report.adjusted ? ' · adjusted automatically' : ''}${report.warnings.length ? ` — ${report.warnings[0]}` : ''}`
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
      for (const output of container.querySelectorAll('output[data-unit]')) {
        const value = style[output.dataset.for]
        output.textContent = OUTPUT_FORMATS[output.dataset.for] ? OUTPUT_FORMATS[output.dataset.for](value) : `${value}${output.dataset.unit}`
      }
      const activePreset = presetStillApplies(style) ? style.textPreset : ''
      for (const tile of container.querySelectorAll('[data-preset]')) tile.classList.toggle('active', tile.dataset.preset === activePreset)
      for (const setting of ['panelOpacity', 'panelColor']) container.querySelector(`[data-setting="${setting}"]`).disabled = !style.textPanel
      const media = [...backgrounds].some(background => background.id === style.backgroundId)
      container.querySelector('input[data-setting="dim"]').disabled = !media
    }
  }
}
