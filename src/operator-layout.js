// The operator window's layout: top bar, sidebar tabs, preview and live monitors, and every dialog.
// It is plain markup; src/main.js and the controllers attach behaviour to it after it is in the page.
import { SHORTCUTS } from './shortcuts.js'
import { CONNECT_LAYOUTS } from './social-links.js'
import { DEEPGRAM_ACCENT_PROFILES, DEEPGRAM_MODELS } from './deepgram-recognition.js'
import { VOICE_ENGINE_OPTIONS } from './voice-engines.js'

const icon = paths => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
export const ICONS = {
  bell: icon('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  timer: icon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M10 2h4"/>'),
  message: icon('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  screens: icon('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>'),
  phone: icon('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>')
}

export const kbd = keys => keys.map(key => `<kbd>${key}</kbd>`).join('')

const desktopOnlyTitle = label => `${label} (available in the desktop app)`
const desktopTool = (desktop, id, title, markup) => {
  const enabled = Boolean(desktop?.isDesktop)
  const attrs = enabled ? `title="${title}"` : `title="${desktopOnlyTitle(title)}" disabled aria-disabled="true" data-desktop-only="true"`
  return `<button id="${id}" class="tool-button${enabled ? '' : ' desktop-only'}" type="button" ${attrs}>${markup}</button>`
}

const stageStatusItem = desktop => desktop?.isDesktop
  ? '<button type="button" class="status-item" id="stageStatusItem" title="Stage display"><span class="status-dot" id="stageDot"></span><span id="stageStatus">Stage display off</span></button>'
  : '<button type="button" class="status-item desktop-only" title="Stage display (available in the desktop app)" disabled aria-disabled="true"><span class="status-dot"></span><span>Stage display</span></button>'

const voiceEngineOptions = () => VOICE_ENGINE_OPTIONS
  .map(option => `<option value="${option.value}">${option.label}</option>`)
  .join('')
const deepgramModelOptions = () => DEEPGRAM_MODELS
  .map(option => `<option value="${option.value}">${option.label}</option>`)
  .join('')
const deepgramAccentOptions = () => DEEPGRAM_ACCENT_PROFILES
  .map(option => `<option value="${option.value}">${option.label}</option>`)
  .join('')

export function operatorLayout({ desktop, topbarLogo }) {
  return `  <header class="topbar">
    <div class="brand"><img class="brand-logo" src="${topbarLogo}" alt="VerseLuma"></div>
    <div class="topbar-status" role="status">
      <button type="button" class="status-item" id="projectorStatusItem" title="Screens"><span class="status-dot" id="projectorDot"></span><span id="outputStatus">Projector closed</span></button>
      ${stageStatusItem(desktop)}
      <button type="button" class="status-item" id="healthStatusItem" title="Live health"><span class="status-dot" id="healthDot"></span><span id="healthStatus">Health</span></button>
      <span class="live-chips" id="liveChips"></span>
    </div>
    <div class="topbar-actions">
      <div class="tool-group" role="group" aria-label="Live tools">
        <button id="alertButton" class="tool-button" type="button" title="Scroll an alert along the bottom of the projector">${ICONS.bell}<span>Alert</span></button>
        <button id="countdownButton" class="tool-button" type="button" title="Show a countdown on the projector">${ICONS.timer}<span>Countdown</span></button>
        <button id="conferenceButton" class="tool-button" type="button" title="Conference mode: keep live-service readiness visible">${ICONS.screens}<span>Conference</span></button>
        ${desktopTool(desktop, 'stageButton', 'Stage display, messages and sermon timer', `${ICONS.message}<span>Stage</span>`)}
        ${desktopTool(desktop, 'lowerThirdsButton', 'Livestream lower thirds, name titles and the Browser source', `${ICONS.message}<span>Lower thirds</span>`)}
        ${desktopTool(desktop, 'screensButton', 'Choose which screen shows what', `${ICONS.screens}<span>Screens</span>`)}
        ${desktopTool(desktop, 'phoneButton', 'Phones, remote control and livestream caption', `${ICONS.phone}<span>Phones</span>`)}
      </div>
      <button id="paletteButton" class="icon-button" type="button" aria-label="Search everything" title="Search everything (Ctrl+K)"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
      <button id="shortcutsButton" class="icon-button" type="button" aria-label="Help and updates" title="Help & updates (?)">?</button>
      <button id="openOutput" class="button accent" type="button">Open projector</button>
    </div>
  </header>

  <div class="shell">
    <aside class="sidebar">
      <nav class="tabs" role="tablist">
        <button type="button" role="tab" class="tab" data-tab="service" aria-selected="false">Service</button>
        <button type="button" role="tab" class="tab active" data-tab="scripture" aria-selected="true">Scripture</button>
        <button type="button" role="tab" class="tab" data-tab="songs" aria-selected="false">Songs</button>
        <button type="button" role="tab" class="tab" data-tab="design" aria-selected="false">Design</button>
      </nav>

      <div class="tab-panel" data-panel="service" hidden></div>

      <div class="tab-panel" data-panel="scripture">
        <section class="group scripture-group" id="scripturePanel"></section>

        <section class="group">
          <div class="group-head"><h3>Live recognition</h3><span id="listenBadge" class="pill">Stopped</span></div>
          <button id="listenButton" class="listen-button" type="button"><span class="mic" aria-hidden="true"></span><span><strong>Start listening</strong><small>Offline voice recognition</small></span></button>
          <div class="transcript" aria-live="polite"><span class="field-label">Heard</span><p id="transcript">Speech will appear here when listening begins.</p></div>
          <div class="voice-log" id="voiceLog" hidden></div>
        </section>

        <details class="group collapsible" id="audioSettings">
          <summary><h3>Audio input</h3><span class="meter-mini" aria-hidden="true"><i id="audioLevelMini"></i></span></summary>
          <p id="audioStatus" class="hint">Choose where the pastor's sound enters this computer.</p>
          <div class="row">
            <select id="audioInput" aria-label="Audio input device"><option value="">Finding audio inputs…</option></select>
            <button id="testAudio" class="button" type="button">Test</button>
          </div>
          <div class="meter-row"><span class="field-label">Level</span><div id="audioMeter" class="audio-meter" role="meter" aria-label="Audio input level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="audioLevel"></i></div><button id="refreshAudio" class="link-button" type="button">Refresh</button></div>
          <div class="row"><button id="soundCheck" class="button" type="button">Sound check (8 s)</button></div>
          ${desktop?.isDesktop ? `<label class="field"><span class="field-label">Recognition engine</span><select id="engine">${voiceEngineOptions()}</select></label>
          <div id="deepgramSettings" class="voice-provider-settings" hidden>
            <label class="field"><span class="field-label">Deepgram API key</span><input id="deepgramKey" type="password" placeholder="Paste your Deepgram key" autocomplete="off"></label>
            <div class="row"><button id="deepgramTest" class="button" type="button">Test key</button><span id="deepgramStatus" class="hint"></span></div>
            <label class="field"><span class="field-label">Spoken English profile</span><select id="deepgramAccent">${deepgramAccentOptions()}</select></label>
            <label class="field"><span class="field-label">Deepgram model</span><select id="deepgramModel">${deepgramModelOptions()}</select></label>
            <p class="hint">Enhanced Voice uses internet and your own Deepgram account. If the connection drops, VerseLuma continues with bundled Whisper Base offline.</p>
          </div>` : ''}
          <label class="switch"><input type="checkbox" id="pauseDuringSongs" checked><span></span>Pause voice detection while a song is live</label>
        </details>

        <section class="group">
          <label class="field"><span class="field-label">When a passage is detected</span>
            <select id="autoMode"><option value="smart">Smart — sure ones go live after 1 second (recommended)</option><option value="confirm">Wait for me to send it live</option><option value="countdown">Send live after 5 seconds</option><option value="automatic">Send live immediately</option></select>
          </label>
        </section>
      </div>

      <div class="tab-panel" data-panel="songs" hidden></div>
      <div class="tab-panel" data-panel="design" hidden></div>
    </aside>

    <main class="console">
      <div class="monitors">
        <section class="monitor" aria-label="Preview">
          <header class="monitor-head">
            <span class="tally preview">Preview</span>
            <h2 id="detectedReference">No passage selected</h2>
            <span class="monitor-meta" id="previewMeta"></span>
            <span class="confidence-badge" id="voiceConfidence" hidden></span>
            <span class="readability-badge" id="previewReadability" hidden></span>
            <button type="button" class="icon-button small sim-toggle" id="projectorSim" aria-pressed="false" title="See the monitors as a washed-out projector in a bright room would show them">☀</button>
          </header>
          <div class="screen-wrap">
            <div class="screen" id="previewScreen"></div>
            <div class="heard-card" id="heardCard" hidden role="status" aria-live="polite">
              <span class="heard-mic" aria-hidden="true">🎙</span>
              <span class="heard-text"><small>Heard</small><strong data-heard-ref></strong><span class="confidence" data-heard-score></span><em data-heard-reason></em></span>
              <span class="heard-alternatives" data-heard-alternatives></span>
              <button type="button" class="button" data-heard-search>Search</button>
              <button type="button" class="button live-button" data-heard-live>Go live <kbd>Enter</kbd></button>
              <button type="button" class="icon-button small" data-heard-dismiss aria-label="Hide">×</button>
            </div>
          </div>
          <footer class="monitor-foot">
            <div id="countdown" class="countdown" hidden></div>
            <button id="addToService" class="button ghost-button" type="button" disabled title="Add this to the order of service">+ Service</button>
            <span class="foot-hint">Double-click a slide to send it live</span>
            <button id="displayButton" class="button live-button" type="button" disabled>Go live ${kbd(['Enter'])}</button>
          </footer>
        </section>

        <section class="monitor" aria-label="Live">
          <header class="monitor-head">
            <span class="tally live" id="liveTally">Live</span>
            <h2 id="liveReference">Nothing live</h2>
            <span class="monitor-meta" id="liveMeta"></span>
            <span class="readability-badge" id="liveReadability" hidden></span>
          </header>
          <div class="screen" id="liveScreen"></div>
          <footer class="monitor-foot">
            <div class="video-controls" id="videoControls" hidden>
              <button id="videoToggle" class="mode-button" type="button">❚❚ Pause</button>
              <button id="videoRestart" class="mode-button" type="button" title="Play the video from the start">⟲ Restart</button>
            </div>
            <button id="followToggle" class="mode-button follow-button" type="button">Auto-follow</button>
            <div class="step-buttons">
              <button id="previousSlide" class="icon-button" type="button" aria-label="Previous slide" title="Previous slide (←)">‹</button>
              <button id="nextSlide" class="icon-button" type="button" aria-label="Next slide" title="Next slide (→)">›</button>
            </div>
            <div class="screen-modes" role="group" aria-label="Projector screen">
              <button id="blackButton" class="mode-button" type="button" data-mode="black">Black ${kbd(['B'])}</button>
              <button id="clearButton" class="mode-button" type="button" data-mode="clear">Clear ${kbd(['C'])}</button>
              <button id="logoButton" class="mode-button" type="button" data-mode="logo">Logo ${kbd(['L'])}</button>
            </div>
          </footer>
        </section>
      </div>

      <section class="slides-panel">
        <header class="slides-head"><h3>Slides</h3><div class="section-jumps" id="sectionJumps" hidden></div><span class="hint">Click to preview · double-click to go live · <kbd>←</kbd><kbd>→</kbd> step the projector</span></header>
        <div id="slideStrip" class="slide-strip"><p class="empty-state">Find a passage or start listening. Its slides will appear here.</p></div>
      </section>
    </main>
  </div>

  <dialog id="versionsDialog" class="dialog wide">
    <header><h2>Bible versions</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="versions-list"></div>
    <footer class="dialog-foot">
      <p class="hint">NKJV, NIV, NLT and most modern versions are copyrighted. Import them only from copies your church is licensed to use.
      Supported: EasyWorship (.ewb), e-Sword (.bblx), MySword (.mybible), MyBible (.SQLite3), Zefania or OSIS XML, USFM, and text, CSV or JSON with book, chapter, verse and text.</p>
      <button type="button" class="button accent" data-import-bible>Import a Bible…</button>
    </footer>
  </dialog>

  <dialog id="songDialog" class="dialog editor">
    <form method="dialog" class="editor-form">
      <header><h2 data-song-heading>New song</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-body">
        <div class="editor-fields">
          <label class="field"><span class="field-label">Title</span><input name="title" maxlength="120" required autocomplete="off"></label>
          <label class="field"><span class="field-label">Author</span><input name="author" maxlength="120" autocomplete="off"></label>
          <div class="row three">
            <label class="field"><span class="field-label">Copyright</span><input name="copyright" maxlength="160" autocomplete="off"></label>
            <label class="field"><span class="field-label">CCLI song number</span><input name="ccli" maxlength="12" inputmode="numeric" autocomplete="off"></label>
            <label class="field"><span class="field-label">Key</span><input name="key" maxlength="6" autocomplete="off" placeholder="G"></label>
          </div>
          <div class="row three">
            <label class="field"><span class="field-label">Hymn number</span><input name="number" maxlength="10" autocomplete="off" placeholder="245"></label>
            <label class="field"><span class="field-label">Tune</span><input name="tune" maxlength="60" autocomplete="off" placeholder="NEW BRITAIN"></label>
            <label class="switch song-repeat-chorus"><input type="checkbox" name="repeatChorus"><span></span>Sing the chorus after every verse</label>
          </div>
          <div class="row two">
            <label class="field"><span class="field-label">Usual order (optional)</span><input name="arrangement" autocomplete="off" spellcheck="false" placeholder="V1 C V2 C B C"></label>
            <label class="field"><span class="field-label">Look</span><select name="lookId"></select></label>
          </div>
          <label class="field lyrics-field"><span class="field-label">Lyrics</span><textarea name="lyrics" spellcheck="false" placeholder="Verse 1&#10;Amazing grace how sweet the sound&#10;That saved a wretch like me&#10;&#10;Chorus&#10;My chains are gone&#10;I've been set free&#10;&#10;Verse 2&#10;…&#10;&#10;Chorus"></textarea></label>
        </div>
        <aside class="editor-help">
          <h3>Writing lyrics</h3>
          <ul>
            <li>Start a section with a label on its own line: <b>Verse 1</b>, <b>Chorus</b>, <b>Pre-Chorus</b>, <b>Bridge</b>, <b>Tag</b> or <b>Ending</b>.</li>
            <li>Leave a blank line to start a new slide.</li>
            <li>Type a label again on its own, such as <b>Chorus</b>, to repeat that section there.</li>
            <li>Or set the <b>usual order</b> with codes: <b>V1</b> verse 1, <b>C</b> chorus, <b>P</b> pre-chorus, <b>B</b> bridge, <b>T</b> tag, <b>E</b> ending. A service can use its own order (♫ in the Service tab).</li>
            <li>Long sections are split into slides of up to six lines.</li>
            <li>Repeated lines: add <b>(x2)</b> at the end, or just type the line twice — the projector can show <b>×2</b>.</li>
            <li>Call and response: start a line with <b>Leader:</b> or <b>All:</b>.</li>
            <li>Chords go in square brackets before the word: <b>[G]Amazing [C]grace</b>. The projector never shows them; the stage display can, for the band.</li>
          </ul>
          <p class="slide-count" data-slide-count></p>
        </aside>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button danger" data-delete-song>Delete song</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" value="save">Save song</button>
      </footer>
    </form>
  </dialog>

  <dialog id="textDialog" class="dialog">
    <form method="dialog" class="editor-form">
      <header><h2 data-entry-heading>Text slide</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first" data-entry-help hidden></p>
        <div class="text-editor-top" data-text-fields hidden>
          <label class="field"><span class="field-label">Start from</span><select name="template"></select></label>
          <label class="field"><span class="field-label">Layout</span><select name="textLayout"></select></label>
          <label class="field"><span class="field-label">Frame</span><select name="textFrame"></select></label>
        </div>
        <label class="field" data-text-fields hidden><span class="field-label">Move to the next slide</span><select name="textAdvance"><option value="0">When I press →</option><option value="6">By itself after 6 seconds</option><option value="8">By itself after 8 seconds</option><option value="10">By itself after 10 seconds</option><option value="15">By itself after 15 seconds</option></select></label>
        <label class="field"><span class="field-label" data-title-label>Heading</span><input name="title" maxlength="80" autocomplete="off"></label>
        <label class="field"><span class="field-label" data-body-label>Text</span><textarea name="body" rows="8"></textarea></label>
        <p class="hint text-format-help" data-text-fields hidden><b>**bold**</b> · <i>*italic*</i> · <span class="accent-sample">==accent colour==</span> · <code># heading</code> · <code>- bullet</code> · <code>1. numbered</code> · <code>||</code> on its own line splits two columns · a blank line starts a new slide</p>
        <div class="text-picture-row" data-text-fields hidden><span class="field-label">Picture <small>(a photo of the member, a poster…)</small></span><span data-picture-name class="hint">None</span><button type="button" class="button" data-choose-picture>Choose picture…</button><button type="button" class="link-button danger" data-clear-picture hidden>Remove</button></div>
        <div class="text-preview" data-text-fields hidden><span class="field-label">Preview</span><div class="text-preview-stage" data-text-preview></div></div>
        <label class="field" data-qr-field hidden><span class="field-label">QR code (payment link or details to scan) — optional</span><input name="qr" maxlength="300" autocomplete="off" placeholder="https://…"></label>
        <div data-connect-fields hidden>
          <label class="field"><span class="field-label">Layout</span><select name="layout">${CONNECT_LAYOUTS.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
          <div class="field"><span class="field-label">Links on this slide <small>(★ = the big QR code in the "One big QR code" layout)</small></span><div class="connect-picks" data-connect-picks></div></div>
          <button type="button" class="button" data-open-links>Edit church links…</button>
        </div>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button" data-save-text-template hidden>Save as template…</button>
        <button type="button" class="link-button" data-save-text-pictures hidden>Save as picture…</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" value="save">Save to service</button>
      </footer>
    </form>
  </dialog>

  <dialog id="loopDialog" class="dialog">
    <form method="dialog" class="editor-form">
      <header><h2>Pre-service loop</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first">Shows the chosen slides in turn, round and round, until you send something else live.</p>
        <div class="loop-items" data-loop-items></div>
        <label class="radio"><span>Change slide every</span><input type="number" name="seconds" min="3" max="120" value="8" aria-label="Seconds"><span>seconds</span></label>
        <label class="radio"><input type="checkbox" name="corner"><span>Show a countdown in the corner to</span><input type="time" name="until" value="10:00" aria-label="Start time"></label>
        <label class="field"><span class="field-label">Words above the corner countdown</span><input name="cornerLabel" maxlength="40" value="Service begins in" autocomplete="off"></label>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button danger" data-stop-loop>Stop the loop</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" value="start">Start loop</button>
      </footer>
    </form>
  </dialog>

  <dialog id="summaryDialog" class="dialog wide">
    <header><h2>Scripture summary</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">Every passage shown on the projector is recorded here, ready to share with the congregation after the service.</p>
      <label class="field"><span class="field-label">Day</span><select id="summaryDay"></select></label>
      <pre class="summary-text" id="summaryText"></pre>
    </div>
    <footer class="dialog-foot">
      <span class="summary-status" id="summaryStatus"></span>
      <span class="spacer"></span>
      <button type="button" class="button" data-summary-copy="plain">Copy text</button>
      <button type="button" class="button" data-summary-save>Save as file</button>
      <button type="button" class="button" data-summary-print>Print or PDF</button>
      <button type="button" class="button accent" data-summary-copy="whatsapp">Copy for WhatsApp</button>
    </footer>
  </dialog>

  <dialog id="phoneDialog" class="dialog wide">
    <header><h2>Phones & livestream</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <div class="stage-open-row"><span id="phoneStatus">Sharing is off. Phones and streaming software cannot connect.</span><button type="button" class="button accent" data-toggle-sharing>Start sharing</button></div>
      <p class="hint">Phones must be on the same Wi-Fi as this computer. The first time, Windows may ask to allow the app on the network: choose <b>Private networks</b>.</p>
      <section class="share-handout">
        <div><h3>Conference handout</h3><p id="handoutStatus" class="hint">Choose a PowerPoint-exported PDF to share with the congregation.</p></div>
        <span class="spacer"></span>
        <button type="button" class="button" data-choose-handout>Choose PDF…</button>
        <button type="button" class="link-button danger" data-clear-handout>Clear</button>
      </section>
      <div class="share-cards" id="shareCards" hidden>
        <section class="share-card">
          <h3>Follow along</h3>
          <p>For the congregation: the live slide on their phone, with adjustable text size and today’s scriptures.</p>
          <div class="share-qr" data-qr="follow"></div>
          <code data-url="follow"></code>
          <button type="button" class="button" data-show-qr>Show this QR code on the projector</button>
        </section>
        <section class="share-card">
          <h3>Remote control</h3>
          <p>For an usher or the pastor: next, back, black, clear, logo and the next service item.</p>
          <div class="share-qr" data-qr="remote"></div>
          <code data-url="remote"></code>
          <p class="share-pin">PIN <b id="remotePin">––––</b> <button type="button" class="link-button" data-new-pin>New PIN</button></p>
          <details class="share-api"><summary>Stream Deck and other controllers</summary>
            <p class="hint">Send an HTTP POST to <code data-url="api"></code> with the body <code>{"action": "lt-take", "pin": "PIN"}</code> (in Bitfocus Companion: Generic HTTP, POST, JSON body). The PIN stays the same until you press New PIN.</p>
            <p class="hint">Actions: <code>next</code> <code>previous</code> <code>go-live</code> <code>black</code> <code>clear</code> <code>logo</code> <code>next-item</code> <code>previous-item</code> <code>lower-third</code> (caption on or off) <code>lt-take</code> <code>lt-next</code> <code>lt-clear</code> (hide the graphic) <code>lt-take-caption</code> <code>lt-clear-caption</code> <code>lt-cue-1</code>, <code>lt-cue-2</code>… (cue rundown graphic 1, 2…)</p>
          </details>
        </section>
        <section class="share-card">
          <h3>Livestream caption</h3>
          <p>In OBS or vMix, add a <b>Browser</b> source with this address at 1920 × 1080. It shows the live scripture or lyrics as a caption over the video.</p>
          <code data-url="overlay"></code>
          <p class="hint">Add <code>?position=top</code> for the top of the screen, or <code>?theme=light</code> for a light caption.</p>
          <button type="button" class="button" data-copy-overlay>Copy address</button>
        </section>
        <section class="share-card">
          <h3>Network projector</h3>
          <p>Open this address in a browser on another computer or smart TV on the same network to show the <b>full projector slide</b> — or use it as a 1920 × 1080 Browser source. Double-click for full screen.</p>
          <code data-url="projector"></code>
          <button type="button" class="button" data-copy-projector>Copy address</button>
        </section>
        <section class="share-card" id="handoutShareCard" hidden>
          <h3>Conference handout</h3>
          <p>Show this QR code so the congregation can open or download the PDF on the same Wi-Fi.</p>
          <div class="share-qr" data-qr="handout"></div>
          <code data-url="handout"></code>
          <button type="button" class="button" data-show-handout-qr>Show QR on projector</button>
          <button type="button" class="button" data-copy-handout>Copy address</button>
        </section>
      </div>
    </div>
  </dialog>

  <dialog id="conferenceDialog" class="dialog">
    <header><h2>Conference mode</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <label class="switch"><input type="checkbox" data-conference-enabled><span></span>Keep live-service readiness visible</label>
      <label class="field"><span class="field-label">Conference/session name</span><input data-conference-name maxlength="80" placeholder="Faith Conference 2026 · Day 1"></label>
      <section class="health-panel">
        <h3>Live health</h3>
        <div class="health-list" data-health-list></div>
      </section>
      <section class="health-panel">
        <h3>Shared handout</h3>
        <p class="hint" data-conference-handout>No handout selected.</p>
        <div class="row"><button type="button" class="button" data-choose-handout>Choose PDF…</button><button type="button" class="link-button danger" data-clear-handout>Clear handout</button></div>
      </section>
    </div>
  </dialog>

  <dialog id="migrationDialog" class="dialog wide">
    <header><h2>Move from EasyWorship</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">VerseLuma reads the selected profile without changing it. Close EasyWorship before importing so its databases are not locked.</p>
      <div class="stage-open-row"><span id="migrationStatus">Looking for EasyWorship profiles…</span><button type="button" class="button" data-browse-easyworship>Choose folder…</button></div>
      <label class="field"><span class="field-label">Profile</span><select id="migrationProfile" disabled></select></label>
      <div class="switches migration-options">
        <label class="switch"><input type="checkbox" id="migrationSongs" checked><span></span>Songs and lyrics</label>
        <label class="switch"><input type="checkbox" id="migrationBackgrounds" checked><span></span>Pictures and videos as backgrounds</label>
        <label class="switch"><input type="checkbox" id="migrationMedia"><span></span>Add media files to this service</label>
      </div>
      <pre class="migration-report" id="migrationReport" hidden></pre>
    </div>
    <footer class="dialog-foot">
      <span class="spacer"></span>
      <button type="button" class="button" data-close>Cancel</button>
      <button type="button" class="button accent" data-run-migration disabled>Import selected content</button>
    </footer>
  </dialog>

  <dialog id="inputDialog" class="dialog compact-dialog">
    <form id="inputDialogForm" class="editor-form">
      <header><h2 id="inputDialogTitle">Enter a value</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <label class="field"><span class="field-label" id="inputDialogLabel">Value</span><input id="inputDialogValue" autocomplete="off" required></label>
        <p class="hint" id="inputDialogHint" hidden></p>
      </div>
      <footer class="dialog-foot">
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" id="inputDialogSubmit">Save</button>
      </footer>
    </form>
  </dialog>

  <dialog id="choiceDialog" class="dialog compact-dialog">
    <form id="choiceDialogForm" class="editor-form">
      <header><h2 id="choiceDialogTitle">Choose</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <label class="field"><span class="field-label" id="choiceDialogLabel">Choice</span><select id="choiceDialogValue"></select></label>
        <p class="hint" id="choiceDialogHint" hidden></p>
      </div>
      <footer class="dialog-foot">
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" id="choiceDialogSubmit">Save</button>
      </footer>
    </form>
  </dialog>

  <dialog id="arrangementDialog" class="dialog">
    <form id="arrangementForm" class="editor-form">
      <header><h2 id="arrangementTitle">Song order</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first">The order the band sings the sections in, for this service only. Click a section to add it, or type codes such as <b>V1 C V2 C B C</b>. Leave it empty to use the song's own order.</p>
        <div class="section-chips" id="arrangementSections"></div>
        <label class="field"><span class="field-label">Order</span><input name="order" autocomplete="off" spellcheck="false" placeholder="V1 C V2 C B C"></label>
        <p class="hint" id="arrangementPreview"></p>
        <label class="field"><span class="field-label">Band plays in (chords on the stage display and chord charts)</span>
          <select name="key"><option value="">The song's own key</option>${['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].map(key => `<option>${key}</option>`).join('')}</select>
        </label>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button" data-arrangement-clear>Clear the order</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent">Save</button>
      </footer>
    </form>
  </dialog>

  <dialog id="printDialog" class="dialog">
    <header><h2>Print or save as PDF</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">For the team, from the service that is open now.</p>
      <div class="print-choices">
        <label class="radio"><input type="radio" name="sheet" value="run" checked><span><b>Run sheet</b> — every item in order, with times and team notes</span></label>
        <label class="radio"><input type="radio" name="sheet" value="lyrics"><span><b>Lyric sheets</b> — the words of every song, one song per page</span></label>
        <label class="radio"><input type="radio" name="sheet" value="chords"><span><b>Chord charts</b> — chords above the words, in the key the band plays this service</span></label>
      </div>
      <p class="hint" id="printStatus"></p>
    </div>
    <footer class="dialog-foot">
      <span class="spacer"></span>
      <button type="button" class="button" data-close>Close</button>
      <button type="button" class="button" data-print-now>Print…</button>
      ${desktop?.isDesktop ? '<button type="button" class="button accent" data-print-pdf>Save as PDF…</button>' : ''}
    </footer>
  </dialog>

  <dialog id="usageDialog" class="dialog wide">
    <header><h2>Song usage report</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">Every song shown on the projector is counted once per day. Use this for your CCLI copy report (CCLI asks for six-month periods).</p>
      <div class="row two"><label class="field"><span class="field-label">From</span><input type="date" id="usageFrom"></label><label class="field"><span class="field-label">To</span><input type="date" id="usageTo"></label></div>
      <div class="usage-table" id="usageTable"></div>
    </div>
    <footer class="dialog-foot">
      <span class="summary-status" id="usageStatus"></span>
      <span class="spacer"></span>
      <button type="button" class="button" data-usage-csv>Save as spreadsheet (CSV)</button>
      <button type="button" class="button" data-usage-print>Print…</button>
      ${desktop?.isDesktop ? '<button type="button" class="button accent" data-usage-pdf>Save as PDF…</button>' : ''}
    </footer>
  </dialog>

  <dialog id="voiceLogDialog" class="dialog wide">
    <header><h2>Detection log</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">Every reference VerseLuma heard while listening: how sure it was, what it did, and why. Unsure references go to preview only; very unsure ones are ignored (click Show beside one to use it anyway).</p>
      <pre class="summary-text voice-log-text" data-voice-log-text></pre>
    </div>
    <footer class="dialog-foot"><span class="spacer"></span><button type="button" class="button" data-voice-log-copy>Copy</button><button type="button" class="button accent" data-close>Close</button></footer>
  </dialog>

  <div class="toast" id="toast" role="status" hidden></div>

  <dialog id="alertDialog" class="dialog">
    <form method="dialog" class="editor-form">
      <header><h2>Alert</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first">Scrolls along the bottom of the projector without interrupting what is on screen — even a black screen.</p>
        <div class="announcement-library" id="announcementLibrary"></div>
        <input type="hidden" name="announcementId">
        <label class="field"><span class="field-label">Saved name</span><input name="title" maxlength="60" autocomplete="off" placeholder="e.g. Weekly welcome"></label>
        <label class="field"><span class="field-label">Message</span><textarea name="text" rows="3" maxlength="200" required placeholder="Type the alert, or pick one above"></textarea></label>
        <label class="field"><span class="field-label">Scroll</span>
          <select name="repeats"><option value="1">Once</option><option value="2" selected>Twice</option><option value="3">Three times</option><option value="0">Until I stop it</option></select>
        </label>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button danger" data-stop-alert>Stop the current alert</button>
        <button type="button" class="link-button danger" data-delete-announcement hidden>Delete saved</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-add-announcement-service>Add to service</button>
        <button type="button" class="button" data-save-announcement>Save</button>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" value="send">Show alert</button>
      </footer>
    </form>
  </dialog>

  <dialog id="countdownDialog" class="dialog">
    <form method="dialog" class="editor-form">
      <header><h2>Countdown</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first">Fills the projector with a countdown over the current background. Press <kbd>C</kbd> or <kbd>B</kbd>, or stop it here, to leave it.</p>
        <div class="countdown-choice">
          <label class="radio"><input type="radio" name="kind" value="for" checked><span>Count down for</span><input type="number" name="minutes" min="1" max="180" value="5" aria-label="Minutes"><span>minutes</span></label>
          <label class="radio"><input type="radio" name="kind" value="until"><span>Count down to</span><input type="time" name="until" value="10:00" aria-label="Time"></label>
        </div>
        <label class="field"><span class="field-label">Words above the time</span><input name="label" maxlength="60" value="Service begins in" autocomplete="off"></label>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button danger" data-stop-countdown>Stop the countdown</button>
        <span class="spacer"></span>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button accent" value="start">Start countdown</button>
      </footer>
    </form>
  </dialog>

  <dialog id="stageDialog" class="dialog">
    <header><h2>Stage display</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">The stage display faces the pastor and singers: the live slide in large print, what comes next, the time, a sermon timer and your messages.</p>
      <div class="stage-open-row"><span id="stageDialogStatus">The stage display is off.</span><button type="button" class="button" data-toggle-stage>Open stage display</button></div>
      <div class="row stage-layout-row"><label class="field"><span class="field-label">Stage layout (when an item has no layout of its own)</span><select id="stageLayoutDefault"></select></label><button type="button" class="button" data-edit-layouts>Edit layouts…</button></div>
      <h3 class="dialog-section">Message to the pastor</h3>
      <div class="template-list" id="stageMessageTemplates"></div>
      <div class="template-list recent-messages" id="stageMessageHistory"></div>
      <div class="row"><input id="stageMessageInput" maxlength="80" placeholder="Or type a message" autocomplete="off"><button type="button" class="button accent" data-send-message>Send</button></div>
      <button type="button" class="link-button" data-save-message>Save this message for later</button>
      <label class="switch"><input type="checkbox" id="stageMessageFull"><span></span>Take over the full stage display</label>
      <button type="button" class="link-button danger" data-clear-message>Clear the message</button>
      <h3 class="dialog-section">For the band</h3>
      <div class="row chords-row">
        <label class="switch"><input type="checkbox" id="stageChordsToggle"><span></span>Show chords above the words</label>
        <label class="inline-number">Play in <select id="stageKey"><option value="">the written key</option>${['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].map(key => `<option>${key}</option>`).join('')}</select></label>
      </div>
      <h3 class="dialog-section">Sermon timer</h3>
      <div class="row timer-row"><label class="inline-number"><input type="number" id="sermonMinutes" min="1" max="240" value="30"> minutes</label>
        <button type="button" class="button" data-timer="countdown">Count down</button>
        <button type="button" class="button" data-timer="elapsed">Count up</button>
        <button type="button" class="link-button danger" data-timer="stop">Stop</button>
      </div>
      <label class="switch"><input type="checkbox" id="stageTimerFull"><span></span>Show the timer full screen on the stage display</label>
      <h3 class="dialog-section">Notes for the whole service</h3>
      <label class="field"><span class="field-label">Shown in the stage display's notes box, under any notes for the item that is live</span><textarea id="stageGeneralNotes" rows="3" maxlength="2000" placeholder="e.g. Communion after the sermon; choir sings the closing song"></textarea></label>
    </div>
  </dialog>

  <dialog id="itemOptionsDialog" class="dialog">
    <form class="editor-form">
      <header><h2>Item options · <span data-item-title></span></h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <label class="field"><span class="field-label">Look on the projector</span><select name="lookId"></select></label>
        <label class="field"><span class="field-label">Stage display layout</span><select name="stageLayoutId"></select></label>
        <label class="field"><span class="field-label">Stage notes — seen only on the stage display while this item is live</span><textarea name="stageNotes" rows="4" maxlength="2000" placeholder="Cues for the pastor, singers or band"></textarea></label>
        <label class="switch"><input type="checkbox" name="stageOnly"><span></span>Stage display only — a private slide the congregation does not see</label>
        <label class="switch"><input type="checkbox" name="streamOnly"><span></span>Livestream only — on the stream, not on the projector</label>
        <label class="field"><span class="field-label">Lower-third design on the livestream</span><select name="streamTemplate"></select></label>
      </div>
      <footer class="dialog-foot"><span class="spacer"></span><button type="button" class="button" data-close>Cancel</button><button type="submit" class="button accent">Save</button></footer>
    </form>
  </dialog>

  <dialog id="screensDialog" class="dialog">
    <header><h2>Screens</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">Choose where the projector and the stage display appear. “Automatic” uses the first extra screen for the projector and the next one for the stage display.</p>
      <label class="field"><span class="field-label">Projector</span><select id="projectorScreen"></select></label>
      <label class="field"><span class="field-label">Stage display</span><select id="stageScreen"></select></label>
      <p class="hint" id="screensSummary"></p>
      ${desktop?.isDesktop ? `<h3 class="dialog-section">Livestream</h3>
      <p class="hint">The livestream lower third has its own designs, themes, motion, name titles and a transparent Browser source for OBS or vMix.</p>
      <button type="button" class="button" data-open-lower-thirds>Lower thirds…</button>` : ''}
    </div>
      <details class="broadcast-setup"><summary>Connect OBS, vMix or NDI</summary><div class="broadcast-setup-body"><p><b>OBS:</b> Add Window Capture, choose VerseLuma Livestream, then add a Chroma Key filter matching the key colour.</p><p><b>vMix:</b> Add Input → NDI / Desktop Capture → Local Desktop Capture, choose the VerseLuma Livestream window, then apply Colour Key.</p><p><b>NDI:</b> With NDI Tools installed, use Screen Capture to publish the display containing this window as an NDI source. In OBS add a DistroAV NDI Source; in vMix choose Add Input → NDI and select that source. Better: VerseLuma sends its own transparent NDI source — open Lower thirds → Output → NDI and press Start NDI (needs the NDI Runtime).</p></div></details>
    <footer class="dialog-foot">
      <button type="button" class="button" data-identify>Identify screens</button>
      <span class="spacer"></span>
      ${desktop?.isDesktop ? '<button type="button" class="button" data-toggle-stream>Open livestream window</button>' : ''}
      <button type="button" class="button" data-open-stage-here>Open stage display</button>
      <button type="button" class="button accent" data-open-projector-here>Open projector</button>
    </footer>
  </dialog>

  <dialog id="shortcutsDialog" class="dialog">
    <header><h2>Help & updates</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <section class="update-panel">
      <div>
        <h3>VerseLuma updates</h3>
        <p data-app-version>Installed version unavailable</p>
        <p class="update-status" data-update-status>Check when you have internet access, or use Microsoft Store → Library → Get updates.</p>
      </div>
      <div class="update-actions">
        <button type="button" class="button" data-check-updates>Check for updates</button>
        <button type="button" class="button accent" data-open-update hidden>Open update</button>
      </div>
      <pre class="update-notes" data-update-notes hidden></pre>
    </section>
    <h3 class="shortcut-heading">Keyboard shortcuts</h3>
    <dl>${SHORTCUTS.map(item => `<div><dt>${kbd(item.keys)}</dt><dd>${item.label}</dd></div>`).join('')}</dl>
    <p class="hint">Shortcuts also work while the projector window is selected.</p>
  </dialog>`
}
