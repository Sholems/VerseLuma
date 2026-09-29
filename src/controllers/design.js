// The Design tab: look, looks, branding and backgrounds (and the voice controller it feeds).
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { applyTextPreset } from '../text-presets.js'
import { createBackupSection } from '../backup-panel.js'
import { createDesignPanel } from '../design-panel.js'
import { createLooksSection } from '../looks-panel.js'
import { createVoiceController } from '../voice-controller.js'
import { findLook, newLook } from '../looks.js'
import { findPassage, loadTranslation } from '../bible.js'
import { logoUrl, normalizeBranding, saveBranding } from '../branding.js'
import { mediaBackground, normalizeStyle } from '../look.js'
import { writeStore } from '../storage.js'

let app = null
let looksSection
let design
let voice

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    lookOptions: { get: () => lookOptions, enumerable: true },
    looksSection: { get: () => looksSection, set: value => { looksSection = value }, enumerable: true },
    applySlideSettings: { get: () => applySlideSettings, enumerable: true },
    design: { get: () => design, set: value => { design = value }, enumerable: true },
    churchName: { get: () => churchName, enumerable: true },
    setMediaBackgrounds: { get: () => setMediaBackgrounds, enumerable: true },
    voice: { get: () => voice, set: value => { voice = value }, enumerable: true }
  })
}

// Design: runs where this section used to be in src/main.js.
export function setupDesign() {
  looksSection = null

  design = createDesignPanel(app.$('[data-panel="design"]'), {
    canImport: Boolean(app.desktop?.isDesktop),
    canUploadLogo: Boolean(app.desktop?.isDesktop),
    onPreset: id => {
      app.state.style = applyTextPreset(app.state.style, id)
      saveStyle()
      applySlideSettings()
      app.refreshShow('live')
      app.refreshShow('preview')
      design.update({ style: app.state.style })
    },
    onView: (view, on) => {
      if (view === 'safe') for (const screen of [app.$('#previewScreen'), app.$('#liveScreen')]) screen.classList.toggle('show-safe', on)
    },
    onStyle: async changes => {
      app.state.style = normalizeStyle({ ...app.state.style, ...changes })
      saveStyle()
      applySlideSettings()
      if ('secondVersion' in changes) {
        if (app.state.style.secondVersion) await loadTranslation(app.state.style.secondVersion).catch(() => {})
        app.show.rebuildScripture()
      }
      app.refreshShow('live')
      app.refreshShow('preview')
      design.update({ style: app.state.style })
    },
    onImport: async () => {
      const result = await app.desktop.importBackgrounds()
      setMediaBackgrounds(result.backgrounds)
      const problems = [...(result.errors || [])]
      if (result.skipped.length) problems.push(`These files could not be added: ${result.skipped.join(', ')}`)
      if (problems.length) window.alert(problems.join('\n\n'))
    },
    onRemove: async id => {
      setMediaBackgrounds(await app.desktop.removeBackground(id))
      if (app.state.style.backgroundId === id) app.state.style = normalizeStyle({ ...app.state.style, backgroundId: 'midnight' })
      saveStyle()
      app.refreshShow('live')
      app.refreshShow('preview')
      design.update({ style: app.state.style })
    },
    onBranding: changes => setBranding(changes),
    onUploadLogo: async () => {
      try {
        const file = await app.desktop.chooseLogo()
        if (file) setBranding({ logoFile: file })
      } catch (error) {
        app.showToast(`The logo could not be added: ${app.cleanError(error)}`)
      }
    }
  })

  design.update({ style: app.state.style, backgrounds: app.state.mediaBackgrounds })

  design.setBranding(app.state.branding, logoUrl(app.state.branding))

  looksSection = createLooksSection(app.$('[data-panel="design"]'), {
    looks: () => app.state.looks,
    backgrounds: () => app.state.mediaBackgrounds,
    save: async () => {
      const name = await app.askText({ title: 'Save as a look', label: 'Look name', value: `Look ${app.state.looks.length + 1}`, hint: 'Saves the background, fonts, colours and text effects above.', confirm: 'Save look' })
      if (!name?.trim()) return
      app.state.looks = [...app.state.looks, newLook(name, app.state.style)]
      saveLooks()
      app.showToast(`Saved the look “${name.trim()}”. Choose it for a song in its editor, or for a service item with ◐.`)
    },
    apply: id => {
      const look = findLook(app.state.looks, id)
      if (!look) return
      app.state.style = normalizeStyle({ ...look.style, versesPerSlide: app.state.style.versesPerSlide, secondVersion: app.state.style.secondVersion })
      saveStyle()
      design.update({ style: app.state.style })
      app.refreshShow('live')
      app.refreshShow('preview')
      app.showToast(`The everyday design now uses “${look.name}”.`)
    },
    update: id => {
      const look = findLook(app.state.looks, id)
      if (!look || !window.confirm(`Replace “${look.name}” with the current design? Everything that uses this look will change.`)) return
      app.state.looks = app.state.looks.map(entry => entry.id === id ? { ...entry, style: normalizeStyle(app.state.style) } : entry)
      saveLooks()
    },
    rename: async id => {
      const look = findLook(app.state.looks, id)
      if (!look) return
      const name = await app.askText({ title: 'Rename look', label: 'Look name', value: look.name, confirm: 'Rename' })
      if (!name?.trim()) return
      app.state.looks = app.state.looks.map(entry => entry.id === id ? { ...entry, name: name.trim().slice(0, 60) } : entry)
      saveLooks()
    },
    remove: id => {
      const look = findLook(app.state.looks, id)
      if (!look || !window.confirm(`Delete the look “${look.name}”? Songs and service items that use it go back to the everyday design.`)) return
      app.state.looks = app.state.looks.filter(entry => entry.id !== id)
      saveLooks()
    }
  })

  if (app.desktop?.isDesktop) createBackupSection(app.$('[data-panel="design"]'), { desktop: app.desktop, showToast: app.showToast })

  voice = createVoiceController({
    desktop: app.desktop,
    ui: app.ui,
    getCurrentPassage: () => app.show.preview?.parsed || app.show.live?.parsed,
    getPreviewReference: app.previewReference,
    normalizeReference: parsed => findPassage(parsed, app.state.translation).parsed.reference,
    onDetected: async parsed => {
      await loadTranslation(app.state.translation).catch(() => {})
      return app.showDetected(parsed)
    },
    onListeningChange: () => app.updateFollow(),
    onSamples: (samples, sampleRate) => app.followRecognizer.append(samples, sampleRate)
  })
}

// The look and the church's branding are kept in the browser's storage for a quick start, and in the app's data
// folder too, because the browser's storage is not written to disk straight away and a power cut could lose it.
function saveSettings() {
  writeStore('settings', { style: app.state.style, branding: app.state.branding, looks: app.state.looks })
}

function saveLooks() {
  try { localStorage.setItem(app.LOOKS_STORAGE_KEY, JSON.stringify(app.state.looks)) } catch {}
  saveSettings()
  looksSection?.render()
  app.servicePanel?.render()
  app.refreshShow('live')
  app.refreshShow('preview')
}

function lookOptions() {
  return [['', 'The everyday design'], ...app.state.looks.map(look => [look.id, look.name])]
}

// Settings that change how slides are split: verses per slide for scripture, and the most lines on any slide.
function applySlideSettings() {
  app.show.setVersesPerSlide(app.state.style.versesPerSlide)
  if (!app.show.setMaxLines(app.state.style.maxLines)) return
  app.show.refreshItem(item => item.kind === 'song', item => {
    const song = app.state.songs.find(entry => entry.id === item.songId)
    return song ? app.songItemFor(song, item.entry) : null
  })
}

function saveStyle() {
  try { localStorage.setItem(app.STYLE_STORAGE_KEY, JSON.stringify(app.state.style)) } catch {}
  saveSettings()
}

function setBranding(changes) {
  app.state.branding = normalizeBranding({ ...app.state.branding, ...changes })
  saveBranding(app.state.branding)
  saveSettings()
  design.setBranding(app.state.branding, logoUrl(app.state.branding))
  app.refreshShow('live')
  app.refreshShow('preview')
  app.sendWeb()
}

function churchName() {
  return app.state.branding.name.trim()
}

function setMediaBackgrounds(entries) {
  app.state.mediaBackgrounds = entries.map(entry => mediaBackground({ ...entry, url: `sw-media://backgrounds/${entry.file}` }))
  design.update({ style: app.state.style, backgrounds: app.state.mediaBackgrounds })
}
