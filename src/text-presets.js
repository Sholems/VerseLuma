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

// Ready-made styles: a complete design in one click — background, fonts, colours, where the reference sits and how
// the words arrive. Everything can be fine-tuned afterwards or saved as a Look.
const SOFT_SHADOW = { effect: 'shadow', shadowBlur: 18, shadowDistance: 4, shadowAngle: 90, shadowOpacity: 55, shadowColor: '#000000' }
export const STYLE_PACKS = [
  {
    id: 'broadcast-gold', label: 'Broadcast Gold', hint: 'Crimson frame, bold Poppins, gold reference above',
    font: 'poppins', backgroundId: 'frame-crimson', referenceColor: '#f5c518',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'frame-crimson', font: 'poppins', headingFont: 'poppins', referenceFont: 'poppins', bold: true, textColor: 'white', referenceColor: '#f5c518', titleColor: '#f5c518', songLabel: 'both', referencePosition: 'above', referenceGap: 30, referenceSize: 120, lineSpacing: 118, align: 'center', textEntrance: 'rise' }
  },
  {
    id: 'royal', label: 'Royal', hint: 'Purple frame, Lora text, Cinzel reference',
    font: 'cinzel', backgroundId: 'frame-royal', referenceColor: '#e9c46a',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'frame-royal', font: 'lora', headingFont: 'cinzel', referenceFont: 'cinzel', bold: false, textColor: 'ivory', referenceColor: '#e9c46a', titleColor: '#e9c46a', songLabel: 'both', referencePosition: 'above', referenceGap: 45, referenceSize: 105, lineSpacing: 140, align: 'center', textEntrance: 'fade' }
  },
  {
    id: 'worship', label: 'Worship', hint: 'Navy frame, soft Nunito, gentle fade',
    font: 'nunito', backgroundId: 'frame-navy', referenceColor: '#9fc3ff',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'frame-navy', font: 'nunito', headingFont: 'nunito', lyricsFont: 'nunito', referenceFont: 'nunito', bold: true, textColor: 'white', referenceColor: '#9fc3ff', titleColor: '#9fc3ff', songLabel: 'section', referencePosition: 'below', referenceGap: 50, referenceSize: 90, lineSpacing: 128, align: 'center', textEntrance: 'fade' }
  },
  {
    id: 'clean-sermon', label: 'Clean Sermon', hint: 'Charcoal, Montserrat, quiet reference below',
    font: 'montserrat', backgroundId: 'slate', referenceColor: '#9fb0c8',
    changes: { ...PLAIN, backgroundId: 'slate', font: 'montserrat', headingFont: 'montserrat', referenceFont: 'montserrat', bold: false, textColor: 'white', referenceColor: '#9fb0c8', titleColor: '#9fb0c8', songLabel: 'title', referencePosition: 'below', referenceGap: 55, referenceSize: 80, lineSpacing: 136, align: 'center', textEntrance: 'rise' }
  },
  {
    id: 'hymnal', label: 'Hymnal', hint: 'Parchment page, Playfair Display, deep red titles — like a hymn book',
    font: 'playfair', backgroundId: 'parchment', referenceColor: '#8b1e24',
    changes: { ...PLAIN, effect: 'none', backgroundId: 'parchment', font: 'playfair', headingFont: 'playfair', lyricsFont: 'playfair', referenceFont: 'cinzel', bold: false, textColor: 'ink', referenceColor: '#8b1e24', titleColor: '#8b1e24', songLabel: 'both', referencePosition: 'above', referenceGap: 50, referenceSize: 95, lineSpacing: 138, align: 'center', textEntrance: 'fade' }
  },
  {
    id: 'candlelight', label: 'Candlelight', hint: 'Warm ember glow, Lora, golden verse names',
    font: 'lora', backgroundId: 'ember', referenceColor: '#ffcf86',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'ember', font: 'lora', headingFont: 'cinzel', lyricsFont: 'lora', referenceFont: 'cinzel', bold: false, textColor: 'ivory', referenceColor: '#ffcf86', titleColor: '#ffcf86', songLabel: 'section', referencePosition: 'above', referenceGap: 40, referenceSize: 95, lineSpacing: 140, align: 'center', textEntrance: 'fade' }
  },
  {
    id: 'emerald-praise', label: 'Emerald Praise', hint: 'Emerald frame, bold Montserrat, mint accents',
    font: 'montserrat', backgroundId: 'frame-emerald', referenceColor: '#7dffc4',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'frame-emerald', font: 'montserrat', headingFont: 'montserrat', lyricsFont: 'montserrat', referenceFont: 'montserrat', bold: true, textColor: 'white', referenceColor: '#7dffc4', titleColor: '#7dffc4', songLabel: 'both', referencePosition: 'above', referenceGap: 35, referenceSize: 100, lineSpacing: 122, align: 'center', textEntrance: 'rise' }
  },
  // Seasons and moments: a moving background, a Scripture layout and song formatting together.
  {
    id: 'easter-sunrise', label: 'Easter Sunrise', hint: 'Mountain sunrise, Headline Scripture, choruses in gold',
    font: 'poppins', backgroundId: 'motion-sunrise', referenceColor: '#ffd36b',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-sunrise', font: 'poppins', headingFont: 'poppins', lyricsFont: 'poppins', referenceFont: 'poppins', bold: true, textColor: 'white', referenceColor: '#ffd36b', titleColor: '#ffd36b', songLabel: 'none', align: 'center', scriptureLayout: 'headline', chorusHighlight: true, referencePosition: 'above', referenceGap: 30, referenceSize: 110, lineSpacing: 120, textEntrance: 'rise' }
  },
  {
    id: 'pentecost-fire', label: 'Pentecost Fire', hint: 'Flame, Key words Scripture, bold songs with section badges',
    font: 'poppins', backgroundId: 'motion-flame', referenceColor: '#ffa64d',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-flame', font: 'poppins', headingFont: 'poppins', lyricsFont: 'poppins', referenceFont: 'poppins', bold: true, textColor: 'white', referenceColor: '#ffa64d', titleColor: '#ffa64d', songLabel: 'none', align: 'center', scriptureLayout: 'keyword', sectionBadge: true, referencePosition: 'above', referenceGap: 30, referenceSize: 105, lineSpacing: 122, textEntrance: 'zoom' }
  },
  {
    id: 'christmas-night', label: 'Christmas Night', hint: 'Starfield, Quote card Scripture, hymn-book carols',
    font: 'playfair', backgroundId: 'motion-stars', referenceColor: '#f2cf78',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-stars', font: 'playfair', headingFont: 'cinzel', lyricsFont: 'lora', referenceFont: 'cinzel', bold: false, textColor: 'ivory', referenceColor: '#f2cf78', titleColor: '#f2cf78', songLabel: 'none', align: 'center', scriptureLayout: 'quote', songFormat: 'hymnbook', amenEnding: true, referencePosition: 'below', referenceGap: 50, referenceSize: 95, lineSpacing: 138, textEntrance: 'fade' }
  },
  {
    id: 'living-water', label: 'Living Water', hint: 'Living water, Lower half Scripture, soft songs with the next line',
    font: 'nunito', backgroundId: 'motion-water', referenceColor: '#9fe7ff',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-water', font: 'nunito', headingFont: 'nunito', lyricsFont: 'nunito', referenceFont: 'nunito', bold: true, textColor: 'white', referenceColor: '#9fe7ff', titleColor: '#9fe7ff', songLabel: 'none', align: 'center', scriptureLayout: 'lower', nextLine: true, referencePosition: 'above', referenceGap: 35, referenceSize: 95, lineSpacing: 126, textEntrance: 'fade' }
  },
  {
    id: 'cathedral', label: 'Cathedral', hint: 'Stained glass, Verse by verse Scripture, hymn book with Amen',
    font: 'lora', backgroundId: 'motion-glass', referenceColor: '#ffe3a3',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-glass', font: 'lora', headingFont: 'cinzel', lyricsFont: 'lora', referenceFont: 'cinzel', bold: true, textColor: 'ivory', referenceColor: '#ffe3a3', titleColor: '#ffe3a3', songLabel: 'none', align: 'center', scriptureLayout: 'verses', songFormat: 'hymnbook', amenEnding: true, referencePosition: 'above', referenceGap: 40, referenceSize: 100, lineSpacing: 134, textEntrance: 'fade' }
  },
  {
    id: 'youth-night', label: 'Youth Night', hint: 'Light tunnel, Split screen Scripture, big bold songs with badges',
    font: 'montserrat', backgroundId: 'motion-tunnel', referenceColor: '#8fa8ff',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-tunnel', font: 'montserrat', headingFont: 'montserrat', lyricsFont: 'montserrat', referenceFont: 'montserrat', bold: true, textColor: 'white', referenceColor: '#8fa8ff', titleColor: '#8fa8ff', songLabel: 'none', align: 'center', scriptureLayout: 'split', chorusHighlight: true, sectionBadge: true, referencePosition: 'above', referenceGap: 30, referenceSize: 100, lineSpacing: 118, textEntrance: 'zoom' }
  },
  {
    id: 'comfort', label: 'Comfort', hint: 'Rain on glass, Quote card Scripture, gentle serif songs',
    font: 'lora', backgroundId: 'motion-rain', referenceColor: '#ffcf8a',
    changes: { ...PLAIN, ...SOFT_SHADOW, backgroundId: 'motion-rain', font: 'lora', headingFont: 'lora', lyricsFont: 'lora', referenceFont: 'lora', bold: false, textColor: 'ivory', referenceColor: '#ffcf8a', titleColor: '#ffcf8a', songLabel: 'none', align: 'center', scriptureLayout: 'quote', referencePosition: 'below', referenceGap: 50, referenceSize: 90, lineSpacing: 140, textEntrance: 'fade' }
  }
]

// Choosing a style starts from plain layouts and song formats; a style that wants them sets them.
const PLAIN_LAYOUT = { scriptureLayout: 'standard', highlightWords: '', songFormat: 'standard', chorusHighlight: false, sectionBadge: false, nextLine: false, amenEnding: false }

export function applyStylePack(style, id) {
  const pack = STYLE_PACKS.find(entry => entry.id === id)
  if (!pack) return style
  return normalizeStyle({ ...style, ...PLAIN_LAYOUT, ...pack.changes, textPreset: '' })
}
