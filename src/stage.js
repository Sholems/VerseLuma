// Draws what the congregation sees. The projector window and the operator's preview and live monitors all
// use this, on a 1920-pixel-wide stage scaled to fit, so the monitors match the projector exactly.
import './stage.css'
import { fontStack, resolveStyleColor, resolveTextColor } from './look.js'
import { ALERT_SPEED, formatDuration, remaining } from './timers.js'
import { qrSvg } from './qr.js'

export const STAGE_WIDTH = 1920
const BASE_FONT_SIZE = 86
const MIN_FONT_SIZE = 30
const FADE_MS = 450

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function referenceLabel(slide) {
  return [slide.reference, slide.translation].filter(Boolean).join(' · ')
}

function buildBackgroundLayer(background, playVideo) {
  const layer = element('div', 'stage-background-layer')
  if (background.kind === 'image') {
    layer.style.backgroundImage = `url("${background.url}")`
  } else if (background.kind === 'video') {
    const video = element('video')
    Object.assign(video, { src: background.url, muted: true, loop: true, playsInline: true, autoplay: playVideo, preload: playVideo ? 'auto' : 'metadata' })
    video.setAttribute('aria-hidden', 'true')
    layer.append(video)
  } else {
    layer.style.background = background.css
    if (background.kind === 'animated') layer.classList.add('animated')
  }
  return layer
}

function buildVerses(verses, style) {
  const paragraph = element('p', 'stage-verses')
  for (const verse of verses) {
    const span = element('span', 'stage-verse')
    if (style.verseNumbers) span.append(element('sup', null, String(verse.number)))
    span.append(document.createTextNode(verse.text))
    paragraph.append(span, document.createTextNode(' '))
  }
  return paragraph
}

function buildScripture(slide, style) {
  const content = element('div', 'stage-content scripture')
  const body = element('div', 'stage-body')
  if (slide.parallel) {
    // Two versions side by side, each headed by its abbreviation.
    const columns = element('div', 'stage-columns')
    for (const [abbreviation, verses] of [[slide.translation, slide.verses], [slide.parallel.abbreviation, slide.parallel.verses]]) {
      const column = element('div', 'stage-column')
      column.append(element('div', 'stage-column-label', abbreviation || ''), buildVerses(verses, style))
      columns.append(column)
    }
    body.append(columns)
  } else {
    body.append(buildVerses(slide.verses, style))
  }
  const label = slide.parallel ? slide.reference : referenceLabel(slide)
  if (style.referencePosition === 'below') body.append(element('p', 'stage-reference', label))
  if (style.referencePosition === 'top') content.append(element('div', 'stage-reference corner top', label))
  content.append(body)
  if (style.referencePosition === 'bottom') content.append(element('div', 'stage-reference corner bottom', label))
  return content
}

// Song lyrics: one line per sung line, with the song's credits on its first slide.
function buildLyrics(slide) {
  const content = element('div', 'stage-content lyrics')
  const body = element('div', 'stage-body')
  const lines = element('p', 'stage-verses stage-lines')
  slide.lines.forEach((line, index) => {
    if (index) lines.append(element('br'))
    lines.append(document.createTextNode(line))
  })
  body.append(lines)
  content.append(body)
  if (slide.index === 0 && slide.footer) content.append(element('div', 'stage-credits', slide.footer))
  return content
}

function buildText(slide) {
  const content = element('div', 'stage-content text-slide')
  const body = element('div', 'stage-body')
  if (slide.title) body.append(element('p', 'stage-title', slide.title))
  const text = element('p', 'stage-verses stage-lines')
  String(slide.body).split('\n').forEach((line, index) => {
    if (index) text.append(element('br'))
    text.append(document.createTextNode(line))
  })
  body.append(text)
  content.append(body)
  return content
}

function buildCountdown(countdown) {
  const content = element('div', 'stage-content countdown')
  const body = element('div', 'stage-body')
  if (countdown?.label) body.append(element('p', 'stage-countdown-label', countdown.label))
  const time = element('p', 'stage-countdown-time', formatDuration(remaining(countdown?.endsAt || 0)))
  time.dataset.endsAt = String(countdown?.endsAt || 0)
  body.append(time)
  content.append(body)
  return content
}

// Sermon points: earlier points dimmed, the current one bright; blanks show as lines until filled in.
function buildPoints(slide) {
  const content = element('div', 'stage-content points')
  const body = element('div', 'stage-body')
  if (slide.title) body.append(element('p', 'stage-title', slide.title))
  const list = element('ol', 'stage-verses stage-points')
  for (const point of slide.points) {
    const item = element('li', point.current ? 'current' : 'done')
    for (const part of point.parts) {
      if (!part.blank) item.append(document.createTextNode(part.text))
      else if (point.revealed) item.append(element('span', 'stage-blank filled', part.text))
      else {
        const blank = element('span', 'stage-blank', part.text)
        blank.setAttribute('aria-label', 'blank')
        item.append(blank)
      }
    }
    list.append(item)
  }
  body.append(list)
  content.append(body)
  return content
}

function buildGiving(slide) {
  const content = element('div', 'stage-content giving')
  const body = element('div', 'stage-body')
  const columns = element('div', 'stage-giving')
  const details = element('div', 'stage-giving-details')
  details.append(element('p', 'stage-title', slide.title))
  const text = element('p', 'stage-verses stage-lines')
  String(slide.body).split('\n').forEach((line, index) => {
    if (index) text.append(element('br'))
    text.append(document.createTextNode(line))
  })
  details.append(text)
  columns.append(details)
  if (slide.qr) {
    const code = element('div', 'stage-qr')
    code.innerHTML = qrSvg(slide.qr, { size: 420 })
    columns.append(code)
  }
  body.append(columns)
  content.append(body)
  return content
}

// A picture or presentation slide fills the screen, letterboxed on black.
function buildImage(slide) {
  const content = element('div', 'stage-content media')
  const image = element('img')
  image.src = slide.url
  image.alt = ''
  content.append(image)
  return content
}

// Videos play with sound on the projector; the operator's monitors show a silent still frame.
function buildVideo(slide, playVideo) {
  const content = element('div', 'stage-content media')
  const video = element('video')
  Object.assign(video, { src: slide.url, playsInline: true, muted: !playVideo, preload: playVideo ? 'auto' : 'metadata' })
  if (!playVideo) video.currentTime = 0.5
  content.append(video)
  return content
}

// The logo screen: the church's logo and/or name, with a short line such as "Welcome" underneath.
function buildLogo(branding = {}) {
  const content = element('div', 'stage-content logo')
  const body = element('div', 'stage-body')
  const layout = branding.logoUrl ? branding.layout : 'name'
  if (layout !== 'name') {
    const image = element('img', `stage-logo-image${layout === 'logo' ? ' large' : ''}${branding.logoCard ? ' on-card' : ''}`)
    image.src = branding.logoUrl
    image.alt = ''
    body.append(image)
  }
  if (layout !== 'logo' && branding.name) body.append(element('p', 'stage-logo-name', branding.name))
  if (layout !== 'logo' && branding.line) body.append(element('p', `stage-logo-welcome${branding.name || layout !== 'name' ? '' : ' alone'}`, branding.line))
  content.append(body)
  return content
}

// The church logo in a corner of the screen, like a TV channel's logo. It stays out of the way of pictures,
// videos, the logo screen itself and a black screen.
function cornerLogoVisible(payload) {
  const branding = payload.branding
  if (!branding?.logoUrl || !branding.corner || branding.corner === 'off') return false
  if (payload.mode !== 'content' && payload.mode !== 'clear') return false
  if (payload.mode === 'content' && (payload.slide?.kind === 'image' || payload.slide?.kind === 'video')) return false
  // The pre-service countdown sits in the top right.
  return !(payload.corner && branding.corner === 'top-right')
}

// Largest font size (in whole pixels) at which the verses fit their box.
// Side-by-side versions share one size, so both columns use the same font size.
function fitText(content, maxSize) {
  const body = content.querySelector('.stage-body')
  const paragraphs = [...content.querySelectorAll('.stage-verses')]
  if (!body || !paragraphs.length) return
  const setSize = size => { for (const paragraph of paragraphs) paragraph.style.fontSize = `${size}px` }
  let low = MIN_FONT_SIZE
  let high = Math.max(MIN_FONT_SIZE, maxSize)
  setSize(high)
  if (body.scrollHeight <= body.clientHeight) return
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    setSize(middle)
    if (body.scrollHeight <= body.clientHeight) low = middle
    else high = middle
  }
  setSize(low)
}

export function createStage(host, { aspect = null, playVideo = true } = {}) {
  host.classList.add('stage-host')
  const stage = element('div', 'stage')
  const backgroundLayers = element('div', 'stage-background')
  const dim = element('div', 'stage-dim')
  const contentLayers = element('div', 'stage-contents')
  const blackout = element('div', 'stage-blackout')
  const alertBand = element('div', 'stage-alert')
  const corner = element('div', 'stage-corner')
  const brandCorner = element('img', 'stage-brand-corner')
  brandCorner.alt = ''
  stage.append(backgroundLayers, dim, contentLayers, brandCorner, corner, blackout, alertBand)
  host.append(stage)

  let backgroundKey = null
  let contentKey = null
  let alertId = null
  let videoCommandId = null

  // Play, pause and restart commands from the operator, applied once each.
  function applyVideoCommand(command) {
    if (!command || command.id === videoCommandId) return
    videoCommandId = command.id
    const video = contentLayers.lastElementChild?.querySelector('video')
    if (!video || !playVideo) return
    if (command.action === 'restart') video.currentTime = 0
    if (command.action === 'pause') video.pause()
    else video.play().catch(() => {})
  }

  // Countdowns tick on their own, so the operator does not resend anything each second.
  setInterval(() => {
    for (const time of stage.querySelectorAll('.stage-countdown-time, .stage-corner-time')) {
      const left = remaining(Number(time.dataset.endsAt))
      time.textContent = formatDuration(left)
      time.classList.toggle('done', left === 0)
    }
  }, 250)

  // Alerts scroll across the bottom of the screen, above everything else, a set number of times.
  function renderAlert(alert) {
    if ((alert?.id ?? null) === alertId) return
    alertId = alert?.id ?? null
    alertBand.classList.remove('on')
    alertBand.replaceChildren()
    if (!alert) return
    const text = element('span', 'stage-alert-text', alert.text)
    alertBand.append(text)
    alertBand.classList.add('on')
    requestAnimationFrame(() => {
      const width = text.offsetWidth
      const seconds = (STAGE_WIDTH + width) / ALERT_SPEED
      text.style.setProperty('--alert-to', `${-width}px`)
      text.style.animation = `stage-alert-scroll ${seconds}s linear ${alert.repeats > 0 ? alert.repeats : 'infinite'}`
      text.addEventListener('animationend', () => { if (alertId === alert.id) alertBand.classList.remove('on') }, { once: true })
    })
  }
  let current = null
  let stageHeight = 0

  function fade(container, next) {
    for (const old of container.children) {
      old.classList.remove('visible')
      setTimeout(() => old.remove(), FADE_MS)
    }
    container.append(next)
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.add('visible')))
  }

  function styleContent(content, payload) {
    const { style, background } = payload
    content.style.fontFamily = fontStack(style.font)
    content.style.color = resolveTextColor(style, background)
    content.style.setProperty('--heading-font', fontStack(style.headingFont))
    content.style.setProperty('--reference-color', resolveStyleColor(style.referenceColor, background))
    content.style.setProperty('--verse-number-color', resolveStyleColor(style.verseNumberColor, background))
    content.style.setProperty('--title-color', resolveStyleColor(style.titleColor, background))
    content.style.textAlign = style.align
    content.style.fontWeight = style.bold ? '700' : '400'
    content.style.setProperty('--reference-size', `${Math.round(BASE_FONT_SIZE * 0.46 * style.size / 100)}px`)
    content.classList.add(`effect-${style.effect}`)
  }

  function renderContent(payload) {
    const { mode, slide, style } = payload
    const key = JSON.stringify([mode, slide, style, payload.background.text, mode === 'logo' ? payload.branding : null, mode === 'countdown' ? payload.countdown : null])
    if (key === contentKey) return
    contentKey = key

    let content = element('div', 'stage-content empty')
    if (mode === 'content' && slide) {
      const builders = { lyrics: buildLyrics, text: buildText, points: buildPoints, giving: buildGiving, image: buildImage, video: current => buildVideo(current, playVideo) }
      content = builders[slide.kind] ? builders[slide.kind](slide) : buildScripture(slide, style)
    }
    if (mode === 'logo') content = buildLogo(payload.branding)
    if (mode === 'countdown') content = buildCountdown(payload.countdown)
    styleContent(content, payload)
    fade(contentLayers, content)
    fitText(content, Math.round(BASE_FONT_SIZE * style.size / 100))
  }

  function layout() {
    const width = host.clientWidth
    const height = host.clientHeight
    if (!width || !height) return
    const nextHeight = aspect ? Math.round(STAGE_WIDTH / aspect) : Math.round(STAGE_WIDTH * height / width)
    stage.style.width = `${STAGE_WIDTH}px`
    stage.style.height = `${nextHeight}px`
    const scale = Math.min(width / STAGE_WIDTH, height / nextHeight)
    stage.style.transform = `translate(${(width - STAGE_WIDTH * scale) / 2}px, ${(height - nextHeight * scale) / 2}px) scale(${scale})`
    if (nextHeight !== stageHeight) {
      stageHeight = nextHeight
      const visible = contentLayers.lastElementChild
      if (visible && current) fitText(visible, Math.round(BASE_FONT_SIZE * current.style.size / 100))
    }
  }

  new ResizeObserver(layout).observe(host)
  layout()

  return {
    render(payload) {
      if (!payload?.style || !payload?.background) return
      current = payload
      const { background, style, mode } = payload
      const nextBackgroundKey = `${background.id}|${background.url || background.css}|${playVideo}`
      if (nextBackgroundKey !== backgroundKey) {
        backgroundKey = nextBackgroundKey
        fade(backgroundLayers, buildBackgroundLayer(background, playVideo))
      }
      const isMedia = background.kind === 'image' || background.kind === 'video'
      dim.style.opacity = isMedia ? String(style.dim / 100) : '0'
      blackout.classList.toggle('on', mode === 'black')
      renderContent(payload)
      renderAlert(payload.alert)
      applyVideoCommand(payload.video)
      // A small countdown in the corner, over the pre-service loop.
      const cornerKey = payload.corner ? `${payload.corner.endsAt}|${payload.corner.label}` : ''
      if (corner.dataset.key !== cornerKey) {
        corner.dataset.key = cornerKey
        corner.replaceChildren()
        if (payload.corner) {
          const time = element('span', 'stage-corner-time', formatDuration(remaining(payload.corner.endsAt)))
          time.dataset.endsAt = String(payload.corner.endsAt)
          corner.append(element('span', 'stage-corner-label', payload.corner.label || 'Starting in'), time)
        }
      }
      corner.classList.toggle('on', Boolean(payload.corner) && mode !== 'countdown')
      const branding = payload.branding
      if (branding?.logoUrl && brandCorner.getAttribute('src') !== branding.logoUrl) brandCorner.src = branding.logoUrl
      brandCorner.className = `stage-brand-corner ${branding?.corner || 'off'}${branding?.logoCard ? ' on-card' : ''}${cornerLogoVisible(payload) ? ' on' : ''}`
      if (branding) {
        brandCorner.style.setProperty('--brand-size', `${Math.round(STAGE_WIDTH * branding.cornerSize / 100)}px`)
        brandCorner.style.setProperty('--brand-opacity', String(branding.cornerOpacity / 100))
      }
      corner.style.color = resolveTextColor(style, background)
    }
  }
}
