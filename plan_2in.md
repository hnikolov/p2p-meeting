# Two audio inputs per side: implementation plan

## 1. Goal

Each side of a call can send **two audio sources at once**: a voice input and a music input, mixed locally and
sent as one track.

Today the app captures one `getUserMedia` audio track ([app.js:484](app.js#L484) `getAudioInputStream`), sends it
through one sender ([app.js:1583](app.js#L1583) `attachLocalMedia`), and the receiver builds one Web Audio graph
for the remote audio track ([app.js:949](app.js#L949)). With a USB guitar unit selected as the input, voice can't
be sent.

## 2. Use case: a guitar lesson

Teacher and student take turns: one plays, the other listens. (WebRTC latency of ~100–300 ms rules out playing
together in time; a lesson doesn't need it.)

| | Teacher | Student |
|---|---|---|
| Input 1: voice | Microphone, filters on | Headset mic, filters on |
| Input 2: music | Guitar via the USB multi-effects unit (DI), filters off | Room mic capturing **the backing track (speakers) and the guitar (amp) together**, filters off |
| Hears the call through | Speakers or headphones | **The headset** |

- The student's backing track and guitar reach the room mic at the moment the student hears them, so the teacher
  hears them in sync.
- The teacher's DI has no acoustic pickup: no bleed, no echo path, no room noise.

### Setup requirements (to document for users)

- **Student: call audio in the headset only.** The room mic has no echo cancellation; call audio from the speakers
  would be sent back to the teacher.
- **Student: two outputs.** The call goes to the headset (the app's Speaker selector, `setSinkId`); the backing
  track plays from another app or tab through the speakers. Desktop Chrome/Edge only (Android Chrome has no
  `setSinkId`).
- **Wired or USB headset, not Bluetooth.** A Bluetooth headset with its mic in use switches to call-quality mono
  audio in both directions.
- **Student: mute the headset mic while playing** (per-input mute) if the room is loud; its noise suppression
  garbles speech over music.
- Backing track vs guitar balance is set physically (speaker volume, amp volume, mic position).
- **Music input: filters off** (echo cancellation, noise suppression, auto gain).

## 3. Approach: local mix

Both inputs are captured, mixed in Web Audio, and **one** track is sent.

- No signaling or protocol change: `replaceTrack()` on the existing sender, no renegotiation. Older versions still
  interoperate.
- The receiver is unchanged.
- Voice and music stay exactly in time (mixed before encoding).
- One Opus stream; the sender sets the balance (per-input gain and mute).

## 4. Design

### Behavior

- A new optional **"Input 2 (music)"** select in the microphone panel: `Off` (default) or any audio input device.
  - Its own filter toggles, **all off by default**. Input 1 keeps its current toggles.
  - While input 2 is on, a **Mix** row shows a gain slider and a mute button for each input. The main Mute button
    still mutes everything.
- **Off is one click: select `Off`.** The app then stops input 2's capture, disconnects and drops the mixer, and
  puts the raw input 1 track back on the sender (`replaceTrack`, no renegotiation, works mid-call). From then on
  the route and performance are **exactly today's single-input path**: no Web Audio on the send path, no added
  latency, no extra CPU. The mixer exists only while input 2 is on.
- Input 2's device and settings are remembered like the other device settings.

### UI sketch (microphone panel)

Input 2 off (default). Only the "Input 2" select is new; everything else is today's panel:

```
┌─ Microphone ─────────────────────────────────────────────┐
│ Input 1 (voice)                                          │
│ [ Headset Microphone (USB)                           ▾ ] │
│ [x] Echo Cancel   [x] Noise Suppress   [x] Auto Gain     │
│                                                          │
│ Input 2 (music)                                          │
│ [ Off                                                ▾ ] │  ← Off = today's route
│                                                          │
│ Samples     Bit Depth    Channels     Bitrate Ceiling    │  ← shared, unchanged
│ [48000 ▾]   [16-bit ▾]   [Mono ▾]     [256 kbps ▾]       │
└──────────────────────────────────────────────────────────┘
```

Input 2 on: its filter toggles and the Mix row appear:

```
│ Input 2 (music)                                          │
│ [ GT-1000 USB Audio                                  ▾ ] │
│ [ ] Echo Cancel   [ ] Noise Suppress   [ ] Auto Gain     │  ← all off by default
│                                                          │
│ Mix   Input 1  ───────●──────  100%   [Mute]             │
│       Input 2  ─────●────────   80%   [Mute]             │  ← gain 0–200%
```

### Settings: per input vs shared

Both inputs are converted to one format in the mixer (32-bit float at the `AudioContext` rate) and encoded once by
Opus (48 kHz), so most settings can only exist once. **Per input** is only what differs between a voice mic and a
music source:

| Setting | Per input or shared | Why |
|---|---|---|
| Device | Per input | The point of the feature |
| Echo Cancel, Noise Suppress, Auto Gain | Per input | Voice needs them on, music needs them off |
| Gain, Mute | Per input (only while input 2 is on) | The sender sets the balance |
| Samples, Bit Depth | Shared (today's selects, applied to both captures) | Only capture hints; each input is resampled into the mixer, and bit depth doesn't survive the mixer (float) or WebRTC (16-bit) |
| Channels | Shared (today's select) | Sets the capture hint for both and the mixer's output channel count; mono and stereo inputs mix automatically |
| Bitrate Ceiling | Shared (today's select) | An encoder setting; there is one encoded track |

**Not to be built:** per-input sample rate, bit depth, channels or bitrate controls. Different devices delivering
different formats need no handling beyond what Web Audio already does (per-input resampling and up/down-mixing).

Side effects that need no code:

- Different devices have different buffer sizes, so one input can be a few ms ahead of the other. Not audible
  between voice and music.
- Two devices have two clocks; the per-input resampling absorbs the difference (checked in the 30+ min test).

### Mechanics (app.js)

- **Capture:** a second `getUserMedia({ audio })` for the second device. `buildAudioConstraints()`
  ([app.js:421](app.js#L421)) reads the filter state from the DOM via `getAudioFilterInputState()`; change it to
  take the filter state as a parameter so both inputs share one builder.
- **Mixer:** in the shared `AudioContext` (`getOrCreateAudioContext()`, [app.js:903](app.js#L903)):
  `source1 → gain1` and `source2 → gain2` into one `MediaStreamDestination`, whose track is sent. Its channel
  count follows the Channels setting.
- **Sending:** `audioSender.replaceTrack()` then `applyAudioSenderEncodingPreferences()`, the pattern in
  `executeAutomatedAudioSwap()` ([app.js:495](app.js#L495)). No change to `meeting-session.js` or `tuneOpusSdp()`.
- `attachLocalMedia()` ([app.js:1583](app.js#L1583)) sends the mixed track when the mixer is active, the raw mic
  track otherwise.
- **Mute:** main mute = `track.enabled` on the sent track (as today); per-input mute = that input's gain to 0.

### Risks to handle

- **A suspended `AudioContext` sends silence.** It is primed on the Call press ([app.js:1696](app.js#L1696)); also
  resume it when the second input is selected (a user gesture). Verify audio is heard when the second input was
  chosen before the call.
- **Reset symmetry** (`.github/instructions/single-file-ui-state-reset`): stop both capture tracks and disconnect
  the mixer on device change, on input 2 → Off, and on teardown; rebuild when the primary device changes;
  no node leaks across rejoin.
- **Sample rate:** if the shared context isn't 48 kHz, the mix is resampled once more. Check
  `sharedAudioContext.sampleRate`; create it with `{ sampleRate: 48000 }` if needed.
  - *Implemented:* the context is left at the browser default. Forcing 48 kHz risks Firefox, which refuses to
    connect a media stream whose rate differs from the context's; one extra resample in Chrome is inaudible.
- **Two USB devices = two clocks:** possible slow drift; listen for it in a 30+ min test.
- **Debug HUD (`D`):** show the second input's settings, or at least that the mixer is active.

### Out of scope

Backing track captured from a browser tab, 2-channel interface channel selection, separate audio tracks, stereo
playback.

## 5. Branch and test deployment

- Work on `feature/dual-input`.
- Test publicly by switching GitHub Pages (Settings → Pages → Branch) to `feature/dual-input`, then back to `main`
  after merging. Same URL; no signaling change, so the test version still talks to v0.6.2.

## 6. Steps

1. **Implement** the UI row, the mixer, per-input gain and mute, the sender swap. Bump `APP_VERSION` and
   `CACHE_NAME` together (no new files expected; if one is added, add it to `ASSETS`).
2. **Docs:** [docs/audio-video-parameters.md](docs/audio-video-parameters.md) (second input, filter defaults, the
   lesson setup requirements) and the architecture notes (the send path).
3. **Test** in [tests/audio-quality.html](tests/audio-quality.html): a loopback test feeding two oscillators
   (440 Hz and 1 kHz) through the mixer; check the received track has energy at both frequencies and the Opus fmtp
   and bitrate stay as negotiated after `replaceTrack()`. Run `python tests/run_tests.py`.
4. **Manual lesson test** (via the Pages deployment):
   - Teacher: voice mic + multi-effects via USB; the student hears both, guitar at music quality.
   - Student: headset mic + room mic, backing track on the speakers, call in the headset; the teacher hears voice,
     backing track and guitar in sync, with no echo.
   - Per-input mute on both sides; main mute still mutes everything.
   - Input 2 → Off mid-call: audio continues from input 1 alone, and the debug HUD (`D`) shows the raw mic track
     being sent again (no mixer).
   - 30+ minutes, listening for drift or glitches.
   - The mixed track survives a rejoin and an ICE restart.
