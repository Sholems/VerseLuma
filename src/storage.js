// Saves songs and services in the desktop app's data folder, or in the browser during development.
const desktop = globalThis.window?.spokenWordDesktop

export async function readStore(name, fallback) {
  try {
    const value = desktop?.isDesktop ? await desktop.readStore(name) : JSON.parse(localStorage.getItem(`spoken-word-store-${name}`))
    return value ?? fallback
  } catch {
    return fallback
  }
}

const pending = new Map()

// Saves are debounced so typing in an editor does not write the file on every keystroke.
export function writeStore(name, value, delay = 300) {
  clearTimeout(pending.get(name))
  pending.set(name, setTimeout(() => {
    pending.delete(name)
    if (desktop?.isDesktop) desktop.writeStore(name, value).catch(() => {})
    else try { localStorage.setItem(`spoken-word-store-${name}`, JSON.stringify(value)) } catch {}
  }, delay))
}
