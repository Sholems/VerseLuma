// Adaptive Readability: measures what is behind the text (how bright, how busy) and works out what is needed to
// keep the words readable on a projector — light or dark text, a stronger outline on busy video, and dimming only
// behind the text when the contrast is too low. The same plan is used on the projector and the operator monitors.

// Projectors wash out contrast, so VerseLuma aims above the usual 4.5:1 screen guideline.
export const TARGET_CONTRAST = 7
export const MINIMUM_CONTRAST = 4.5
const BUSY = 0.16
const VERY_BUSY = 0.24

export function hexToRgb(hex) {
  const value = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))?.[1]
  if (!value) return null
  return [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16))
}

function channel(value) {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

// WCAG relative luminance of an [r, g, b] colour (0 black to 1 white).
export function luminance([r, g, b]) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastBetween(luminanceA, luminanceB) {
  const [light, dark] = luminanceA > luminanceB ? [luminanceA, luminanceB] : [luminanceB, luminanceA]
  return (light + 0.05) / (dark + 0.05)
}

// The colours in a CSS background (a gradient or a plain colour), for gradients that cannot be sampled.
export function cssColors(css) {
  const colors = []
  for (const match of String(css || '').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)) {
    if (match[1]) {
      const hex = match[1].length === 3 ? match[1].split('').map(digit => digit + digit).join('') : match[1]
      colors.push(hexToRgb(hex))
    } else colors.push([Number(match[2]), Number(match[3]), Number(match[4])])
  }
  return colors
}

// Brightness and busyness of a region of pixels (RGBA bytes, as from a canvas).
export function measurePixels(data) {
  let sum = 0
  let sumSquares = 0
  let edges = 0
  let count = 0
  let previous = null
  for (let index = 0; index + 3 < data.length; index += 4) {
    const value = luminance([data[index], data[index + 1], data[index + 2]])
    sum += value
    sumSquares += value * value
    if (previous !== null) edges += Math.abs(value - previous)
    previous = value
    count++
  }
  if (!count) return { luminance: 0, detail: 0 }
  const mean = sum / count
  const spread = Math.sqrt(Math.max(0, sumSquares / count - mean * mean))
  // Detail combines overall spread with fine texture (neighbouring pixels that differ).
  return { luminance: mean, detail: Math.min(1, spread * 0.6 + (edges / count) * 2.2) }
}

export function measureColors(colors) {
  if (!colors.length) return { luminance: 0, detail: 0 }
  const values = colors.map(luminance)
  const mean = values.reduce((total, value) => total + value, 0) / values.length
  // Gradients are smooth, so they count as calm however many colours they blend.
  return { luminance: mean, detail: 0.04 }
}

// What is behind the text once the operator's own dimming, blur and panel are applied.
export function effectiveBackground(measure, style, { isMedia = false } = {}) {
  let value = measure.luminance
  let detail = measure.detail
  if (isMedia) value *= 1 - style.dim / 100
  if (style.backgroundBlur) detail /= 1 + style.backgroundBlur / 4
  if (style.textPanel) {
    const panel = luminance(hexToRgb(style.panelColor) || [0, 0, 0])
    const alpha = style.panelOpacity / 100
    value = value * (1 - alpha) + panel * alpha
    detail *= 1 - alpha
  }
  return { luminance: value, detail }
}

// How much the text's own outline or shadow helps it stand apart from the background.
function effectHelp(style) {
  if (style.effect === 'outline') return Math.min(3, (style.outlineSize / 4) * (style.outlineOpacity / 100) * 2)
  if (style.effect === 'strong-shadow') return 1.6 * (style.shadowOpacity / 100)
  if (style.effect === 'shadow') return 1.1 * (style.shadowOpacity / 100)
  if (style.effect === 'glow') return 0.6
  return 0
}

// textColor: the text colour chosen in Design (a hex colour), or null when it is "Match background".
export function readabilityPlan({ measure, style, textColor = null, isMedia = false }) {
  const behind = effectiveBackground(measure, style, { isMedia })
  const adaptive = style.adaptive !== false
  let color = textColor
  if (!color) color = adaptive ? (behind.luminance < 0.4 ? '#ffffff' : '#141414') : null
  const textLuminance = luminance(hexToRgb(color) || [255, 255, 255])
  const lightText = textLuminance > behind.luminance
  const help = effectHelp(style)
  const contrast = contrastBetween(textLuminance, behind.luminance)
  const effective = contrast + help

  const plan = { color, contrast, effectiveContrast: effective, detail: behind.detail, scrim: 0, scrimColor: lightText ? '#000000' : '#ffffff', extraOutline: 0, outlineColor: lightText ? '#000000' : '#ffffff', warnings: [] }

  if (adaptive) {
    // Dim (or lighten) only behind the text, just enough to reach the target contrast.
    if (effective < TARGET_CONTRAST) {
      const target = Math.max(1, TARGET_CONTRAST - help)
      let alpha
      if (lightText) {
        const allowed = (textLuminance + 0.05) / target - 0.05
        alpha = behind.luminance > 0 ? 1 - Math.max(0, allowed) / behind.luminance : 0
      } else {
        const needed = target * (textLuminance + 0.05) - 0.05
        alpha = behind.luminance < 1 ? (needed - behind.luminance) / (1 - behind.luminance) : 0
      }
      plan.scrim = Math.round(Math.min(0.65, Math.max(0, alpha)) * 100) / 100
    }
    // Busy pictures and video need a crisp edge around the letters.
    if (behind.detail > BUSY && style.effect !== 'outline') plan.extraOutline = behind.detail > VERY_BUSY ? 4 : 2
    else if (behind.detail > VERY_BUSY && style.effect === 'outline' && style.outlineSize < 6) plan.extraOutline = 6 - style.outlineSize
  }

  const finalContrast = adaptive && plan.scrim
    ? contrastBetween(textLuminance, lightText ? behind.luminance * (1 - plan.scrim) : behind.luminance + (1 - behind.luminance) * plan.scrim) + help
    : effective
  plan.finalContrast = finalContrast
  plan.level = finalContrast >= TARGET_CONTRAST ? 'good' : finalContrast >= MINIMUM_CONTRAST ? 'fair' : 'poor'
  if (finalContrast < MINIMUM_CONTRAST) plan.warnings.push('The text is hard to read against this background.')
  if (behind.detail > VERY_BUSY && !plan.extraOutline && style.effect === 'none') plan.warnings.push('The background is busy behind the text.')
  plan.adjusted = adaptive && (plan.scrim > 0 || plan.extraOutline > 0 || (!textColor && Boolean(color)))
  return plan
}

// Where the text box sits on the background image or video, which is scaled to cover the stage.
export function coverRegion({ mediaWidth, mediaHeight, stageWidth, stageHeight, box }) {
  const scale = Math.max(stageWidth / mediaWidth, stageHeight / mediaHeight)
  const offsetX = (stageWidth - mediaWidth * scale) / 2
  const offsetY = (stageHeight - mediaHeight * scale) / 2
  const x = Math.max(0, (box.x - offsetX) / scale)
  const y = Math.max(0, (box.y - offsetY) / scale)
  return {
    x, y,
    width: Math.max(1, Math.min(mediaWidth - x, box.width / scale)),
    height: Math.max(1, Math.min(mediaHeight - y, box.height / scale))
  }
}
