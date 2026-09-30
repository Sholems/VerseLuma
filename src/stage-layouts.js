// Stage display layouts: where each part of the pastor's and singers' screen sits (in percent of the screen), how
// large its text is, and how the sermon timer warns. Layouts switch by themselves as the service moves on.

export const STAGE_REGIONS = [
  ['current', 'Current slide'], ['next', 'Next slide'], ['clock', 'Clock'], ['timer', 'Sermon timer'],
  ['countdown', 'Projector countdown'], ['message', 'Messages'], ['notes', 'Stage notes'], ['screen', 'Projector status']
]
const REGION_IDS = STAGE_REGIONS.map(([id]) => id)

// Service item types, for choosing a layout automatically.
export const STAGE_ITEM_TYPES = [
  ['song', 'Songs'], ['scripture', 'Scripture'], ['points', 'Sermon points'], ['text', 'Text slides'],
  ['giving', 'Giving'], ['connect', 'Connect'], ['media', 'Media']
]

const region = (x, y, w, h, extra = {}) => ({ x, y, w, h, visible: true, scale: 100, ...extra })
const hidden = (x, y, w, h) => region(x, y, w, h, { visible: false })

export const DEFAULT_TIMER_WARNINGS = { warnMinutes: 5, warnColor: '#f0bc55', overColor: '#ff5a5a', flash: true }

export const DEFAULT_STAGE_LAYOUTS = [
  {
    id: 'worship', name: 'Worship', builtIn: true,
    regions: {
      current: region(0, 0, 100, 68), next: region(0, 68, 64, 32, { scale: 90 }), clock: region(64, 68, 36, 16),
      timer: hidden(64, 84, 36, 16), countdown: hidden(64, 84, 36, 16), message: region(64, 84, 36, 16),
      notes: hidden(0, 68, 64, 32), screen: region(72, 0, 28, 7)
    }
  },
  {
    id: 'preaching', name: 'Preaching', builtIn: true,
    regions: {
      current: region(0, 0, 64, 58), notes: region(0, 58, 64, 42), timer: region(64, 0, 36, 30, { scale: 115 }),
      clock: region(64, 30, 36, 17), message: region(64, 47, 36, 23), next: region(64, 70, 36, 30, { scale: 80 }),
      countdown: hidden(64, 47, 36, 23), screen: region(0, 0, 30, 7)
    }
  },
  {
    id: 'announcements', name: 'Announcements', builtIn: true,
    regions: {
      current: region(0, 0, 68, 100), clock: region(68, 0, 32, 22), next: region(68, 22, 32, 46, { scale: 85 }),
      message: region(68, 68, 32, 32), countdown: region(68, 22, 32, 20), timer: hidden(68, 68, 32, 32),
      notes: hidden(0, 70, 68, 30), screen: region(0, 0, 30, 7)
    }
  },
  {
    id: 'conference', name: 'Conference', builtIn: true,
    regions: {
      timer: region(0, 0, 64, 70, { scale: 150 }), clock: region(64, 0, 36, 34), current: region(64, 34, 36, 36, { scale: 70 }),
      message: region(0, 70, 100, 30, { scale: 120 }), next: hidden(64, 34, 36, 36), countdown: hidden(64, 34, 36, 36),
      notes: hidden(0, 70, 64, 30), screen: region(64, 64, 36, 6)
    }
  }
]

export const DEFAULT_STAGE_SETTINGS = {
  layouts: DEFAULT_STAGE_LAYOUTS,
  defaultId: 'worship',
  byType: { song: 'worship', scripture: 'preaching', points: 'preaching', text: 'announcements', giving: 'announcements', connect: 'announcements', media: 'announcements' },
  timer: DEFAULT_TIMER_WARNINGS,
  savedMessages: ['5 minutes left', '2 minutes left', 'Please wrap up', 'Time is up', 'Please speak up'],
  messageHistory: [],
  notes: ''
}

const clamp = (value, min, max, fallback) => (Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback)
const hex = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value).toLowerCase() : fallback)
const makeId = () => `stage-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

// Keeps a box on the screen and at least 5% wide and tall.
export function normalizeRegion(value, fallback) {
  const input = value && typeof value === 'object' ? value : fallback
  const w = clamp(input.w, 5, 100, fallback.w)
  const h = clamp(input.h, 5, 100, fallback.h)
  return {
    x: clamp(input.x, 0, 100 - w, fallback.x),
    y: clamp(input.y, 0, 100 - h, fallback.y),
    w, h,
    visible: input.visible !== false,
    scale: clamp(input.scale, 50, 200, fallback.scale ?? 100)
  }
}

export function normalizeLayout(value, fallback = DEFAULT_STAGE_LAYOUTS[0]) {
  const input = value && typeof value === 'object' ? value : {}
  const regions = {}
  for (const id of REGION_IDS) regions[id] = normalizeRegion(input.regions?.[id], fallback.regions[id])
  return {
    id: typeof input.id === 'string' && input.id ? input.id.slice(0, 60) : makeId(),
    name: String(input.name || fallback.name || 'Layout').trim().slice(0, 40) || 'Layout',
    builtIn: input.builtIn === true,
    regions
  }
}

export function normalizeStageSettings(value) {
  const input = value && typeof value === 'object' ? value : {}
  const byId = new Map(DEFAULT_STAGE_LAYOUTS.map(layout => [layout.id, layout]))
  const layouts = []
  const seen = new Set()
  for (const layout of Array.isArray(input.layouts) ? input.layouts : DEFAULT_STAGE_LAYOUTS) {
    const normalized = normalizeLayout(layout, byId.get(layout?.id) || DEFAULT_STAGE_LAYOUTS[0])
    if (seen.has(normalized.id)) continue
    seen.add(normalized.id)
    layouts.push(normalized)
  }
  if (!layouts.length) layouts.push(...DEFAULT_STAGE_LAYOUTS.map(layout => normalizeLayout(layout, layout)))
  const has = id => layouts.some(layout => layout.id === id)
  const byType = {}
  for (const [type] of STAGE_ITEM_TYPES) {
    const chosen = input.byType?.[type] ?? DEFAULT_STAGE_SETTINGS.byType[type]
    byType[type] = chosen === '' || has(chosen) ? chosen : ''
  }
  const timer = input.timer && typeof input.timer === 'object' ? input.timer : {}
  const texts = (list, limit) => (Array.isArray(list) ? list : []).map(text => String(text).trim().slice(0, 80)).filter(Boolean).slice(0, limit)
  return {
    layouts,
    defaultId: has(input.defaultId) ? input.defaultId : layouts[0].id,
    byType,
    timer: {
      warnMinutes: clamp(timer.warnMinutes, 0, 30, DEFAULT_TIMER_WARNINGS.warnMinutes),
      warnColor: hex(timer.warnColor, DEFAULT_TIMER_WARNINGS.warnColor),
      overColor: hex(timer.overColor, DEFAULT_TIMER_WARNINGS.overColor),
      flash: timer.flash !== false
    },
    savedMessages: Array.isArray(input.savedMessages) ? texts(input.savedMessages, 20) : [...DEFAULT_STAGE_SETTINGS.savedMessages],
    messageHistory: texts(input.messageHistory, 10),
    notes: String(input.notes || '').slice(0, 2000)
  }
}

// The layout for what is live: the item's own choice, then the choice for its kind, then the default.
export function layoutFor(settings, { entry = null, kind = null } = {}) {
  const find = id => settings.layouts.find(layout => layout.id === id)
  const type = entry?.type || (kind === 'song' ? 'song' : kind === 'scripture' ? 'scripture' : null)
  return find(entry?.stageLayoutId) || (type && find(settings.byType[type])) || find(settings.defaultId) || settings.layouts[0]
}

// Remembers a sent message, newest first, without repeats.
export function rememberMessage(settings, text) {
  const clean = String(text || '').trim().slice(0, 80)
  if (!clean) return settings
  return { ...settings, messageHistory: [clean, ...settings.messageHistory.filter(entry => entry !== clean)].slice(0, 10) }
}

export function newLayoutFrom(layout, name) {
  return normalizeLayout({ ...structuredClone(layout), id: makeId(), name, builtIn: false }, layout)
}
