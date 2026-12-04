# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Two-person WebRTC video call app in vanilla HTML/CSS/JS (no build step, no package.json, no linter; one browser test page, see "Running tests"). Firebase Realtime Database is the only backend and carries signaling only; media is peer-to-peer. Deployed as a static site on GitHub Pages (https://hnikolov.github.io/p2p-meeting) and installable as a PWA.

## Running locally

ES modules do not load over `file:///`, so serve the folder:

```bash
python -m http.server 8000   # then open http://localhost:8000
```

Testing a call needs two browser tabs/devices entering the same room key. The service worker caches app files, so during development enable DevTools → Application → Service Workers → "Bypass for network" / "Update on reload", or use a fresh Incognito window.

Debug overlays in the running app: `D` = WebRTC stats HUD ([WebRTCDebugger.js](WebRTCDebugger.js)), `F` = room signaling panel showing the Firebase room tree ([RoomSignalDebugger.js](RoomSignalDebugger.js)).

## Running tests

```bash
python tests/run_tests.py   # headless Chrome/Edge; prints PASS/FAIL per test, exit code 0 = all passed
```

- The runner serves the repo on a free port, opens [tests/audio-quality.html](tests/audio-quality.html) headless, and receives the results by POST. It finds Chrome/Edge in the standard install locations; set `CHROME_PATH` to use another binary.
- Manual run: serve the folder (`python -m http.server 8000`) and open `http://localhost:8000/tests/audio-quality.html`.
- Needs internet (`meeting-session.js` imports the Firebase SDK from gstatic) and a Chromium browser (the loopback tests use encoded insertable streams).
- Covered: `tuneOpusSdp()` unit tests, and a local two-`RTCPeerConnection` loopback call (no Firebase, no mic) that checks the negotiated Opus fmtp, the stereo flag of the sent Opus packets, the send bitrate, and a mono negative control without tuning; plus a dual-input loopback (raw track -> local mix via `replaceTrack` -> raw again) checking both tones arrive and the fmtp/bitrate are kept.
- Run the tests after changing `meeting-session.js` SDP handling or audio sender settings. Test files are not app files: do not add them to `ASSETS` in `sw.js`.

## Architecture

- [index.html](index.html) — all markup and CSS (inline). Loads the two debugger scripts as classic globals, then `app.js` as a module.
- [app.js](app.js) — large single-file UI + media layer: Firebase init and anonymous auth, `firebaseConfig`, `iceServers` (Google STUN only, no TURN), device enumeration/selection (mic, camera, speaker via `setSinkId`), `getUserMedia` constraints, sender encoding/bitrate tuning (audio priority `high`, video capped), optional Input 2 local mixer (`LOCAL MIXER` section: Web Audio mix of two inputs sent as one track; with Input 2 off the raw mic track is sent directly), remote audio graph (volume/EQ/analyser), PiP layout, timers, keyboard shortcuts, service worker registration. It does not do signaling itself.
- [meeting-session.js](meeting-session.js) — `createMeetingSession({ db, roomName, rtcConfig, preparePeerConnection, onStatus, onPeerConnection, onRemoteTrack })`: all room signaling. Read [docs/signaling-design.md](docs/signaling-design.md) before changing it. Key invariants:
  - Firebase layout: `rooms/{room}/members/{peerId}` and `rooms/{room}/signals/{fromId}/{toId}/{push}`. Each peer writes **only** under its own id; presence and cleanup come from server-side `onDisconnect()` (re-registered when `.info/connected` returns). No client ever deletes another client's data; no timestamps/leases.
  - `peerId` is a fresh `push()` key on every Call press. Membership is admitted via `runTransaction()` (max 2 → "Room is full").
  - The `RTCPeerConnection` is created only once both members are present.
  - W3C perfect negotiation: identical code on both sides, `polite = selfId > remoteId`; incoming signals are processed in order through one promise chain.
  - Recovery ladder: ICE restart after >5 s `disconnected`/`failed`, then full rejoin with a new `peerId` if not connected 30 s (+jitter) later. When the remote leaves, stay in the room.
  - Outgoing descriptions pass through `tuneOpusSdp()`, which adds `stereo=1;sprop-stereo=1;maxaveragebitrate=510000` to the Opus fmtp (what this peer wants to receive). See "Opus SDP parameters" in [docs/audio-video-parameters.md](docs/audio-video-parameters.md).
- [sw.js](sw.js) — network-first for same-origin files (both peers must run the same protocol version), cache is the offline fallback. Cross-origin requests (Firebase SDK from gstatic) are not intercepted.

## Working rules

- Do not `git commit` unless the user asks.
- **Minimal Code:** Keep the codebase lean, lightweight, and tightly scoped. Avoid unnecessary helper functions, bloated abstractions, and "just in case" code. Less code means fewer bugs and instant loading.
- **High Maintainability:** Favor readability and logical isolation over clever, cryptic one-liners. If a piece of logic is repeated, refactor it into a reusable utility.

## Versioning

The version appears in two places that must be bumped together: `APP_VERSION` in [app.js](app.js) and `CACHE_NAME` in [sw.js](sw.js). If a new file is added to the app, also add it to `ASSETS` in `sw.js`. Signaling protocol changes break compatibility between versions (v0.6.x cannot talk to v0.5.x).

## Debugging guidance

Full checklists live in [.github/instructions/](.github/instructions/) (written for Copilot, not auto-loaded here). Read the matching one before debugging that area: `webrtc-signaling-debugging`, `pwa-install-cache-update`, `device-audio-video-tuning`, `single-file-ui-state-reset`. Summary:

- Treat signaling and media as separate layers: a successful offer/answer exchange in Firebase does not mean media flows. Calls failing behind corporate firewalls/strict NAT are an ICE/TURN limitation (no TURN configured), not a signaling bug.
- Device/audio issues: check browser capability first (e.g. Android Chrome has no `setSinkId`, so output switching is unavailable there), then enumeration, constraints and track replacement, before touching UI code.
- `app.js` is a large single-file state machine: when fixing a "UI bug", check reset symmetry across connect/disconnect/rejoin/leave paths, stale state variables, duplicate listeners, and timer/RAF cleanup.
- Stale behavior after a deploy is usually the service worker lifecycle, not app logic.

## Docs

[docs/](docs/) has the detailed design notes: signaling design, overall architecture, audio/video parameters, parameter tuning, and remote audio output. Keep them in sync when changing the corresponding behavior (recent commits update docs alongside code).
