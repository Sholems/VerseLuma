// Chooses which connected screen the projector and stage display windows open on.

function describeDisplays(displays, primaryId) {
  return displays.map((display, index) => ({
    id: String(display.id),
    number: index + 1,
    primary: display.id === primaryId,
    label: `Screen ${index + 1}${display.id === primaryId ? ' (this computer)' : ''} — ${display.size.width}×${display.size.height}`
  }))
}

// The operator's choice wins while that screen is connected. Otherwise the projector takes the first external
// screen and the stage display takes a different external screen, so the two never land on the same one.
function pickDisplay(displays, primaryId, { role, preferredId, avoidId } = {}) {
  const preferred = preferredId && displays.find(display => String(display.id) === String(preferredId))
  if (preferred) return preferred
  const external = displays.filter(display => display.id !== primaryId)
  if (role === 'stage') return external.find(display => String(display.id) !== String(avoidId)) || null
  return external[0] || null
}

module.exports = { describeDisplays, pickDisplay }
