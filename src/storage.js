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
let frozen = false

function save(name, value) {
  if (desktop?.isDesktop) return desktop.writeStore(name, value).catch(() => {})
  try { localStorage.setItem(`spoken-word-store-${name}`, JSON.stringify(value)) } catch {}
}

// Saves are debounced so typing in an editor does not write the file on every keystroke.
export function writeStore(name, value, delay = 300) {
  if (frozen) return
  clearTimeout(pending.get(name)?.timer)
  pending.set(name, { value, timer: setTimeout(() => {
    pending.delete(name)
    save(name, value)
  }, delay) })
}

// Writes every waiting save now, for example before a backup is made.
export async function flushStores() {
  const waiting = [...pending.entries()]
  pending.clear()
  await Promise.all(waiting.map(([name, { value, timer }]) => {
    clearTimeout(timer)
    return save(name, value)
  }))
}

// Stops all saving, so data restored from a backup is not overwritten before the window reloads.
export function freezeStores() {
  frozen = true
  for (const { timer } of pending.values()) clearTimeout(timer)
  pending.clear()
}
