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
  { id: 'palatino', label: 'Palatino — warm serif', stack: '"Palatino Linotype", Palatino, Georgia, serif' },
  // Included with VerseLuma (src/fonts.js), so they look the same on every computer.
  { id: 'poppins', label: 'Poppins — bold broadcast sans', stack: 'Poppins, "Segoe UI", sans-serif' },
  { id: 'montserrat', label: 'Montserrat — modern geometric', stack: '"Montserrat Variable", Montserrat, "Segoe UI", sans-serif' },
  { id: 'nunito', label: 'Nunito — soft and friendly', stack: '"Nunito Variable", Nunito, "Segoe UI", sans-serif' },
  { id: 'playfair', label: 'Playfair Display — elegant serif', stack: '"Playfair Display Variable", "Playfair Display", Georgia, serif' },
  { id: 'cinzel', label: 'Cinzel — classic capitals', stack: '"Cinzel Variable", Cinzel, Georgia, serif' },
  { id: 'lora', label: 'Lora — gentle book serif', stack: '"Lora Variable", Lora, Georgia, serif' },
  { id: 'merriweather', label: 'Merriweather — strong reading serif', stack: 'Merriweather, Georgia, serif' }
]

// Scripture layouts: the same passage, presented in different bold ways.
export const SCRIPTURE_LAYOUTS = [
  { id: 'standard', label: 'Standard', hint: 'The passage as set in Text' },
  { id: 'headline', label: 'Headline', hint: 'Heavy type, the opening phrase in the accent colour' },
  { id: 'keyword', label: 'Key words', hint: 'Chosen words stand out in colour' },
  { id: 'split', label: 'Split screen', hint: 'The reference large on the left, the passage on the right' },
  { id: 'cinema', label: 'Cinema', hint: 'Letterbox bars, capitals and a film-credit reference' },
  { id: 'verses', label: 'Verse by verse', hint: 'Each verse on its own line, arriving one after another' },
  { id: 'reveal', label: 'Word by word', hint: 'The words appear one by one, for dramatic reading' },
  { id: 'lower', label: 'Lower half', hint: 'The passage in a band across the lower part, the background clear above' },
  { id: 'quote', label: 'Quote card', hint: 'Large quotation marks, italic text, the reference signed below' },
  { id: 'bilingual', label: 'Two languages', hint: 'With a second version: the first large, the second smaller underneath' }
]
// Picked out by the Key words layout when no words are chosen.
export const DEFAULT_KEY_WORDS = ['God', 'LORD', 'Lord', 'Jesus', 'Christ', 'Spirit', 'love', 'loved', 'faith', 'grace', 'strength', 'peace', 'hope', 'life', 'salvation', 'mercy']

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
  { id: 'black', name: 'Plain black', kind: 'gradient', text: '#ffffff', css: '#000000' },
  // Frames: a rich gradient with soft light flares gliding along the top and bottom edges (drawn live, any resolution).
  { id: 'frame-crimson', name: 'Crimson frame', kind: 'gradient', frame: true, flare: '#ffd9c9', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 50%, #6e1219 0%, #3d070c 58%, #1c0306 100%)' },
  { id: 'frame-navy', name: 'Navy frame', kind: 'gradient', frame: true, flare: '#cfe3ff', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 50%, #17386b 0%, #0a1d3d 58%, #040b1a 100%)' },
  { id: 'frame-royal', name: 'Royal frame', kind: 'gradient', frame: true, flare: '#ead8ff', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 50%, #4b1f7a 0%, #26103f 58%, #10061c 100%)' },
  { id: 'frame-emerald', name: 'Emerald frame', kind: 'gradient', frame: true, flare: '#d3ffe9', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 50%, #145c43 0%, #0a3326 58%, #03130d 100%)' },
  // Moving backgrounds drawn live by VerseLuma: no video files, smooth on older computers.
  { id: 'motion-glory', name: 'Glory dust', kind: 'gradient', motion: 'particles', glow: '#f6d27a', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 100%, #3a2a10 0%, #1a1208 55%, #080503 100%)' },
  { id: 'motion-bokeh', name: 'Bokeh lights', kind: 'gradient', motion: 'bokeh', glow: '#9cc4ff', text: '#ffffff', css: 'radial-gradient(120% 100% at 30% 20%, #1d3463 0%, #0c1733 55%, #050a18 100%)' },
  { id: 'motion-rays', name: 'Rays of light', kind: 'gradient', motion: 'rays', glow: '#fff1c9', text: '#ffffff', css: 'radial-gradient(130% 100% at 50% -10%, #5a4a2c 0%, #23201a 50%, #0b0a08 100%)' },
  { id: 'motion-clouds', name: 'Heavenly clouds', kind: 'gradient', motion: 'clouds', glow: '#e9f1ff', text: '#ffffff', css: 'linear-gradient(180deg, #1c3b6b 0%, #2d5b93 55%, #6b8fc0 100%)' },
  { id: 'motion-waves', name: 'Worship waves', kind: 'gradient', motion: 'waves', glow: '#c7a6ff', text: '#ffffff', css: 'linear-gradient(160deg, #1a0d33 0%, #33175e 50%, #120824 100%)' },
  { id: 'motion-shimmer', name: 'Gold shimmer', kind: 'gradient', motion: 'shimmer', glow: '#f2cf78', text: '#ffffff', css: 'radial-gradient(120% 100% at 50% 50%, #2a2112 0%, #120e07 60%, #050403 100%)' },
  { id: 'motion-cross', name: 'Cross of light', kind: 'gradient', motion: 'cross', glow: '#ffe7b0', text: '#ffffff', css: 'radial-gradient(90% 80% at 50% 45%, #2a2350 0%, #120f26 60%, #06050d 100%)' },
  { id: 'motion-dove', name: 'Dove descending', kind: 'gradient', motion: 'dove', glow: '#ffffff', text: '#ffffff', css: 'linear-gradient(180deg, #16223f 0%, #26395f 55%, #3f5480 100%)' },
  { id: 'motion-stars', name: 'Starfield', kind: 'gradient', motion: 'stars', glow: '#ffffff', text: '#ffffff', css: 'radial-gradient(120% 90% at 50% 110%, #1b2a5c 0%, #0a1230 50%, #03060f 100%)' },
  { id: 'motion-water', name: 'Living water', kind: 'gradient', motion: 'water', glow: '#9fe7ff', text: '#ffffff', css: 'linear-gradient(180deg, #0b3b4f 0%, #0a2a3d 55%, #06141f 100%)' },
  { id: 'motion-flame', name: 'Flame', kind: 'gradient', motion: 'flame', glow: '#ffa64d', text: '#ffffff', css: 'radial-gradient(120% 80% at 50% 115%, #5a1a08 0%, #250a05 50%, #0a0302 100%)' },
  { id: 'motion-ribbons', name: 'Aurora ribbons', kind: 'gradient', motion: 'ribbons', glow: '#5dffc1', text: '#ffffff', css: 'linear-gradient(180deg, #040a1a 0%, #0a1531 60%, #0f1e42 100%)' },
  { id: 'motion-vortex', name: 'Golden swirl', kind: 'gradient', motion: 'vortex', glow: '#f6c560', text: '#ffffff', css: 'radial-gradient(80% 80% at 50% 50%, #2a1f0c 0%, #120c05 60%, #050302 100%)' },
  { id: 'motion-glass', name: 'Stained glass', kind: 'gradient', motion: 'glass', glow: '#ffe3a3', text: '#ffffff', css: 'linear-gradient(160deg, #170d29 0%, #0c1226 100%)' },
  { id: 'motion-sunrise', name: 'Mountain sunrise', kind: 'gradient', motion: 'sunrise', glow: '#ffcf7a', text: '#ffffff', css: 'linear-gradient(180deg, #141b40 0%, #3b2a5e 40%, #9a4f63 72%, #e08a5c 100%)' },
  { id: 'motion-rain', name: 'Rain on glass', kind: 'gradient', motion: 'rain', glow: '#ffcf8a', text: '#ffffff', css: 'linear-gradient(180deg, #19212e 0%, #10161f 100%)' },
  { id: 'motion-tunnel', name: 'Light tunnel', kind: 'gradient', motion: 'tunnel', glow: '#8fa8ff', text: '#ffffff', css: 'radial-gradient(circle at 50% 50%, #1b1046 0%, #0a0820 55%, #030208 100%)' },
  { id: 'motion-paper', name: 'Paper and ink', kind: 'gradient', motion: 'paper', glow: '#7a5a2e', text: '#2d2214', css: 'radial-gradient(120% 100% at 50% 0%, #fffaf0 0%, #f3e6c8 65%, #e2cc9a 100%)' }
]

export const DEFAULT_STYLE = {
  backgroundId: 'midnight',
  font: 'sitka',
  headingFont: 'segoe',
  size: 100,
  bold: false,
  effect: 'shadow',
  outlineSize: 4,
  outlineColor: '#000000',
  outlineOpacity: 85,
  shadowBlur: 20,
  shadowDistance: 8,
  shadowAngle: 90,
  shadowColor: '#000000',
  shadowOpacity: 70,
  // Text
  textOpacity: 100,
  lineSpacing: 132,
  paragraphSpacing: 0,
  letterSpacing: 0,
  maxLines: 0,
  minTextSize: 30,
  // Layout: text box width, where it sits, and the projector-safe margin around the screen edge
  boxWidth: 100,
  verticalPosition: 'middle',
  safeMargin: 8,
  // Behind the text
  backgroundBlur: 0,
  // A slow zoom and drift on picture backgrounds, so still pictures move gently.
  pictureMotion: false,
  textPanel: false,
  panelColor: '#000000',
  panelOpacity: 58,
  // Each kind of text ('' uses the main or heading font)
  referenceFont: '',
  referenceSize: 100,
  // Space between the passage and its reference when the reference sits just above or below it (% of the reference size).
  referenceGap: 90,
  // How the words arrive on a new slide: 'none' (a plain cross-fade), 'fade', 'rise' or 'zoom'. The reference follows.
  textEntrance: 'none',
  // How a Scripture passage is laid out (see SCRIPTURE_LAYOUTS), and the words the Key words layout picks out.
  scriptureLayout: 'standard',
  highlightWords: '',
  // Songs and hymns: 'standard', 'hymnbook' (number and title above, verse number, author and tune below) or
  // 'large' (extra large, high contrast). Choruses stand out, a section badge, the next line, ×2 for repeats, Amen.
  songFormat: 'standard',
  chorusHighlight: false,
  sectionBadge: false,
  nextLine: false,
  repeatMarks: true,
  amenEnding: false,
  // A label on song slides, placed and styled like a Scripture reference: 'none', 'section', 'title' or 'both'.
  songLabel: 'none',
  verseNumberFont: '',
  verseNumberSize: 42,
  verseNumberOpacity: 85,
  titleSize: 100,
  lyricsFont: '',
  lyricsSize: 100,
  parallelFont: '',
  parallelColor: 'auto',
  parallelOpacity: 100,
  parallelSize: 100,
  // Adaptive Readability: adjust colour, outline and dimming to what is behind the text
  adaptive: true,
  textPreset: '',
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
const REFERENCE_POSITIONS = ['above', 'below', 'top', 'bottom', 'hidden']
const LEGACY_THEMES = { midnight: 'midnight', warm: 'parchment', royal: 'royal' }

const VERTICAL_POSITIONS = ['top', 'middle', 'bottom']
export const TEXT_PRESET_IDS = ['clean', 'cinematic', 'high-contrast', 'soft-shadow', 'bold-outline', 'lower-third']
const optionalFont = value => (value === '' || FONT_OPTIONS.some(font => font.id === value) ? value : '')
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
    // "Panel" used to be an effect; it is now its own setting, so it can be combined with an outline or shadow.
    effect: input.effect === 'panel' ? 'shadow' : pick(input.effect, EFFECTS, DEFAULT_STYLE.effect),
    outlineSize: clamp(input.outlineSize, 0, 12, DEFAULT_STYLE.outlineSize),
    outlineColor: color(input.outlineColor, DEFAULT_STYLE.outlineColor),
    outlineOpacity: clamp(input.outlineOpacity, 0, 100, DEFAULT_STYLE.outlineOpacity),
    shadowBlur: clamp(input.shadowBlur, 0, 40, DEFAULT_STYLE.shadowBlur),
    shadowDistance: clamp(input.shadowDistance, 0, 30, DEFAULT_STYLE.shadowDistance),
    shadowAngle: clamp(input.shadowAngle, 0, 360, DEFAULT_STYLE.shadowAngle),
    shadowColor: color(input.shadowColor, DEFAULT_STYLE.shadowColor),
    shadowOpacity: clamp(input.shadowOpacity, 0, 100, DEFAULT_STYLE.shadowOpacity),
    textOpacity: clamp(input.textOpacity, 20, 100, DEFAULT_STYLE.textOpacity),
    lineSpacing: clamp(input.lineSpacing, 100, 200, DEFAULT_STYLE.lineSpacing),
    paragraphSpacing: clamp(input.paragraphSpacing, 0, 80, DEFAULT_STYLE.paragraphSpacing),
    letterSpacing: clamp(input.letterSpacing, -2, 10, DEFAULT_STYLE.letterSpacing),
    maxLines: Math.round(clamp(input.maxLines, 0, 12, DEFAULT_STYLE.maxLines)),
    minTextSize: clamp(input.minTextSize, 24, 90, DEFAULT_STYLE.minTextSize),
    boxWidth: clamp(input.boxWidth, 50, 100, DEFAULT_STYLE.boxWidth),
    verticalPosition: pick(input.verticalPosition, VERTICAL_POSITIONS, DEFAULT_STYLE.verticalPosition),
    safeMargin: clamp(input.safeMargin, 0, 15, DEFAULT_STYLE.safeMargin),
    backgroundBlur: clamp(input.backgroundBlur, 0, 20, DEFAULT_STYLE.backgroundBlur),
    pictureMotion: input.pictureMotion === true,
    textPanel: input.textPanel === true || input.effect === 'panel',
    panelColor: color(input.panelColor, DEFAULT_STYLE.panelColor),
    panelOpacity: clamp(input.panelOpacity, 10, 95, DEFAULT_STYLE.panelOpacity),
    referenceFont: optionalFont(input.referenceFont),
    referenceSize: clamp(input.referenceSize, 50, 160, DEFAULT_STYLE.referenceSize),
    referenceGap: clamp(input.referenceGap, 0, 300, DEFAULT_STYLE.referenceGap),
    textEntrance: pick(input.textEntrance, ['none', 'fade', 'rise', 'zoom'], DEFAULT_STYLE.textEntrance),
    songLabel: pick(input.songLabel, ['none', 'section', 'title', 'both'], DEFAULT_STYLE.songLabel),
    songFormat: pick(input.songFormat, ['standard', 'hymnbook', 'large'], DEFAULT_STYLE.songFormat),
    chorusHighlight: input.chorusHighlight === true,
    sectionBadge: input.sectionBadge === true,
    nextLine: input.nextLine === true,
    repeatMarks: input.repeatMarks !== false,
    amenEnding: input.amenEnding === true,
    scriptureLayout: pick(input.scriptureLayout, SCRIPTURE_LAYOUTS.map(layout => layout.id), DEFAULT_STYLE.scriptureLayout),
    highlightWords: typeof input.highlightWords === 'string' ? input.highlightWords.slice(0, 160) : '',
    verseNumberFont: optionalFont(input.verseNumberFont),
    verseNumberSize: clamp(input.verseNumberSize, 20, 80, DEFAULT_STYLE.verseNumberSize),
    verseNumberOpacity: clamp(input.verseNumberOpacity, 20, 100, DEFAULT_STYLE.verseNumberOpacity),
    titleSize: clamp(input.titleSize, 50, 160, DEFAULT_STYLE.titleSize),
    lyricsFont: optionalFont(input.lyricsFont),
    lyricsSize: clamp(input.lyricsSize, 50, 150, DEFAULT_STYLE.lyricsSize),
    parallelFont: optionalFont(input.parallelFont),
    parallelColor: color(input.parallelColor, DEFAULT_STYLE.parallelColor),
    parallelOpacity: clamp(input.parallelOpacity, 30, 100, DEFAULT_STYLE.parallelOpacity),
    parallelSize: clamp(input.parallelSize, 60, 120, DEFAULT_STYLE.parallelSize),
    adaptive: input.adaptive !== false,
    textPreset: pick(input.textPreset, TEXT_PRESET_IDS, ''),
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

// Text effects are configured in projector pixels at the normal body size. Express them as em values when
// rendering so automatic text fitting scales the outline and shadow with the words instead of overpowering them.
export function textEffectVariables(style, baseFontSize = 86) {
  const em = pixels => `${Math.round((pixels / baseFontSize) * 10_000) / 10_000}em`
  const radians = style.shadowAngle * Math.PI / 180
  return {
    outlineSize: em(style.outlineSize),
    shadowBlur: em(style.shadowBlur),
    shadowX: em(Math.cos(radians) * style.shadowDistance),
    shadowY: em(Math.sin(radians) * style.shadowDistance)
  }
}
