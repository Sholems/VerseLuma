import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const mainSource = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8')

test('uses the generated VerseLuma mark for packaged and runtime window icons', () => {
  const iconPath = path.join(root, 'build', 'icon.png')
  assert.ok(fs.statSync(iconPath).size > 10_000, 'generated application icon should be present')
  assert.equal(packageJson.build.win.icon, 'build/icon.png')
  assert.ok(packageJson.build.files.includes('build/icon.png'), 'runtime icon should be included in the app bundle')
  assert.match(mainSource, /const APP_ICON_PATH = path\.resolve\(__dirname, '\.\.', 'build', 'icon\.png'\)/)
  assert.match(mainSource, /icon: APP_ICON_PATH/)
})

test('uses one stable Windows application identity', () => {
  assert.equal(packageJson.build.appId, 'org.verseluma.desktop')
  assert.equal(packageJson.version, '0.13.5')
  assert.equal(packageJson.buildVersion, '0.13.5.0')
  assert.match(mainSource, /app\.setAppUserModelId\('org\.verseluma\.desktop'\)/)
})

test('uses a branded assisted installer with shortcuts', () => {
  assert.equal(packageJson.build.win.target[0], 'nsis')
  assert.equal(packageJson.build.nsis.oneClick, false)
  // The desktop shortcut is a ticked option on the finish page (build/installer.nsh).
  assert.equal(packageJson.build.nsis.createDesktopShortcut, false)
  assert.equal(packageJson.build.nsis.include, 'build/installer.nsh')
  assert.equal(packageJson.build.nsis.installerIcon, 'build/icon.ico')
  assert.equal(packageJson.build.nsis.createStartMenuShortcut, true)
  assert.equal(packageJson.build.nsis.shortcutName, 'VerseLuma')
  assert.equal(packageJson.build.nsis.installerSidebar, 'build/installerSidebar.bmp')
  assert.equal(packageJson.build.nsis.installerHeader, 'build/installerHeader.bmp')
  assert.ok(packageJson.scripts['build:desktop'].includes('npm run installer-assets'))
})
