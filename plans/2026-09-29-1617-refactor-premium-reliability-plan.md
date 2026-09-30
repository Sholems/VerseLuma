---
title: "refactor: Harden VerseLuma for premium live-service operation"
date: 2026-09-29 16:17
status: active
version_baseline: 0.10.0
---

# VerseLuma Premium Reliability Plan

## Summary

Improve the quality, predictability, and presentation of VerseLuma's existing capabilities without adding new product features. The work concentrates on dependable voice detection, readable projection, durable service edits, stable operator input, resilient imports, and consistent Windows application identity.

## Progress

| Unit | State | Evidence |
| --- | --- | --- |
| U1 Desktop identity and logo icon | Complete | 229 tests pass; installer build and packaged desktop smoke test pass |
| U2 Voice detection accuracy and diagnostics | Complete | Serialized callbacks, full-reference confidence, 14/15 corpus and repaired failing case; 232 tests pass |
| U3 Projection typography and layout resilience | In progress | Text effects now scale with fitted font size; focused text-engine checks pass |
| U4 Service editing, input focus, and recovery | In progress | Auditing active-input replacement during controller refreshes |
| U5 SQLite and import resilience | Planned | Existing SQLite and EasyWorship tests provide a baseline |
| U6 Performance, accessibility, and packaged QA | Planned | Existing desktop smoke runner provides a baseline |

Update this table after each unit is verified. A unit is complete only when its tests and relevant desktop smoke checks pass.

---

## Problem Frame

Version 0.10.0 already contains the major architectural foundations: Electron packaging, SQLite-backed storage, crash recovery, offline recognition, confidence-aware reference triggering, adaptive text rendering, EasyWorship migration, stage layouts, and livestream lower thirds. The remaining work is primarily hardening. Intermittent input behavior, recognition misses, visual edge cases, device changes, and import failures have an outsized impact because operators use the application under time pressure.

The Windows executable and all desktop windows must also use the icon generated from the supplied VerseLuma logo source so the installed product has one consistent identity.

## Requirements

### Live reliability

- **R1.** Existing service, Scripture, song, stage, and streaming workflows must remain available offline.
- **R2.** State-changing actions must be idempotent where repeated UI or voice events can occur.
- **R3.** Service edits must persist promptly and recover cleanly after an abnormal exit.
- **R4.** Input controls must retain focus, cursor position, and entered text across application state refreshes.

### Recognition quality

- **R5.** Reference detection must combine fragmented speech without emitting duplicate passages.
- **R6.** Exact and context-supported references must outrank ambiguous or low-confidence matches.
- **R7.** Recognition states and rejected detections must be understandable from local diagnostics.

### Presentation quality

- **R8.** Projector, preview, stage, and livestream renderings must respect safe margins and remain legible at supported aspect ratios.
- **R9.** Text sizing, line wrapping, outline, and shadow must scale together without clipping or unstable layout shifts.
- **R10.** Preview and live rendering must remain visually equivalent for the same payload.

### Desktop quality

- **R11.** Installer, executable, taskbar, operator, projector, stage, livestream, and utility windows must use the VerseLuma logo mark where Windows supports a window icon.
- **R12.** SQLite migrations, backups, and EasyWorship imports must fail safely and report actionable errors.
- **R13.** Changes must include focused regression coverage and pass the complete automated suite before release packaging.

---

## Key Technical Decisions

- **KTD1. Extend the current architecture.** Keep Electron, Vite, browser-native modules, Node's built-in SQLite API, Vosk, and Whisper.cpp. The present stack supports the offline desktop requirement and already has useful module boundaries.
- **KTD2. Preserve local-first operation.** Enhancements cannot depend on an account, cloud API, or permanent network connection.
- **KTD3. Keep audio-meter rendering isolated.** High-frequency level updates must not trigger broad operator-interface rendering or replace active form elements.
- **KTD4. Treat speech as a staged pipeline.** Audio capture, engine transcript, transcript assembly, reference parsing, confidence scoring, deduplication, and presentation remain independently testable.
- **KTD5. Keep canonical data in SQLite.** JSON snapshots remain compatibility and recovery artifacts, not competing live stores.
- **KTD6. Derive all app branding from `brand/verseluma-logo-source.webp`.** Generated assets must not be edited independently.

---

## Implementation Units

### U1. Desktop identity and logo icon

**Goal:** Apply the generated VerseLuma mark consistently to the Windows application and every relevant desktop window.

**Requirements:** R11, R13

**Dependencies:** None

**Files:** `electron/main.cjs`, `package.json`, `scripts/build-brand.cjs`, `test/desktop-identity.test.js`, `README.md`

**Approach:** Resolve one icon path from `build/icon.png`, set the Windows application model identity before windows are created, apply the icon through shared secure window options, and keep electron-builder pointed at the same generated asset. Include the icon source in packaged files when runtime window creation requires it.

**Test scenarios:** Packaging references the generated icon; shared windows apply it; assets are non-empty; the packaged app exposes the expected name and identity.

**Verification:** Identity tests, the full suite, and packaged smoke checks pass; development and packaged windows display the mark.

### U2. Voice detection accuracy and diagnostics

**Goal:** Reduce missed references, duplicate triggers, and unexplained recognition outcomes in existing voice operation.

**Requirements:** R1, R2, R5, R6, R7, R13

**Dependencies:** None

**Files:** `src/reference-parser.js`, `src/transcript-detector.js`, `src/voice-confidence.js`, `src/voice-controller.js`, `src/controllers/voice.js`, `scripts/recognition-benchmark.mjs`, corresponding `test/*.test.js` files

**Approach:** Add characterization cases from known failure classes, strengthen cross-chunk assembly and canonical deduplication, calibrate confidence around explicit chapter/verse language and service context, and make each pipeline state visible in the existing detection log. Keep automatic live behavior conservative when evidence conflicts.

**Test scenarios:** Split transcript chunks trigger once; partial and final forms do not duplicate; numbered books, aliases, ranges, and corrections resolve; invalid references explain rejection; unrelated speech never changes the display.

**Verification:** Recognition tests and benchmark fixtures improve successful reference recall without weakening false-positive protection.

### U3. Projection typography and layout resilience

**Goal:** Make existing presentation text consistently readable across projector, preview, stage, and streaming surfaces.

**Requirements:** R8, R9, R10, R13

**Dependencies:** None

**Files:** `src/readability.js`, `src/text-presets.js`, `src/output.js`, `src/output.css`, `src/stage.css`, `src/stream.js`, `src/styles.css`, `test/text-engine.test.js`, relevant display tests

**Approach:** Centralize effective text metrics, scale outline and shadow with rendered font size, improve balanced wrapping and minimum safe margins, and verify the same normalized style payload drives preview and output.

**Test scenarios:** Long passages fit common ratios; maximum effects do not clip glyphs; parallel translations remain readable; preview and live normalize styles identically.

**Verification:** Text-engine tests and representative screenshot checks show no overflow, overlap, or unstable wrapping.

### U4. Service editing, input focus, and recovery

**Goal:** Eliminate intermittent typing and persistence failures in existing service and Scripture workflows.

**Requirements:** R2, R3, R4, R13

**Dependencies:** None

**Files:** `src/service.js`, `src/service-panel.js`, `src/scripture-panel.js`, `src/storage.js`, `src/controllers/service.js`, `src/controllers/recovery.js`, `test/service.test.js`, related controller tests

**Approach:** Audit render boundaries around active controls, preserve draft state independently of list redraws, replace native validation with explicit application validation, debounce durable writes without losing the final edit, and make duplicate/save actions idempotent.

**Test scenarios:** State refreshes preserve typing and cursor position; template actions persist once; immediate shutdown restores the final edit; Scripture search retains focus; invalid forms show inline guidance.

**Verification:** Regression tests and a packaged keyboard-driven smoke run complete affected editing workflows.

### U5. SQLite and import resilience

**Goal:** Harden existing storage, backup, and EasyWorship migration paths against corruption, interruption, and unusual source data.

**Requirements:** R1, R3, R12, R13

**Dependencies:** U4

**Files:** `electron/sqlite-store.cjs`, `electron/library-index.cjs`, `electron/backup.cjs`, `electron/easyworship-migration.cjs`, `electron/easyworship-worker.cjs`, `electron/easyworship-songs.cjs`, corresponding `test/*.test.js` files

**Approach:** Verify transactions and WAL settings, formalize schema versions, run integrity checks around restore, preserve 64-bit identifiers as strings, make import batches repeatable, and return structured import results.

**Test scenarios:** Large IDs survive unchanged; repeat imports do not duplicate; interrupted batches preserve valid data; corrupt backups are rejected; reads tolerate active writes.

**Verification:** Storage and import suites pass against temporary databases, including interrupted and repeated operations.

### U6. Performance, accessibility, and packaged QA

**Goal:** Establish repeatable release confidence for the current feature set.

**Requirements:** R1, R7, R8, R10, R13

**Dependencies:** U1, U2, U3, U4, U5

**Files:** `scripts/desktop-smoke.mjs`, targeted UI modules and styles, `README.md`, `package.json`, regression tests

**Approach:** Measure startup, search, service load, and steady listening behavior; remove avoidable broad rerenders; verify keyboard and focus visibility; expand packaged smoke coverage; then inspect distributable artifacts.

**Test scenarios:** Large libraries remain responsive; audio metering does not replace focused controls or leak memory; primary controls are keyboard reachable; every display window opens and closes cleanly; crash recovery markers clear on orderly shutdown.

**Verification:** Full tests, production build, packaged smoke test, and screenshot inspection pass before release artifacts are created.

---

## Scope Boundaries

### Included

- Reliability, accuracy, performance, accessibility, visual quality, diagnostics, and packaging improvements to existing features.
- Refactoring needed to make those enhancements testable and maintainable.
- Consistent use of the supplied VerseLuma logo mark as the Windows application icon.

### Deferred to Follow-Up Work

- New presentation content types or service-planning capabilities.
- Account registration, website authorization, cloud synchronization, and backend services.
- Automatic update distribution and code-signing integration.
- Native NDI SDK output beyond the current OBS/vMix capture workflow.

---

## Risks And Mitigations

- Recognition tuning can trade recall for false positives; preserve benchmark fixtures and report both successful and unwanted triggers.
- Rerender cleanup can leave stale UI; keep state ownership explicit and test controller callbacks.
- Storage changes can endanger church data; use transactions, temporary test databases, and verified backups.
- Text fitting varies by font and scaling; use bounded fallbacks and verify representative Windows scaling levels.
- Packaging icons differ between development and installed builds; test BrowserWindow assignment and built artifacts.

## Completion Criteria

- Every unit is marked complete in the progress table with verification evidence.
- The full automated suite, production build, and packaged desktop smoke test pass.
- No known high-severity live-service regression remains.
- Release notes describe behavior changes and operator-visible diagnostics.
