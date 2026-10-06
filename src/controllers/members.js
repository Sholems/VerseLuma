// Members' birthdays and anniversaries: the list, importing it from a spreadsheet, and turning this week's
// celebrations into greeting slides with one click.
import { escapeHtml } from '../html.js'
import { automaticGreeting, celebrantFor, formatDay, membersFromCsv, normalizeMembers, parseDay, personalMessage, upcomingCelebrations } from '../members.js'
import { TEXT_FRAMES } from '../text-format.js'
import { textEntry } from '../service.js'

const REMINDED_KEY = 'spoken-word-birthday-reminded'
let app = null
let dialog = null
let editingId = null
let newPhoto = ''

export function register(context) {
  app = context
  Object.defineProperties(app, {
    openMembers: { get: () => openMembers, enumerable: true },
    setMembers: { get: () => setMembers, enumerable: true }
  })
}

function setMembers(list, { save = true } = {}) {
  app.state.members = normalizeMembers(list)
  if (save) {
    app.saveSettings()
    app.refreshCelebrations?.()
  }
  render()
}

const photoUrl = file => file ? `sw-media://media/${file}` : ''

function upcoming() {
  return upcomingCelebrations(app.state.members, { days: Number(dialog?.querySelector('[data-days]')?.value || 7) })
}

function render() {
  if (!dialog?.open) return
  const list = dialog.querySelector('[data-member-list]')
  const members = [...app.state.members].sort((a, b) => a.name.localeCompare(b.name))
  const filter = dialog.querySelector('[data-member-search]').value.trim().toLowerCase()
  const shown = members.filter(member => !filter || member.name.toLowerCase().includes(filter))
  list.innerHTML = shown.map(member => `
    <div class="member-row">
      <span class="member-photo"${member.photo ? ` style="background-image:url('${photoUrl(member.photo)}')"` : ''}>${member.photo ? '' : escapeHtml(member.name.slice(0, 1))}</span>
      <span class="member-name"><strong>${escapeHtml(member.name)}</strong><small>${member.birthday ? `🎂 ${escapeHtml(formatDay(member.birthday))}` : 'No birthday'}${member.wedding ? ` · 💍 ${escapeHtml(formatDay(member.wedding))}` : ''}${member.message || member.anniversaryMessage ? ' · ✉ message' : ''}</small></span>
      <button type="button" class="link-button" data-edit-member="${escapeHtml(member.id)}">Edit</button>
      <button type="button" class="link-button danger" data-delete-member="${escapeHtml(member.id)}">Delete</button>
    </div>`).join('') || `<p class="hint">${members.length ? 'No member matches.' : 'No members yet. Add them below, or import a spreadsheet.'}</p>`
  dialog.querySelector('[data-member-count]').textContent = `${members.length} member${members.length === 1 ? '' : 's'}`

  const coming = upcoming()
  dialog.querySelector('[data-upcoming]').innerHTML = coming.map(entry => `
    <label class="member-row upcoming">
      <input type="checkbox" data-celebrant="${escapeHtml(entry.member.id)}|${entry.kind}" checked>
      <span class="member-photo"${entry.member.photo ? ` style="background-image:url('${photoUrl(entry.member.photo)}')"` : ''}>${entry.member.photo ? '' : escapeHtml(entry.member.name.slice(0, 1))}</span>
      <span class="member-name"><strong>${entry.kind === 'birthday' ? '🎂' : '💍'} ${escapeHtml(entry.member.name)}</strong><small>${escapeHtml(celebrantFor(entry).day)}${entry.offset === 0 ? ' · today' : ''}${entry.years ? ` · ${entry.years} ${entry.kind === 'birthday' ? 'years old' : 'years married'}` : ''}${entry.milestone ? ' · ⭐ milestone' : ''}</small>
        <input class="upcoming-message" data-upcoming-message="${escapeHtml(entry.member.id)}|${entry.kind}" value="${escapeHtml(personalMessage(entry.member, entry.kind))}" maxlength="300" placeholder="${escapeHtml(automaticGreeting(entry.kind, entry.years, entry.milestone).replace(/\*\*/g, ''))}"></span>
    </label>`).join('') || '<p class="hint">Nobody celebrates in these days.</p>'
  dialog.querySelector('[data-make-slides]').disabled = !coming.length
  renderForm()
}

function renderForm() {
  const member = app.state.members.find(entry => entry.id === editingId)
  const form = dialog.querySelector('[data-member-form]')
  form.querySelector('[data-form-title]').textContent = member ? `Edit ${member.name}` : 'Add a member'
  form.querySelector('[data-save-member]').textContent = member ? 'Save changes' : 'Add member'
  form.querySelector('[data-cancel-edit]').hidden = !member
  const photo = form.querySelector('[data-form-photo]')
  photo.style.backgroundImage = newPhoto ? `url('${photoUrl(newPhoto)}')` : ''
  photo.textContent = newPhoto ? '' : 'No photo'
  form.querySelector('[data-clear-photo]').hidden = !newPhoto
}

function startEdit(member) {
  editingId = member?.id || null
  newPhoto = member?.photo || ''
  const form = dialog.querySelector('[data-member-form]')
  form.querySelector('[name=memberName]').value = member?.name || ''
  form.querySelector('[name=memberBirthday]').value = member?.birthday ? formatDay(member.birthday) : ''
  form.querySelector('[name=memberWedding]').value = member?.wedding ? formatDay(member.wedding) : ''
  form.querySelector('[name=memberMessage]').value = member?.message || ''
  form.querySelector('[name=memberAnniversaryMessage]').value = member?.anniversaryMessage || ''
  renderForm()
  if (member) form.querySelector('[name=memberName]').focus()
}

function saveMember() {
  const form = dialog.querySelector('[data-member-form]')
  const name = form.querySelector('[name=memberName]').value.trim()
  const birthdayText = form.querySelector('[name=memberBirthday]').value.trim()
  const weddingText = form.querySelector('[name=memberWedding]').value.trim()
  if (!name) return app.showToast('Type the member\'s name.')
  const birthday = parseDay(birthdayText)
  const wedding = parseDay(weddingText)
  if (birthdayText && !birthday) return app.showToast(`“${birthdayText}” is not a date VerseLuma understands. Try 12 March 1960 or 12/03.`)
  if (weddingText && !wedding) return app.showToast(`“${weddingText}” is not a date VerseLuma understands. Try 4 June 2015.`)
  const message = form.querySelector('[name=memberMessage]').value.trim()
  const anniversaryMessage = form.querySelector('[name=memberAnniversaryMessage]').value.trim()
  const entry = { id: editingId || undefined, name, birthday, wedding, photo: newPhoto, message, anniversaryMessage }
  setMembers(editingId ? app.state.members.map(member => member.id === editingId ? { ...member, ...entry, id: editingId } : member) : [...app.state.members, entry])
  startEdit(null)
}

async function importCsv(file) {
  const found = membersFromCsv(await file.text())
  if (!found.length) return app.showToast('No members were found in that file. Save the spreadsheet as CSV with Name and Birthday columns.')
  const known = new Set(app.state.members.map(member => member.name.toLowerCase()))
  const added = found.filter(member => !known.has(member.name.toLowerCase()))
  setMembers([...app.state.members, ...added])
  app.showToast(`${added.length} member${added.length === 1 ? '' : 's'} imported${found.length > added.length ? ` (${found.length - added.length} already in the list)` : ''}.`)
}

// One text item with a slide per person, moving on by itself.
function makeSlides() {
  const chosen = new Set([...dialog.querySelectorAll('[data-celebrant]:checked')].map(box => box.dataset.celebrant))
  saveUpcomingMessages()
  const everyone = dialog.querySelector('[data-everyone-message]').value.trim()
  const celebrants = upcoming().filter(entry => chosen.has(`${entry.member.id}|${entry.kind}`)).map(entry => celebrantFor(entry, everyone))
  if (!celebrants.length) return app.showToast('Tick at least one person.')
  const frame = dialog.querySelector('[data-celebration-frame]').value
  const advance = Number(dialog.querySelector('[data-celebration-advance]').value)
  const entry = {
    ...textEntry({ title: 'Happy Birthday', body: '# {name}\n{greeting}', layout: 'celebration', frame }),
    celebrants,
    everyone,
    advance
  }
  entry.title = celebrants.every(person => person.kind === 'anniversary') ? 'Happy Anniversary' : 'Happy Birthday'
  app.addToService(entry)
  dialog.close()
  app.showToast(`Celebration slides added for ${celebrants.length} ${celebrants.length === 1 ? 'person' : 'people'}. Click the item to preview them.`)
}

// Messages typed under the names in "Celebrating soon" are kept with each member.
function saveUpcomingMessages() {
  const typed = new Map([...dialog.querySelectorAll('[data-upcoming-message]')].map(input => [input.dataset.upcomingMessage, input.value.trim()]))
  let changed = false
  const next = app.state.members.map(member => {
    const birthday = typed.get(`${member.id}|birthday`)
    const anniversary = typed.get(`${member.id}|anniversary`)
    const update = { ...member }
    if (birthday !== undefined && birthday !== member.message) { update.message = birthday; changed = true }
    if (anniversary !== undefined && anniversary !== member.anniversaryMessage) { update.anniversaryMessage = anniversary; changed = true }
    return update
  })
  if (changed) {
    app.state.members = normalizeMembers(next)
    app.saveSettings()
    // Celebration slides already in the service pick up the new messages.
    app.refreshCelebrations?.()
  }
}

function buildDialog() {
  dialog = document.createElement('dialog')
  dialog.className = 'dialog members-dialog'
  dialog.innerHTML = `
    <header><h2>🎂 Birthdays and anniversaries</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="members-layout">
      <section class="members-column">
        <h3 class="dialog-section">Celebrating soon</h3>
        <label class="field inline"><span class="field-label">In the next</span><select data-days><option value="7">7 days</option><option value="14">14 days</option><option value="31">month</option></select></label>
        <div class="member-list upcoming-list" data-upcoming></div>
        <label class="field"><span class="field-label">Message for everyone <small>(optional — used for anyone without their own message)</small></span><input data-everyone-message maxlength="300" placeholder="This month we celebrate you! **God bless you**"></label>
        <div class="lt-grid">
          <label class="field"><span class="field-label">Frame</span><select data-celebration-frame>${TEXT_FRAMES.filter(frame => frame.id !== 'none').map(frame => `<option value="${frame.id}"${frame.id === 'balloons' ? ' selected' : ''}>${escapeHtml(frame.label)}</option>`).join('')}</select></label>
          <label class="field"><span class="field-label">Each person on screen for</span><select data-celebration-advance><option value="0">Until I press →</option><option value="6">6 seconds</option><option value="8" selected>8 seconds</option><option value="10">10 seconds</option><option value="15">15 seconds</option></select></label>
        </div>
        <button type="button" class="button accent" data-make-slides>Add celebration slides to the service</button>
        <p class="hint">Type a message under any name to give them their own (saved with the member). One slide per person, with their photo, name and greeting. Milestone birthdays (18, 21, 25, 30… 70) get a gold number badge.</p>
      </section>
      <section class="members-column">
        <h3 class="dialog-section">Members <small data-member-count></small></h3>
        <div class="row"><input type="search" data-member-search placeholder="Find a member…"><label class="button file-button">Import CSV…<input type="file" accept=".csv,.txt" data-import-csv hidden></label></div>
        <div class="member-list" data-member-list></div>
        <div class="member-form" data-member-form>
          <h3 class="dialog-section" data-form-title>Add a member</h3>
          <div class="member-form-grid">
            <span class="member-photo large" data-form-photo>No photo</span>
            <div>
              <label class="field"><span class="field-label">Name</span><input name="memberName" maxlength="80" placeholder="Sis. Grace Adeyemi" autocomplete="off"></label>
              <div class="lt-grid">
                <label class="field"><span class="field-label">Birthday</span><input name="memberBirthday" placeholder="12 March 1960 (year optional)" autocomplete="off"></label>
                <label class="field"><span class="field-label">Wedding anniversary</span><input name="memberWedding" placeholder="4 June 2015" autocomplete="off"></label>
              </div>
              <label class="field"><span class="field-label">Birthday message <small>(optional — replaces the automatic greeting)</small></span><input name="memberMessage" maxlength="300" placeholder="Thank you for 30 years in the choir! **God bless you**" autocomplete="off"></label>
              <label class="field"><span class="field-label">Anniversary message <small>(optional)</small></span><input name="memberAnniversaryMessage" maxlength="300" placeholder="Your love inspires us all" autocomplete="off"></label>
            </div>
          </div>
          <div class="row"><button type="button" class="button" data-member-photo>Choose photo…</button><button type="button" class="link-button danger" data-clear-photo hidden>Remove photo</button><span class="spacer"></span><button type="button" class="link-button" data-cancel-edit hidden>Cancel</button><button type="button" class="button accent" data-save-member>Add member</button></div>
        </div>
        <p class="hint">Excel or Google Sheets: save as <b>CSV</b> with columns <b>Name</b>, <b>Birthday</b> and (optional) <b>Wedding</b>, <b>Birthday message</b> and <b>Anniversary message</b>. Dates like 12/03/1960 are read day first.</p>
      </section>
    </div>`
  document.body.append(dialog)
  dialog.addEventListener('click', async event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.close !== undefined) return dialog.close()
    if (target.dataset.saveMember !== undefined) return saveMember()
    if (target.dataset.cancelEdit !== undefined) return startEdit(null)
    if (target.dataset.makeSlides !== undefined) return makeSlides()
    if (target.dataset.editMember) return startEdit(app.state.members.find(member => member.id === target.dataset.editMember))
    if (target.dataset.deleteMember) {
      const member = app.state.members.find(entry => entry.id === target.dataset.deleteMember)
      if (member && window.confirm(`Delete ${member.name} from the members list?`)) setMembers(app.state.members.filter(entry => entry.id !== member.id))
      return
    }
    if (target.dataset.clearPhoto !== undefined) { newPhoto = ''; return renderForm() }
    if (target.dataset.memberPhoto !== undefined) {
      if (!app.desktop?.choosePicture) return app.showToast('Photos can be added in the desktop app.')
      try {
        const file = await app.desktop.choosePicture()
        if (file) { newPhoto = file; renderForm() }
      } catch (error) { app.showToast(app.cleanError(error)) }
    }
  })
  dialog.querySelector('[data-member-search]').addEventListener('input', render)
  dialog.addEventListener('change', event => { if (event.target.matches('[data-upcoming-message]')) saveUpcomingMessages() })
  // Typing in a message box must not tick or untick the person.
  dialog.addEventListener('click', event => { if (event.target.matches('[data-upcoming-message]')) event.preventDefault() }, true)
  dialog.querySelector('[data-days]').addEventListener('change', render)
  dialog.querySelector('[data-import-csv]').addEventListener('change', event => {
    const file = event.target.files?.[0]
    if (file) importCsv(file)
    event.target.value = ''
  })
  dialog.querySelector('[data-member-form]').addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('input')) { event.preventDefault(); saveMember() }
  })
}

function openMembers() {
  if (!dialog) buildDialog()
  startEdit(null)
  dialog.showModal()
  render()
}

// Once a day: who celebrates this week, with a button to make their slides.
export function remindBirthdays() {
  const coming = upcomingCelebrations(app.state.members, { days: 7 })
  if (!coming.length) return
  const today = new Date().toDateString()
  try {
    if (localStorage.getItem(REMINDED_KEY) === today) return
    localStorage.setItem(REMINDED_KEY, today)
  } catch {}
  app.showToast(`${coming.length} ${coming.length === 1 ? 'member celebrates' : 'members celebrate'} this week.`, { duration: 15000, actions: [{ label: 'Make slides', run: openMembers }] })
}

export function setupMembers() {
  app.state.members = normalizeMembers(app.state.members)
}
