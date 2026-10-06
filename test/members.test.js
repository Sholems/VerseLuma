import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDay, membersFromCsv, upcomingCelebrations, celebrantFor, isMilestone, fillPlaceholders, normalizeMembers } from '../src/members.js'
import { textItem } from '../src/show-controller.js'
import { inlineParts } from '../src/text-format.js'

test('dates are read the way churches write them', () => {
  assert.deepEqual(parseDay('1960-03-12'), { month: 3, day: 12, year: 1960 })
  assert.deepEqual(parseDay('12/03/1960'), { month: 3, day: 12, year: 1960 })
  assert.deepEqual(parseDay('12 March'), { month: 3, day: 12, year: 0 })
  assert.deepEqual(parseDay('March 12, 1960'), { month: 3, day: 12, year: 1960 })
  assert.deepEqual(parseDay('4th Jun 2015'), { month: 6, day: 4, year: 2015 })
  assert.equal(parseDay('31/02'), null)
  assert.equal(parseDay('hello'), null)
})

test('a spreadsheet saved as CSV becomes the members list', () => {
  const found = membersFromCsv('Name,Phone,Date of birth,Wedding\n"Adeyemi, Grace",080,12/03/1960,\nJohn Okafor,081,5 Oct,4 June 2015\n,,,')
  assert.deepEqual(found.map(member => member.name), ['Adeyemi, Grace', 'John Okafor'])
  assert.deepEqual(found[1].wedding, { month: 6, day: 4, year: 2015 })
})

test('this week\'s celebrations, with ages and milestones', () => {
  const members = normalizeMembers([
    { name: 'Grace', birthday: '7/10/1956' }, { name: 'John', birthday: '9 Oct' }, { name: 'Ada', birthday: '20 Dec' },
    { name: 'Mr & Mrs Eze', wedding: '6/10/2016' }
  ])
  const coming = upcomingCelebrations(members, { from: new Date(2026, 9, 5), days: 7 })
  assert.deepEqual(coming.map(entry => [entry.member.name, entry.kind, entry.years, entry.milestone]), [
    ['Mr & Mrs Eze', 'anniversary', 10, true], ['Grace', 'birthday', 70, true], ['John', 'birthday', 0, false]
  ])
  const person = celebrantFor(coming[1])
  assert.equal(person.milestone, 70)
  assert.match(person.greeting, /70 years/)
  assert.equal(isMilestone(33), false)
  assert.equal(fillPlaceholders('# {name} · {day}', person), '# Grace · Wednesday 7 October')
})

test('celebration slides: one per person, with photo, badge and timing', () => {
  const item = textItem({ id: 'c', title: 'Happy Birthday', body: '# {name}\n{greeting}', layout: 'celebration', frame: 'gold', advance: 8,
    celebrants: [{ name: 'Grace', kind: 'birthday', photo: 'g.jpg', milestone: 70, greeting: 'Celebrating 70' }, { name: 'John', kind: 'anniversary', greeting: 'Ten years' }] })
  assert.equal(item.slides.length, 2)
  assert.equal(item.slides[0].pictureUrl, 'sw-media://media/g.jpg')
  assert.equal(item.slides[0].badge, '70')
  assert.equal(item.slides[0].advance, 8)
  assert.equal(item.slides[1].title, 'Happy Anniversary')
  assert.equal(item.slides[1].body, 'John\nTen years')
})

test('***bold italic*** is understood', () => {
  assert.deepEqual(inlineParts('health and ***God\'s favour***'), [{ text: 'health and ' }, { text: 'God\'s favour', bold: true, italic: true }])
})

test('a personal message replaces the automatic greeting', () => {
  const [member] = membersFromCsv(['Name,Birthday,Message', 'Grace,7/10/1956,Thank you for 30 years in the choir!'].join('\n'))
  assert.equal(member.message, 'Thank you for 30 years in the choir!')
  const [entry] = upcomingCelebrations([member], { from: new Date(2026, 9, 5), days: 7 })
  assert.equal(celebrantFor(entry).greeting, 'Thank you for 30 years in the choir!')
})

test('separate birthday and anniversary messages, and a message for everyone', async () => {
  const { greetingFor } = await import('../src/members.js')
  const [member] = membersFromCsv(['Name,Birthday,Wedding,Birthday message,Anniversary message', 'Eze,7/10/1956,8/10/2016,Happy birthday Papa,Ten blessed years'].join('\n'))
  assert.deepEqual([member.message, member.anniversaryMessage], ['Happy birthday Papa', 'Ten blessed years'])
  assert.deepEqual(member.wedding, { month: 10, day: 8, year: 2016 })
  const [birthday, anniversary] = upcomingCelebrations([member], { from: new Date(2026, 9, 5), days: 7 })
  assert.equal(celebrantFor(birthday).greeting, 'Happy birthday Papa')
  assert.equal(celebrantFor(anniversary).greeting, 'Ten blessed years')
  const other = celebrantFor(upcomingCelebrations(normalizeMembers([{ name: 'Ada', birthday: '9 Oct' }]), { from: new Date(2026, 9, 5) })[0], 'We celebrate you!')
  assert.equal(other.greeting, 'We celebrate you!')
  // Slides already in the service follow the member's latest message.
  assert.equal(greetingFor(other, { message: 'Updated later' }, 'We celebrate you!'), 'Updated later')
  assert.equal(greetingFor(other, {}, ''), other.automatic)
})
