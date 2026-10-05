import test from 'node:test'
import assert from 'node:assert/strict'
import { inlineParts, plainText, textLines, textSlideParts, normalizeTextTemplates, STARTER_TEXT_TEMPLATES } from '../src/text-format.js'
import { textItem } from '../src/show-controller.js'
import { textEntry } from '../src/service.js'

test('text slides understand bold, italic, accent, headings, bullets and numbers', () => {
  assert.deepEqual(inlineParts('Give **joyfully** and ==freely== *today*'), [
    { text: 'Give ' }, { text: 'joyfully', bold: true }, { text: ' and ' }, { text: 'freely', accent: true }, { text: ' ' }, { text: 'today', italic: true }
  ])
  assert.deepEqual(textLines('# This week\n- Prayer\n2. Youth\n||\nplain').map(line => line.kind), ['heading', 'bullet', 'number', 'split', 'line'])
  assert.equal(plainText('# Notice\n- **Prayer** at 6\n||\n==Welcome=='), 'Notice\n• Prayer at 6\nWelcome')
})

test('a list reveals one line per slide, other layouts split at blank lines', () => {
  const list = textItem(textEntry({ title: 'Announcements', body: '- One\n- Two\n- Three', layout: 'list' }))
  assert.equal(list.slides.length, 3)
  assert.deepEqual(list.slides.map(slide => slide.shown), [1, 2, 3])
  assert.equal(list.slides[0].body, '• One')
  assert.equal(list.slides[2].label, '3 of 3')
  assert.equal(textSlideParts({ body: 'A\n\nB', layout: 'standard' }).length, 2)
})

test('text slides carry their layout, QR code and picture', () => {
  const entry = textEntry({ title: 'Revival', body: 'Date: Friday', layout: 'card', qr: 'https://example.org', picture: 'poster.jpg' })
  assert.equal(entry.layout, 'card')
  const [slide] = textItem(entry).slides
  assert.equal(slide.qr, 'https://example.org')
  assert.equal(slide.pictureUrl, 'sw-media://media/poster.jpg')
  assert.equal(textEntry({ layout: 'nonsense' }).layout, 'standard')
})

test('templates: ready-made ones and the operator\'s own', () => {
  assert.deepEqual(STARTER_TEXT_TEMPLATES.map(entry => entry.name).slice(0, 4), ['Welcome', 'Offering', 'Announcements', 'Prayer'])
  const own = normalizeTextTemplates([{ name: ' Monthly ', layout: 'card', body: 'x' }, { name: '' }])
  assert.equal(own.length, 1)
  assert.equal(own[0].name, 'Monthly')
})

test('birthday and anniversary templates use the Celebration layout', () => {
  const names = STARTER_TEXT_TEMPLATES.filter(entry => entry.layout === 'celebration').map(entry => entry.name)
  assert.deepEqual(names, ['Birthday', 'Birthday · balloons', 'Birthday · photo print', 'Birthdays this week', 'Wedding anniversary', 'Welcome new members'])
  assert.equal(textEntry({ layout: 'celebration' }).layout, 'celebration')
})

test('text slides keep their frame', () => {
  assert.equal(textEntry({ frame: 'balloons' }).frame, 'balloons')
  assert.equal(textEntry({ frame: 'nonsense' }).frame, 'none')
  assert.equal(textItem(textEntry({ frame: 'gold', layout: 'celebration' })).slides[0].frame, 'gold')
})
