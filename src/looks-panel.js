// The "Looks" section of the Design tab: save the current design under a name, and manage saved looks.
// A look is then chosen for a song (in its editor) or for any item in the service (the ◐ button).
import { fontStack, resolveBackground, resolveTextColor } from './look.js'

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

function sample(style, backgrounds) {
  const background = resolveBackground(style.backgroundId, backgrounds)
  const fill = background.kind === 'image' ? `url('${background.url}') center / cover` : background.kind === 'video' ? '#0b1422' : background.css
  return `<span class="look-sample" style="background:${escapeHtml(fill)};color:${resolveTextColor(style, background)};font-family:${escapeHtml(fontStack(style.font))};font-weight:${style.bold ? 700 : 400};text-align:${style.align}">Aa</span>`
}

export function createLooksSection(container, api) {
  const section = document.createElement('section')
  section.className = 'group looks-group'
  section.innerHTML = `
    <div class="group-head"><h3>Looks</h3><button type="button" class="link-button" data-look-save>+ Save current design</button></div>
    <p class="hint first">Save this design as a look, then give a song or a service item its own look — for example a bright look for worship and a calm one for the sermon.</p>
    <div class="look-list" data-look-list></div>`
  const before = container.querySelector('.backup-group')
  if (before) container.insertBefore(section, before)
  else container.append(section)

  const list = section.querySelector('[data-look-list]')

  function render() {
    const looks = api.looks()
    list.innerHTML = looks.length
      ? looks.map(look => `
        <div class="look-row" data-look="${escapeHtml(look.id)}">
          ${sample(look.style, api.backgrounds())}
          <strong>${escapeHtml(look.name)}</strong>
          <span class="look-actions">
            <button type="button" class="link-button" data-look-apply title="Make this the everyday design">Use</button>
            <button type="button" class="link-button" data-look-update title="Replace this look with the current design">Update</button>
            <button type="button" class="link-button" data-look-rename>Rename</button>
            <button type="button" class="link-button danger" data-look-remove>Delete</button>
          </span>
        </div>`).join('')
      : '<p class="hint">No looks saved yet. Everything uses the design above.</p>'
  }

  section.addEventListener('click', event => {
    if (event.target.closest('[data-look-save]')) return api.save()
    const id = event.target.closest('[data-look]')?.dataset.look
    if (!id) return
    if (event.target.closest('[data-look-apply]')) api.apply(id)
    else if (event.target.closest('[data-look-update]')) api.update(id)
    else if (event.target.closest('[data-look-rename]')) api.rename(id)
    else if (event.target.closest('[data-look-remove]')) api.remove(id)
  })

  render()
  return { render }
}
