// Draws what the congregation sees. The projector window and the operator's preview and live monitors all
// use this, on a 1920-pixel-wide stage scaled to fit, so the monitors match the projector exactly.
import './fonts.js'
import './stage.css'
import { inlineParts, textLines } from './text-format.js'
import { DEFAULT_KEY_WORDS, fontStack, resolveStyleColor, resolveTextColor, textEffectVariables } from './look.js'
import { ALERT_SPEED, formatDuration, remaining } from './timers.js'
import { qrSvg } from './qr.js'
import { platformIcon } from './social-links.js'
import { coverRegion, cssColors, hexToRgb, measureColors, measurePixels, readabilityPlan } from './readability.js'

export const STAGE_WIDTH = 1920
const BASE_FONT_SIZE = 86
const MIN_FONT_SIZE = 30
// Pixels sampled from the background behind the text box when checking readability (kept small to stay fast).
const SAMPLE_WIDTH = 96
const SAMPLE_HEIGHT = 54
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
    video.crossOrigin = 'anonymous'
    Object.assign(video, { src: background.url, muted: true, loop: true, playsInline: true, autoplay: playVideo, preload: playVideo ? 'auto' : 'metadata' })
    video.setAttribute('aria-hidden', 'true')
    layer.append(video)
  } else {
    layer.style.background = background.css
    if (background.kind === 'animated') layer.classList.add('animated')
    if (background.frame) {
      // Light flares that glide along the top and bottom edges.
      layer.classList.add('frame')
      layer.style.setProperty('--flare', background.flare || '#ffffff')
      layer.append(element('i', 'stage-flare top'), element('i', 'stage-flare bottom'))
    }
    if (background.motion) {
      // Moving light drawn with a few layers; only transform and opacity animate, so it stays smooth.
      layer.classList.add('motion', `motion-${background.motion}`)
      layer.style.setProperty('--glow', background.glow || '#ffffff')
      for (let index = 1; index <= 3; index++) layer.append(element('i', `stage-motion m${index}`))
    }
  }
  return layer
}

// The words a Key words layout picks out: the operator's own list, or names of God and great words of faith.
function keyWordPattern(style) {
  const chosen = String(style.highlightWords || '').split(/[,;\n]/).map(word => word.trim()).filter(Boolean)
  const words = chosen.length ? chosen : DEFAULT_KEY_WORDS
  const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length)
  return new RegExp(`\\b(${escaped.join('|')})\\b`, chosen.length ? 'gi' : 'g')
}

// Text with some words wrapped: Key words marks matches; Word by word puts each word in its own span.
function appendText(span, text, style, counter) {
  const layout = style.scriptureLayout
  if (layout === 'reveal') {
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) span.append(document.createTextNode(part))
      else {
        const word = element('span', 'stage-word', part)
        word.style.setProperty('--i', String(counter.words++))
        span.append(word)
      }
    }
    return
  }
  if (layout === 'keyword') {
    const pattern = keyWordPattern(style)
    let last = 0
    for (const match of text.matchAll(pattern)) {
      span.append(document.createTextNode(text.slice(last, match.index)), element('mark', 'stage-key', match[0]))
      last = match.index + match[0].length
    }
    span.append(document.createTextNode(text.slice(last)))
    return
  }
  span.append(document.createTextNode(text))
}

function buildVerses(verses, style) {
  const paragraph = element('p', 'stage-verses')
  const counter = { words: 0 }
  // Headline: the opening phrase, up to the first pause, in the accent colour.
  let lead = style.scriptureLayout === 'headline'
  verses.forEach((verse, index) => {
    const span = element('span', 'stage-verse')
    span.style.setProperty('--i', String(index))
    if (style.scriptureLayout === 'verses') span.append(element('b', 'stage-verse-badge', String(verse.number)))
    else if (style.verseNumbers) span.append(element('sup', null, String(verse.number)))
    let text = verse.text
    if (lead) {
      const pause = /^(.{12,}?[,;:.!?])\s/.exec(text)
      const opening = pause ? pause[1] : text
      span.append(element('span', 'stage-lead', opening))
      text = text.slice(opening.length)
      lead = false
    }
    appendText(span, text, style, counter)
    // Word by word: keep the verse number with its first word, so it never sits alone at a line end.
    const number = span.querySelector(':scope > sup')
    const firstWord = span.querySelector('.stage-word')
    if (number && firstWord) firstWord.prepend(number)
    paragraph.append(span, document.createTextNode(' '))
  })
  // Word by word: spread the words over about four seconds, however long the passage.
  if (counter.words) paragraph.style.setProperty('--word-step', `${Math.max(35, Math.min(110, Math.round(4000 / counter.words)))}ms`)
  return paragraph
}

// "John 3:16 · KJV" → { book: 'John', numbers: '3:16', version: 'KJV' }, for the Split screen layout.
function splitReference(slide) {
  const match = /^(.*?)\s+(\d[\d:–\-, ]*)$/.exec(slide.reference || '')
  return { book: match ? match[1] : slide.reference || '', numbers: match ? match[2] : '', version: slide.translation || '' }
}

function buildScripture(slide, style) {
  const layout = style.scriptureLayout || 'standard'
  const content = element('div', `stage-content scripture layout-${layout}`)
  const body = element('div', 'stage-body')
  if (layout === 'split') {
    // The reference large on the left; the passage on the right; no reference elsewhere.
    const { book, numbers, version } = splitReference(slide)
    const side = element('div', 'stage-split-ref')
    side.append(element('span', 'stage-split-book', book), element('span', 'stage-split-numbers', numbers), element('span', 'stage-split-version', version))
    const words = element('div', 'stage-split-words')
    words.append(buildVerses(slide.verses, style))
    if (slide.parallel) {
      const second = buildVerses(slide.parallel.verses, style)
      second.classList.add('stage-second')
      second.dataset.scale = '0.6'
      words.append(second)
    }
    body.append(side, words)
    content.append(body)
    return content
  }
  if (layout === 'cinema') content.append(element('i', 'stage-letterbox top'), element('i', 'stage-letterbox bottom'))
  if (slide.parallel && layout === 'bilingual') {
    // Two languages: the first version large, the second smaller underneath, verse for verse.
    const first = buildVerses(slide.verses, style)
    const second = buildVerses(slide.parallel.verses, { ...style, scriptureLayout: 'standard', verseNumbers: false })
    second.classList.add('stage-second')
    second.dataset.scale = '0.62'
    body.append(first, element('i', 'stage-rule'), second)
  } else if (slide.parallel) {
    // Two versions side by side, each headed by its abbreviation.
    const columns = element('div', 'stage-columns')
    ;[[slide.translation, slide.verses], [slide.parallel.abbreviation, slide.parallel.verses]].forEach(([abbreviation, verses], index) => {
      const column = element('div', `stage-column${index ? ' second' : ''}`)
      const paragraph = buildVerses(verses, style)
      if (index) paragraph.dataset.scale = String(style.parallelSize / 100)
      column.append(element('div', 'stage-column-label', abbreviation || ''), paragraph)
      columns.append(column)
    })
    body.append(columns)
  } else {
    body.append(buildVerses(slide.verses, style))
  }
  const label = slide.parallel ? slide.reference : referenceLabel(slide)
  if (layout === 'quote') {
    // Quote card: decorative quotation marks, and the reference signed underneath.
    body.prepend(element('span', 'stage-quote-mark', '“'))
    body.append(element('p', 'stage-reference signed', `— ${label}`))
    content.append(body)
    return content
  }
  if (layout === 'cinema') {
    body.append(element('p', 'stage-reference credit', label))
    content.append(body)
    return content
  }
  placeReference(content, body, layout === 'headline' && style.referencePosition === 'below' ? { ...style, referencePosition: 'above' } : style, label)
  return content
}

// Puts a reference (or a song's label) where the design says. Above and Below keep it right next to the words;
// Top and Bottom pin it to the edge of the slide. Appends the body to the content.
function placeReference(content, body, style, label) {
  const position = label ? style.referencePosition : 'hidden'
  if (position === 'above') body.prepend(element('p', 'stage-reference above', label))
  if (position === 'below') body.append(element('p', 'stage-reference', label))
  if (position === 'top') content.append(element('div', 'stage-reference corner top', label))
  content.append(body)
  if (position === 'bottom') content.append(element('div', 'stage-reference corner bottom', label))
}

// What a song slide is labelled with, like a reference: "Amazing Grace · Verse 1", or just one of them.
function songLabel(slide, style) {
  const section = slide.section || slide.label || ''
  if (style.songLabel === 'title') return slide.title || ''
  if (style.songLabel === 'section') return section
  if (style.songLabel === 'both') return [slide.title, section].filter(Boolean).join(' · ')
  return ''
}

// "Hallelujah (x2)", "Hallelujah x3", "Hallelujah [2x]" → the words and how many times.
const REPEAT_MARK = /\s*[(\[]\s*(?:[x×]\s*(\d)|(\d)\s*[x×])\s*[)\]]\s*$|\s+[x×]\s*(\d)\s*$/i
// "Leader: …", "All: …" — call and response.
const ROLE_MARK = /^\s*(leader|lead|minister|all|congregation|people|choir|men|women)\s*:\s*/i

// A song's lines as shown: repeat marks become ×2, a line sung twice in a row is shown once with ×2, and lines
// marked Leader: or All: are told apart.
export function lyricLines(lines, { repeatMarks = true } = {}) {
  const result = []
  for (const raw of lines) {
    let text = String(raw)
    let role = ''
    const roleMatch = ROLE_MARK.exec(text)
    if (roleMatch) {
      role = /^(all|congregation|people)$/i.test(roleMatch[1]) ? 'all' : 'leader'
      text = text.slice(roleMatch[0].length)
    }
    let times = 1
    const repeat = REPEAT_MARK.exec(text)
    if (repeat) {
      times = Number(repeat[1] || repeat[2] || repeat[3]) || 1
      text = text.slice(0, repeat.index)
    }
    const previous = result.at(-1)
    if (repeatMarks && previous && previous.text.toLowerCase() === text.toLowerCase() && previous.role === role) {
      previous.times += times
      continue
    }
    result.push({ text, role, times })
  }
  return repeatMarks ? result : result.flatMap(line => Array.from({ length: line.times }, () => ({ ...line, times: 1 })))
}

// Song lyrics: one line per sung line, with the song's credits on its first slide. Hymn-book and large-print formats,
// a highlighted chorus, a section badge, the next line, repeat marks and an Amen ending, as the design asks.
function buildLyrics(slide, style = {}) {
  const format = style.songFormat || 'standard'
  const content = element('div', `stage-content lyrics song-${format}${style.chorusHighlight && slide.chorus ? ' is-chorus' : ''}`)
  const body = element('div', 'stage-body')
  const lines = element('p', 'stage-verses stage-lines')
  lyricLines(slide.lines, style).forEach((line, index) => {
    if (index) lines.append(element('br'))
    const span = element('span', `stage-line${line.role ? ` role-${line.role}` : ''}`, line.text)
    if (line.times > 1) span.append(element('b', 'stage-repeat', `×${line.times}`))
    lines.append(span)
  })
  if (style.amenEnding && slide.last) {
    lines.append(element('br'), element('span', 'stage-line stage-amen', 'Amen.'))
  }
  // Hymn book: the verse number in a circle beside the words.
  const verse = format === 'hymnbook' && /^verse\s+(\d+)/i.exec(slide.section || '')
  if (verse) {
    const row = element('div', 'stage-hymn-row')
    row.append(element('span', 'stage-hymn-verse', verse[1]), lines)
    body.append(row)
  } else {
    if (format === 'hymnbook' && slide.chorus) body.append(element('p', 'stage-hymn-refrain', 'Refrain'))
    body.append(lines)
  }
  if (format === 'hymnbook') {
    content.append(element('div', 'stage-hymn-head', [slide.hymnNumber ? `Hymn ${slide.hymnNumber}` : '', slide.title].filter(Boolean).join('  ·  ')))
    content.append(body)
    const credit = [slide.author, slide.tune ? `Tune: ${slide.tune}` : ''].filter(Boolean).join('  ·  ')
    if (credit) content.append(element('div', 'stage-hymn-foot', credit))
  } else {
    placeReference(content, body, style, songLabel(slide, style))
    if (slide.index === 0 && slide.footer) content.append(element('div', 'stage-credits', slide.footer))
  }
  if (style.sectionBadge && slide.section) content.append(element('div', 'stage-section-badge', slide.section))
  if (style.nextLine && slide.next) {
    const next = element('div', 'stage-next-line')
    next.append(element('small', null, 'Next'), document.createTextNode(slide.next.replace(REPEAT_MARK, '').replace(ROLE_MARK, '')))
    content.append(next)
  }
  return content
}

// **bold**, *italic* and ==accent== inside a line.
function appendInline(parent, line) {
  for (const part of inlineParts(line)) {
    if (part.bold && part.italic) {
      const strong = element('strong')
      strong.append(element('em', null, part.text))
      parent.append(strong)
    } else if (part.bold) parent.append(element('strong', null, part.text))
    else if (part.italic) parent.append(element('em', null, part.text))
    else if (part.accent) parent.append(element('mark', 'stage-accent', part.text))
    else parent.append(document.createTextNode(part.text))
  }
}

// The formatted words of a text slide: headings, bullets and numbered lines; a List shows the lines so far.
function buildRichText(rich, shown = 0) {
  const text = element('div', 'stage-verses stage-rich')
  const columns = [element('div', 'stage-rich-column')]
  let count = 0
  for (const line of textLines(rich)) {
    if (line.kind === 'split') { columns.push(element('div', 'stage-rich-column')); continue }
    if (!line.text.trim() && line.kind === 'line') { columns.at(-1).append(element('div', 'stage-rich-gap')); continue }
    count++
    const row = element('div', `stage-rich-line ${line.kind}${shown && count > shown ? ' hidden' : ''}${shown && count === shown ? ' newest' : ''}`)
    if (line.kind === 'bullet') row.append(element('span', 'stage-rich-mark', '•'))
    if (line.kind === 'number') row.append(element('span', 'stage-rich-mark number', `${line.number}.`))
    // Announcement cards: "Date:", "Time:" and "Place:" lines get a small icon.
    const label = /^(date|day|time|place|venue|where|when|location|contact|phone)\s*:\s*/i.exec(line.text)
    const words = element('span', 'stage-rich-words')
    if (label) {
      row.classList.add('detail', `detail-${label[1].toLowerCase()}`)
      row.prepend(element('span', 'stage-rich-icon', { date: '📅', day: '📅', when: '📅', time: '🕒', place: '📍', venue: '📍', where: '📍', location: '📍', contact: '📞', phone: '📞' }[label[1].toLowerCase()]))
      appendInline(words, line.text.slice(label[0].length))
    } else appendInline(words, line.text)
    row.append(words)
    columns.at(-1).append(row)
  }
  if (columns.length > 1) {
    text.classList.add('two-columns')
    text.append(...columns.slice(0, 2))
  } else text.append(columns[0])
  return text
}

function roundPhoto(url) {
  const photo = element('div', 'stage-text-photo')
  photo.style.backgroundImage = `url("${url}")`
  return photo
}

// Falling confetti for the Celebration layout: a few dozen pieces, each with its own place, colour and speed.
function confetti() {
  const layer = element('div', 'stage-confetti')
  const colours = ['#f5c518', '#ff6b8b', '#5ad1ff', '#8bff9c', '#c79bff', '#ffffff']
  for (let index = 0; index < 46; index++) {
    const piece = element('i')
    const seed = (index * 37) % 100
    piece.style.left = `${(index * 21.7) % 100}%`
    piece.style.background = colours[index % colours.length]
    piece.style.animationDuration = `${7 + (seed % 7)}s`
    piece.style.animationDelay = `${-((index * 1.3) % 12)}s`
    piece.style.setProperty('--spin', `${(seed % 2 ? 1 : -1) * (360 + seed * 6)}deg`)
    piece.style.setProperty('--sway', `${(seed % 5) * 14 - 28}px`)
    if (index % 3 === 0) piece.classList.add('round')
    layer.append(piece)
  }
  return layer
}

// The decoration a frame adds around the slide.
function frameDecor(frame) {
  const decor = element('div', `stage-frame frame-${frame}`)
  if (frame === 'gold' || frame === 'floral') for (const corner of ['tl', 'tr', 'bl', 'br']) decor.append(element('i', `corner ${corner}`))
  if (frame === 'balloons') {
    const colours = ['#ff5a7a', '#f5c518', '#5ad1ff', '#8bff9c', '#c79bff', '#ff9f43']
    ;[[4, 0], [11, 3.5], [17, 1.6], [83, 2.4], [89, 0.6], [95, 4.2]].forEach(([left, delay], index) => {
      const balloon = element('i', 'balloon')
      balloon.style.left = `${left}%`
      balloon.style.setProperty('--colour', colours[index])
      balloon.style.animationDelay = `${-delay}s`
      decor.append(balloon)
    })
  }
  if (frame === 'ribbon') decor.append(element('i', 'sash tl'), element('i', 'sash br'))
  if (frame === 'stars') for (let index = 0; index < 18; index++) {
    const star = element('i', 'star', '✦')
    star.style.left = `${(index * 53) % 96 + 2}%`
    star.style.top = `${(index * 29) % 90 + 4}%`
    star.style.animationDelay = `${-(index * 0.7) % 4}s`
    star.style.fontSize = `${20 + (index * 13) % 34}px`
    decor.append(star)
  }
  return decor
}

function buildText(slide) {
  const content = buildTextContent(slide)
  const frame = slide.frame && slide.frame !== 'none' ? slide.frame : ''
  if (frame) {
    content.classList.add('framed', `framed-${frame}`)
    content.prepend(frameDecor(frame))
  }
  return content
}

function buildTextContent(slide) {
  const layout = slide.layout || 'standard'
  const content = element('div', `stage-content text-slide text-${layout}${slide.pictureUrl ? ' has-photo' : ''}`)
  const body = element('div', 'stage-body')
  const rich = slide.rich ?? slide.body
  const title = slide.title ? element('p', 'stage-title') : null
  if (title) appendInline(title, slide.title)
  if (layout === 'celebration') {
    // Birthdays and anniversaries: confetti, a round photo with a gold ring, a script title and the name large.
    content.append(confetti())
    if (slide.pictureUrl || slide.badge) {
      const holder = element('div', 'stage-photo-holder')
      if (slide.pictureUrl) holder.append(roundPhoto(slide.pictureUrl))
      if (slide.badge) holder.append(element('span', `stage-milestone${slide.pictureUrl ? '' : ' alone'}`, slide.badge))
      body.append(holder)
    }
    if (title) body.append(title)
    if (String(rich).trim()) body.append(buildRichText(rich))
    content.append(body)
    return content
  }
  // Any other layout with a picture (other than Picture and text, which places it itself): a round photo on top.
  if (slide.pictureUrl && !['picture', 'card'].includes(layout)) body.append(roundPhoto(slide.pictureUrl))
  if (layout === 'title') {
    // Title only: the heading large, the words (if any) as a quiet line under it.
    if (title) body.append(title)
    if (String(rich).trim()) body.append(buildRichText(rich))
  } else if (layout === 'statement') {
    // Big statement: about twice the usual size, shrinking only if it does not fit.
    const statement = buildRichText(rich || slide.title)
    statement.dataset.scale = '1.9'
    body.append(statement)
  } else if (layout === 'picture' || layout === 'card') {
    const row = element('div', 'stage-text-row')
    if (slide.pictureUrl) {
      const picture = element('div', 'stage-text-picture')
      picture.style.backgroundImage = `url("${slide.pictureUrl}")`
      row.append(picture)
    }
    const words = element('div', 'stage-text-words')
    if (title) words.append(title)
    words.append(buildRichText(rich, slide.shown))
    row.append(words)
    if (slide.qr) {
      const code = element('div', 'stage-qr')
      code.innerHTML = qrSvg(slide.qr, { size: 360 })
      row.append(code)
    }
    body.append(row)
  } else {
    if (title) body.append(title)
    body.append(buildRichText(rich, slide.shown))
    if (slide.qr) {
      const code = element('div', 'stage-qr stage-text-qr')
      code.innerHTML = qrSvg(slide.qr, { size: 220 })
      content.append(code)
    }
  }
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

// A Connect slide: the church's links as QR codes and/or handles, in one of four layouts.
function linkBadge(link) {
  const badge = element('span', 'stage-link-icon')
  badge.style.setProperty('--platform', link.color)
  badge.innerHTML = platformIcon(link.platform)
  return badge
}

function linkCode(link) {
  const code = element('div', 'stage-qr')
  code.innerHTML = qrSvg(link.url, { size: 420 })
  return code
}

function linkRow(link) {
  const row = element('div', 'stage-link-row')
  const text = element('span', 'stage-link-text')
  text.append(element('small', null, link.name), element('strong', null, link.text))
  row.append(linkBadge(link), text)
  return row
}

function linkCard(link) {
  const card = element('div', 'stage-link-card')
  const caption = element('div', 'stage-link-caption')
  caption.append(linkBadge(link), element('strong', null, link.text))
  card.append(linkCode(link), caption)
  return card
}

function buildConnect(slide) {
  const content = element('div', `stage-content connect layout-${slide.layout}`)
  const body = element('div', 'stage-body')
  const heading = element('div', 'stage-connect-head')
  heading.append(element('p', 'stage-title', slide.title))
  if (slide.body) heading.append(element('p', 'stage-connect-note', slide.body))
  body.append(heading)
  // The links sit in a .stage-verses box, so the stage sizes them to fit like any text (everything inside is in em).
  const area = element('div', 'stage-verses stage-connect-area')
  body.append(area)
  const links = slide.links || []
  if (!links.length) {
    area.append(element('p', 'stage-connect-note', 'Add your links in Design → Church branding.'))
  } else if (slide.layout === 'featured') {
    const featured = links.find(link => link.featured) || links[0]
    const columns = element('div', 'stage-connect-featured')
    const list = element('div', 'stage-link-list')
    for (const link of links) if (link !== featured) list.append(linkRow(link))
    if (list.childElementCount) columns.append(list)
    columns.append(linkCard(featured))
    area.append(columns)
  } else if (slide.layout === 'handles') {
    const list = element('div', `stage-link-list${links.length > 5 ? ' two' : ''}`)
    for (const link of links) list.append(linkRow(link))
    area.append(list)
  } else if (slide.layout === 'rotate') {
    // One link at a time; the slide keeps turning while it is on screen.
    const deck = element('div', 'stage-link-deck')
    links.forEach((link, index) => {
      const card = linkCard(link)
      card.classList.toggle('on', index === 0)
      deck.append(card)
    })
    const dots = element('div', 'stage-link-dots')
    links.forEach((_, index) => dots.append(element('i', index === 0 ? 'on' : '')))
    area.append(deck, dots)
    if (links.length > 1) {
      let index = 0
      const timer = setInterval(() => {
        if (!content.isConnected) return clearInterval(timer)
        index = (index + 1) % links.length
        deck.querySelectorAll('.stage-link-card').forEach((card, at) => card.classList.toggle('on', at === index))
        dots.querySelectorAll('i').forEach((dot, at) => dot.classList.toggle('on', at === index))
      }, 6000)
    }
  } else {
    const grid = element('div', 'stage-link-grid')
    grid.style.setProperty('--columns', String(links.length <= 4 ? links.length : links.length <= 6 ? 3 : 4))
    grid.classList.toggle('many', links.length > 4)
    for (const link of links) grid.append(linkCard(link))
    area.append(grid)
  }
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
// Returns true when the text still overflows at the smallest size allowed.
function fitText(content, maxSize, minSize = MIN_FONT_SIZE) {
  const body = content.querySelector('.stage-body')
  const paragraphs = [...content.querySelectorAll('.stage-verses')]
  if (!body || !paragraphs.length) return false
  const setSize = size => { for (const paragraph of paragraphs) paragraph.style.fontSize = `${Math.round(size * Number(paragraph.dataset.scale || 1))}px` }
  const fits = () => body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1
  let low = Math.min(minSize, maxSize)
  let high = Math.max(low, maxSize)
  setSize(high)
  if (fits()) return false
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    setSize(middle)
    if (fits()) low = middle
    else high = middle
  }
  setSize(low)
  return !fits()
}

// Size of the largest text for a slide: lyrics can be scaled on their own.
function largestSize(style, slide) {
  const base = BASE_FONT_SIZE * style.size / 100
  const large = slide?.kind === 'lyrics' && style.songFormat === 'large' ? 1.25 : 1
  return Math.round(slide?.kind === 'lyrics' ? base * style.lyricsSize / 100 * large : base)
}

function rgba(hex, opacity) {
  const [r, g, b] = hexToRgb(hex) || [0, 0, 0]
  return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`
}

// onReadability(report) is told how readable the current slide is (for the operator's monitors).
export function createStage(host, { aspect = null, playVideo = true, onReadability = null } = {}) {
  host.classList.add('stage-host')
  const stage = element('div', 'stage')
  const backgroundLayers = element('div', 'stage-background')
  const dim = element('div', 'stage-dim')
  // Dims (or lightens) just the area behind the text when Adaptive Readability needs more contrast.
  const scrim = element('div', 'stage-scrim')
  // The projector-safe margin, drawn on the operator's monitors when asked.
  const safeGuide = element('div', 'stage-safe-guide')
  const contentLayers = element('div', 'stage-contents')
  const blackout = element('div', 'stage-blackout')
  const alertBand = element('div', 'stage-alert')
  const corner = element('div', 'stage-corner')
  const brandCorner = element('img', 'stage-brand-corner')
  brandCorner.alt = ''
  stage.append(backgroundLayers, dim, scrim, contentLayers, brandCorner, corner, blackout, alertBand, safeGuide)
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
    content.style.color = rgba(resolveTextColor(style, background), style.textOpacity)
    content.dataset.textColor = resolveTextColor(style, background)
    content.style.setProperty('--heading-font', fontStack(style.headingFont))
    content.style.setProperty('--reference-color', resolveStyleColor(style.referenceColor, background))
    content.style.setProperty('--verse-number-color', resolveStyleColor(style.verseNumberColor, background))
    content.style.setProperty('--title-color', resolveStyleColor(style.titleColor, background))
    const effects = textEffectVariables(style, BASE_FONT_SIZE)
    content.style.setProperty('--outline-size', effects.outlineSize)
    content.style.setProperty('--outline-color', rgba(style.outlineColor, style.outlineOpacity))
    content.style.setProperty('--shadow-blur', effects.shadowBlur)
    content.style.setProperty('--shadow-x', effects.shadowX)
    content.style.setProperty('--shadow-y', effects.shadowY)
    content.style.setProperty('--shadow-color', rgba(style.shadowColor, style.shadowOpacity))
    content.style.textAlign = style.align
    content.style.fontWeight = style.bold ? '700' : '400'
    const referenceSize = Math.round(BASE_FONT_SIZE * 0.46 * style.size / 100)
    content.style.setProperty('--reference-size', `${Math.round(referenceSize * style.referenceSize / 100)}px`)
    content.style.setProperty('--reference-gap', `${style.referenceGap / 100}em`)
    if (style.textEntrance && style.textEntrance !== 'none') content.classList.add(`enter-${style.textEntrance}`)
    content.style.setProperty('--title-size', `${Math.round(referenceSize * 1.5 * style.titleSize / 100)}px`)
    // Spacing
    content.style.setProperty('--line-spacing', String(style.lineSpacing / 100))
    content.style.setProperty('--letter-spacing', `${style.letterSpacing}px`)
    content.style.setProperty('--paragraph-spacing', `${style.paragraphSpacing}px`)
    content.classList.toggle('paragraphs', style.paragraphSpacing > 0)
    // Layout: the projector-safe margin, the text box width, and where the text sits.
    const height = stage.clientHeight || 1080
    const safeX = STAGE_WIDTH * style.safeMargin / 100
    const padX = safeX + (STAGE_WIDTH - 2 * safeX) * (1 - style.boxWidth / 100) / 2
    content.style.setProperty('--pad-x', `${Math.round(padX)}px`)
    content.style.setProperty('--pad-y', `${Math.round(height * style.safeMargin / 100)}px`)
    content.classList.add(`valign-${style.verticalPosition}`)
    // Panel behind the text
    content.classList.toggle('text-panel', style.textPanel)
    content.style.setProperty('--panel-color', rgba(style.panelColor, style.panelOpacity))
    // Each kind of text
    if (style.referenceFont) content.style.setProperty('--reference-font', fontStack(style.referenceFont))
    if (style.verseNumberFont) content.style.setProperty('--verse-number-font', fontStack(style.verseNumberFont))
    content.style.setProperty('--verse-number-size', `${style.verseNumberSize / 100}em`)
    content.style.setProperty('--verse-number-opacity', String(style.verseNumberOpacity / 100))
    if (style.lyricsFont) content.style.setProperty('--lyrics-font', fontStack(style.lyricsFont))
    if (style.parallelFont) content.style.setProperty('--parallel-font', fontStack(style.parallelFont))
    content.style.setProperty('--parallel-color', rgba(resolveStyleColor(style.parallelColor, background), style.parallelOpacity))
    content.classList.add(`effect-${style.effect === 'panel' ? 'shadow' : style.effect}`)
  }

  // ——— Adaptive Readability ———

  let readabilityToken = 0
  let sampledImage = { url: null, image: null }
  let videoTimer = null
  const sampler = document.createElement('canvas')
  sampler.width = SAMPLE_WIDTH
  sampler.height = SAMPLE_HEIGHT

  // Where the words are on the stage, in stage pixels.
  function textBox(content) {
    const body = content.querySelector('.stage-body')
    if (!body) return null
    const stageRect = stage.getBoundingClientRect()
    const scale = stageRect.width / STAGE_WIDTH || 1
    const targets = [...content.querySelectorAll('.stage-verses, .stage-title, .stage-reference')]
    const rects = (targets.length ? targets : [body]).map(node => node.getBoundingClientRect()).filter(rect => rect.width && rect.height)
    if (!rects.length) return null
    const left = Math.min(...rects.map(rect => rect.left))
    const top = Math.min(...rects.map(rect => rect.top))
    const right = Math.max(...rects.map(rect => rect.right))
    const bottom = Math.max(...rects.map(rect => rect.bottom))
    return { x: (left - stageRect.left) / scale, y: (top - stageRect.top) / scale, width: (right - left) / scale, height: (bottom - top) / scale }
  }

  function samplePixels(source, mediaWidth, mediaHeight, box) {
    if (!mediaWidth || !mediaHeight) return null
    const region = coverRegion({ mediaWidth, mediaHeight, stageWidth: STAGE_WIDTH, stageHeight: stage.clientHeight || 1080, box })
    try {
      const context = sampler.getContext('2d', { willReadFrequently: true })
      context.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT)
      return measurePixels(context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data)
    } catch {
      return null
    }
  }

  // Pictures are decoded once, as soon as they are chosen as the background.
  function loadImage(url) {
    if (sampledImage.url === url) return sampledImage.image
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = url
    const entry = { url, ready: false, image: null }
    entry.image = image.decode().then(() => image).catch(() => null).finally(() => { entry.ready = true })
    sampledImage = entry
    return entry.image
  }

  // Until a new picture is decoded, assume it is bright and busy, so the text is readable from the first moment.
  const CAUTIOUS = { luminance: 0.6, detail: 0.26 }

  async function measureBehind(background, box) {
    if (background.kind === 'image') {
      const pending = loadImage(background.url)
      if (!sampledImage.ready) return { ...CAUTIOUS, pending }
      const image = await pending
      return (image && samplePixels(image, image.naturalWidth, image.naturalHeight, box)) || CAUTIOUS
    }
    if (background.kind === 'video') {
      const video = backgroundLayers.lastElementChild?.querySelector('video')
      if (video && video.readyState >= 2) return samplePixels(video, video.videoWidth, video.videoHeight, box) || CAUTIOUS
      return CAUTIOUS
    }
    return measureColors(cssColors(background.css))
  }

  function applyPlan(content, plan, box) {
    if (plan.color && content.dataset.adaptiveColor !== plan.color) {
      content.dataset.adaptiveColor = plan.color
      content.style.color = rgba(plan.color, current.style.textOpacity)
      // Parts set to follow the background follow the adapted colour too.
      const { style } = current
      if (style.referenceColor === 'auto') content.style.setProperty('--reference-color', plan.color)
      if (style.verseNumberColor === 'auto') content.style.setProperty('--verse-number-color', plan.color)
      if (style.titleColor === 'auto') content.style.setProperty('--title-color', plan.color)
      if (style.parallelColor === 'auto') content.style.setProperty('--parallel-color', rgba(plan.color, style.parallelOpacity))
    }
    content.style.setProperty('--adaptive-outline', `${Math.round((plan.extraOutline / BASE_FONT_SIZE) * 10_000) / 10_000}em`)
    content.style.setProperty('--adaptive-outline-color', plan.outlineColor)
    content.classList.toggle('adaptive-outline', plan.extraOutline > 0)
    if (plan.scrim > 0 && box) {
      const spread = 70
      Object.assign(scrim.style, {
        left: `${box.x - spread}px`, top: `${box.y - spread}px`, width: `${box.width + spread * 2}px`, height: `${box.height + spread * 2}px`,
        background: plan.scrimColor, opacity: String(plan.scrim)
      })
      scrim.classList.add('on')
    } else scrim.classList.remove('on')
  }

  async function checkReadability(content, payload, overflow) {
    const token = ++readabilityToken
    clearInterval(videoTimer)
    const textSlide = payload.mode === 'content' && payload.slide && !['image', 'video'].includes(payload.slide.kind)
    if (!textSlide) {
      scrim.classList.remove('on')
      onReadability?.(null)
      return
    }
    const run = async () => {
      const box = textBox(content)
      if (!box) return
      const { style, background } = payload
      const measure = await measureBehind(background, box)
      if (token !== readabilityToken) return
      // A cautious guess now; the real measurement follows as soon as the picture is decoded.
      if (measure.pending) measure.pending.then(() => { if (token === readabilityToken) run() })
      const chosen = style.textColor === 'auto' && style.adaptive !== false ? null : resolveTextColor(style, background)
      const plan = readabilityPlan({ measure, style, textColor: chosen, isMedia: background.kind === 'image' || background.kind === 'video' })
      applyPlan(content, plan, box)
      const warnings = [...plan.warnings]
      if (overflow) warnings.push('The text is too long for one slide at the smallest size allowed. Lower "Max lines per slide" or the verses per slide.')
      onReadability?.({ level: overflow && plan.level === 'good' ? 'fair' : plan.level, contrast: plan.finalContrast, rawContrast: plan.contrast, adjusted: plan.adjusted, overflow, warnings })
    }
    // A short timer rather than an animation frame, which is paused while a window is hidden.
    await new Promise(resolve => setTimeout(resolve, 30))
    await run()
    // Video changes all the time, so it is checked again every couple of seconds.
    if (payload.background.kind === 'video' && token === readabilityToken) videoTimer = setInterval(() => { if (token === readabilityToken) run() }, 2000)
  }

  function renderContent(payload) {
    const { mode, slide, style } = payload
    const key = JSON.stringify([mode, slide, style, payload.background.text, mode === 'logo' ? payload.branding : null, mode === 'countdown' ? payload.countdown : null])
    if (key === contentKey) return
    contentKey = key

    let content = element('div', 'stage-content empty')
    if (mode === 'content' && slide) {
      const builders = { lyrics: buildLyrics, text: buildText, points: buildPoints, giving: buildGiving, connect: buildConnect, image: buildImage, video: current => buildVideo(current, playVideo) }
      content = builders[slide.kind] ? builders[slide.kind](slide, style) : buildScripture(slide, style)
    }
    if (mode === 'logo') content = buildLogo(payload.branding)
    if (mode === 'countdown') content = buildCountdown(payload.countdown)
    styleContent(content, payload)
    fade(contentLayers, content)
    const overflow = fitText(content, largestSize(style, slide), style.minTextSize)
    checkReadability(content, payload, overflow)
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
      if (visible && current) {
        const overflow = fitText(visible, largestSize(current.style, current.slide), current.style.minTextSize)
        checkReadability(visible, current, overflow)
      }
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
        if (background.kind === 'image') loadImage(background.url)
      }
      const isMedia = background.kind === 'image' || background.kind === 'video'
      dim.style.opacity = isMedia ? String(style.dim / 100) : '0'
      backgroundLayers.style.setProperty('--background-blur', `${style.backgroundBlur}px`)
      backgroundLayers.classList.toggle('blurred', style.backgroundBlur > 0)
      backgroundLayers.classList.toggle('drift', Boolean(style.pictureMotion) && background.kind === 'image')
      const safeX = STAGE_WIDTH * style.safeMargin / 100
      const safeY = (stage.clientHeight || 1080) * style.safeMargin / 100
      Object.assign(safeGuide.style, { left: `${safeX}px`, right: `${safeX}px`, top: `${safeY}px`, bottom: `${safeY}px` })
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
      brandCorner.className = `stage-brand-corner ${branding?.corner || 'off'}${branding?.logoCard ? ' on-card' : ''}${branding?.logoBadge ? ' badge' : ''}${cornerLogoVisible(payload) ? ' on' : ''}`
      // A logo centred at the top or bottom sits in line with the words, so the words make room for it.
      const centred = cornerLogoVisible(payload) && /center/.test(branding?.corner || '') ? branding.corner.split('-')[0] : ''
      stage.classList.toggle('brand-top', centred === 'top')
      stage.classList.toggle('brand-bottom', centred === 'bottom')
      if (branding) {
        brandCorner.style.setProperty('--brand-size', `${Math.round(STAGE_WIDTH * branding.cornerSize / 100)}px`)
        stage.style.setProperty('--brand-size', `${Math.round(STAGE_WIDTH * branding.cornerSize / 100)}px`)
        brandCorner.style.setProperty('--brand-opacity', String(branding.cornerOpacity / 100))
      }
      corner.style.color = resolveTextColor(style, background)
    }
  }
}
