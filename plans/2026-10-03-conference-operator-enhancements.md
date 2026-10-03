---
title: "feat: Conference operator enhancements"
date: 2026-10-03
status: complete
version_baseline: 0.11.8
---

# Conference Operator Enhancements

## Summary

Add production-safe operator improvements for churches using VerseLuma during conferences and live services: a visible health indicator, conference mode, QR PDF handout sharing, voice recovery controls, and faster speaker lower-third preparation.

## Progress

| Unit | State | Evidence |
| --- | --- | --- |
| C1 Conference mode and live health | Complete | `npm test`, `npm run build`, and `npm run test:desktop` pass |
| C2 PDF handout QR sharing | Complete | Web-server handout regression test passes |
| C3 Voice detection recovery panel | Complete | Focused voice and scripture search tests pass |
| C4 Speaker/lower-third templates | Complete | Lower-third remote tests pass; workflow integrated in the existing dialog |
| C5 Production validation | Complete | 270 tests pass; production build passes; desktop smoke passes |

## Implemented

- Added a Conference tool and health status indicator in the operator top bar.
- Added a Conference mode dialog showing readiness for Projector, Voice, Stage, Phones, and Stream output.
- Added PDF handout selection from the desktop app, copying the file into the media store.
- Served the selected handout at `/handout` through the local sharing server.
- Added a handout QR card in Phones and a one-click projector QR slide.
- Included handout state in saved settings and restored it on launch.
- Added voice confidence reasons to the Heard card and a Search recovery button.
- Allowed manual Scripture search to be prefilled from a voice recovery action.
- Added lower-third speaker presets and import from service notes using `Name | Role` or `Name — Role`.
- Fixed `lt-cue-N` lower-third remote action parsing.

## Verification

- `node --test test\conference.test.js test\web-server.test.js test\operator-layout.test.js test\broadcast-lower-thirds.test.js test\voice-controller.test.js test\voice-confidence.test.js test\scripture-search.test.js`
- `npm test`
- `npm run build`
- `npm run test:desktop`

## Follow-Up Candidates

- Add a visual browser test for the Conference dialog and handout QR card.
- Add a small operator checklist export for conference volunteers.
- Add an optional handout expiry reminder after a conference ends.
