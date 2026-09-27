// A record of every passage shown, so the church can share "today's scriptures" after the service.
export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// Adds a passage to today's log. Reading on (John 3:16 → 3:16–18) updates the entry instead of adding another.
export function logPassage(log, { parsed, translation, abbreviation, serviceName, origin }, now = new Date()) {
  const key = dayKey(now)
  const days = { ...(log || {}) }
  const day = days[key] ? { ...days[key], items: [...days[key].items] } : { date: key, serviceName: serviceName || '', items: [] }
  const entry = { reference: parsed.reference, parsed, translation, abbreviation, time: now.toISOString(), origin }
  const last = day.items.at(-1)
  if (last && origin && last.origin === origin) day.items[day.items.length - 1] = { ...entry, time: last.time }
  else if (!last || last.reference !== entry.reference || last.translation !== translation) day.items.push(entry)
  if (serviceName) day.serviceName = serviceName
  days[key] = day
  return days
}

export function formatDay(key) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

// getVerses(parsed, translation) returns [{ number, text }]. whatsapp = true uses *bold* for headings.
export function summaryText(day, { churchName = '', getVerses, whatsapp = false } = {}) {
  const bold = text => (whatsapp ? `*${text}*` : text)
  const lines = [bold(`Scriptures — ${formatDay(day.date)}`)]
  if (churchName) lines.push(churchName)
  for (const item of day.items) {
    lines.push('', bold(`${item.reference} (${item.abbreviation})`))
    for (const verse of getVerses?.(item.parsed, item.translation) || []) lines.push(`${verse.number} ${verse.text}`)
  }
  return lines.join('\n')
}
