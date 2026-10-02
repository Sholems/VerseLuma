// The VerseLuma website's small API. Everything else is static pages from public/.
//   POST /api/register   a church registers (form fields as JSON) and is signed in to the downloads
//   POST /api/access     a church that registered before signs in again with its email
//   GET  /api/me         whether this browser is signed in
//   GET  /api/reviews    approved reviews for the homepage
//   POST /api/reviews    a church sends a review; it waits until approved with reviews.mjs
//   GET  /packs/...      background packs and other extras: only for signed-in churches
// Registrations are kept in D1 (binding DB). Spam is held back by a hidden field that people never fill in,
// a minimum time on the page, and a limit of a few sign-ups per visitor per hour.

const MAX = { church: 120, contact_name: 80, email: 160, phone: 40, country: 60, city: 80, size: 30, heard_from: 120 }
const SIZES = ['', 'Under 50', '50–200', '200–500', '500–1,000', 'Over 1,000']
const PER_HOUR = 5

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } })
}

// The sign-in cookie: the email and a signature made with MEMBER_SECRET, so it cannot be forged.
const COOKIE = 'vl_member'
const YEAR = 60 * 60 * 24 * 365
async function signature(email, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(email))
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
async function memberCookie(email, env) {
  const value = encodeURIComponent(email) + '.' + await signature(email, env.MEMBER_SECRET)
  return `${COOKIE}=${value}; Path=/; Max-Age=${2 * YEAR}; HttpOnly; Secure; SameSite=Lax`
}
async function signedInEmail(request, env) {
  const cookie = (request.headers.get('cookie') || '').split(/;\s*/).find(part => part.startsWith(COOKIE + '='))
  if (!cookie) return null
  const value = cookie.slice(COOKIE.length + 1)
  const dot = value.lastIndexOf('.')
  const email = decodeURIComponent(value.slice(0, dot))
  const expected = await signature(email, env.MEMBER_SECRET)
  return value.slice(dot + 1) === expected ? email : null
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
    return json(200, { ok: true, updated: true }, { 'set-cookie': await memberCookie(form.email, env) })
  }
  await env.DB.prepare('INSERT INTO registrations (church, contact_name, email, phone, country, city, size, heard_from, wants_news, client_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(form.church, form.contact_name, form.email, form.phone, form.country, form.city, form.size, form.heard_from, form.wants_news, hash).run()
  return json(200, { ok: true }, { 'set-cookie': await memberCookie(form.email, env) })
}

// A church that registered before (on another browser or computer) signs in again with its email.
async function access(request, env) {
  let input
  try { input = await request.json() } catch { return json(400, { error: 'Something went wrong. Please try again.' }) }
  const email = clean(input.email, MAX.email).toLowerCase()
  const found = await env.DB.prepare('SELECT church FROM registrations WHERE email = ?').bind(email).first()
  if (!found) return json(404, { error: 'We could not find that email. Please register your church first.' })
  return json(200, { ok: true, church: found.church }, { 'set-cookie': await memberCookie(email, env) })
}

// ——— Reviews ———
const REVIEW_MAX = { name: 60, role: 60, church: 120, country: 60, body: 800, email: 160 }

export function validateReview(input) {
  const form = {}
  for (const [field, max] of Object.entries(REVIEW_MAX)) form[field] = clean(input?.[field], max)
  form.email = form.email.toLowerCase()
  form.rating = Math.round(Number(input?.rating))
  const errors = {}
  if (form.name.length < 2) errors.name = 'Please enter your name.'
  if (form.church.length < 2) errors.church = 'Please enter your church or ministry.'
  if (!(form.rating >= 1 && form.rating <= 5)) errors.rating = 'Please choose a rating.'
  if (form.body.length < 20) errors.body = 'Please write a little more (at least 20 characters).'
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) errors.email = 'Please enter a valid email address, or leave it empty.'
  return { form, errors }
}

async function addReview(request, env) {
  let input
  try { input = await request.json() } catch { return json(400, { error: 'Something went wrong sending your review. Please try again.' }) }
  if (input.website || (Number(input.elapsed) || 0) < 4000) return json(200, { ok: true })
  const { form, errors } = validateReview(input)
  if (Object.keys(errors).length) return json(422, { errors })
  const hash = await clientHash(request)
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM reviews WHERE client_hash = ? AND created_at > datetime('now', '-1 hour')").bind(hash).first()
  if (recent.n >= 3) return json(429, { error: 'Thank you! We already have your review.' })
  await env.DB.prepare('INSERT INTO reviews (name, role, church, country, rating, body, email, client_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(form.name, form.role, form.church, form.country, form.rating, form.body, form.email, hash).run()
  return json(200, { ok: true })
}

async function listReviews(env) {
  const { results } = await env.DB.prepare('SELECT name, role, church, country, rating, body, created_at FROM reviews WHERE approved = 1 ORDER BY created_at DESC LIMIT 12').all()
  const stats = await env.DB.prepare('SELECT COUNT(*) AS count, AVG(rating) AS average FROM reviews WHERE approved = 1').first()
  return json(200, { reviews: results, count: stats.count, average: stats.average ? Math.round(stats.average * 10) / 10 : null }, { 'cache-control': 'public, max-age=300' })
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
    if (url.pathname === '/api/access' && request.method === 'POST') return access(request, env)
    if (url.pathname === '/api/reviews') {
      try {
        if (request.method === 'POST') return await addReview(request, env)
        return await listReviews(env)
      } catch (error) {
        console.error('reviews failed', error)
        return json(500, { error: 'Reviews are not available just now. Please try again later.' })
      }
    }
    if (url.pathname === '/api/me') return json(200, { member: Boolean(await signedInEmail(request, env)) })
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'Not found.' })
    // The extras: only for churches that registered.
    if (url.pathname.startsWith('/packs/')) {
      if (!await signedInEmail(request, env)) return Response.redirect(new URL('/members', url), 302)
      const response = await env.ASSETS.fetch(request)
      const headers = new Headers(response.headers)
      headers.set('cache-control', 'private, no-store')
      return new Response(response.body, { status: response.status, headers })
    }
    return env.ASSETS.fetch(request)
  }
}
