// Quick text styles: one click sets the text effect, spacing and layout together. Fonts, colours and the
// background stay as they are, so a preset can be tried on any design and fine-tuned afterwards.
import { normalizeStyle } from './look.js'

const PLAIN = { effect: 'none', textPanel: false, backgroundBlur: 0, verticalPosition: 'middle', boxWidth: 100, letterSpacing: 0, lineSpacing: 132 }

export const TEXT_PRESETS = [
  {
    id: 'clean', label: 'Clean', hint: 'Plain text, no effects',
    changes: { ...PLAIN, bold: false }
  },
  {
    id: 'cinematic', label: 'Cinematic', hint: 'Soft deep shadow, airy spacing, blurred background',
    changes: { ...PLAIN, effect: 'shadow', shadowBlur: 32, shadowDistance: 10, shadowAngle: 90, shadowOpacity: 80, shadowColor: '#000000', letterSpacing: 1, lineSpacing: 142, backgroundBlur: 6, boxWidth: 86 }
  },
  {
    id: 'high-contrast', label: 'High Contrast', hint: 'Bold white text with a heavy outline',
    changes: { ...PLAIN, effect: 'outline', outlineSize: 6, outlineOpacity: 100, outlineColor: '#000000', bold: true, textColor: 'white', textOpacity: 100 }
  },
  {
    id: 'soft-shadow', label: 'Soft Shadow', hint: 'A gentle shadow that lifts the text',
    changes: { ...PLAIN, effect: 'shadow', shadowBlur: 22, shadowDistance: 5, shadowAngle: 90, shadowOpacity: 60, shadowColor: '#000000' }
  },
  {
    id: 'bold-outline', label: 'Bold Outline', hint: 'Thick outline for busy video backgrounds',
    changes: { ...PLAIN, effect: 'outline', outlineSize: 9, outlineOpacity: 95, outlineColor: '#000000', bold: true }
  },
  {
    id: 'lower-third', label: 'Lower Third', hint: 'Text on a panel along the bottom, for livestreams',
    changes: { ...PLAIN, effect: 'shadow', shadowBlur: 10, shadowDistance: 3, shadowOpacity: 60, textPanel: true, panelOpacity: 72, panelColor: '#000000', verticalPosition: 'bottom', size: 80, maxLines: 3, referencePosition: 'below' }
  }
]

export function applyTextPreset(style, id) {
  const preset = TEXT_PRESETS.find(entry => entry.id === id)
  if (!preset) return style
  return normalizeStyle({ ...style, ...preset.changes, textPreset: id })
}

// Changing any text setting by hand means the style no longer matches its preset exactly.
export function presetStillApplies(style) {
  const preset = TEXT_PRESETS.find(entry => entry.id === style.textPreset)
  if (!preset) return false
  return Object.entries(preset.changes).every(([key, value]) => style[key] === value)
}
