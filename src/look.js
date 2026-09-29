// Presentation look: backgrounds, fonts and text style shared by the operator monitors and the projector.
import { VERSES_PER_SLIDE_OPTIONS } from './slides.js'

export const FONT_OPTIONS = [
  { id: 'sitka', label: 'Sitka — classic serif', stack: '"Sitka Heading", "Sitka Text", Georgia, serif' },
  { id: 'georgia', label: 'Georgia — book serif', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'cambria', label: 'Cambria — sturdy serif', stack: 'Cambria, Georgia, serif' },
  { id: 'constantia', label: 'Constantia — elegant serif', stack: 'Constantia, Georgia, serif' },
  { id: 'segoe', label: 'Segoe — clean sans', stack: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif' },
  { id: 'candara', label: 'Candara — soft sans', stack: 'Candara, "Segoe UI", sans-serif' },
  { id: 'bahnschrift', label: 'Bahnschrift — condensed', stack: 'Bahnschrift, "Segoe UI", sans-serif' },
  { id: 'aptos', label: 'Aptos — modern sans', stack: 'Aptos, Calibri, "Segoe UI", sans-serif' },
  { id: 'arial', label: 'Arial — familiar sans', stack: 'Arial, Helvetica, sans-serif' },
  { id: 'verdana', label: 'Verdana — wide and clear', stack: 'Verdana, "Segoe UI", sans-serif' },
  { id: 'trebuchet', label: 'Trebuchet — friendly sans', stack: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'garamond', label: 'Garamond — traditional serif', stack: 'Garamond, Georgia, serif' },
  { id: 'palatino', label: 'Palatino — warm serif', stack: '"Palatino Linotype", Palatino, Georgia, serif' }
]

export const TEXT_COLORS = [
  { id: 'auto', label: 'Match background', value: null },
  { id: 'white', label: 'White', value: '#ffffff' },
  { id: 'ivory', label: 'Ivory', value: '#f6efdc' },
  { id: 'gold', label: 'Gold', value: '#f2cf78' },
  { id: 'ink', label: 'Ink', value: '#1d1a16' }
]

export const BUILT_IN_BACKGROUNDS = [
  { id: 'midnight', name: 'Midnight', kind: 'gradient', text: '#ffffff', css: 'radial-gradient(120% 90% at 85% 8%, #1f4f88 0%, #0b2344 46%, #050d1c 100%)' },
  { id: 'aurora', name: 'Aurora', kind: 'animated', text: '#ffffff', css: 'linear-gradient(125deg, #0b1f3a, #16456b, #2a2b6e, #0f3d4a, #0b1f3a)' },
  { id: 'royal', name: 'Royal', kind: 'gradient', text: '#ffffff', css: 'radial-gradient(110% 90% at 50% 0%, #6d3cab 0%, #2b1148 60%, #14071f 100%)' },
  { id: 'ember', name: 'Ember', kind: 'gradient', text: '#fff6ec', css: 'radial-gradient(110% 85% at 50% 115%, #b8491f 0%, #4a1410 48%, #120505 100%)' },
  { id: 'emerald', name: 'Emerald', kind: 'gradient', text: '#ffffff', css: 'radial-gradient(120% 90% at 12% 0%, #1f7a5c 0%, #0b3326 55%, #04130e 100%)' },
  { id: 'dawn', name: 'Dawn', kind: 'gradient', text: '#ffffff', css: 'linear-gradient(160deg, #241a45 0%, #6e3a66 48%, #d9804f 100%)' },
  { id: 'parchment', name: 'Parchment', kind: 'gradient', text: '#2d2214', css: 'radial-gradient(120% 100% at 50% 0%, #fffaf0 0%, #f1e3c4 68%, #e0c894 100%)' },
  { id: 'slate', name: 'Slate', kind: 'gradient', text: '#f3f5f8', css: 'linear-gradient(180deg, #2b3440 0%, #11161d 100%)' },
  { id: 'black', name: 'Plain black', kind: 'gradient', text: '#ffffff', css: '#000000' }
]

export const DEFAULT_STYLE = {
  backgroundId: 'midnight',
  font: 'sitka',
  headingFont: 'segoe',
  size: 100,
  bold: false,
  effect: 'shadow',
  align: 'center',
  referencePosition: 'below',
  verseNumbers: true,
  versesPerSlide: 'auto',
  textColor: 'auto',
  referenceColor: 'auto',
  verseNumberColor: 'auto',
  titleColor: 'auto',
  dim: 35,
  secondVersion: ''
}

const EFFECTS = ['none', 'shadow', 'strong-shadow', 'outline', 'glow', 'panel']
const ALIGNMENTS = ['left', 'center', 'right']
const REFERENCE_POSITIONS = ['below', 'top', 'bottom', 'hidden']
const LEGACY_THEMES = { midnight: 'midnight', warm: 'parchment', royal: 'royal' }

const pick = (value, options, fallback) => (options.includes(value) ? value : fallback)
const clamp = (value, min, max, fallback) => (Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback)
const color = (value, fallback = 'auto') => {
  const normalized = String(value || '').toLowerCase()
  if (TEXT_COLORS.some(item => item.id === normalized) || /^#[0-9a-f]{6}$/.test(normalized)) return normalized
  return fallback
}

export function normalizeStyle(value = {}, { legacyTheme } = {}) {
  const input = value && typeof value === 'object' ? value : {}
  const legacyBackground = LEGACY_THEMES[legacyTheme]
  return {
    backgroundId: typeof input.backgroundId === 'string' && input.backgroundId ? input.backgroundId : (legacyBackground || DEFAULT_STYLE.backgroundId),
    font: pick(input.font, FONT_OPTIONS.map(font => font.id), DEFAULT_STYLE.font),
    headingFont: pick(input.headingFont, FONT_OPTIONS.map(font => font.id), DEFAULT_STYLE.headingFont),
    size: clamp(input.size, 60, 140, DEFAULT_STYLE.size),
    bold: input.bold === true,
    effect: pick(input.effect, EFFECTS, DEFAULT_STYLE.effect),
    align: pick(input.align, ALIGNMENTS, DEFAULT_STYLE.align),
    referencePosition: pick(input.referencePosition, REFERENCE_POSITIONS, DEFAULT_STYLE.referencePosition),
    verseNumbers: input.verseNumbers !== false,
    versesPerSlide: pick(String(input.versesPerSlide ?? ''), VERSES_PER_SLIDE_OPTIONS, DEFAULT_STYLE.versesPerSlide),
    textColor: color(input.textColor, DEFAULT_STYLE.textColor),
    referenceColor: color(input.referenceColor, DEFAULT_STYLE.referenceColor),
    verseNumberColor: color(input.verseNumberColor, DEFAULT_STYLE.verseNumberColor),
    titleColor: color(input.titleColor, DEFAULT_STYLE.titleColor),
    dim: clamp(input.dim, 0, 80, DEFAULT_STYLE.dim),
    secondVersion: typeof input.secondVersion === 'string' ? input.secondVersion.slice(0, 60) : ''
  }
}

// Imported pictures and videos are listed by the desktop app; their text defaults to white.
export function mediaBackground(entry) {
  return { id: entry.id, name: entry.name, kind: entry.kind, url: entry.url, text: '#ffffff' }
}

export function resolveBackground(id, mediaBackgrounds = []) {
  return BUILT_IN_BACKGROUNDS.find(background => background.id === id)
    || mediaBackgrounds.find(background => background.id === id)
    || BUILT_IN_BACKGROUNDS[0]
}

export function fontStack(fontId) {
  return (FONT_OPTIONS.find(font => font.id === fontId) || FONT_OPTIONS[0]).stack
}

export function resolveTextColor(style, background) {
  return resolveStyleColor(style.textColor, background)
}

export function resolveStyleColor(value, background) {
  if (/^#[0-9a-f]{6}$/i.test(String(value))) return String(value).toLowerCase()
  return TEXT_COLORS.find(color => color.id === value)?.value || background.text
}
