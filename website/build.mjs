// Builds the VerseLuma website into public/. Pages are HTML fragments in src/; this adds the shared header, footer,
// and (for the user manual) the chapter sidebar and previous/next links.
//   node build.mjs          build once
// Each fragment starts with a comment holding its title and description:
//   <!-- title: Songs | description: Add, edit and import songs… -->
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.join(ROOT, 'src')
const OUT = path.join(ROOT, 'public')
const SITE = 'VerseLuma'
const EMAIL = 'sholemsreal@gmail.com'
const STORE_URL = 'https://apps.microsoft.com/detail/9NXCSGKCRZJT'
// Set to true once the app is live in the Microsoft Store.
const STORE_LIVE = true
const PAYSTACK_URL = 'https://paystack.shop/pay/verseluma'
// Extras for registered churches, made by build-packs.mjs from the master backgrounds ZIP. The Worker only serves
// /packs/ to signed-in churches.
const PACK_DATA = fs.existsSync(path.join(ROOT, 'packs.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT, 'packs.json'), 'utf8'))
  : { counts: { still: 0, motion: 0 }, previews: [], packs: [] }

// The user manual, in reading order: [file in src/docs, short title for the sidebar]
const MANUAL = [
  ['getting-started', 'Getting started'],
  ['screens', 'Projector and screens'],
  ['scripture', 'Scripture'],
  ['voice', 'Voice detection'],
  ['songs', 'Songs'],
  ['service', 'Order of service'],
  ['slides', 'Slides, giving and Connect'],
  ['media', 'Pictures, videos and PowerPoint'],
  ['design', 'Design, Looks and branding'],
  ['live', 'Running the service'],
  ['stage-display', 'Stage display'],
  ['phones', 'Phones and remote'],
  ['livestream', 'Livestream and lower thirds'],
  ['controllers', 'Keyboard, Stream Deck and MIDI'],
  ['printing', 'Printing and reports'],
  ['import-backup', 'Moving in and backups'],
  ['troubleshooting', 'Troubleshooting']
]

// Twelve previews spread across the whole collection, skipping mock-ups and plain abstracts.
function previewSelection() {
  const good = PACK_DATA.previews.filter(preview => !/minimalist|^abstract background/i.test(preview.name))
  if (good.length <= 12) return good
  return Array.from({ length: 12 }, (_, index) => good[Math.floor(index * good.length / 12)])
}

function read(file) {
  const text = fs.readFileSync(file, 'utf8')
  const match = /^<!--\s*(.*?)\s*-->\s*/s.exec(text)
  const meta = {}
  if (match) for (const part of match[1].split('|')) {
    const [key, ...rest] = part.split(':')
    meta[key.trim()] = rest.join(':').trim()
  }
  return { meta, body: match ? text.slice(match[0].length) : text }
}

const storeButton = (label = 'Get it from Microsoft') => STORE_LIVE
  ? `<a class="button store" href="${STORE_URL}" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h8.5v8.5H3zm9.5 0H21v8.5h-8.5zM3 12.5h8.5V21H3zm9.5 0H21V21h-8.5z"/></svg>${label}</a>`
  : `<span class="button store soon" aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h8.5v8.5H3zm9.5 0H21v8.5h-8.5zM3 12.5h8.5V21H3zm9.5 0H21V21h-8.5z"/></svg>Coming soon to the Microsoft Store</span>`

function layout({ title, description, body, depth, active, wide = false, canonical = '' }) {
  const up = '../'.repeat(depth)
  const nav = [['', 'Home', 'home'], ['docs/', 'User manual', 'docs'], ['support.html', 'Support', 'support'], ['changelog.html', "What's new", 'changelog'], ['members.html', 'Free backgrounds', 'members'], ['donate.html', 'Give', 'donate']]
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title === SITE ? `${SITE} — Church presentation software` : `${title} — ${SITE}`}</title>
  <meta name="description" content="${description || ''}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description || ''}">
  <meta property="og:image" content="https://verseluma.com/img/hero-scripture.jpg">
  <link rel="canonical" href="https://verseluma.com/${canonical || ''}">
  <link rel="icon" href="${up}assets/favicon.png">
  <link rel="stylesheet" href="${up}assets/site.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site">
    <div class="wrap">
      <a class="brand" href="${up || './'}"><img class="logo-light" src="${up}assets/logo.png" alt="${SITE}" width="160" height="34"><img class="logo-dark" src="${up}assets/logo-dark.png" alt="${SITE}" width="160" height="34"></a>
      <input type="checkbox" id="menu" class="menu-toggle" aria-label="Menu">
      <label for="menu" class="menu-button" aria-hidden="true"><span></span></label>
      <nav aria-label="Main">
        ${nav.map(([href, label, id]) => `<a href="${up}${href || './'}"${active === id ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
        ${STORE_LIVE ? `<a href="${STORE_URL}" rel="noopener">Download</a>` : ''}
        <a class="nav-cta" href="${up}register.html"${active === 'register' ? ' aria-current="page"' : ''}>Register free</a>
      </nav>
    </div>
  </header>
  <main id="main"${wide ? ' class="wide"' : ''}>
${body}
  </main>
  <footer class="site">
    <div class="wrap">
      <div>
        <img class="logo-light" src="${up}assets/logo.png" alt="${SITE}" width="130" height="28"><img class="logo-dark" src="${up}assets/logo-dark.png" alt="${SITE}" width="130" height="28">
        <p>Church presentation software that listens for Scripture.<br>Made for churches, works offline.</p>
      </div>
      <div><h4>Product</h4><a href="${up}#features">Features</a><a href="${up}#livestream">Livestream</a><a href="${up}changelog.html">What's new</a></div>
      <div><h4>Help</h4><a href="${up}docs/">User manual</a><a href="${up}docs/getting-started.html">Getting started</a><a href="${up}support.html">Support</a></div>
      <div><h4>Church</h4><a href="${up}register.html">Register your church</a><a href="${up}members.html">Downloads</a><a href="${up}donate.html">Support VerseLuma</a></div>
      <div><h4>About</h4><a href="${up}privacy.html">Privacy policy</a><a href="mailto:${EMAIL}">${EMAIL}</a></div>
    </div>
    <p class="wrap legal">© ${new Date().getFullYear()} DigitalTricks Marketing Hub. NDI® is a registered trademark of Vizrt NDI AB. Other names are trademarks of their owners.</p>
  </footer>
</body>
</html>
`
}

function write(relative, html) {
  const file = path.join(OUT, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, html)
  console.log('built', relative)
}

const fill = text => text
  .replaceAll('{{store}}', storeButton())
  .replaceAll('{{email}}', EMAIL)
  .replaceAll('{{store-review}}', STORE_LIVE ? `<a class="button secondary" href="${STORE_URL}" rel="noopener">Rate us on the Microsoft Store</a>` : '')
  .replaceAll('{{paystack}}', PAYSTACK_URL)
  .replaceAll('{{still-count}}', PACK_DATA.counts.still)
  .replaceAll('{{motion-count}}', PACK_DATA.counts.motion)
  .replaceAll('{{previews}}', `<div class="previews">${previewSelection().map(preview => `<figure><img src="${preview.src}" alt="${preview.name}" loading="lazy" width="480" height="270"><figcaption>${preview.name}</figcaption></figure>`).join('')}</div>`)
  .replaceAll('{{packs}}', PACK_DATA.packs.map(({ title, text, file, size }) => `<a class="pack" href="packs/${file}" download><span class="pack-icon" aria-hidden="true">⬇</span><span><b>${title}</b><small>${text}</small></span><span class="pack-size">${size}</span></a>`).join(''))

// Top-level pages
for (const [name, active, wide] of [['index', 'home', true], ['support', 'support'], ['changelog', 'changelog'], ['privacy', ''], ['register', 'register'], ['members', 'members'], ['donate', 'donate']]) {
  const { meta, body } = read(path.join(SRC, `${name}.html`))
  write(`${name}.html`, layout({ title: meta.title, description: meta.description, body: fill(body), depth: 0, active, wide, canonical: name === 'index' ? '' : name }))
}

// The user manual
const sidebar = current => `<nav class="docs-nav" aria-label="User manual">
  <a class="docs-home${current === 'index' ? ' current' : ''}" href="./">User manual</a>
  <ol>${MANUAL.map(([slug, label]) => `<li><a href="${slug}.html"${slug === current ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ol>
</nav>`

{
  const { meta, body } = read(path.join(SRC, 'docs', 'index.html'))
  const chapters = MANUAL.map(([slug], index) => {
    const chapter = read(path.join(SRC, 'docs', `${slug}.html`)).meta
    return `<a class="chapter-card" href="${slug}.html"><span class="num">${index + 1}</span><strong>${chapter.title}</strong><small>${chapter.description}</small></a>`
  }).join('\n')
  const content = `<div class="docs wrap">${sidebar('index')}<article class="doc">${fill(body).replace('{{chapters}}', `<div class="chapters">${chapters}</div>`)}</article></div>`
  write('docs/index.html', layout({ title: meta.title, description: meta.description, body: content, depth: 1, active: 'docs' }))
}

MANUAL.forEach(([slug], index) => {
  const { meta, body } = read(path.join(SRC, 'docs', `${slug}.html`))
  const previous = MANUAL[index - 1]
  const next = MANUAL[index + 1]
  const pager = `<nav class="pager" aria-label="Chapters">
    ${previous ? `<a class="prev" href="${previous[0]}.html"><small>Previous</small>${previous[1]}</a>` : '<span></span>'}
    ${next ? `<a class="next" href="${next[0]}.html"><small>Next</small>${next[1]}</a>` : '<span></span>'}
  </nav>`
  const content = `<div class="docs wrap">${sidebar(slug)}<article class="doc">
    <p class="crumbs"><a href="./">User manual</a> › Chapter ${index + 1}</p>
    <h1>${meta.title}</h1>
    <p class="lead">${meta.description}</p>
${fill(body).replaceAll('src="img/', 'src="../img/')}
    ${pager}
  </article></div>`
  write(`docs/${slug}.html`, layout({ title: meta.title, description: meta.description, body: content, depth: 1, active: 'docs', canonical: `docs/${slug}` }))
})
