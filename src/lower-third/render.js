// Draws the livestream lower third: the caption for the live slide (in the chosen design, with its entrance and
// exit, split into readable pieces), and name titles such as "Pastor Jane Doe · Senior Pastor". Used by the
// livestream window, the transparent Browser-source overlay and the operator's preview.
import '../fonts.js'
import './lower-third.css'
import { STREAM_KEY_COLORS, STREAM_TEMPLATES, avoidOrphan, easingCurve, captionParts, chunkParts, normalizeStreamSettings, readingTime } from './settings.js'

const FRAMES = { '16:9': [1920, 1080], '9:16': [1080, 1920] }
const TEMPLATE_IDS = STREAM_TEMPLATES.map(([id]) => id)

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function buildCaption() {
  const caption = element('section', 'lt')
  caption.setAttribute('aria-live', 'polite')
  caption.innerHTML = `
    <div class="lt-tab"></div>
    <div class="lt-band">
      <i class="lt-accent" aria-hidden="true"></i>
      <img class="lt-logo" alt="" hidden>
      <i class="lt-progress" aria-hidden="true" hidden><b></b></i>
      <div class="lt-body">
        <p class="lt-title" hidden></p>
        <p class="lt-text"></p>
        <p class="lt-second" hidden><b></b> <span></span></p>
        <p class="lt-ref" hidden></p>
      </div>
    </div>`
  return caption
}

function buildNameTitle() {
  const title = element('section', 'lt-name')
  title.innerHTML = '<div class="lt-name-band"><i class="lt-accent" aria-hidden="true"></i><strong></strong><span></span></div>'
  return title
}

// options.transparent: no key colour behind the caption (the Browser-source overlay and the preview).
export function createLowerThird(root, { transparent = false } = {}) {
  root.classList.add('lt-root')
  root.classList.toggle('transparent', transparent)
  const frame = element('div', 'lt-frame')
  const caption = buildCaption()
  const nameTitle = buildNameTitle()
  frame.append(caption, nameTitle)
  root.append(frame)

  let settings = normalizeStreamSettings()
  let shownKey = ''
  let showing = false
  let pieces = []
  let pieceIndex = 0
  let pieceTimer = null
  let hideTimer = null
  let exitTimer = null
  let nameKey = ''
  let nameTimer = null
  let size = [1920, 1080]

  function layout() {
    const [width, height] = size
    frame.style.width = `${width}px`
    frame.style.height = `${height}px`
    const scale = Math.min(root.clientWidth / width, root.clientHeight / height) || 0
    frame.style.transform = `translate(${(root.clientWidth - width * scale) / 2}px, ${(root.clientHeight - height * scale) / 2}px) scale(${scale})`
  }
  new ResizeObserver(layout).observe(root)

  function applySettings(message, template) {
    settings = normalizeStreamSettings(message.stream)
    size = FRAMES[settings.aspect]
    layout()
    const vars = {
      '--key': STREAM_KEY_COLORS[settings.key],
      '--band': settings.bandColor,
      '--band2': settings.gradient ? settings.bandColor2 : settings.bandColor,
      '--text': settings.textColor,
      '--accent': settings.accentColor,
      // Over a key colour a see-through band would be keyed out too, so it is solid there.
      '--band-opacity': String(settings.band ? (transparent ? settings.bandOpacity / 100 : 1) : 0),
      '--stripe-opacity': String(settings.stripeOpacity / 100),
      '--fs': `${Math.round(size[1] * settings.textHeight / 100)}px`,
      '--max-lines': String(settings.maxLines),
      '--safe': `${settings.safeMargin}px`,
      '--anim-ms': `${settings.animationMs}ms`,
      '--ease': easingCurve(settings.easing),
      '--stagger': `${settings.staggerMs}ms`,
      '--soft-edge': `${settings.softEdge * 4}px`,
      '--logo-scale': String(settings.logoSize / 100),
      '--font': message.font || '"Segoe UI", sans-serif'
    }
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
    for (const id of TEMPLATE_IDS) frame.classList.toggle(`tpl-${id}`, template === id)
    frame.classList.toggle('pos-top', settings.position === 'top')
    frame.classList.toggle('vertical', settings.aspect === '9:16')
    frame.classList.toggle('soft', settings.softEdge > 0)
    frame.classList.toggle('stagger', settings.stagger && settings.animation !== 'cut')
    frame.classList.toggle('accent-draw', settings.accentDraw && settings.animation !== 'cut')
    for (const [id] of [['fade-rise'], ['slide-up'], ['wipe'], ['scale'], ['cut']]) frame.classList.toggle(`anim-${id}`, settings.animation === id)
    frame.dataset.reference = settings.referenceStyle
    // The logo: always on the left in the church-branded design, otherwise where the operator put it.
    const logo = caption.querySelector('.lt-logo')
    const position = template === 'branded' && settings.logo === 'none' ? 'left' : settings.logo
    logo.hidden = !message.logoUrl || position === 'none'
    if (!logo.hidden && logo.getAttribute('src') !== message.logoUrl) logo.src = message.logoUrl
    frame.dataset.logo = logo.hidden ? 'none' : position
  }

  // Roughly how many characters fit on one line of the band, for splitting long verses into pieces.
  function charsPerLine(template) {
    const width = template === 'corner' ? size[0] * 0.42 : size[0] - settings.safeMargin * 2 - 120
    const fontSize = size[1] * settings.textHeight / 100
    return Math.max(16, Math.floor(width / (fontSize * 0.52)))
  }

  function fillPiece(parts, template) {
    const text = caption.querySelector('.lt-text')
    const title = caption.querySelector('.lt-title')
    const second = caption.querySelector('.lt-second')
    const reference = caption.querySelector('.lt-ref')
    const tab = caption.querySelector('.lt-tab')
    text.replaceChildren()
    if (parts.kind === 'scripture') {
      const numbered = parts.verses.length > 1
      parts.verses.forEach((verse, index) => {
        if (index) text.append(' ')
        if (numbered && verse.number && !verse.continued) text.append(element('sup', null, String(verse.number)))
        text.append(index === parts.verses.length - 1 ? avoidOrphan(verse.text) : verse.text)
      })
    } else {
      parts.lines.forEach((line, index) => {
        if (index) text.append(element('br'))
        text.append(index === parts.lines.length - 1 ? avoidOrphan(line) : line)
      })
    }
    // Two versions: the second one, smaller, under the first (in the "Two versions" design).
    const showSecond = template === 'bilingual' && parts.second
    second.hidden = !showSecond
    if (showSecond) {
      second.querySelector('b').textContent = parts.second.label
      // Only the verses in this piece of the passage, so both versions move on together.
      const numbers = new Set(parts.verses.map(verse => verse.number).filter(Boolean))
      const matching = (parts.second.verses || []).filter(verse => numbers.has(verse.number))
      second.querySelector('span').textContent = matching.length ? matching.map(verse => verse.text).join(' ') : ''
      second.hidden = !matching.length
    }
    // Where the reference or title goes: on a tab above the band, in the band, or as a small chip.
    const label = parts.kind === 'scripture' ? parts.reference : parts.title
    const style = template === 'split' ? 'tab' : settings.referenceStyle
    tab.textContent = style === 'tab' ? label : ''
    tab.hidden = style !== 'tab' || !label
    title.hidden = true
    reference.hidden = !label || style === 'tab' || style === 'hidden'
    reference.textContent = label || ''
    reference.classList.toggle('chip', style === 'chip')
    if (parts.kind !== 'scripture' && label && style === 'band') {
      // Titles of songs and slides sit above the words rather than after them.
      title.hidden = false
      title.textContent = label
      reference.hidden = true
    }
  }

  // Splits the caption into pieces that really fit: estimate, then check each piece and split smaller if needed.
  function fittedPieces(parts, template) {
    let perLine = charsPerLine(template)
    let result = chunkParts(parts, { maxLines: settings.maxLines, charsPerLine: perLine, chunk: settings.chunk })
    if (!settings.chunk) return result
    const text = caption.querySelector('.lt-text')
    // Measuring fills the caption in; put back what was on screen afterwards.
    const band = caption.querySelector('.lt-band')
    const tab = caption.querySelector('.lt-tab')
    const saved = { band: band.innerHTML, tab: tab.textContent, tabHidden: tab.hidden }
    const restore = () => {
      if (!showing) return
      band.innerHTML = saved.band
      tab.textContent = saved.tab
      tab.hidden = saved.tabHidden
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const tooBig = result.some(piece => {
        fillPiece(piece, template)
        return text.scrollHeight > text.clientHeight + 2
      })
      if (!tooBig) break
      perLine = Math.floor(perLine * 0.86)
      result = chunkParts(parts, { maxLines: settings.maxLines, charsPerLine: perLine, chunk: true })
    }
    restore()
    return result
  }

  // 3. Name titles sit just above the caption when both are showing.
  function placeNameTitle() {
    const height = showing ? caption.offsetHeight : 0
    root.style.setProperty('--caption-h', `${height}px`)
  }

  function clearTimers() {
    clearTimeout(pieceTimer)
    clearTimeout(hideTimer)
  }

  function enter() {
    clearTimeout(exitTimer)
    caption.classList.remove('leaving')
    caption.classList.remove('on')
    void caption.offsetWidth
    caption.classList.add('on')
    showing = true
  }

  function leave() {
    clearTimers()
    if (!showing) return
    showing = false
    caption.classList.add('leaving')
    exitTimer = setTimeout(() => {
      caption.classList.remove('on', 'leaving')
      placeNameTitle()
    }, settings.animationMs)
  }

  // A new piece of the same caption: only the words change, the band stays.
  function swapText(parts, template) {
    const body = caption.querySelector('.lt-body')
    const tab = caption.querySelector('.lt-tab')
    const half = Math.max(0, Math.min(250, settings.animationMs / 2))
    body.classList.add('swapping')
    tab.classList.add('swapping')
    setTimeout(() => {
      fillPiece(parts, template)
      body.classList.remove('swapping')
      tab.classList.remove('swapping')
    }, half)
  }

  // A long passage shown in parts: a thin line along the band shows how far through it is.
  function showProgress() {
    const bar = caption.querySelector('.lt-progress')
    bar.hidden = pieces.length < 2
    bar.firstElementChild.style.width = `${(pieceIndex + 1) / Math.max(1, pieces.length) * 100}%`
  }

  function schedule(template) {
    clearTimers()
    showProgress()
    if (pieceIndex < pieces.length - 1) {
      pieceTimer = setTimeout(() => {
        pieceIndex++
        swapText(pieces[pieceIndex], template)
        schedule(template)
      }, readingTime(pieces[pieceIndex], settings.readingWpm))
    } else if (settings.autoHide) {
      hideTimer = setTimeout(leave, settings.autoHide * 1000)
    }
  }

  function renderCaption(message, template) {
    const parts = message.visible === false ? null : captionParts(message, settings)
    const key = JSON.stringify([parts, template, settings.maxLines, settings.chunk, settings.referenceStyle])
    if (key === shownKey) return
    shownKey = key
    if (!parts) return leave()
    pieces = fittedPieces(parts, template)
    pieceIndex = 0
    if (showing && settings.textOnly) swapText(pieces[0], template)
    else {
      fillPiece(pieces[0], template)
      enter()
    }
    placeNameTitle()
    schedule(template)
  }

  function renderNameTitle(title) {
    const key = title ? `${title.id}|${title.kind}|${title.name}|${title.role}` : ''
    if (key === nameKey) return
    nameKey = key
    clearTimeout(nameTimer)
    if (!title) {
      nameTitle.classList.remove('on')
      return
    }
    // A message ("Welcome online · Say hello in the chat") reads as a sentence; a name has its role in capitals.
    nameTitle.classList.toggle('message', title.kind === 'message')
    nameTitle.querySelector('strong').textContent = title.name
    nameTitle.querySelector('span').textContent = title.role || ''
    nameTitle.querySelector('span').hidden = !title.role
    placeNameTitle()
    nameTitle.classList.remove('on')
    void nameTitle.offsetWidth
    nameTitle.classList.add('on')
    if (title.until) nameTimer = setTimeout(() => nameTitle.classList.remove('on'), Math.max(0, title.until - Date.now()))
  }

  return {
    // message: { mode, slide, stream, font, logoUrl, visible, template, nameTitle }
    render(message) {
      if (!message) return
      const template = TEMPLATE_IDS.includes(message.template) ? message.template : normalizeStreamSettings(message.stream).template
      applySettings(message, template)
      renderCaption(message, template)
      renderNameTitle(message.nameTitle || null)
    },
    get showing() { return showing }
  }
}
