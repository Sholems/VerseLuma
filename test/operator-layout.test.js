import test from 'node:test'
import assert from 'node:assert/strict'
import { operatorLayout } from '../src/operator-layout.js'

const buttonTag = (html, id) => html.match(new RegExp(`<button id="${id}"[^>]*>`))?.[0] ?? ''

test('browser preview keeps desktop-only topbar controls visible but disabled', () => {
  const html = operatorLayout({ desktop: null, topbarLogo: 'logo.png' })

  for (const id of ['stageButton', 'lowerThirdsButton', 'screensButton', 'phoneButton']) {
    const tag = buttonTag(html, id)
    assert.ok(tag, `${id} should still render in browser preview`)
    assert.match(tag, /disabled/)
    assert.match(tag, /data-desktop-only="true"/)
    assert.match(tag, /available in the desktop app/i)
  }
})

test('desktop topbar controls stay enabled inside the installed app runtime', () => {
  const html = operatorLayout({ desktop: { isDesktop: true }, topbarLogo: 'logo.png' })

  for (const id of ['stageButton', 'lowerThirdsButton', 'screensButton', 'phoneButton']) {
    const tag = buttonTag(html, id)
    assert.ok(tag, `${id} should render in desktop runtime`)
    assert.doesNotMatch(tag, /disabled/)
    assert.doesNotMatch(tag, /data-desktop-only/)
  }
})

test('help dialog includes update controls', () => {
  const html = operatorLayout({ desktop: { isDesktop: true }, topbarLogo: 'logo.png' })

  assert.match(html, /Help & updates/)
  assert.match(html, /data-check-updates/)
  assert.match(html, /data-open-update/)
  assert.match(html, /data-app-version/)
})
