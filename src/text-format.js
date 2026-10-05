// Text slides: their layouts, the light formatting people can type, and the ready-made templates. No DOM here, so the
// same rules serve the projector, the stage display, phones and the tests.
//
// Formatting typed in the text:
//   **bold**   *italic*   ==in the accent colour==
//   # A heading line      - a bullet      1. a numbered line
//   ||  on its own line splits Two columns into left and right
//   a blank line starts another slide (except in the List layout, where each line is revealed in turn)

export const TEXT_LAYOUTS = [
  { id: 'standard', label: 'Title and text', hint: 'A heading and the words under it' },
  { id: 'title', label: 'Title only', hint: 'One big centred heading — Welcome, Let us pray' },
  { id: 'statement', label: 'Big statement', hint: 'One short bold line filling the screen — He is risen!' },
  { id: 'columns', label: 'Two columns', hint: 'Left and right side by side; put || on its own line between them' },
  { id: 'picture', label: 'Picture and text', hint: 'A picture on the left, the words on the right' },
  { id: 'card', label: 'Announcement card', hint: 'Heading, date, time and place, with an optional QR code' },
  { id: 'list', label: 'List, one at a time', hint: 'Each line appears in turn as you press →' }
]
const LAYOUT_IDS = TEXT_LAYOUTS.map(layout => layout.id)

export const STARTER_TEXT_TEMPLATES = [
  { id: 'starter-welcome', name: 'Welcome', layout: 'title', title: 'Welcome', body: 'We are glad you are here\n==Please silence your phone==' },
  { id: 'starter-offering', name: 'Offering', layout: 'card', title: 'Tithes & Offerings', body: '**Give with a cheerful heart**\nBank: Your Bank · 0123456789\nOr scan the code', qr: '' },
  { id: 'starter-announcements', name: 'Announcements', layout: 'list', title: 'Announcements', body: '- **Prayer meeting** · Wednesday 6 pm\n- **Youth night** · Friday 5 pm\n- **Choir rehearsal** · Saturday 4 pm' },
  { id: 'starter-prayer', name: 'Prayer', layout: 'statement', title: '', body: 'Let us **pray**' },
  { id: 'starter-event', name: 'Event', layout: 'card', title: 'Revival Night', body: 'Date: Friday 24 October\nTime: 6:00 pm\nPlace: Main auditorium\nAll are welcome', qr: '' }
]

export function normalizeTextLayout(value) {
  return LAYOUT_IDS.includes(value) ? value : 'standard'
}

// A saved template of the operator's own.
export function normalizeTextTemplates(value) {
  return (Array.isArray(value) ? value : []).filter(entry => entry && String(entry.name || '').trim()).slice(0, 60).map(entry => ({
    id: String(entry.id || `tpl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`),
    name: String(entry.name).trim().slice(0, 60),
    layout: normalizeTextLayout(entry.layout),
    title: String(entry.title || '').slice(0, 80),
    body: String(entry.body || '').slice(0, 4000),
    qr: String(entry.qr || '').slice(0, 300),
    picture: String(entry.picture || '').slice(0, 200)
  }))
}

// **bold**, *italic*, ==accent== → [{ text, bold, italic, accent }]
const INLINE = /(\*\*[^*]+\*\*|==[^=]+==|\*[^*\s][^*]*\*)/g
export function inlineParts(line) {
  const parts = []
  let last = 0
  for (const match of String(line).matchAll(INLINE)) {
    if (match.index > last) parts.push({ text: line.slice(last, match.index) })
    const token = match[0]
    if (token.startsWith('**')) parts.push({ text: token.slice(2, -2), bold: true })
    else if (token.startsWith('==')) parts.push({ text: token.slice(2, -2), accent: true })
    else parts.push({ text: token.slice(1, -1), italic: true })
    last = match.index + token.length
  }
  if (last < String(line).length) parts.push({ text: String(line).slice(last) })
  return parts
}

// One line of text → { kind: 'heading' | 'bullet' | 'number' | 'line' | 'split', text, number }
export function textLines(body) {
  return String(body || '').split('\n').map(raw => {
    const line = raw.trimEnd()
    if (/^\s*\|\|\s*$/.test(line)) return { kind: 'split', text: '' }
    let match
    if ((match = /^\s*#\s+(.*)$/.exec(line))) return { kind: 'heading', text: match[1] }
    if ((match = /^\s*[-•]\s+(.*)$/.exec(line))) return { kind: 'bullet', text: match[1] }
    if ((match = /^\s*(\d{1,2})[.)]\s+(.*)$/.exec(line))) return { kind: 'number', text: match[2], number: Number(match[1]) }
    return { kind: 'line', text: line }
  })
}

// The words without the formatting marks, for the stage display, phones and the livestream caption.
export function plainText(body) {
  return textLines(body).filter(line => line.kind !== 'split').map(line => {
    const text = inlineParts(line.text).map(part => part.text).join('')
    return line.kind === 'bullet' ? `• ${text}` : line.kind === 'number' ? `${line.number}. ${text}` : text
  }).join('\n')
}

// The slides a text entry becomes. Blank lines start new slides; a List reveals its lines one press at a time.
export function textSlideParts(entry) {
  const layout = normalizeTextLayout(entry.layout)
  const body = String(entry.body || '')
  if (layout === 'list') {
    const items = body.split('\n').map(line => line.trimEnd()).filter(line => line.trim())
    if (!items.length) return [{ body: '', layout }]
    return items.map((_, index) => ({ body: items.join('\n'), shown: index + 1, layout }))
  }
  const parts = body.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean)
  return (parts.length ? parts : ['']).map(part => ({ body: part, layout }))
}
