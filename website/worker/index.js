// The VerseLuma website's small API. Everything else is static pages from public/.
//   POST /api/register   a church registers (form fields as JSON)
// Registrations are kept in D1 (binding DB). Spam is held back by a hidden field that people never fill in,
// a minimum time on the page, and a limit of a few sign-ups per visitor per hour.

const MAX = { church: 120, contact_name: 80, email: 160, phone: 40, country: 60, city: 80, size: 30, heard_from: 120 }
const SIZES = ['', 'Under 50', '50–200', '200–500', '500–1,000', 'Over 1,000']
const PER_HOUR = 5

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

// A one-way hash of the visitor's address, so repeated sign-ups can be limited without storing the address.
async function clientHash(request) {
  const address = request.headers.get('cf-connecting-ip') || 'unknown'
  const day = new Date().toISOString().slice(0, 10)
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`verseluma:${day}:${address}`))
  return [...new Uint8Array(bytes)].slice(0, 12).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export function validate(input) {
  const form = {}
  for (const [field, max] of Object.entries(MAX)) form[field] = clean(input?.[field], max)
  form.email = form.email.toLowerCase()
  form.wants_news = input?.wants_news === true || input?.wants_news === 'on' ? 1 : 0
  const errors = {}
  if (form.church.length < 2) errors.church = 'Please enter your church or ministry name.'
  if (form.contact_name.length < 2) errors.contact_name = 'Please enter your name.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) errors.email = 'Please enter a valid email address.'
  if (form.country.length < 2) errors.country = 'Please choose your country.'
  if (!SIZES.includes(form.size)) form.size = ''
  return { form, errors }
}

async function register(request, env) {
  let input
  try { input = await request.json() } catch { return json(400, { error: 'Something went wrong sending the form. Please try again.' }) }
  // Robots fill in the hidden "website" field, or submit faster than a person can type.
  if (input.website || (Number(input.elapsed) || 0) < 2500) return json(200, { ok: true })
  const { form, errors } = validate(input)
  if (Object.keys(errors).length) return json(422, { errors })

  const hash = await clientHash(request)
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE client_hash = ? AND created_at > datetime('now', '-1 hour')").bind(hash).first()
  if (recent.n >= PER_HOUR) return json(429, { error: 'Too many registrations from this connection. Please try again later.' })

  const existing = await env.DB.prepare('SELECT id FROM registrations WHERE email = ?').bind(form.email).first()
  if (existing) {
    // Registering again simply updates the details.
    await env.DB.prepare('UPDATE registrations SET church = ?, contact_name = ?, phone = ?, country = ?, city = ?, size = ?, heard_from = ?, wants_news = ? WHERE id = ?')
      .bind(form.church, form.contact_name, form.phone, form.country, form.city, form.size, form.heard_from, form.wants_news, existing.id).run()
    return json(200, { ok: true, updated: true })
  }
  await env.DB.prepare('INSERT INTO registrations (church, contact_name, email, phone, country, city, size, heard_from, wants_news, client_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(form.church, form.contact_name, form.email, form.phone, form.country, form.city, form.size, form.heard_from, form.wants_news, hash).run()
  return json(200, { ok: true })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/api/register') {
      if (request.method !== 'POST') return json(405, { error: 'Use POST.' })
      try {
        return await register(request, env)
      } catch (error) {
        console.error('register failed', error)
        return json(500, { error: 'We could not save your registration just now. Please try again in a few minutes.' })
      }
    }
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'Not found.' })
    return env.ASSETS.fetch(request)
  }
}
