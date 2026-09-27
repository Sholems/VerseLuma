import {
  DEFAULT_TRANSLATION, findPassage, forgetTranslation, getChapter, isTranslationLoaded, listTranslations, loadTranslation, neighbouringVerses,
  registerImportedTranslations, translationInfo
} from './bible.js'
import { createScripturePanel } from './scripture-panel.js'
import { openOutput, sendToOutput, onOutputControl } from './presenter.js'
import {
  AUDIO_INPUT_STORAGE_KEY,
  AudioInputMonitor,
  chooseAudioInput,
  getAudioErrorMessage
} from './audio-input.js'
import { OfflineRecognitionController } from './offline-recognition.js'
import { TranscriptDetector, findCompleteReference } from './transcript-detector.js'
import { FollowRecognizer, VoskRecognitionController, loadVoskModel } from './vosk-recognition.js'
import { Follower, slideWords, textWords } from './follow.js'
import { ShowController, givingItem, loopItem, pointsItem, scriptureItem, songItem, textItem } from './show-controller.js'
import { firstLine, normalizeSong, songFromText, songSlides } from './songs.js'
import { givingEntry, moveItem, newService, normalizeServices, pointsEntry, scriptureEntry, songEntry, textEntry } from './service.js'
import { dayKey, formatDay, logPassage, summaryText } from './sermon-log.js'
import { RUNNING_KEY, SESSION_KEY, describeRecovery, shouldRecover } from './session.js'
import { createSongsPanel } from './songs-panel.js'
import { createServicePanel } from './service-panel.js'
import { readStore, writeStore } from './storage.js'
import { alertDuration, formatDuration, nextClockTime, remaining } from './timers.js'
import { buildStageFeed, slideSummary } from './stage-feed.js'
import { qrSvg } from './qr.js'
import { describeMedia, mediaItem, mediaUrl, renderPdfPages } from './media.js'
import { createStage } from './stage.js'
import { createDesignPanel } from './design-panel.js'
import { SHORTCUTS, shortcutAction } from './shortcuts.js'
import { mediaBackground, normalizeStyle, resolveBackground } from './look.js'

const desktop = window.spokenWordDesktop
const STYLE_STORAGE_KEY = 'spoken-word-style'
const RECENT_STORAGE_KEY = 'spoken-word-recent'
const TRANSLATION_STORAGE_KEY = 'spoken-word-translation'

function readStoredRecent() {
  try {
    const entries = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY))
    return Array.isArray(entries) ? entries.filter(entry => entry?.parsed?.reference).slice(0, 12) : []
  } catch { return [] }
}

function readStoredStyle() {
  try { return JSON.parse(localStorage.getItem(STYLE_STORAGE_KEY)) } catch { return null }
}

const style = normalizeStyle(readStoredStyle(), { legacyTheme: localStorage.getItem('spoken-word-theme') })

const state = {
  listening: false,
  recognition: null,
  speech: null,
  engine: localStorage.getItem('spoken-word-engine') === 'whisper' ? 'whisper' : 'vosk',
  detector: new TranscriptDetector(),
  transcript: '',
  style,
  translation: localStorage.getItem(TRANSLATION_STORAGE_KEY) || DEFAULT_TRANSLATION,
  recent: readStoredRecent(),
  songs: [],
  services: normalizeServices(null),
  previewEntryId: null,
  liveEntryId: null,
  mediaBackgrounds: [],
  autoMode: localStorage.getItem('spoken-word-auto') || 'confirm',
  countdownTimer: null,
  countdown: 0,
  churchName: localStorage.getItem('spoken-word-church') || 'SPOKEN WORD',
  projectorOpen: false,
  audio: new AudioInputMonitor(),
  audioDevices: [],
  audioConnected: false,
  audioPurpose: null,
  alert: null,
  countdown: null,
  stageOpen: false,
  stageMessage: null,
  stageTimer: null,
  screens: readScreens(),
  history: {},
  sharing: false,
  followEnabled: localStorage.getItem('spoken-word-follow') === '1',
  stageChords: { show: false, key: '' },
  videoKey: null,
  videoPlaying: false,
  videoCommand: null,
  loop: null,
  liveOrigin: 0,
  restoring: false
}

const icon = paths => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
const ICONS = {
  bell: icon('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  timer: icon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M10 2h4"/>'),
  message: icon('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  screens: icon('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>'),
  phone: icon('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>')
}

const kbd = keys => keys.map(key => `<kbd>${key}</kbd>`).join('')

document.querySelector('#app').innerHTML = `
  <header class="topbar">
    <div class="brand"><span class="brand-mark" aria-hidden="true"></span><div><strong>Spoken Word</strong><small>Scripture presenter</small></div></div>
    <div class="topbar-status" role="status">
      <button type="button" class="status-item" id="projectorStatusItem" title="Screens"><span class="status-dot" id="projectorDot"></span><span id="outputStatus">Projector closed</span></button>
      ${desktop?.isDesktop ? '<button type="button" class="status-item" id="stageStatusItem" title="Stage display"><span class="status-dot" id="stageDot"></span><span id="stageStatus">Stage display off</span></button>' : ''}
      <span class="live-chips" id="liveChips"></span>
    </div>
    <div class="topbar-actions">
      <div class="tool-group" role="group" aria-label="Live tools">
        <button id="alertButton" class="tool-button" type="button" title="Scroll an alert along the bottom of the projector">${ICONS.bell}<span>Alert</span></button>
        <button id="countdownButton" class="tool-button" type="button" title="Show a countdown on the projector">${ICONS.timer}<span>Countdown</span></button>
        ${desktop?.isDesktop ? `<button id="stageButton" class="tool-button" type="button" title="Stage display, messages and sermon timer">${ICONS.message}<span>Stage</span></button>
        <button id="screensButton" class="tool-button" type="button" title="Choose which screen shows what">${ICONS.screens}<span>Screens</span></button>
        <button id="phoneButton" class="tool-button" type="button" title="Phones, remote control and livestream caption">${ICONS.phone}<span>Phones</span></button>` : ''}
      </div>
      <button id="shortcutsButton" class="icon-button" type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">?</button>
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
        </section>

        <details class="group collapsible" id="audioSettings">
          <summary><h3>Audio input</h3><span class="meter-mini" aria-hidden="true"><i id="audioLevelMini"></i></span></summary>
          <p id="audioStatus" class="hint">Choose where the pastor's sound enters this computer.</p>
          <div class="row">
            <select id="audioInput" aria-label="Audio input device"><option value="">Finding audio inputs…</option></select>
            <button id="testAudio" class="button" type="button">Test</button>
          </div>
          <div class="meter-row"><span class="field-label">Level</span><div id="audioMeter" class="audio-meter" role="meter" aria-label="Audio input level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="audioLevel"></i></div><button id="refreshAudio" class="link-button" type="button">Refresh</button></div>
          ${desktop?.isDesktop ? '<label class="field"><span class="field-label">Recognition engine</span><select id="engine"><option value="vosk">Bible words only (recommended)</option><option value="whisper">Full transcript (slower, less accurate)</option></select></label>' : ''}
        </details>

        <section class="group">
          <label class="field"><span class="field-label">When a passage is detected</span>
            <select id="autoMode"><option value="confirm">Wait for me to send it live</option><option value="countdown">Send live after 5 seconds</option><option value="automatic">Send live immediately</option></select>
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
          </header>
          <div class="screen" id="previewScreen"></div>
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
        <header class="slides-head"><h3>Slides</h3><span class="hint">Click to preview · double-click to go live · <kbd>←</kbd><kbd>→</kbd> step the projector</span></header>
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
          <label class="field lyrics-field"><span class="field-label">Lyrics</span><textarea name="lyrics" spellcheck="false" placeholder="Verse 1&#10;Amazing grace how sweet the sound&#10;That saved a wretch like me&#10;&#10;Chorus&#10;My chains are gone&#10;I've been set free&#10;&#10;Verse 2&#10;…&#10;&#10;Chorus"></textarea></label>
        </div>
        <aside class="editor-help">
          <h3>Writing lyrics</h3>
          <ul>
            <li>Start a section with a label on its own line: <b>Verse 1</b>, <b>Chorus</b>, <b>Pre-Chorus</b>, <b>Bridge</b>, <b>Tag</b> or <b>Ending</b>.</li>
            <li>Leave a blank line to start a new slide.</li>
            <li>Type a label again on its own, such as <b>Chorus</b>, to repeat that section there.</li>
            <li>Long sections are split into slides of up to six lines.</li>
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
        <label class="field"><span class="field-label" data-title-label>Heading</span><input name="title" maxlength="80" autocomplete="off"></label>
        <label class="field"><span class="field-label" data-body-label>Text</span><textarea name="body" rows="8"></textarea></label>
        <label class="field" data-qr-field hidden><span class="field-label">QR code (payment link or details to scan) — optional</span><input name="qr" maxlength="300" autocomplete="off" placeholder="https://…"></label>
      </div>
      <footer class="dialog-foot">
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
          <p class="share-pin">PIN <b id="remotePin">––––</b></p>
        </section>
        <section class="share-card">
          <h3>Livestream caption</h3>
          <p>In OBS or vMix, add a <b>Browser</b> source with this address at 1920 × 1080. It shows the live scripture or lyrics as a caption over the video.</p>
          <code data-url="overlay"></code>
          <p class="hint">Add <code>?position=top</code> for the top of the screen, or <code>?theme=light</code> for a light caption.</p>
          <button type="button" class="button" data-copy-overlay>Copy address</button>
        </section>
      </div>
    </div>
  </dialog>

  <div class="toast" id="toast" role="status" hidden></div>

  <dialog id="alertDialog" class="dialog">
    <form method="dialog" class="editor-form">
      <header><h2>Alert</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
      <div class="editor-fields padded">
        <p class="hint first">Scrolls along the bottom of the projector without interrupting what is on screen — even a black screen.</p>
        <div class="template-list">
          <button type="button" class="template" data-template="Parent of child number ___, please come to the children's church.">Nursery / children</button>
          <button type="button" class="template" data-template="The owner of vehicle ___, please move it. It is blocking the entrance.">Vehicle</button>
          <button type="button" class="template" data-template="Ushers, please come to the front.">Ushers</button>
          <button type="button" class="template" data-template="Welcome! Kindly switch your phones to silent.">Phones</button>
        </div>
        <label class="field"><span class="field-label">Message</span><textarea name="text" rows="3" maxlength="200" required placeholder="Type the alert, or pick one above"></textarea></label>
        <label class="field"><span class="field-label">Scroll</span>
          <select name="repeats"><option value="1">Once</option><option value="2" selected>Twice</option><option value="3">Three times</option><option value="0">Until I stop it</option></select>
        </label>
      </div>
      <footer class="dialog-foot">
        <button type="button" class="link-button danger" data-stop-alert>Stop the current alert</button>
        <span class="spacer"></span>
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
      <h3 class="dialog-section">Message to the pastor</h3>
      <div class="template-list">
        <button type="button" class="template" data-message="5 minutes left">5 minutes left</button>
        <button type="button" class="template" data-message="2 minutes left">2 minutes left</button>
        <button type="button" class="template" data-message="Please wrap up">Please wrap up</button>
        <button type="button" class="template" data-message="Time is up">Time is up</button>
        <button type="button" class="template" data-message="Please speak up">Speak up</button>
      </div>
      <div class="row"><input id="stageMessageInput" maxlength="80" placeholder="Or type a message" autocomplete="off"><button type="button" class="button accent" data-send-message>Send</button></div>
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
    </div>
  </dialog>

  <dialog id="screensDialog" class="dialog">
    <header><h2>Screens</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="editor-fields padded">
      <p class="hint first">Choose where the projector and the stage display appear. “Automatic” uses the first extra screen for the projector and the next one for the stage display.</p>
      <label class="field"><span class="field-label">Projector</span><select id="projectorScreen"></select></label>
      <label class="field"><span class="field-label">Stage display</span><select id="stageScreen"></select></label>
      <p class="hint" id="screensSummary"></p>
    </div>
    <footer class="dialog-foot">
      <button type="button" class="button" data-identify>Identify screens</button>
      <span class="spacer"></span>
      <button type="button" class="button" data-open-stage-here>Open stage display</button>
      <button type="button" class="button accent" data-open-projector-here>Open projector</button>
    </footer>
  </dialog>

  <dialog id="shortcutsDialog" class="dialog">
    <header><h2>Keyboard shortcuts</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <dl>${SHORTCUTS.map(item => `<div><dt>${kbd(item.keys)}</dt><dd>${item.label}</dd></div>`).join('')}</dl>
    <p class="hint">Shortcuts also work while the projector window is selected.</p>
  </dialog>
`

const $ = selector => document.querySelector(selector)
const ui = {
  listenButton: $('#listenButton'), listenBadge: $('#listenBadge'), transcript: $('#transcript'),
  detectedReference: $('#detectedReference'), liveReference: $('#liveReference'),
  previewMeta: $('#previewMeta'), liveMeta: $('#liveMeta'), liveTally: $('#liveTally'),
  displayButton: $('#displayButton'), countdown: $('#countdown'), autoMode: $('#autoMode'),
  audioInput: $('#audioInput'), audioStatus: $('#audioStatus'), audioLevel: $('#audioLevel'), audioLevelMini: $('#audioLevelMini'),
  audioMeter: $('#audioMeter'), testAudio: $('#testAudio'), refreshAudio: $('#refreshAudio'),
  slideStrip: $('#slideStrip'), outputStatus: $('#outputStatus'), projectorDot: $('#projectorDot'),
  engine: $('#engine'), shortcutsDialog: $('#shortcutsDialog'), versionsDialog: $('#versionsDialog'), alertDialog: $('#alertDialog'), countdownDialog: $('#countdownDialog'), loopDialog: $('#loopDialog'), summaryDialog: $('#summaryDialog'), phoneDialog: $('#phoneDialog'),
  stageDialog: $('#stageDialog'), screensDialog: $('#screensDialog'), songDialog: $('#songDialog'), textDialog: $('#textDialog'), addToService: $('#addToService')
}
ui.autoMode.value = state.autoMode
if (ui.engine) ui.engine.value = state.engine

const previewStage = createStage($('#previewScreen'), { aspect: 16 / 9, playVideo: false })
const liveStage = createStage($('#liveScreen'), { aspect: 16 / 9, playVideo: false })

// ——— Preview and live ———

const show = new ShowController({
  versesPerSlide: state.style.versesPerSlide,
  onChange: change => refreshShow(change),
  readOn: (item, direction) => neighbouringVerses(item.parsed, direction, 1, item.translation),
  parallel: (parsed, translation, numbers) => parallelVerses(parsed, translation, numbers)
})

// The second version shown beside scripture, when one is chosen in Design and it differs from the passage's own.
function parallelVerses(parsed, translation, numbers) {
  const second = state.style.secondVersion
  if (!second || second === translation || !isTranslationLoaded(second)) return null
  const verses = getChapter(parsed.book, parsed.chapter, second).filter(verse => numbers.includes(verse.number))
  return { abbreviation: translationInfo(second).abbreviation, verses }
}

function currentBackground() {
  return resolveBackground(state.style.backgroundId, state.mediaBackgrounds)
}

function payloadFor(mode, slide, translation) {
  return {
    mode,
    slide: slide ? { ...slide, translation: slide.kind === 'scripture' ? translationInfo(translation).abbreviation : undefined } : null,
    style: state.style,
    background: currentBackground(),
    churchName: state.churchName,
    alert: state.alert,
    countdown: state.countdown,
    corner: state.loop?.corner && show.live?.key === state.loop.key ? state.loop.corner : null,
    video: state.videoCommand
  }
}

function previewReference() {
  return show.preview?.parsed.reference
}

function slideCountLabel(item) {
  return item && item.slides.length > 1 ? `Slide ${item.index + 1} of ${item.slides.length}` : ''
}

// The Songs and Service panels are created further down; refreshShow may run before then.
let songsPanel = null
let servicePanel = null

function slideTitle(slide) {
  return slide.kind === 'scripture' ? slide.reference : slide.label
}

function slideText(slide) {
  if (slide.kind === 'lyrics') return slide.lines.map(escapeHtml).join('<br>')
  if (slide.kind === 'text' || slide.kind === 'giving') return escapeHtml(slide.body).replace(/\n/g, '<br>')
  if (slide.kind === 'points') {
    return slide.points.map((point, index) => `${index + 1}. ${point.parts.map(part => part.blank && !point.revealed ? '_____' : escapeHtml(part.text)).join('')}`).join('<br>')
  }
  if (slide.kind === 'image' || slide.kind === 'video') return `<img class="slide-thumb" src="${slide.url}" alt="" onerror="this.remove()">${slide.kind === 'video' ? '<em>Video</em>' : ''}`
  return slide.verses.map(verse => `<sup>${verse.number}</sup>${escapeHtml(verse.text)}`).join(' ')
}

function itemHeading(item) {
  if (!item) return ''
  return item.kind === 'scripture' ? `${item.parsed.reference} · ${translationInfo(item.translation).abbreviation}` : item.title
}

function renderSlideStrip() {
  const item = show.preview
  if (!item) return
  const liveIndex = show.previewIsLive() && show.mode === 'content' ? show.live.index : -1
  ui.slideStrip.innerHTML = item.slides.map(slide => {
    const classes = ['slide-card', `kind-${slide.kind}`, slide.index === item.index ? 'selected' : '', slide.index === liveIndex ? 'on-air' : ''].filter(Boolean).join(' ')
    return `<button type="button" class="${classes}" data-slide="${slide.index}" aria-label="${escapeHtml(slideTitle(slide))}">
      <span class="slide-card-head"><b>${slide.index + 1}</b><span>${escapeHtml(slideTitle(slide))}</span>${slide.index === liveIndex ? '<i>Live</i>' : ''}</span>
      <span class="slide-card-text">${slideText(slide)}</span>
    </button>`
  }).join('')
  ui.slideStrip.querySelector('.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function refreshShow(change) {
  if (change === 'preview' || change === 'live') {
    const slide = show.previewSlide
    previewStage.render({ ...payloadFor(slide ? 'content' : 'clear', slide, show.preview?.translation), alert: null })
    ui.detectedReference.textContent = show.preview ? itemHeading(show.preview) : 'Nothing on preview'
    ui.previewMeta.textContent = slideCountLabel(show.preview)
    ui.displayButton.disabled = !show.preview
    ui.addToService.disabled = !show.preview
    renderSlideStrip()
    servicePanel?.render()
    songsPanel?.render()
    saveSession()
  }
  if (change === 'live') {
    updateVideoControls()
    updateFollow()
    const payload = payloadFor(show.mode, show.mode === 'content' ? show.liveSlide : null, show.live?.translation)
    liveStage.render(payload)
    sendToOutput(payload)
    sendStage()
    const labels = { black: 'Black screen', clear: 'Background only', logo: 'Logo screen', countdown: 'Countdown' }
    const liveSlide = show.liveSlide
    ui.liveReference.textContent = show.mode !== 'content' ? labels[show.mode]
      : liveSlide.kind === 'scripture' ? liveSlide.reference
        : liveSlide.label && liveSlide.label !== show.live.title ? `${show.live.title} — ${liveSlide.label}` : show.live.title
    ui.liveMeta.textContent = show.mode === 'content' ? slideCountLabel(show.live) : ''
    ui.liveTally.classList.toggle('on-air', show.mode === 'content')
    for (const button of document.querySelectorAll('.mode-button')) button.classList.toggle('active', button.dataset.mode === show.mode)
    $('#previousSlide').disabled = !show.live || show.live.index === 0
    $('#nextSlide').disabled = !show.live || (show.live.kind !== 'scripture' && show.live.index >= show.live.slides.length - 1)
    // Sending anything else live ends the pre-service loop.
    if (state.loop && show.live?.key !== state.loop.key) stopLoop()
    logLiveScripture()
    saveSession()
    sendWeb()
  }
}

function showDetected(found, translation = state.translation) {
  if (!found) return false
  const { parsed, passage } = findPassage(found, translation)
  if (!passage.length) return false
  cancelCountdown()
  state.previewEntryId = null
  show.setScripture(parsed, passage, translation)
  if (state.autoMode === 'automatic') goLive()
  if (state.autoMode === 'countdown') startCountdown()
  return true
}

function detectFromSpeech(text) {
  const parsed = state.detector.push(text, show.preview?.parsed || show.live?.parsed)
  // Speech often repeats a reference; re-detecting it would restart the countdown or re-send the display.
  if (!parsed || findPassage(parsed, state.translation).parsed.reference === previewReference()) return false
  return showDetected(parsed)
}

function goLive(index) {
  cancelCountdown()
  state.liveOrigin = Date.now()
  if (!show.goLive(index)) return
  state.liveEntryId = state.previewEntryId
  if (show.live.kind === 'scripture') rememberRecent(show.live.parsed, show.live.translation)
  servicePanel.render()
  songsPanel.render()
}

function previewItem(item, entryId = null) {
  cancelCountdown()
  state.previewEntryId = entryId
  show.setPreview(item)
}

// ——— Songs ———

function saveSongs() {
  writeStore('songs', state.songs)
}

songsPanel = createSongsPanel($('[data-panel="songs"]'), {
  songs: () => state.songs,
  previewSongId: () => (show.preview?.kind === 'song' ? show.preview.songId : null),
  liveSongId: () => (show.mode === 'content' && show.live?.kind === 'song' ? show.live.songId : null),
  preview: song => previewItem(songItem(song)),
  goLive: song => {
    previewItem(songItem(song))
    goLive(0)
  },
  addToService: song => addToService(songEntry(song)),
  edit: song => openSongEditor(song),
  canImportEasyWorship: Boolean(desktop?.isDesktop),
  importEasyWorship: async () => {
    try {
      const found = await desktop.importEasyWorshipSongs()
      if (!found) return
      // Songs already in the library (same title and first line) are not added twice.
      const signature = song => `${song.title.toLowerCase()}|${firstLine(song).toLowerCase()}`
      const existing = new Set(state.songs.map(signature))
      const added = found.map(normalizeSong).filter(song => !existing.has(signature(song)) && existing.add(signature(song)))
      state.songs = [...state.songs, ...added]
      saveSongs()
      songsPanel.render()
      showToast(`Imported ${added.length} song${added.length === 1 ? '' : 's'} from EasyWorship${found.length > added.length ? ` (${found.length - added.length} already in the library)` : ''}.`)
    } catch (error) {
      window.alert(error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  },
  importFiles: files => {
    const imported = files.map(({ name, text }) => songFromText(text, name)).filter(song => song.lyrics)
    state.songs = [...state.songs, ...imported]
    saveSongs()
    songsPanel.render()
    const skipped = files.length - imported.length
    window.alert(`Imported ${imported.length} song${imported.length === 1 ? '' : 's'}.${skipped ? ` ${skipped} file${skipped === 1 ? ' had' : 's had'} no lyrics.` : ''}`)
  }
})

let editingSongId = null
const songForm = ui.songDialog.querySelector('form')

function updateSlideCount() {
  const count = songSlides({ lyrics: songForm.elements.lyrics.value }).length
  ui.songDialog.querySelector('[data-slide-count]').textContent = count ? `${count} slide${count === 1 ? '' : 's'}` : 'No slides yet'
}

function openSongEditor(song) {
  editingSongId = song?.id || null
  ui.songDialog.querySelector('[data-song-heading]').textContent = song ? 'Edit song' : 'New song'
  ui.songDialog.querySelector('[data-delete-song]').hidden = !song
  for (const field of ['title', 'author', 'copyright', 'ccli', 'key', 'lyrics']) songForm.elements[field].value = song?.[field] || ''
  updateSlideCount()
  ui.songDialog.showModal()
  songForm.elements.title.focus()
}

songForm.elements.lyrics.addEventListener('input', updateSlideCount)
songForm.addEventListener('submit', () => {
  const values = Object.fromEntries(['title', 'author', 'copyright', 'ccli', 'key', 'lyrics'].map(field => [field, songForm.elements[field].value]))
  const song = normalizeSong({ ...values, id: editingSongId || undefined, updatedAt: new Date().toISOString() })
  state.songs = editingSongId ? state.songs.map(entry => (entry.id === song.id ? song : entry)) : [...state.songs, song]
  saveSongs()
  show.refreshItem(item => item.kind === 'song' && item.songId === song.id, () => songItem(song))
  if (!editingSongId) previewItem(songItem(song))
  songsPanel.render()
  servicePanel.render()
})
ui.songDialog.querySelector('[data-delete-song]').addEventListener('click', () => {
  const song = state.songs.find(entry => entry.id === editingSongId)
  if (!song || !window.confirm(`Delete “${song.title}”? It will also disappear from any service that uses it.`)) return
  state.songs = state.songs.filter(entry => entry.id !== song.id)
  saveSongs()
  ui.songDialog.close()
  songsPanel.render()
  servicePanel.render()
})
for (const dialog of [ui.songDialog, ui.textDialog]) {
  for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())
}

// ——— Order of service ———

function currentService() {
  return state.services.services.find(service => service.id === state.services.currentId)
}

function saveServices() {
  currentService().updatedAt = new Date().toISOString()
  writeStore('services', state.services)
}

function updateService(change) {
  const service = currentService()
  change(service)
  saveServices()
  servicePanel.render()
}

function addToService(entry) {
  updateService(service => service.items.push(entry))
  flashTab('service')
}

function entryForPreview() {
  const item = show.preview
  if (!item || item.kind === 'loop') return null
  if (item.kind === 'song') {
    const song = state.songs.find(entry => entry.id === item.songId)
    return song ? songEntry(song) : null
  }
  const entry = entryForItem(item)
  return entry ? { ...entry, id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` } : null
}

async function itemForEntry(entry) {
  if (entry.type === 'song') {
    const song = state.songs.find(item => item.id === entry.songId)
    return song ? songItem(song) : null
  }
  if (entry.type === 'text') return { ...textItem(entry), entry }
  if (entry.type === 'points') return { ...pointsItem(entry), entry }
  if (entry.type === 'giving') return { ...givingItem(entry), entry }
  if (entry.type === 'media') return mediaItemForEntry(entry)
  await loadTranslation(entry.translation).catch(() => {})
  const translation = listTranslations().some(info => info.id === entry.translation) ? entry.translation : DEFAULT_TRANSLATION
  const { parsed, passage } = findPassage(entry.parsed, translation)
  if (!passage.length) return null
  return scriptureItem(parsed, passage, translation, show.versesPerSlide)
}

async function previewServiceItem(index) {
  const entry = currentService().items[index]
  if (!entry) return false
  const item = await itemForEntry(entry)
  if (!item) {
    window.alert(entry.type === 'song' ? 'This song is no longer in the song library.' : 'This passage could not be found.')
    return false
  }
  previewItem(item, entry.id)
  return true
}

function stepService(direction) {
  const items = currentService().items
  if (!items.length) return
  const current = items.findIndex(entry => entry.id === state.previewEntryId)
  const next = current === -1 ? (direction > 0 ? 0 : items.length - 1) : current + direction
  if (next >= 0 && next < items.length) previewServiceItem(next)
}

// ——— Text, sermon points and giving slides: one editor for all three ———

const ENTRY_EDITORS = {
  text: {
    heading: 'Text slide', titleLabel: 'Heading', titlePlaceholder: 'Announcements', bodyLabel: 'Text',
    bodyPlaceholder: 'Leave a blank line to start another slide.'
  },
  points: {
    heading: 'Sermon points', titleLabel: 'Title', titlePlaceholder: 'Three truths about grace', bodyLabel: 'Points — one per line',
    bodyPlaceholder: 'God loves you\nHe gave His [[only Son]]\nBelieve and live',
    help: 'Each line is a point, revealed one at a time as you press →. Put [[double brackets]] around words to show a blank first, then fill it in on the next press.'
  },
  giving: {
    heading: 'Giving slide', titleLabel: 'Heading', titlePlaceholder: 'Tithes & Offerings', bodyLabel: 'Account details',
    bodyPlaceholder: 'Bank: …\nAccount name: …\nAccount number: …',
    help: 'Shown with a large QR code if you add a payment link or details below.', qr: true
  }
}
const ENTRY_BUILDERS = { text: textEntry, points: pointsEntry, giving: givingEntry }

let editingEntry = { type: 'text', index: null }
const textForm = ui.textDialog.querySelector('form')

function openEntryEditor(type, index = null) {
  const config = ENTRY_EDITORS[type]
  const entry = index === null ? null : currentService().items[index]
  editingEntry = { type, index }
  ui.textDialog.querySelector('[data-entry-heading]').textContent = config.heading
  ui.textDialog.querySelector('[data-title-label]').textContent = config.titleLabel
  ui.textDialog.querySelector('[data-body-label]').textContent = config.bodyLabel
  const help = ui.textDialog.querySelector('[data-entry-help]')
  help.hidden = !config.help
  help.textContent = config.help || ''
  ui.textDialog.querySelector('[data-qr-field]').hidden = !config.qr
  textForm.elements.title.placeholder = config.titlePlaceholder
  textForm.elements.body.placeholder = config.bodyPlaceholder
  textForm.elements.title.value = entry?.title || (type === 'giving' ? 'Tithes & Offerings' : '')
  textForm.elements.body.value = entry?.body || ''
  textForm.elements.qr.value = entry?.qr || ''
  ui.textDialog.showModal()
  textForm.elements.title.focus()
}

textForm.addEventListener('submit', () => {
  const { type, index } = editingEntry
  const values = { title: textForm.elements.title.value, body: textForm.elements.body.value, qr: textForm.elements.qr.value }
  const fresh = ENTRY_BUILDERS[type](values)
  if (index === null) return addToService(fresh)
  updateService(service => { service.items[index] = { ...fresh, id: service.items[index].id } })
})

function describeEntry(entry) {
  if (entry.type === 'song') {
    const song = state.songs.find(item => item.id === entry.songId)
    return song ? { title: song.title, detail: song.author } : { title: entry.title || 'Missing song', detail: 'Not in the song library', missing: true }
  }
  if (entry.type === 'text') return { title: entry.title || 'Text slide', detail: entry.body.split('\n')[0] }
  if (entry.type === 'points') return { title: entry.title || 'Sermon points', detail: `${entry.body.split('\n').filter(Boolean).length} points` }
  if (entry.type === 'giving') return { title: entry.title || 'Giving', detail: entry.qr ? 'With QR code' : entry.body.split('\n')[0] }
  if (entry.type === 'media') return { title: entry.title, detail: mediaDetail(entry) }
  return { title: entry.parsed.reference, detail: translationInfo(entry.translation).abbreviation }
}

servicePanel = createServicePanel($('[data-panel="service"]'), {
  state: () => ({ service: currentService(), services: state.services.services }),
  previewEntryId: () => state.previewEntryId,
  liveEntryId: () => (show.mode === 'content' ? state.liveEntryId : null),
  describe: describeEntry,
  preview: index => previewServiceItem(index),
  goLive: async index => { if (await previewServiceItem(index)) goLive(0) },
  move: (from, to) => updateService(service => { service.items = moveItem(service.items, from, to) }),
  removeItem: index => updateService(service => { service.items.splice(index, 1) }),
  editEntry: index => openEntryEditor(currentService().items[index].type, index),
  newEntry: type => openEntryEditor(type),
  addMedia: () => openMediaImport(),
  openLoop: () => openLoopDialog(),
  openSummary: () => openSummary(),
  addPreview: () => {
    const entry = entryForPreview()
    if (entry) addToService(entry)
    else window.alert('Put a passage, song or slide on Preview first.')
  },
  rename: name => {
    currentService().name = name.trim() || 'Service'
    saveServices()
  },
  create: () => {
    const service = newService()
    state.services.services.unshift(service)
    state.services.currentId = service.id
    saveServices()
  },
  open: id => {
    state.services.currentId = id
    writeStore('services', state.services)
  },
  remove: () => {
    const service = currentService()
    if (!window.confirm(`Delete “${service.name}”? Its songs and passages stay in their libraries.`)) return
    state.services.services = state.services.services.filter(entry => entry.id !== service.id)
    state.services.currentId = state.services.services[0].id
    writeStore('services', state.services)
  }
})

function flashTab(name) {
  const tab = document.querySelector(`.tab[data-tab="${name}"]`)
  tab.classList.remove('flash')
  requestAnimationFrame(() => tab.classList.add('flash'))
}

ui.addToService.addEventListener('click', () => {
  const entry = entryForPreview()
  if (entry) addToService(entry)
})

// ——— Scripture finder, versions and recent passages ———

function saveRecent() {
  try { localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(state.recent)) } catch {}
}

function renderRecent() {
  scripture.setRecent(state.recent.map(entry => ({ reference: entry.parsed.reference, abbreviation: translationInfo(entry.translation).abbreviation })))
}

function rememberRecent(parsed, translation) {
  state.recent = [{ parsed, translation }, ...state.recent.filter(entry => entry.parsed.reference !== parsed.reference || entry.translation !== translation)].slice(0, 12)
  saveRecent()
  renderRecent()
}

function renderTranslations() {
  scripture.setTranslations(listTranslations(), state.translation, { canManage: Boolean(desktop?.isDesktop) })
  design?.setVersions(listTranslations())
}

async function changeTranslation(id) {
  const previous = state.translation
  try {
    ui.detectedReference.textContent = `Loading ${translationInfo(id).abbreviation}…`
    await loadTranslation(id)
  } catch (error) {
    window.alert(error.message)
    state.translation = previous
    renderTranslations()
    refreshShow('preview')
    return
  }
  state.translation = id
  localStorage.setItem(TRANSLATION_STORAGE_KEY, id)
  renderTranslations()
  scripture.refresh()
  // Show the passage on preview in the newly chosen version; what is live stays until it is sent again.
  if (show.preview) showDetected(show.preview.parsed, id)
  else refreshShow('preview')
}

const scripture = createScripturePanel($('#scripturePanel'), {
  translation: () => state.translation,
  currentPassage: () => show.preview?.parsed || show.live?.parsed,
  pick: parsed => {
    if (!showDetected(parsed)) scripture.showInvalid()
    return true
  },
  pickRecent: index => {
    const entry = state.recent[index]
    if (entry) loadTranslation(entry.translation).then(() => showDetected(entry.parsed, entry.translation)).catch(() => showDetected(entry.parsed))
  },
  clearRecent: () => {
    state.recent = []
    saveRecent()
    renderRecent()
  },
  changeTranslation,
  manageVersions: () => openVersionsDialog()
})

function renderVersionsDialog() {
  ui.versionsDialog.querySelector('.versions-list').innerHTML = listTranslations().map(info => `
    <div class="version-row" data-id="${escapeHtml(info.id)}">
      <span class="version-abbreviation">${escapeHtml(info.abbreviation)}</span>
      <span class="version-name"><strong>${escapeHtml(info.name)}</strong><small>${escapeHtml(info.license)}${info.verseCount ? ` · ${info.verseCount.toLocaleString()} verses` : ''}</small></span>
      ${info.bundled ? '<span class="pill">Built in</span>' : '<span class="version-actions"><button type="button" class="link-button" data-rename>Rename</button><button type="button" class="link-button danger" data-remove>Remove</button></span>'}
    </div>`).join('')
}

async function refreshImportedBibles() {
  if (!desktop?.isDesktop) return
  const entries = await desktop.listBibles()
  registerImportedTranslations(entries, id => desktop.loadBible(id))
  if (!listTranslations().some(info => info.id === state.translation)) state.translation = DEFAULT_TRANSLATION
  renderTranslations()
  renderVersionsDialog()
  renderRecent()
}

function openVersionsDialog() {
  renderVersionsDialog()
  ui.versionsDialog.showModal()
}

ui.versionsDialog.querySelector('[data-close]').addEventListener('click', () => ui.versionsDialog.close())
ui.versionsDialog.addEventListener('click', async event => {
  const row = event.target.closest('.version-row')
  try {
    if (event.target.closest('[data-import-bible]')) {
      const entry = await desktop.importBible()
      if (!entry) return
      await refreshImportedBibles()
      window.alert(`${entry.name} was added as ${entry.abbreviation} (${entry.verseCount.toLocaleString()} verses in ${entry.bookCount} books).`)
    } else if (row && event.target.closest('[data-rename]')) {
      const info = translationInfo(row.dataset.id)
      const abbreviation = window.prompt('Short name shown on screen (for example NKJV):', info.abbreviation)
      if (abbreviation === null) return
      const name = window.prompt('Full name:', info.name)
      if (name === null) return
      await desktop.renameBible(info.id, { abbreviation, name })
      await refreshImportedBibles()
      refreshShow('live')
    } else if (row && event.target.closest('[data-remove]')) {
      const info = translationInfo(row.dataset.id)
      if (!window.confirm(`Remove ${info.abbreviation} (${info.name}) from this computer?`)) return
      await desktop.removeBible(info.id)
      forgetTranslation(info.id)
      if (state.translation === info.id) await changeTranslation(DEFAULT_TRANSLATION)
      await refreshImportedBibles()
    }
  } catch (error) {
    window.alert(error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
  }
})

function startCountdown() {
  cancelCountdown()
  state.countdown = 5
  ui.countdown.hidden = false
  ui.countdown.textContent = `Going live in ${state.countdown} · click or Esc to cancel`
  state.countdownTimer = setInterval(() => {
    state.countdown--
    if (state.countdown <= 0) { goLive(); return }
    ui.countdown.textContent = `Going live in ${state.countdown} · click or Esc to cancel`
  }, 1000)
}

function cancelCountdown() {
  clearInterval(state.countdownTimer)
  state.countdownTimer = null
  ui.countdown.hidden = true
}

// ——— Design ———

function saveStyle() {
  try { localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify(state.style)) } catch {}
}

const design = createDesignPanel($('[data-panel="design"]'), {
  canImport: Boolean(desktop?.isDesktop),
  onStyle: async changes => {
    state.style = normalizeStyle({ ...state.style, ...changes })
    saveStyle()
    show.setVersesPerSlide(state.style.versesPerSlide)
    if ('secondVersion' in changes) {
      if (state.style.secondVersion) await loadTranslation(state.style.secondVersion).catch(() => {})
      show.rebuildScripture()
    }
    refreshShow('live')
    refreshShow('preview')
    design.update({ style: state.style })
  },
  onImport: async () => {
    const result = await desktop.importBackgrounds()
    setMediaBackgrounds(result.backgrounds)
    if (result.skipped.length) window.alert(`These files could not be added: ${result.skipped.join(', ')}`)
  },
  onRemove: async id => {
    setMediaBackgrounds(await desktop.removeBackground(id))
    if (state.style.backgroundId === id) state.style = normalizeStyle({ ...state.style, backgroundId: 'midnight' })
    saveStyle()
    refreshShow('live')
    refreshShow('preview')
    design.update({ style: state.style })
  },
  onChurchName: value => {
    state.churchName = value.trim() || 'SPOKEN WORD'
    localStorage.setItem('spoken-word-church', state.churchName)
    if (show.mode === 'logo') refreshShow('live')
  }
})

function setMediaBackgrounds(entries) {
  state.mediaBackgrounds = entries.map(entry => mediaBackground({ ...entry, url: `sw-media://backgrounds/${entry.file}` }))
  design.update({ style: state.style, backgrounds: state.mediaBackgrounds })
}

design.update({ style: state.style, backgrounds: state.mediaBackgrounds, churchName: state.churchName })

// ——— Speech recognition ———

function setupRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SpeechRecognition) return null
  const recognition = new SpeechRecognition()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.lang = 'en-NG'
  recognition.onresult = event => {
    let interim = ''
    let finalText = ''
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const words = event.results[i][0].transcript
      if (event.results[i].isFinal) finalText += words
      else interim += words
    }
    state.transcript = `${state.transcript} ${finalText}`.trim().slice(-700)
    ui.transcript.textContent = `${state.transcript} ${interim}`.trim()
    if (finalText) detectFromSpeech(finalText)
  }
  recognition.onerror = event => {
    if (event.error !== 'no-speech') {
      setListening(false, `Microphone error: ${event.error}`)
      stopAudioInput()
    }
  }
  recognition.onend = () => { if (state.listening) recognition.start() }
  return recognition
}

function showTranscript(partial = '') {
  ui.transcript.textContent = `${state.transcript} ${partial}`.trim() || 'Listening for Bible references…'
}

async function setupVoskRecognition() {
  ui.transcript.textContent = 'Loading the offline speech model…'
  const controller = new VoskRecognitionController({
    onTranscript: text => {
      state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
      showTranscript()
      detectFromSpeech(text)
    },
    onPartial: text => {
      showTranscript(text)
      // Show a reference as soon as it is complete, without waiting for the speaker to pause.
      const parsed = findCompleteReference(text)
      if (parsed && findPassage(parsed).parsed.reference !== previewReference()) showDetected(parsed)
    },
    onError: async error => {
      state.speech?.stop()
      state.speech = null
      setListening(false, `Offline recognition error: ${error.message}`)
      await stopAudioInput()
    }
  })
  await controller.start(48_000)
  return controller
}

async function setupWhisperRecognition() {
  const status = await desktop.getSpeechEngineStatus()
  if (!status?.available) throw new Error(status?.error || 'Offline speech recognition is unavailable.')

  const controller = new OfflineRecognitionController({
    transcribe: audio => desktop.transcribeAudio(audio),
    onTranscript: text => {
      state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
      ui.transcript.textContent = state.transcript
      detectFromSpeech(text)
    },
    onStatus: statusName => {
      if (!state.listening) return
      ui.listenBadge.textContent = statusName === 'processing' ? 'Transcribing' : 'Listening'
    },
    onError: async error => {
      state.speech?.stop()
      state.speech = null
      setListening(false, `Offline recognition error: ${error.message}`)
      await stopAudioInput()
    }
  })
  controller.start()
  return controller
}

function setListening(active, message = '') {
  state.listening = active
  if (ui.engine) ui.engine.disabled = active
  ui.listenButton.classList.toggle('active', active)
  ui.listenBadge.textContent = active ? 'Listening' : 'Stopped'
  ui.listenBadge.classList.toggle('on', active)
  ui.listenButton.querySelector('strong').textContent = active ? 'Stop listening' : 'Start listening'
  updateFollow()
  if (message) ui.transcript.textContent = message
}

// ——— Audio input ———

function setAudioLevel(level) {
  const percent = Math.round(level * 100)
  ui.audioLevel.style.width = `${percent}%`
  ui.audioLevelMini.style.width = `${percent}%`
  ui.audioLevel.classList.toggle('hot', percent > 88)
  ui.audioMeter.setAttribute('aria-valuenow', String(percent))
}

function renderAudioDevices(selectedDeviceId) {
  if (!state.audioDevices.length) {
    ui.audioInput.innerHTML = '<option value="">No audio inputs found</option>'
    ui.audioInput.disabled = true
    ui.testAudio.disabled = true
    return
  }

  ui.audioInput.innerHTML = state.audioDevices
    .map(device => `<option value="${escapeHtml(device.deviceId)}">${escapeHtml(device.label)}</option>`)
    .join('')
  ui.audioInput.value = selectedDeviceId
  ui.audioInput.disabled = false
  ui.testAudio.disabled = false
}

async function refreshAudioDevices({ requestPermission = false, quiet = false } = {}) {
  if (!state.audio.supported) {
    ui.audioStatus.textContent = 'Audio input selection is unavailable on this computer.'
    renderAudioDevices('')
    return false
  }

  ui.refreshAudio.disabled = true
  try {
    const previous = ui.audioInput.value || state.audio.savedDeviceId
    state.audioDevices = await state.audio.listDevices({ requestPermission })
    const selected = chooseAudioInput(state.audioDevices, previous)
    renderAudioDevices(selected)
    if (selected) localStorage.setItem(AUDIO_INPUT_STORAGE_KEY, selected)
    if (!quiet) ui.audioStatus.textContent = state.audioDevices.length === 1
      ? 'One audio input is available.'
      : `${state.audioDevices.length} audio inputs are available.`
    return Boolean(selected)
  } catch (error) {
    ui.audioStatus.textContent = getAudioErrorMessage(error)
    renderAudioDevices('')
    return false
  } finally {
    ui.refreshAudio.disabled = false
  }
}

async function stopAudioInput() {
  await state.audio.stop()
  state.audioConnected = false
  state.audioPurpose = null
  setAudioLevel(0)
  ui.testAudio.textContent = 'Test'
  ui.audioInput.disabled = !state.audioDevices.length
  ui.testAudio.disabled = !state.audioDevices.length
}

async function connectAudioInput(purpose) {
  if (!ui.audioInput.value) {
    const available = await refreshAudioDevices({ requestPermission: true })
    if (!available) return false
  }

  ui.audioInput.disabled = true
  ui.testAudio.disabled = true
  ui.audioStatus.textContent = 'Opening audio input...'
  try {
    const selectedId = ui.audioInput.value
    const connection = await state.audio.connect(selectedId, {
      onLevel: setAudioLevel,
      onSamples: purpose === 'listening'
        ? (samples, sampleRate) => {
          state.speech?.append(samples, sampleRate)
          followRecognizer.append(samples, sampleRate)
        }
        : null,
      onDisconnected: () => {
        state.audioConnected = false
        state.audioPurpose = null
        if (state.listening) {
          setListening(false, 'The selected audio input was disconnected.')
          state.speech?.stop()
          state.speech = null
          state.recognition?.stop()
        }
        setAudioLevel(0)
        ui.audioStatus.textContent = 'Audio input disconnected. Reconnect it, then refresh the list.'
        ui.testAudio.textContent = 'Test'
      }
    })
    state.audioConnected = true
    state.audioPurpose = purpose
    ui.testAudio.textContent = purpose === 'test' ? 'Stop' : 'In use'
    ui.audioStatus.textContent = purpose === 'listening'
      ? `Offline recognition is receiving ${connection.label}.`
      : `Ready: ${connection.label}`
    await refreshAudioDevices({ quiet: true })
    return true
  } catch (error) {
    await stopAudioInput()
    ui.audioStatus.textContent = getAudioErrorMessage(error)
    return false
  } finally {
    ui.audioInput.disabled = !state.audioDevices.length || state.audioConnected
    ui.testAudio.disabled = state.audioPurpose === 'listening'
  }
}

ui.listenButton.addEventListener('click', async () => {
  if (state.listening) {
    setListening(false)
    state.speech?.stop()
    state.speech = null
    state.recognition?.stop()
    await stopAudioInput()
    ui.audioStatus.textContent = 'Audio input stopped.'
    return
  }

  if (state.audioPurpose === 'test') await stopAudioInput()
  if (desktop?.isDesktop) {
    try {
      state.speech = state.engine === 'vosk' ? await setupVoskRecognition() : await setupWhisperRecognition()
    } catch (error) {
      ui.transcript.textContent = `Offline recognition could not start: ${error.message}`
      return
    }
  } else {
    if (!state.recognition) state.recognition = setupRecognition()
    if (!state.recognition) { ui.transcript.textContent = 'Voice recognition is unavailable in this browser. Manual Scripture search remains available.'; return }
  }

  if (!await connectAudioInput('listening')) {
    state.speech?.stop()
    state.speech = null
    return
  }
  state.transcript = ''
  state.detector.reset()
  setListening(true, desktop?.isDesktop
    ? 'Listening offline. Speak a Bible reference clearly.'
    : 'Listening. Speak a Bible reference clearly.')
  if (!desktop?.isDesktop) {
    try {
      state.recognition.start()
    } catch (error) {
      setListening(false, `Voice recognition could not start: ${error.message}`)
      await stopAudioInput()
    }
  }
})

ui.testAudio.addEventListener('click', async () => {
  if (state.listening) return
  if (state.audioPurpose === 'test') {
    await stopAudioInput()
    ui.audioStatus.textContent = 'Input test stopped.'
    return
  }
  await connectAudioInput('test')
})

ui.refreshAudio.addEventListener('click', async () => {
  if (state.audioConnected) await stopAudioInput()
  await refreshAudioDevices({ requestPermission: true })
})

ui.audioInput.addEventListener('change', async event => {
  localStorage.setItem(AUDIO_INPUT_STORAGE_KEY, event.target.value)
  if (state.audioConnected) await connectAudioInput(state.audioPurpose)
  else ui.audioStatus.textContent = 'Input selected. Use Test input to check its signal.'
})


// ——— Search ———


// ——— Console controls ———

ui.displayButton.addEventListener('click', () => goLive())
$('#previousSlide').addEventListener('click', () => show.step(-1))
$('#nextSlide').addEventListener('click', () => show.step(1))
for (const button of document.querySelectorAll('.mode-button')) {
  button.addEventListener('click', () => show.toggleMode(button.dataset.mode))
}
ui.countdown.addEventListener('click', cancelCountdown)

ui.slideStrip.addEventListener('click', event => {
  const card = event.target.closest('[data-slide]')
  if (card) show.selectPreviewSlide(Number(card.dataset.slide))
})
ui.slideStrip.addEventListener('dblclick', event => {
  const card = event.target.closest('[data-slide]')
  if (card) goLive(Number(card.dataset.slide))
})

// ——— Projector, stage display and screens ———

function readScreens() {
  try { return { projector: '', stage: '', ...JSON.parse(localStorage.getItem('spoken-word-screens')) } } catch { return { projector: '', stage: '' } }
}

function setProjectorState({ open, externalDisplay }) {
  state.projectorOpen = open
  ui.outputStatus.textContent = open ? (externalDisplay ? 'Projector on its own screen' : 'Projector in a window') : 'Projector closed'
  $('#projectorStatusItem').title = ui.outputStatus.textContent
  ui.projectorDot.classList.toggle('on', open)
  $('#openOutput').textContent = open ? 'Show projector' : 'Open projector'
  saveSession()
}

function setStageState({ open, externalDisplay }) {
  state.stageOpen = open
  const text = open ? (externalDisplay ? 'Stage display on its own screen' : 'Stage display in a window') : 'Stage display off'
  if ($('#stageStatus')) $('#stageStatus').textContent = text
  if ($('#stageStatusItem')) $('#stageStatusItem').title = text
  $('#stageDot')?.classList.toggle('on', open)
  saveSession()
  $('#stageDialogStatus').textContent = open ? `${text}.` : 'The stage display is off.'
  ui.stageDialog.querySelector('[data-toggle-stage]').textContent = open ? 'Close stage display' : 'Open stage display'
  if (open) sendStage()
}

async function openProjector() {
  try {
    const result = await openOutput(state.screens.projector || undefined)
    setProjectorState({ open: true, externalDisplay: result?.externalDisplay })
    refreshShow('live')
  } catch {
    ui.outputStatus.textContent = 'Could not open the projector'
  }
}

async function openStage() {
  const result = await desktop.openStage(state.screens.stage || undefined)
  setStageState({ open: true, externalDisplay: result?.externalDisplay })
}

$('#openOutput').addEventListener('click', openProjector)
desktop?.onOutputState?.(setProjectorState)
desktop?.onStageState?.(setStageState)

// The item after the live one in the order of service, for the stage display's "next" line.
function nextEntryTitle() {
  const items = currentService().items
  const index = items.findIndex(entry => entry.id === (state.liveEntryId || state.previewEntryId))
  const next = index === -1 ? null : items[index + 1]
  return next ? describeEntry(next).title : null
}

function sendStage() {
  if (!desktop?.isDesktop) return
  desktop.sendToStage(buildStageFeed({
    live: show.live,
    liveSlide: show.liveSlide,
    mode: show.mode,
    translation: show.live?.kind === 'scripture' ? translationInfo(show.live.translation).abbreviation : undefined,
    nextEntryTitle: nextEntryTitle(),
    message: state.stageMessage,
    timer: state.stageTimer,
    countdown: state.countdown,
    chords: state.stageChords.show ? state.stageChords : null
  }))
}

// ——— Live chips in the top bar ———

function renderChips() {
  const chips = []
  if (state.alert) chips.push(`<button type="button" class="chip alert" data-chip="alert" title="Stop the alert">${ICONS.bell}<span>Alert scrolling</span><b>Stop</b></button>`)
  if (show.mode === 'countdown' && state.countdown) chips.push(`<button type="button" class="chip countdown" data-chip="countdown" title="Stop the countdown">${ICONS.timer}<span>${formatDuration(remaining(state.countdown.endsAt))}</span><b>Stop</b></button>`)
  if (state.stageTimer) {
    const time = state.stageTimer.kind === 'countdown' ? formatDuration(state.stageTimer.endsAt - Date.now()) : formatDuration(Date.now() - state.stageTimer.startedAt)
    chips.push(`<button type="button" class="chip timer${state.stageTimer.kind === 'countdown' && Date.now() > state.stageTimer.endsAt ? ' over' : ''}" data-chip="timer" title="Stop the sermon timer">${ICONS.timer}<span>Sermon ${time}</span><b>Stop</b></button>`)
  }
  if (state.sharing) chips.push(`<button type="button" class="chip sharing" data-chip="sharing" title="Phones and livestream">${ICONS.phone}<span>Sharing on network</span><b>Open</b></button>`)
  if (state.loop) chips.push(`<button type="button" class="chip loop" data-chip="loop" title="Stop the pre-service loop"><span>Pre-service loop</span><b>Stop</b></button>`)
  if (state.stageMessage) chips.push(`<button type="button" class="chip message" data-chip="message" title="Clear the message">${ICONS.message}<span>“${escapeHtml(state.stageMessage.text)}”</span><b>Clear</b></button>`)
  $('#liveChips').innerHTML = chips.join('')
}

$('#liveChips').addEventListener('click', event => {
  const chip = event.target.closest('[data-chip]')?.dataset.chip
  if (chip === 'alert') stopAlert()
  if (chip === 'countdown') stopCountdownScreen()
  if (chip === 'timer') setStageTimer(null)
  if (chip === 'message') setStageMessage(null)
  if (chip === 'loop') stopLoop()
  if (chip === 'sharing') openPhoneDialog()
})
setInterval(renderChips, 1000)

// ——— Alerts ———

let alertTimer = null

function sendAlert(text, repeats) {
  clearTimeout(alertTimer)
  state.alert = { id: Date.now(), text, repeats }
  refreshShow('live')
  renderChips()
  // A limited alert clears itself once it has scrolled past the given number of times.
  if (repeats > 0) alertTimer = setTimeout(stopAlert, alertDuration(text, repeats) + 1000)
}

function stopAlert() {
  clearTimeout(alertTimer)
  state.alert = null
  refreshShow('live')
  renderChips()
}

const alertForm = ui.alertDialog.querySelector('form')
$('#alertButton').addEventListener('click', () => {
  ui.alertDialog.querySelector('[data-stop-alert]').hidden = !state.alert
  ui.alertDialog.showModal()
  alertForm.elements.text.focus()
})
ui.alertDialog.addEventListener('click', event => {
  const template = event.target.closest('[data-template]')?.dataset.template
  if (template) {
    const field = alertForm.elements.text
    field.value = template
    field.focus()
    const gap = template.indexOf('___')
    if (gap !== -1) field.setSelectionRange(gap, gap + 3)
  }
  if (event.target.closest('[data-stop-alert]')) {
    stopAlert()
    ui.alertDialog.close()
  }
})
alertForm.addEventListener('submit', event => {
  const text = alertForm.elements.text.value.replace(/\s+/g, ' ').trim()
  if (!text) return event.preventDefault()
  sendAlert(text, Number(alertForm.elements.repeats.value))
})

// ——— Countdown screen ———

const countdownForm = ui.countdownDialog.querySelector('form')
$('#countdownButton').addEventListener('click', () => {
  ui.countdownDialog.querySelector('[data-stop-countdown]').hidden = show.mode !== 'countdown'
  ui.countdownDialog.showModal()
})
countdownForm.addEventListener('submit', event => {
  const kind = countdownForm.elements.kind.value
  const endsAt = kind === 'until'
    ? nextClockTime(countdownForm.elements.until.value)
    : Date.now() + Math.max(1, Number(countdownForm.elements.minutes.value) || 5) * 60_000
  if (!endsAt) {
    event.preventDefault()
    return window.alert('Enter a time such as 10:30.')
  }
  state.countdown = { endsAt, label: countdownForm.elements.label.value.trim() }
  show.showMode('countdown')
  renderChips()
})
ui.countdownDialog.querySelector('[data-stop-countdown]').addEventListener('click', () => {
  stopCountdownScreen()
  ui.countdownDialog.close()
})

function stopCountdownScreen() {
  if (show.mode === 'countdown') show.toggleMode('countdown')
  renderChips()
}

// ——— Stage messages and the sermon timer ———

function setStageMessage(text) {
  state.stageMessage = text ? { id: Date.now(), text } : null
  sendStage()
  renderChips()
}

function setStageTimer(kind) {
  const minutes = Math.max(1, Number($('#sermonMinutes').value) || 30)
  state.stageTimer = kind === 'countdown' ? { kind, endsAt: Date.now() + minutes * 60_000, label: 'Sermon' }
    : kind === 'elapsed' ? { kind, startedAt: Date.now(), label: 'Sermon' }
      : null
  sendStage()
  renderChips()
}

$('#stageButton')?.addEventListener('click', () => ui.stageDialog.showModal())
$('#stageStatusItem')?.addEventListener('click', () => ui.stageDialog.showModal())
ui.stageDialog.addEventListener('click', async event => {
  const target = event.target.closest('button')
  if (!target) return
  if (target.dataset.message) $('#stageMessageInput').value = target.dataset.message
  if (target.dataset.message || target.dataset.sendMessage !== undefined) {
    const text = $('#stageMessageInput').value.trim()
    if (text) setStageMessage(text)
  }
  if (target.dataset.clearMessage !== undefined) setStageMessage(null)
  if (target.dataset.timer) setStageTimer(target.dataset.timer === 'stop' ? null : target.dataset.timer)
  if (target.dataset.toggleStage !== undefined) {
    if (state.stageOpen) await desktop.closeStage()
    else await openStage()
  }
})
for (const control of [$('#stageChordsToggle'), $('#stageKey')]) {
  control.addEventListener('change', () => {
    state.stageChords = { show: $('#stageChordsToggle').checked, key: $('#stageKey').value }
    sendStage()
  })
}

$('#stageMessageInput').addEventListener('keydown', event => {
  if (event.key !== 'Enter') return
  event.preventDefault()
  const text = event.target.value.trim()
  if (text) setStageMessage(text)
})

// ——— Screens ———

async function renderScreens() {
  const displays = await desktop.listDisplays()
  const options = selected => `<option value="">Automatic</option>` +
    displays.map(display => `<option value="${display.id}"${display.id === selected ? ' selected' : ''}>${escapeHtml(display.label)}</option>`).join('')
  $('#projectorScreen').innerHTML = options(state.screens.projector)
  $('#stageScreen').innerHTML = options(state.screens.stage)
  $('#screensSummary').textContent = displays.length > 1
    ? `${displays.length} screens are connected.`
    : 'Only this computer’s screen is connected, so the projector and stage display open as windows.'
}

function saveScreens() {
  state.screens = { projector: $('#projectorScreen').value, stage: $('#stageScreen').value }
  localStorage.setItem('spoken-word-screens', JSON.stringify(state.screens))
}

async function openScreensDialog() {
  await renderScreens()
  ui.screensDialog.showModal()
}

$('#screensButton')?.addEventListener('click', openScreensDialog)
$('#projectorStatusItem').addEventListener('click', () => (desktop?.isDesktop ? openScreensDialog() : openProjector()))
for (const select of [$('#projectorScreen'), $('#stageScreen')]) {
  select.addEventListener('change', async () => {
    saveScreens()
    // Move a window that is already open to its newly chosen screen.
    if (select.id === 'projectorScreen' && state.projectorOpen) await openProjector()
    if (select.id === 'stageScreen' && state.stageOpen) await openStage()
  })
}
ui.screensDialog.addEventListener('click', async event => {
  if (event.target.closest('[data-identify]')) desktop.identifyDisplays()
  if (event.target.closest('[data-open-projector-here]')) await openProjector()
  if (event.target.closest('[data-open-stage-here]')) await openStage()
})

for (const dialog of [ui.alertDialog, ui.countdownDialog, ui.stageDialog, ui.screensDialog, ui.loopDialog, ui.summaryDialog, ui.phoneDialog]) {
  for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())
}

ui.autoMode.addEventListener('change', event => {
  state.autoMode = event.target.value
  localStorage.setItem('spoken-word-auto', state.autoMode)
  cancelCountdown()
})

for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    for (const other of document.querySelectorAll('.tab')) {
      other.classList.toggle('active', other === tab)
      other.setAttribute('aria-selected', String(other === tab))
    }
    for (const panel of document.querySelectorAll('.tab-panel')) panel.hidden = panel.dataset.panel !== tab.dataset.tab
  })
}

// ——— Keyboard ———

function runAction(action) {
  switch (action) {
    case 'go-live': if (show.preview) goLive(); break
    case 'next-item': stepService(1); break
    case 'previous-item': stepService(-1); break
    case 'next': show.step(1); break
    case 'previous': show.step(-1); break
    case 'black': case 'clear': case 'logo': show.toggleMode(action); break
    case 'search':
      document.querySelector('.tab[data-tab="scripture"]').click()
      scripture.focusSearch()
      break
    case 'cancel':
      if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close()
      else if (state.countdownTimer) cancelCountdown()
      else document.activeElement?.blur?.()
      break
    case 'help': ui.shortcutsDialog.showModal(); break
  }
}

document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') && event.key !== 'Escape') return
  // Buttons react to Enter and Space themselves; let them.
  if ((event.key === 'Enter' || event.key === ' ') && event.target.closest?.('button, summary')) return
  const action = shortcutAction(event)
  if (!action) return
  event.preventDefault()
  runAction(action)
})
onOutputControl(runAction)

$('#shortcutsButton').addEventListener('click', () => ui.shortcutsDialog.showModal())
ui.shortcutsDialog.querySelector('[data-close]').addEventListener('click', () => ui.shortcutsDialog.close())

// ——— Start ———

navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
  const selectedBefore = ui.audioInput.value
  await refreshAudioDevices({ quiet: true })
  if (selectedBefore && !state.audioDevices.some(device => device.deviceId === selectedBefore)) {
    if (state.audioConnected) await stopAudioInput()
    ui.audioStatus.textContent = 'The selected input was disconnected. Choose another input.'
  }
})

window.addEventListener('beforeunload', () => { state.audio.stop() })
refreshAudioDevices({ quiet: true })

function checkSpeechEngine() {
  const label = ui.listenButton.querySelector('small')
  const ready = state.engine === 'vosk'
    ? loadVoskModel().then(() => true)
    : desktop.getSpeechEngineStatus().then(status => status.available)
  label.textContent = 'Loading offline voice recognition…'
  ready
    .then(available => { label.textContent = available ? 'Offline voice recognition ready' : 'Offline voice recognition unavailable' })
    .catch(() => { label.textContent = 'Offline voice recognition unavailable' })
}

ui.engine?.addEventListener('change', event => {
  state.engine = event.target.value
  localStorage.setItem('spoken-word-engine', state.engine)
  checkSpeechEngine()
})

if (desktop?.isDesktop) {
  checkSpeechEngine()
  desktop.listBackgrounds().then(entries => {
    setMediaBackgrounds(entries)
    refreshShow('live')
  }).catch(() => {})
}
// ——— Toast notifications ———

let toastTimer = null
function showToast(message, { actions = [], duration = 6000 } = {}) {
  const toast = $('#toast')
  clearTimeout(toastTimer)
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${actions.map((action, index) => `<button type="button" class="link-button" data-toast-action="${index}">${escapeHtml(action.label)}</button>`).join('')}<button type="button" class="icon-button small" data-toast-close aria-label="Dismiss">×</button>`
  toast.hidden = false
  toast.onclick = event => {
    const index = event.target.closest('[data-toast-action]')?.dataset.toastAction
    if (index !== undefined) actions[Number(index)].run()
    if (index !== undefined || event.target.closest('[data-toast-close]')) toast.hidden = true
  }
  if (duration) toastTimer = setTimeout(() => { toast.hidden = true }, duration)
}

// ——— Pre-service loop ———

async function openLoopDialog() {
  const candidates = currentService().items.filter(entry => ['text', 'giving', 'points', 'media'].includes(entry.type))
  const list = ui.loopDialog.querySelector('[data-loop-items]')
  list.innerHTML = candidates.length
    ? candidates.map(entry => `<label class="radio"><input type="checkbox" value="${escapeHtml(entry.id)}" ${entry.type === 'points' ? '' : 'checked'}><span>${escapeHtml(describeEntry(entry).title)}</span><small>${escapeHtml(entry.type)}</small></label>`).join('')
    : '<p class="hint">Add announcements, a giving slide or pictures to the service first, then choose them here.</p>'
  ui.loopDialog.querySelector('[data-stop-loop]').hidden = !state.loop
  ui.loopDialog.showModal()
}

const loopForm = ui.loopDialog.querySelector('form')
loopForm.addEventListener('submit', async event => {
  const chosen = [...ui.loopDialog.querySelectorAll('[data-loop-items] input:checked')].map(input => input.value)
  const entries = currentService().items.filter(entry => chosen.includes(entry.id))
  if (!entries.length) {
    event.preventDefault()
    return window.alert('Choose at least one slide for the loop.')
  }
  const items = (await Promise.all(entries.map(itemForEntry))).filter(Boolean)
  const seconds = Math.min(120, Math.max(3, Number(loopForm.elements.seconds.value) || 8))
  const endsAt = loopForm.elements.corner.checked ? nextClockTime(loopForm.elements.until.value) : null
  startLoop(loopItem(items), seconds, endsAt ? { endsAt, label: loopForm.elements.cornerLabel.value.trim() } : null)
})
ui.loopDialog.querySelector('[data-stop-loop]').addEventListener('click', () => {
  stopLoop()
  ui.loopDialog.close()
})

function startLoop(item, seconds, corner) {
  stopLoop()
  previewItem(item)
  goLive(0)
  state.loop = { key: show.live.key, corner, timer: setInterval(() => {
    if (show.live?.key !== state.loop?.key) return stopLoop()
    show.setLiveIndex((show.live.index + 1) % show.live.slides.length)
  }, seconds * 1000) }
  refreshShow('live')
  renderChips()
}

function stopLoop() {
  if (!state.loop) return
  clearInterval(state.loop.timer)
  state.loop = null
  refreshShow('live')
  renderChips()
}

// ——— Scripture log and summary ———

let lastLogged = ''
function logLiveScripture() {
  if (show.mode !== 'content' || show.live?.kind !== 'scripture') return
  const signature = `${state.liveOrigin}|${show.live.parsed.reference}|${show.live.translation}`
  if (signature === lastLogged) return
  lastLogged = signature
  state.history = logPassage(state.history, {
    parsed: show.live.parsed,
    translation: show.live.translation,
    abbreviation: translationInfo(show.live.translation).abbreviation,
    serviceName: currentService().name,
    origin: state.liveOrigin
  })
  writeStore('history', state.history)
}

function summaryFor(key, whatsapp = false) {
  const day = state.history[key]
  if (!day) return ''
  return summaryText(day, { churchName: state.churchName === 'SPOKEN WORD' ? '' : state.churchName, whatsapp, getVerses: (parsed, translation) => getPassageFor(parsed, translation) })
}

function getPassageFor(parsed, translation) {
  return isTranslationLoaded(translation) ? findPassage(parsed, translation).passage : []
}

async function renderSummary() {
  const key = $('#summaryDay').value
  const day = state.history[key]
  // Load every version used that day, so each passage's words can be included.
  await Promise.all([...new Set(day?.items.map(item => item.translation) || [])].map(id => loadTranslation(id).catch(() => {})))
  $('#summaryText').textContent = day ? summaryFor(key) : 'No passages have been shown yet.'
  $('#summaryStatus').textContent = day ? `${day.items.length} passage${day.items.length === 1 ? '' : 's'}` : ''
}

async function openSummary() {
  const days = Object.keys(state.history).sort().reverse()
  $('#summaryDay').innerHTML = days.length
    ? days.map(key => `<option value="${key}">${escapeHtml(formatDay(key))}</option>`).join('')
    : '<option value="">No passages yet</option>'
  await renderSummary()
  ui.summaryDialog.showModal()
}

$('#summaryDay').addEventListener('change', renderSummary)
ui.summaryDialog.addEventListener('click', async event => {
  const key = $('#summaryDay').value
  if (!state.history[key]) return
  const copy = event.target.closest('[data-summary-copy]')?.dataset.summaryCopy
  if (copy) {
    await navigator.clipboard.writeText(summaryFor(key, copy === 'whatsapp'))
    $('#summaryStatus').textContent = copy === 'whatsapp' ? 'Copied — paste it into WhatsApp' : 'Copied'
  }
  if (event.target.closest('[data-summary-save]')) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([summaryFor(key)], { type: 'text/plain' }))
    link.download = `Scriptures ${key}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  if (event.target.closest('[data-summary-print]')) {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
    frame.srcdoc = `<!doctype html><html><head><title>Scriptures ${key}</title><style>body{font:14pt/1.5 Georgia,serif;margin:2cm;color:#111}h1{font:700 18pt 'Segoe UI',sans-serif}h2{font:700 13pt 'Segoe UI',sans-serif;margin:1.4em 0 .3em}p{margin:0 0 .3em}</style></head><body>${
      summaryFor(key).split('\n\n').map((block, index) => {
        const [first, ...rest] = block.split('\n')
        return index === 0 ? `<h1>${escapeHtml(first)}</h1>${rest.map(line => `<p>${escapeHtml(line)}</p>`).join('')}` : `<h2>${escapeHtml(first)}</h2>${rest.map(line => `<p>${escapeHtml(line)}</p>`).join('')}`
      }).join('')}</body></html>`
    frame.onload = () => {
      frame.contentWindow.print()
      setTimeout(() => frame.remove(), 60_000)
    }
    document.body.append(frame)
  }
})

// ——— Power-cut recovery ———

function entryForItem(item) {
  if (!item) return null
  if (item.entry) return item.entry
  if (item.kind === 'scripture') return scriptureEntry(item.parsed, item.translation)
  if (item.kind === 'song') return { id: 'recovered', type: 'song', songId: item.songId, title: item.title }
  return null
}

function saveSession() {
  if (state.restoring) return
  const describe = item => {
    const entry = entryForItem(item)
    return entry ? { title: itemHeading(item), entry, index: item.index } : null
  }
  const session = {
      savedAt: Date.now(),
      mode: show.mode,
      live: describe(show.live),
      preview: describe(show.preview),
      previewEntryId: state.previewEntryId,
      liveEntryId: state.liveEntryId,
      projectorOpen: state.projectorOpen,
      stageOpen: state.stageOpen
  }
  // Saved to disk straight away through the desktop app, so a sudden power cut loses at most a moment.
  if (desktop?.isDesktop) writeStore('session', session, 150)
  else try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)) } catch {}
}

async function recoverSession(session) {
  state.restoring = true
  try {
    if (session.live) {
      const item = await itemForEntry(session.live.entry)
      if (item) {
        previewItem(item, session.liveEntryId)
        goLive(session.live.index || 0)
      }
    }
    if (session.preview) {
      const item = await itemForEntry(session.preview.entry)
      if (item) {
        previewItem(item, session.previewEntryId)
        show.selectPreviewSlide(session.preview.index || 0)
      }
    }
    if (session.mode && session.mode !== 'content' && session.mode !== 'countdown') show.showMode(session.mode)
  } finally {
    state.restoring = false
  }
  if (session.projectorOpen) await openProjector()
  if (session.stageOpen && desktop?.isDesktop) await openStage().catch(() => {})
  saveSession()
  showToast(`Recovered after an unexpected shutdown — ${describeRecovery(session)}.`, { duration: 15000 })
}

// The desktop app knows whether it quit normally last time; the browser version uses a flag instead.
async function readRecoveryState() {
  if (desktop?.isDesktop) {
    const [status, session] = await Promise.all([desktop.sessionStatus(), readStore('session', null)])
    return { wasRunning: status.wasRunning, session }
  }
  const wasRunning = localStorage.getItem(RUNNING_KEY) === '1'
  let session = null
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY)) } catch {}
  localStorage.setItem(RUNNING_KEY, '1')
  window.addEventListener('beforeunload', () => localStorage.removeItem(RUNNING_KEY))
  return { wasRunning, session }
}
const recoveryState = readRecoveryState().catch(() => ({ wasRunning: false, session: null }))

// ——— Phones and livestream (the built-in web server) ———

function webFeed() {
  const current = show.mode === 'content' ? slideSummary(show.liveSlide && {
    ...show.liveSlide,
    translation: show.live?.kind === 'scripture' ? translationInfo(show.live.translation).abbreviation : undefined
  }, show.live) : null
  const screens = { black: 'The screen is dark for a moment', clear: 'Waiting for the next slide…', logo: 'Welcome', countdown: 'The service will begin shortly' }
  return { church: state.churchName === 'SPOKEN WORD' ? '' : state.churchName, current, screen: current ? null : screens[show.mode] }
}

function sendWeb() {
  if (!state.sharing) return
  desktop.serverUpdate(webFeed(), summaryFor(dayKey()))
}

function shareUrls(status) {
  const base = `http://${status.address}:${status.port}`
  return { follow: `${base}/`, remote: `${base}/remote`, overlay: `${base}/overlay` }
}

function renderPhoneDialog(status) {
  state.sharing = status.running
  $('#shareCards').hidden = !status.running
  $('#phoneStatus').textContent = status.running
    ? `Sharing on the network at ${status.address}. Phones on the same Wi-Fi can connect.`
    : 'Sharing is off. Phones and streaming software cannot connect.'
  ui.phoneDialog.querySelector('[data-toggle-sharing]').textContent = status.running ? 'Stop sharing' : 'Start sharing'
  if (!status.running) return
  const urls = shareUrls(status)
  for (const [name, url] of Object.entries(urls)) {
    ui.phoneDialog.querySelector(`[data-url="${name}"]`).textContent = url
    const qr = ui.phoneDialog.querySelector(`[data-qr="${name}"]`)
    if (qr) qr.innerHTML = qrSvg(url, { size: 150 })
  }
  $('#remotePin').textContent = status.pin
}

async function openPhoneDialog() {
  renderPhoneDialog(await desktop.serverStatus())
  ui.phoneDialog.showModal()
}

ui.phoneDialog.addEventListener('click', async event => {
  try {
    if (event.target.closest('[data-toggle-sharing]')) {
      const status = state.sharing ? await desktop.serverStop() : await desktop.serverStart()
      renderPhoneDialog(status)
      sendWeb()
      renderChips()
    }
    if (event.target.closest('[data-copy-overlay]')) {
      await navigator.clipboard.writeText(ui.phoneDialog.querySelector('[data-url="overlay"]').textContent)
      showToast('Livestream caption address copied.')
    }
    if (event.target.closest('[data-show-qr]')) {
      // Puts a "scan to follow along" slide with the QR code on preview, ready to send live.
      const status = await desktop.serverStatus()
      previewItem({ ...givingItem({ id: 'follow-qr', title: 'Follow along on your phone', body: 'Scan the code with your camera.\nConnect to the church Wi-Fi first.', qr: shareUrls(status).follow }) })
      ui.phoneDialog.close()
    }
  } catch (error) {
    window.alert(`Sharing could not start: ${error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
  }
})

$('#phoneButton')?.addEventListener('click', openPhoneDialog)

// ——— Auto-follow: move on as the reader reads or the congregation sings ———

const follower = new Follower()
const followRecognizer = new FollowRecognizer({
  onPhrase: (text, final) => {
    if (!state.followEnabled || !state.listening || show.mode !== 'content') return
    if (follower.hear(text, { final })) show.step(1)
  }
})
let followKey = ''

function followTargets() {
  const live = show.live
  const slide = show.liveSlide
  if (!live || !slide || !['scripture', 'lyrics'].includes(slide.kind)) return null
  const following = live.slides[live.index + 1]
  let next = slideWords(following)
  // At the end of a passage, listen for the next verse of the chapter, which reading on will add.
  if (!following && live.kind === 'scripture') next = textWords(neighbouringVerses(live.parsed, 1, 1, live.translation)[0]?.text || '')
  return { key: `${live.key}|${live.index}`, current: slideWords(slide), next }
}

function updateFollow() {
  const active = state.followEnabled && state.listening && show.mode === 'content'
  const targets = active ? followTargets() : null
  $('#followToggle').classList.toggle('active', state.followEnabled)
  $('#followToggle').title = state.followEnabled
    ? (state.listening ? 'Following: slides move on as they are read or sung. Click to stop.' : 'Auto-follow is on and starts when you Start listening.')
    : 'Move to the next verse or line automatically as it is read or sung (needs Start listening)'
  if (!targets) {
    followKey = ''
    followRecognizer.setVocabulary([])
    return
  }
  if (targets.key === followKey) return
  followKey = targets.key
  follower.setTargets(targets)
  followRecognizer.setVocabulary(follower.vocabulary())
}

$('#followToggle').addEventListener('click', () => {
  state.followEnabled = !state.followEnabled
  localStorage.setItem('spoken-word-follow', state.followEnabled ? '1' : '')
  updateFollow()
  showToast(state.followEnabled
    ? (state.listening ? 'Auto-follow is on: slides move on as they are read or sung.' : 'Auto-follow will start when you click Start listening.')
    : 'Auto-follow is off.')
})

// ——— Media (pictures, videos, PDF and PowerPoint) ———

function mediaDetail(entry) {
  return describeMedia(entry)
}

async function mediaItemForEntry(entry) {
  return mediaItem(entry)
}

async function openMediaImport() {
  if (!desktop?.isDesktop) return window.alert('Pictures, videos, PowerPoint and PDF can be added in the desktop app.')
  showToast('Choose pictures, videos, PowerPoint or PDF files…', { duration: 4000 })
  const found = await desktop.importMedia()
  const entries = found.entries.map(entry => ({ ...entry, type: 'media', id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }))
  for (const pdf of found.pdfs) {
    try {
      const pages = await renderPdfPages(mediaUrl(pdf.file), { onProgress: (number, total) => showToast(`Preparing “${pdf.title}”: page ${number} of ${total}…`, { duration: 0 }) })
      const files = await desktop.saveMediaPages(pages)
      entries.push({ type: 'media', kind: 'pdf', title: pdf.title, files, id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` })
    } catch (error) {
      found.errors.push(`${pdf.title}: ${error.message}`)
    }
  }
  if (entries.length) {
    updateService(service => service.items.push(...entries))
    flashTab('service')
  }
  const added = entries.length ? `Added ${entries.map(entry => `“${entry.title}”`).join(', ')} to the service.` : ''
  if (found.errors.length) window.alert(`${added}\n\nSome files could not be added:\n${found.errors.join('\n')}`.trim())
  else if (added) showToast(added)
}

// Videos start by themselves when they go live; the Live monitor then offers pause and restart.
function updateVideoControls() {
  const slide = show.mode === 'content' ? show.liveSlide : null
  const isVideo = slide?.kind === 'video'
  const key = isVideo ? `${show.live.key}|${slide.index}` : null
  if (key && key !== state.videoKey) {
    state.videoKey = key
    state.videoPlaying = true
    state.videoCommand = { action: 'play', id: Date.now() }
  }
  if (!isVideo) state.videoKey = null
  $('#videoControls').hidden = !isVideo
  $('#videoToggle').textContent = state.videoPlaying ? '❚❚ Pause' : '▶ Play'
}

function videoCommand(action) {
  state.videoPlaying = action !== 'pause'
  state.videoCommand = { action, id: Date.now() }
  refreshShow('live')
}

$('#videoToggle').addEventListener('click', () => videoCommand(state.videoPlaying ? 'pause' : 'play'))
$('#videoRestart').addEventListener('click', () => videoCommand('restart'))

const storesReady = Promise.all([readStore('songs', []), readStore('services', null), readStore('history', {})]).then(([songs, services, history]) => {
  state.songs = Array.isArray(songs) ? songs.map(normalizeSong) : []
  state.services = normalizeServices(services)
  state.history = history && typeof history === 'object' ? history : {}
  songsPanel.render()
  servicePanel.render()
})

refreshShow('live')
renderTranslations()
renderRecent()
const biblesReady = refreshImportedBibles()
  .catch(() => {})
  .then(() => loadTranslation(state.translation))
  .catch(() => { state.translation = DEFAULT_TRANSLATION })
  .then(() => state.style.secondVersion && loadTranslation(state.style.secondVersion))
  .catch(() => {})
  .finally(() => {
    renderTranslations()
    scripture.refresh()
    show.rebuildScripture()
  })

// After a power cut or crash, bring back what was on preview and live, and reopen the projector.
Promise.all([storesReady, biblesReady, recoveryState]).then(([, , { wasRunning, session }]) => {
  if (shouldRecover({ wasRunning, session })) return recoverSession(session)
}).catch(() => {})

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}
