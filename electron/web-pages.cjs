// The pages served to phones and streaming software. Each is a single self-contained HTML page that
// listens to /events for the live slide.

const BASE_STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  .verses sup { font-size: .55em; opacity: .6; margin-right: .2em; }
`

const RENDER_SCRIPT = `
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  }
  function slideHtml(current) {
    if (!current) return ''
    if (current.verses) return current.verses.map(v => '<sup>' + v.number + '</sup>' + escapeHtml(v.text)).join(' ')
    return (current.lines || []).map(escapeHtml).join('<br>')
  }
  function listen(onFeed) {
    const events = new EventSource('/events')
    events.addEventListener('feed', event => onFeed(JSON.parse(event.data)))
    events.onerror = () => { document.body.classList.add('offline') }
    events.onopen = () => { document.body.classList.remove('offline') }
  }
`

function followPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Follow along</title><style>${BASE_STYLE}
  body { min-height: 100vh; background: #0b0e13; color: #eef2f7; display: flex; flex-direction: column; }
  header { padding: 14px 18px; border-bottom: 1px solid #242b37; display: flex; justify-content: space-between; align-items: center; font-size: 14px; color: #9aa4b5; }
  header b { color: #f0bc55; }
  header > span:first-child { display: flex; align-items: center; gap: 10px; min-width: 0; }
  #logo { height: 34px; max-width: 120px; object-fit: contain; }
  main { flex: 1; padding: 22px 18px 40px; }
  h1 { margin: 0 0 14px; font-size: 18px; color: #f0bc55; }
  .verses { font-family: Georgia, "Times New Roman", serif; font-size: clamp(20px, 5.4vw, 34px); line-height: 1.5; }
  .waiting { color: #6c7688; font-size: 18px; }
  .size { display: flex; gap: 6px; }
  .size button { width: 36px; height: 32px; border: 1px solid #323c4d; border-radius: 8px; background: #181d27; color: #eef2f7; font-size: 15px; }
  body.offline header::after { content: 'Reconnecting…'; color: #ff8b8b; }
  a { color: #f0bc55; }
  footer { padding: 16px 18px 28px; font-size: 14px; }
</style></head><body>
<header><span><img id="logo" alt="" hidden><b id="church">Follow along</b></span><span class="size"><button id="smaller" aria-label="Smaller text">A−</button><button id="larger" aria-label="Larger text">A+</button></span></header>
<main><h1 id="heading"></h1><div class="verses" id="text"><p class="waiting">Waiting for the next slide…</p></div></main>
<footer><a href="/summary">Today’s scriptures</a></footer>
<script>${RENDER_SCRIPT}
  let scale = Number(localStorage.getItem('scale') || 1)
  const apply = () => { document.querySelector('.verses').style.fontSize = 'calc(' + scale + ' * clamp(20px, 5.4vw, 34px))'; localStorage.setItem('scale', scale) }
  document.getElementById('larger').onclick = () => { scale = Math.min(2, scale + 0.15); apply() }
  document.getElementById('smaller').onclick = () => { scale = Math.max(0.7, scale - 0.15); apply() }
  apply()
  listen(feed => {
    document.getElementById('church').textContent = feed.church || 'Follow along'
    const logo = document.getElementById('logo')
    if (feed.logo && logo.getAttribute('src') !== feed.logo) logo.src = feed.logo
    logo.hidden = !feed.logo
    document.getElementById('heading').textContent = feed.current ? feed.current.heading : ''
    document.getElementById('text').innerHTML = feed.current ? slideHtml(feed.current) : '<p class="waiting">' + escapeHtml(feed.screen || 'Waiting for the next slide…') + '</p>'
  })
</script></body></html>`
}

function remotePage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Remote</title><style>${BASE_STYLE}
  body { min-height: 100vh; background: #0b0e13; color: #eef2f7; padding: 16px; }
  .card { max-width: 480px; margin: 0 auto; }
  h1 { font-size: 18px; margin: 4px 0 14px; color: #f0bc55; }
  .now { min-height: 120px; padding: 14px; border: 1px solid #242b37; border-radius: 12px; background: #12161e; margin-bottom: 14px; }
  .now small { display: block; color: #9aa4b5; margin-bottom: 6px; font-size: 13px; }
  .verses { font-family: Georgia, serif; font-size: 17px; line-height: 1.45; max-height: 160px; overflow: hidden; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  button { min-height: 64px; border: 1px solid #323c4d; border-radius: 12px; background: #202734; color: #eef2f7; font-size: 17px; font-weight: 600; }
  button:active { transform: scale(.97); }
  .big { grid-column: span 3; min-height: 84px; font-size: 22px; background: #e3aa3e; color: #1b1305; border: 0; }
  .wide { grid-column: span 3; }
  .pin { display: grid; gap: 10px; }
  input { min-height: 56px; border-radius: 12px; border: 1px solid #323c4d; background: #12161e; color: #eef2f7; font-size: 26px; text-align: center; letter-spacing: .4em; }
  .error { color: #ff8b8b; min-height: 20px; }
  [hidden] { display: none !important; }
</style></head><body><div class="card">
<h1>Presenter remote</h1>
<form class="pin" id="pinForm"><label for="pin">Enter the 4-digit PIN shown on the presentation computer</label><input id="pin" inputmode="numeric" maxlength="4" autocomplete="off" autofocus><button type="submit">Connect</button><div class="error" id="error"></div></form>
<div id="controls" hidden>
  <div class="now"><small id="heading">Nothing live</small><div class="verses" id="text"></div></div>
  <div class="grid">
    <button data-action="previous">◀ Back</button><button data-action="black">Black</button><button data-action="next">Next ▶</button>
    <button class="big" data-action="next">Next slide ▶</button>
    <button data-action="clear">Clear</button><button data-action="logo">Logo</button><button data-action="go-live">Go live</button>
    <button class="wide" data-action="previous-item">▲ Previous item</button>
    <button class="wide" data-action="next-item">▼ Next item in the service</button>
  </div>
  <p class="error" id="controlError"></p>
</div></div>
<script>${RENDER_SCRIPT}
  let pin = sessionStorage.getItem('pin') || ''
  async function send(action) {
    const response = await fetch('/api/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, action }) })
    if (response.status === 403 || response.status === 429) {
      sessionStorage.removeItem('pin')
      document.getElementById('controls').hidden = true
      document.getElementById('pinForm').hidden = false
      document.getElementById('error').textContent = response.status === 429 ? 'Too many wrong PINs. Wait a minute and try again.' : 'That PIN is not right.'
      return false
    }
    return response.ok
  }
  function connected() {
    document.getElementById('pinForm').hidden = true
    document.getElementById('controls').hidden = false
  }
  document.getElementById('pinForm').onsubmit = async event => {
    event.preventDefault()
    pin = document.getElementById('pin').value.trim()
    if (await send('ping')) { sessionStorage.setItem('pin', pin); connected() }
  }
  document.querySelector('.grid').onclick = event => {
    const action = event.target.closest('[data-action]')?.dataset.action
    if (action) { navigator.vibrate?.(15); send(action) }
  }
  if (pin) send('ping').then(ok => ok && connected())
  listen(feed => {
    document.getElementById('heading').textContent = feed.current ? feed.current.heading : (feed.screen || 'Nothing live')
    document.getElementById('text').innerHTML = slideHtml(feed.current)
  })
</script></body></html>`
}

// For OBS or vMix: add a Browser source at 1920×1080. The page is transparent except for the caption.
function overlayPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Livestream overlay</title><style>${BASE_STYLE}
  html, body { background: transparent; overflow: hidden; }
  body { width: 100vw; height: 100vh; }
  .band { position: absolute; left: 5vw; right: 5vw; bottom: 6vh; padding: 2.2vh 2.4vw; border-left: .5vw solid #e3aa3e; border-radius: .6vw; background: rgba(8, 11, 16, .82); color: #fff; opacity: 0; transform: translateY(2vh); transition: opacity 400ms ease, transform 400ms ease; }
  .band.on { opacity: 1; transform: none; }
  .heading { font-size: 2.1vw; font-weight: 700; color: #f0bc55; margin-bottom: .6vh; letter-spacing: .02em; }
  .verses { font-family: Georgia, serif; font-size: 2.6vw; line-height: 1.32; max-height: 22vh; overflow: hidden; }
  body.top .band { top: 5vh; bottom: auto; }
  body.light .band { background: rgba(255, 255, 255, .9); color: #111; }
  body.light .heading { color: #8a5a00; }
</style></head><body>
<div class="band" id="band"><div class="heading" id="heading"></div><div class="verses" id="text"></div></div>
<script>${RENDER_SCRIPT}
  const params = new URLSearchParams(location.search)
  if (params.get('position') === 'top') document.body.classList.add('top')
  if (params.get('theme') === 'light') document.body.classList.add('light')
  listen(feed => {
    const band = document.getElementById('band')
    band.classList.toggle('on', Boolean(feed.current))
    if (!feed.current) return
    document.getElementById('heading').textContent = feed.current.heading
    document.getElementById('text').innerHTML = slideHtml(feed.current)
  })
</script></body></html>`
}

function summaryPage(summary, church, logo) {
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const blocks = String(summary || '').split('\n\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Today’s scriptures</title><style>${BASE_STYLE}
  body { background: #0b0e13; color: #eef2f7; padding: 18px 18px 40px; max-width: 720px; margin: 0 auto; }
  h1 { font-size: 20px; color: #f0bc55; } h2 { font-size: 16px; color: #f0bc55; margin: 26px 0 6px; }
  p { font-family: Georgia, serif; font-size: 18px; line-height: 1.5; margin: 0 0 6px; }
  a { color: #f0bc55; }
  .logo { display: block; max-height: 64px; max-width: 220px; margin: 0 0 12px; }
</style></head><body>${logo ? `<img class="logo" src="${escape(logo)}" alt="">` : ''}${summary
    ? blocks.map((block, index) => {
      const [first, ...rest] = block.split('\n')
      return `${index === 0 ? `<h1>${escape(first)}</h1>` : `<h2>${escape(first)}</h2>`}${rest.map(line => `<p>${escape(line)}</p>`).join('')}`
    }).join('')
    : `<h1>${escape(church || 'Today’s scriptures')}</h1><p>No passages have been shown yet today.</p>`}
<p><a href="/">← Follow along</a></p></body></html>`
}

module.exports = { followPage, remotePage, overlayPage, summaryPage }
