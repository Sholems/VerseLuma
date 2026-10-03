// Phones and livestream: the built-in web server.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { dayKey } from '../sermon-log.js'
import { givingItem } from '../show-controller.js'
import { qrSvg } from '../qr.js'
import { slideSummary } from '../stage-feed.js'
import { translationInfo } from '../bible.js'

let app = null

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    sendWeb: { get: () => sendWeb, enumerable: true },
    openPhoneDialog: { get: () => openPhoneDialog, enumerable: true }
  })
}

// Phones and livestream (the built-in web server): runs where this section used to be in src/main.js.
export function setupSharing() {
  app.ui.phoneDialog.addEventListener('click', async event => {
    try {
      if (event.target.closest('[data-toggle-sharing]')) {
        const status = app.state.sharing ? await app.desktop.serverStop() : await app.desktop.serverStart()
        renderPhoneDialog(status)
        sendWeb()
        app.renderChips()
      }
      if (event.target.closest('[data-new-pin]')) {
        renderPhoneDialog(await app.desktop.serverNewPin())
        app.showToast('New PIN made. Phones and Stream Deck buttons need the new one.')
      }
      if (event.target.closest('[data-copy-overlay]')) {
        await (app.desktop?.copyText ?? (text => navigator.clipboard.writeText(text)))(app.ui.phoneDialog.querySelector('[data-url="overlay"]').textContent)
        app.showToast('Livestream caption address copied.')
      }
      if (event.target.closest('[data-copy-projector]')) {
        await (app.desktop?.copyText ?? (text => navigator.clipboard.writeText(text)))(app.ui.phoneDialog.querySelector('[data-url="projector"]').textContent)
        app.showToast('Network projector address copied.')
      }
      if (event.target.closest('[data-show-qr]')) {
        // Puts a "scan to follow along" slide with the QR code on preview, ready to send live.
        const status = await app.desktop.serverStatus()
        app.previewItem({ ...givingItem({ id: 'follow-qr', title: 'Follow along on your phone', body: 'Scan the code with your camera.\nConnect to the church Wi-Fi first.', qr: shareUrls(status).follow }) })
        app.ui.phoneDialog.close()
      }
    } catch (error) {
      window.alert(`Sharing could not start: ${error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
    }
  })

  app.$('#phoneButton')?.addEventListener('click', openPhoneDialog)
}

function webFeed() {
  const current = app.show.mode === 'content' && !app.isPrivateLive() && !app.isStreamOnlyLive() ? slideSummary(app.show.liveSlide && {
    ...app.show.liveSlide,
    translation: app.show.live?.kind === 'scripture' ? translationInfo(app.show.live.translation).abbreviation : undefined
  }, app.show.live) : null
  const screens = { black: 'The screen is dark for a moment', clear: 'Waiting for the next slide…', logo: app.state.branding.line || app.churchName() || 'Welcome', countdown: 'The service will begin shortly' }
  return {
    church: app.churchName(),
    logoFile: app.state.branding.logoFile,
    handoutFile: app.state.conference?.handout?.file || null,
    handoutTitle: app.state.conference?.handout?.title || '',
    current,
    screen: current ? null : screens[app.show.mode],
    lowerThird: app.lowerThirdMessage({ web: true })
  }
}

function sendWeb() {
  if (!app.state.sharing) return
  app.desktop.serverUpdate(webFeed(), app.summaryFor(dayKey()))
}

function shareUrls(status) {
  const base = `http://${status.address}:${status.port}`
  return { follow: `${base}/`, remote: `${base}/remote`, overlay: `${base}/overlay`, projector: `${base}/projector`, handout: `${base}/handout`, api: `${base}/api/control` }
}

function renderPhoneDialog(status) {
  app.state.sharing = status.running
  app.updateHealth?.()
  app.$('#shareCards').hidden = !status.running
  app.$('#phoneStatus').textContent = status.running
    ? `Sharing on the network at ${status.address}. Phones on the same Wi-Fi can connect.`
    : 'Sharing is off. Phones and streaming software cannot connect.'
  app.ui.phoneDialog.querySelector('[data-toggle-sharing]').textContent = status.running ? 'Stop sharing' : 'Start sharing'
  if (!status.running) return
  const urls = shareUrls(status)
  for (const [name, url] of Object.entries(urls)) {
    app.ui.phoneDialog.querySelector(`[data-url="${name}"]`).textContent = url
    const qr = app.ui.phoneDialog.querySelector(`[data-qr="${name}"]`)
    if (qr) qr.innerHTML = qrSvg(url, { size: 150 })
  }
  app.$('#remotePin').textContent = status.pin
  app.renderPhoneHandout?.(status)
}

async function openPhoneDialog() {
  renderPhoneDialog(await app.desktop.serverStatus())
  app.ui.phoneDialog.showModal()
}
