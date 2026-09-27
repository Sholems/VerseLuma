// Clocks, countdowns and the timing of scrolling alerts.

// 299000 → "4:59", 3723000 → "1:02:03". Negative values (overtime) keep their minus sign.
export function formatDuration(milliseconds) {
  const negative = milliseconds < 0
  const totalSeconds = Math.floor(Math.abs(milliseconds) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const body = hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`
  return negative ? `−${body}` : body
}

// Remaining time, rounded up so a countdown shows 0:01 until the last second has passed.
export function remaining(endsAt, now = Date.now()) {
  return Math.max(0, Math.ceil((endsAt - now) / 1000) * 1000)
}

export function formatClock(date = new Date()) {
  return date.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)$/i, match => ` ${match.trim().toUpperCase()}`)
}

// "10:30", "10.30", "10:30 am", "6pm" → the next time the clock shows it (today, or tomorrow if already past).
export function nextClockTime(text, now = new Date()) {
  const match = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*$/i.exec(String(text || ''))
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2] || 0)
  const meridiem = match[3]?.toLowerCase()
  if (minutes > 59 || hours > 23 || (meridiem && (hours < 1 || hours > 12))) return null
  if (meridiem === 'pm' && hours < 12) hours += 12
  if (meridiem === 'am' && hours === 12) hours = 0
  const target = new Date(now)
  target.setHours(hours, minutes, 0, 0)
  if (target <= now) target.setDate(target.getDate() + 1)
  return target.getTime()
}

// How long an alert takes to cross the 1920-pixel stage, so the operator knows when it has finished.
export const ALERT_SPEED = 220 // stage pixels per second
export const ALERT_CHARACTER_WIDTH = 30 // average width of a character at the alert's font size
export function alertDuration(text, repeats) {
  const distance = 1920 + String(text).length * ALERT_CHARACTER_WIDTH
  return Math.round((distance / ALERT_SPEED) * 1000) * repeats
}
