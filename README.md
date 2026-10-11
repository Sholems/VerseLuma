# VerseLuma

VerseLuma (formerly Spoken Word Presenter) is a Windows desktop application for live church services. It listens for Bible references, lets an operator confirm the detected passage, and sends a clean KJV display to a native projector window.

## Current features

- **Stage display** for the pastor and singers: the live slide in large print, what comes next, the time, a sermon timer (counting down or up, red when over) and messages from the operator such as “5 minutes left”. A message or timer can take over the full stage screen when it needs the minister's attention
- **Configurable stage layouts** for worship, preaching, announcements and conferences, with private notes, stage-only slides and reusable minister messages
- **Reusable alerts** that scroll along the bottom of the projector without interrupting it, even over a black screen. Built-in quick templates cover the nursery, vehicles and ushers, and churches can save their own recurring announcements or add them to a service
- **Countdown screen** before the service: count down for a number of minutes or to a clock time
- **Two Bible versions side by side**, such as KJV with WEB or an imported version (Design → Second version beside it)
- **Screens**: choose which screen shows the projector and which the stage display, and flash each screen’s number to tell them apart
- **Order of service**: schedule a dated service with a start time and notes; arrange songs, scripture and text slides under named sections; set planned durations; drag to reorder; duplicate it or save it as a reusable template. Ctrl+↓ and Ctrl+↑ move through presentable items while section headings are skipped
- **Song library**: starts with a small public-domain and CC0 hymnal. Type or paste lyrics with Verse, Chorus and Bridge labels (a label on its own repeats that section), search by title or words, and import SongSelect or plain text files. Credits and CCLI numbers show on the first slide
- **EasyWorship migration assistant**: scan an EasyWorship profile, preview its songs and media, then copy selected content into VerseLuma without modifying the source profile. Large libraries are parsed in a separate process and 64-bit EasyWorship identifiers are supported
- **Friendly scripture search**: suggestions as you type ("jo" offers Joshua, Job, Joel, Jonah, John and 1–3 John), chapters and verses with a preview of the text, and search by words ("lord is my shepherd"). Or browse book → chapter → verse with colour-coded book tiles. Recent passages are one click away
- **Bible versions**: KJV, World English Bible (WEB) and American Standard Version (ASV) are built in. Import other versions your church is licensed to use (such as NKJV, NIV or NLT) from EasyWorship (.ewb), e-Sword, MySword, MyBible, Zefania or OSIS XML, USFM, or text/CSV/JSON files
- **Read on**: press → at the end of a passage to carry on to the next verse
- **Preview and Live monitors** that show exactly what the projector shows, with broadcast-style tally labels
- **Slides**: long passages are split into readable slides (automatically, or 1, 2 or 3 verses each), stepped with the arrow keys
- **Keyboard control**: Enter to go live, arrows to step, B for black, C to clear the text, L for the logo screen, Ctrl+F to search, ? for the full list. Shortcuts also work while the projector window is selected
- **Backgrounds**: nine built-in designs, including a slowly moving Aurora, plus your own pictures and looping videos, with a darkening control for readability
- **Premium text styling**: separate body and heading fonts, independent colours, adjustable outline and shadow, line spacing, letter spacing, safe margins, quick presets and Adaptive Readability. Text shrinks automatically so it always fits
- **Broadcast lower thirds**: four saved designs for scripture, lyrics and service text, with accent colour, opacity, safe margins and chroma-key output for OBS or vMix
- **Voice confidence and corrections**: confidence-aware triggering, spoken corrections and an operator detection log make uncertain references easier to diagnose and recover
- **Fast local library search** backed by SQLite, with automatic migration from earlier VerseLuma JSON data
- Smooth crossfades between slides, backgrounds and screen modes
- Offline spoken Bible-reference recognition, with manual search always available
- Selectable microphone, USB interface or mixer input with a live level meter
- Full public-domain KJV text stored with the app
- Operator confirmation, five-second countdown and automatic modes
- Spoken jumps such as “go back to verse thirty-three”
- Local settings; no account or server required

## Install on a Windows computer

1. Run the latest `VerseLuma-Setup-*.exe` from the `release` folder.
2. Choose an installation folder and finish setup.
3. Open **VerseLuma** from the desktop or Start menu.
4. Click **Open projector**. If a second display is connected, the projector window opens there in full screen automatically.
5. Double-click the projector window whenever you need to enter or leave full screen.
6. With a third screen facing the pulpit, choose **Stage** in the top bar and open the stage display. **Screens** lets you choose which screen shows what.

Only one copy of the app runs at a time; opening it again brings the running copy to the front.

## Running a service

1. Prepare the **Service** tab before the service: add songs from **Songs**, passages from **Scripture**, and text slides for announcements. During the service, click an item (or press Ctrl+↓) to put it on Preview.
2. Or find a passage on the spot: type it, browse to it, or start listening. It appears on **Preview**, and its slides appear below.
3. Click a slide to preview it, then press **Enter** (or double-click the slide) to send it **Live**.
4. Step through with the arrow keys. Press **B**, **C** or **L** for black, clear or logo, and press the same key again to return.
5. Change the look in the **Design** tab at any time. Background pictures and videos are copied into the app, so the original files can be moved or deleted.

## Moving from EasyWorship

Open **Songs** and choose **EasyWorship migration…**. VerseLuma looks in the standard public EasyWorship documents folder, or you can choose a profile folder yourself. Review the detected song and media totals, select what to copy, and start the migration. EasyWorship's databases and media are read only; VerseLuma writes imported content to its own library.

Close EasyWorship before migrating so its song databases are not locked. VerseLuma currently imports the song library and supported image or video resources. Existing EasyWorship schedules and presentation themes remain in EasyWorship.

## OBS, vMix and NDI

Open **Screens → Livestream window**, choose a lower-third design and key colour, then open the livestream window. In OBS, capture that window and add a Chroma Key filter. In vMix, add it using Local Desktop Capture and apply Colour Key.

For an NDI workflow, install NDI Tools and publish the display containing the VerseLuma Livestream window with NDI Screen Capture. OBS receives it through the DistroAV NDI Source plugin; vMix receives it through **Add Input → NDI**. Direct transparent NDI output is reserved for the optional native sender component because it requires the NDI 6 runtime and separate SDK distribution terms.

## Bible versions

KJV, WEB and ASV are public domain and built in. NKJV, NIV, NLT and most other modern versions are copyrighted, so they are not included: import them from **Manage versions…** in the version picker, using copies your church is licensed to use. Imported versions are converted once and kept in the app's data folder. Locked or encrypted modules cannot be imported.

## Development and packaging

Install Node.js 22 or newer, then run `npm install` once. Use `npm run desktop` to build and launch the desktop application. Use `npm run build:desktop` to create the Windows installer in `release`.

The browser development version is still available with `npm run dev`.

## Audio setup

Connect an auxiliary output from the church mixer to the presentation computer through a USB audio interface. Choose that interface in **Audio input**, then use **Test input** to confirm that its signal reaches the app. A clean mixer feed will recognise speech better than the laptop's built-in microphone.

The selected input feeds the chosen recognition engine directly, and quiet inputs are boosted automatically. Two modes are available under **Recognition engine**:

- **Enhanced Voice - Deepgram online** is the recommended live-service mode. It uses the church's own Deepgram API key, acts on stable interim references without waiting for server finalization, and sends high-confidence detections after a one-second safety beat in Smart mode.
- **Whisper Base - offline fallback** is bundled with the installer and runs entirely on the presentation computer. It starts automatically if Deepgram is unavailable, and it can also be selected as the normal engine for venues without internet.

Deepgram needs an internet connection and sends microphone audio to Deepgram for transcription. Whisper needs no internet connection and does not send microphone audio away from the computer.

If the app closes unexpectedly, diagnostics are saved in `%APPDATA%\VerseLuma\logs\app.log`. The previous log is kept as `app.previous.log` after the log reaches 1 MB.

## Testing recognition with your own voice

Record yourself reading references into the service microphone (16-bit WAV). Name each file after the reference it contains, for example `John 3.16.wav`, `Romans 8.28-30.wav` or `Psalms 23.wav`, and name recordings that should not trigger anything `none - announcements.wav`. Then run:

```
node scripts/recognition-benchmark.mjs --recordings "C:\Users\You\Recordings"
```

Use `--engine whisper` to test the bundled offline engine. Deepgram benchmarking requires an API key in the test profile. Without `--recordings`, the script uses synthetic Windows speech.

## Voice workflow

1. Open the projector window.
2. Under **When a passage is detected**, choose whether to wait for you, send live after five seconds, or send live immediately.
3. Click **Start listening**.
4. When a reference is detected, it appears on **Preview**. Check it, then press **Enter** to send it live, or let the countdown finish.

Whisper voice recognition, the Bible database, manual search, settings and projector presentation all work offline. The first Whisper startup can take a few seconds while the local speech model is loaded into memory.

## Licence

Application source: private project for the project owner. KJV text supplied by the `kjv` npm package and marked Public Domain by its publisher.
