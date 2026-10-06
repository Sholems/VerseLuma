// Church members' birthdays and wedding anniversaries: kept once, then VerseLuma finds who celebrates this week and
// builds their greeting slides. No DOM here, so the rules are shared with the tests.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

function monthNumber(word) {
  const key = String(word).toLowerCase().slice(0, 3)
  const index = MONTHS.findIndex(month => month.startsWith(key))
  return index >= 0 ? index + 1 : 0
}

function validDay(month, day) {
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(2024, month, 0).getDate()
}

// "1960-03-12", "12/03/1960", "12/03", "12 March 1960", "March 12", "12-Mar" → { month, day, year }. Day first for
// numbers, as most churches write dates. Returns null when it is not a date.
export function parseDay(value) {
  const text = String(value || '').trim()
  if (!text) return null
  let match
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text))) {
    const [year, month, day] = match.slice(1).map(Number)
    return validDay(month, day) ? { month, day, year } : null
  }
  if ((match = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?$/.exec(text))) {
    const day = Number(match[1])
    const month = Number(match[2])
    let year = match[3] ? Number(match[3]) : 0
    if (year && year < 100) year += year > 30 ? 1900 : 2000
    return validDay(month, day) ? { month, day, year } : null
  }
  if ((match = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([a-z]+)\.?,?(?:[\s\-]+(\d{4}))?$/i.exec(text))) {
    const day = Number(match[1])
    const month = monthNumber(match[2])
    return validDay(month, day) ? { month, day, year: Number(match[3] || 0) } : null
  }
  if ((match = /^([a-z]+)\.?[\s\-]+(\d{1,2})(?:st|nd|rd|th)?,?(?:[\s\-]+(\d{4}))?$/i.exec(text))) {
    const month = monthNumber(match[1])
    const day = Number(match[2])
    return validDay(month, day) ? { month, day, year: Number(match[3] || 0) } : null
  }
  return null
}

export function formatDay(date) {
  if (!date) return ''
  const name = MONTHS[date.month - 1]
  return `${date.day} ${name[0].toUpperCase()}${name.slice(1)}${date.year ? ` ${date.year}` : ''}`
}

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function normalizeMembers(value) {
  return (Array.isArray(value) ? value : []).filter(entry => entry && clean(entry.name, 80)).slice(0, 5000).map(entry => {
    const birthday = entry.birthday && typeof entry.birthday === 'object' ? entry.birthday : parseDay(entry.birthday)
    const wedding = entry.wedding && typeof entry.wedding === 'object' ? entry.wedding : parseDay(entry.wedding)
    return {
      id: String(entry.id || `member-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`),
      name: clean(entry.name, 80),
      birthday: birthday && validDay(birthday.month, birthday.day) ? { month: birthday.month, day: birthday.day, year: Number(birthday.year) || 0 } : null,
      wedding: wedding && validDay(wedding.month, wedding.day) ? { month: wedding.month, day: wedding.day, year: Number(wedding.year) || 0 } : null,
      photo: clean(entry.photo, 200),
      // Personal messages that take the place of the automatic greeting: one for the birthday, one for the
      // wedding anniversary.
      message: String(entry.message ?? '').trim().slice(0, 300),
      anniversaryMessage: String(entry.anniversaryMessage ?? '').trim().slice(0, 300)
    }
  })
}

// A CSV saved from Excel or Google Sheets: a header row naming the columns (Name, Birthday, Wedding…), or just
// name and birthday in that order.
export function membersFromCsv(text) {
  const rows = String(text || '').replace(/^﻿/, '').split(/\r?\n/).map(line => splitCsv(line)).filter(row => row.some(cell => cell.trim()))
  if (!rows.length) return []
  const header = rows[0].map(cell => cell.trim().toLowerCase())
  // Columns named for a date, not for a message about it ("Birthday message" is not the birthday).
  const find = words => header.findIndex(cell => words.some(word => cell.includes(word)) && !/(message|greeting|note)/.test(cell))
  let name = find(['name', 'member'])
  let birthday = find(['birth', 'dob', 'born'])
  let wedding = find(['wedding', 'anniversary', 'married'])
  // "Anniversary message" / "Wedding message" for anniversaries; any other "Message" column for birthdays.
  const anniversaryMessage = header.findIndex(cell => /(message|greeting|note)/.test(cell) && /(anniversary|wedding|married)/.test(cell))
  const message = header.findIndex((cell, index) => index !== anniversaryMessage && /(message|greeting|note)/.test(cell))
  if (anniversaryMessage >= 0 && wedding === anniversaryMessage) wedding = header.findIndex((cell, index) => index !== anniversaryMessage && /(wedding|anniversary|married)/.test(cell))
  const hasHeader = name >= 0 || birthday >= 0
  if (!hasHeader) { name = 0; birthday = 1; wedding = 2 }
  return normalizeMembers(rows.slice(hasHeader ? 1 : 0).map(row => ({ name: row[name], birthday: row[birthday], wedding: wedding >= 0 ? row[wedding] : '', message: message >= 0 ? row[message] : '', anniversaryMessage: anniversaryMessage >= 0 ? row[anniversaryMessage] : '' })))
}

function splitCsv(line) {
  const cells = []
  let cell = ''
  let quoted = false
  const separator = line.includes(';') && !line.includes(',') ? ';' : line.includes('\t') && !line.includes(',') ? '\t' : ','
  for (let index = 0; index < line.length; index++) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') { cell += '"'; index++ } else quoted = !quoted
    } else if (char === separator && !quoted) { cells.push(cell); cell = '' } else cell += char
  }
  cells.push(cell)
  return cells
}

// Birthdays of special note: 1, 18, 21, and every fifth year from 25. Anniversaries: 1, 5, and every fifth after.
export function isMilestone(years, kind = 'birthday') {
  if (!years) return false
  if (kind === 'anniversary') return years === 1 || years % 5 === 0
  return [1, 18, 21].includes(years) || (years >= 25 && years % 5 === 0)
}

// Who celebrates in the coming days (today included), soonest first.
export function upcomingCelebrations(members, { from = new Date(), days = 7 } = {}) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const result = []
  for (const member of normalizeMembers(members)) {
    for (const kind of ['birthday', 'anniversary']) {
      const date = kind === 'birthday' ? member.birthday : member.wedding
      if (!date) continue
      for (const year of [start.getFullYear(), start.getFullYear() + 1]) {
        // 29 February is celebrated on 28 February in other years.
        const day = date.month === 2 && date.day === 29 && new Date(year, 1, 29).getMonth() !== 1 ? 28 : date.day
        const when = new Date(year, date.month - 1, day)
        const offset = Math.round((when - start) / 86_400_000)
        if (offset >= 0 && offset < days) {
          const years = date.year ? year - date.year : 0
          result.push({ member, kind, when, offset, years: years > 0 ? years : 0, milestone: isMilestone(years, kind) })
          break
        }
      }
    }
  }
  return result.sort((a, b) => a.offset - b.offset || a.member.name.localeCompare(b.member.name))
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// What the greeting slides show for each person: the placeholders {name}, {years}, {day} and {greeting}.
export function automaticGreeting(kind, years, milestone) {
  return kind === 'birthday'
    ? (milestone ? `**Celebrating ${years} years** of God's faithfulness` : 'May the Lord bless you and keep you')
    : (years ? `**${years} years** of love and God's faithfulness` : 'Celebrating your love and God\'s faithfulness')
}

// The member's own message for this occasion, if any.
export function personalMessage(member, kind) {
  return (kind === 'anniversary' ? member?.anniversaryMessage : member?.message) || ''
}

// The greeting a slide shows: the person's own message, then a message for everyone, then the automatic one.
export function greetingFor(person, member, everyone = '') {
  return personalMessage(member, person.kind) || everyone || person.automatic || person.greeting || ''
}

export function celebrantFor(celebration, everyone = '') {
  const { member, kind, when, years, milestone } = celebration
  const automatic = automaticGreeting(kind, years, milestone)
  return {
    memberId: member.id,
    automatic,
    name: member.name,
    kind,
    photo: member.photo,
    years: years || 0,
    milestone: milestone ? years : 0,
    day: `${WEEKDAYS[when.getDay()]} ${when.getDate()} ${MONTHS[when.getMonth()][0].toUpperCase()}${MONTHS[when.getMonth()].slice(1)}`,
    greeting: personalMessage(member, kind) || everyone || automatic
  }
}

export function fillPlaceholders(text, celebrant) {
  return String(text || '').replace(/\{(name|years|day|greeting)\}/g, (_, key) => String(celebrant[key] ?? ''))
}
