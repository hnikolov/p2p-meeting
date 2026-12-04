# WebRTC Media Settings and Transmission Statistics

This guide explains how to distinguish the media settings captured by a local camera or microphone from the audio and video statistics observed during WebRTC transmission. It also describes how degradation preferences can adapt video resolution and frame rate when CPU or network conditions change.

## Degradation Preference

Even if `getSettings()` initially reports **1280×720**, WebRTC may dynamically reduce video quality during a call.

This behavior is controlled by **WebRTC Degradation Preference**:

1. **`maintain-resolution`** — Usually used for screen sharing. Keeps the resolution but may reduce the frame rate significantly when CPU or network resources are constrained.
2. **`maintain-framerate`** — Usually used for webcam video. Keeps motion smooth by lowering the resolution, potentially from **720p to 360p or lower**.
3.	**`balanced`**: WebRTC allows both resolution and frame rate to change when bandwidth or CPU is constrained, rather than strictly preserving one. The browser chooses a compromise between image detail and motion smoothness, and this is the default degradation preference defined by the WebRTC API.

## Checking the Transmitted Resolution

`getSettings()` reports what the local camera captures. To inspect what is actually transmitted to or received from the remote peer, query `RTCPeerConnection.getStats()`.

There are two relevant layers:

* **Local hardware:** Capture settings exposed by `MediaStreamTrack.getSettings()`
* **Network transmission:** Sent and received statistics exposed by `RTCPeerConnection.getStats()`

## Audio Settings

| Attribute                     | Layer          | Stream   | Description                                    |
| ----------------------------- | -------------- | -------- | ---------------------------------------------- |
| `echoCancellation`            | Local hardware | Outgoing | Whether echo cancellation is active            |
| `noiseSuppression`            | Local hardware | Outgoing | Whether background-noise suppression is active |
| `autoGainControl`             | Local hardware | Outgoing | Whether automatic microphone gain is active    |
| `sampleRate`                  | Local hardware | Outgoing | Capture frequency, such as `48000` Hz          |
| `sampleSize`                  | Local hardware | Outgoing | Audio bit depth, typically `16`                |
| `channelCount`                | Local hardware | Outgoing | Number of channels: `1` mono, `2` stereo       |
| `echoCancellationType`        | Local hardware | Outgoing | Chromium-specific processing source            |
| `bytesSent` / `bytesReceived` | Network        | Both     | Cumulative audio data transferred              |
| `audioLevel`                  | Network        | Both     | Real-time level from `0.0` to `1.0`            |
| `totalAudioEnergy`            | Network        | Both     | Cumulative audio energy                        |
| `jitter`                      | Network        | Incoming | Packet-arrival variation in seconds            |
| `packetsLost`                 | Network        | Incoming | Number of lost audio packets                   |

## Two audio inputs (Input 2, local mix)

The microphone panel has **Input 1 (voice)** and an optional **Input 2 (music)**, for example a voice mic plus a
guitar multi-effects unit connected over USB. Input 2 is `Off` by default.

- **Input 2 off:** the raw Input 1 track goes straight to the audio sender. No Web Audio on the send path, no added
  latency. This is the single-input path.
- **Input 2 on:** both inputs are captured separately and mixed in the shared `AudioContext`
  (Input 1 → gain, Input 2 → gain → one `MediaStreamDestination`). The mixer output replaces the raw track on the
  sender with `replaceTrack()`: no renegotiation and no signaling change, so peers on older versions still hear
  the mix. Turning Input 2 off removes the mixer and puts the raw Input 1 track back.
- Code: `LOCAL MIXER` section in `app.js` (`applyMusicInput`, `syncLocalMixer`, `sendSelectedAudioTrack`).
  The debug HUD (`D`) shows Input 2's capture settings and the send path (`DIRECT` or `MIXER`).

Settings per input vs shared:

| Setting | Scope | Why |
|---|---|---|
| Device, Echo Cancel, Noise Suppress, Auto Gain | Per input | Voice needs the filters on; music needs them off (Input 2 defaults to all off) |
| Gain (0–200 %), Mute | Per input, shown while Input 2 is on | The sender sets the balance; the main Mute button still mutes everything |
| Samples, Bit Depth, Channels | Shared | Capture hints for both inputs. Each input is resampled into the mixer (32-bit float), and WebRTC encodes 16-bit / 48 kHz, so per-input formats would make no difference. Channels also sets the mixer's output channel count. |
| Bitrate Ceiling | Shared | There is one encoded track |

Notes:

- Use a **wired or USB mic/headset**, not Bluetooth: a Bluetooth headset with its mic in use switches to call-quality mono audio in both directions.
- Mute Input 1 while playing if the room is loud (its noise suppression garbles speech over music).

## Opus SDP parameters

Opus `a=fmtp` parameters describe what a peer wants to **receive**. `tuneOpusSdp()` in `meeting-session.js`
adds them to every outgoing description, so each side asks the other for stereo, music-grade Opus. They are
optional hints: older app versions still interoperate.

| Parameter | Status | Effect |
|---|---|---|
| `stereo=1`, `sprop-stereo=1` | Added by the app | Without `stereo=1` in the remote SDP, Chrome encodes **mono** even from a 2-channel source. With it, the encoder sends stereo packets (verified by the tests). In libwebrtc a stereo encoder also runs Opus in *audio* (music) mode instead of VoIP mode. |
| `maxaveragebitrate=510000` | Added by the app | Receiver-side ceiling at the Opus maximum. The actual rate is set by the sender's `encodings[0].maxBitrate` (the "Bitrate Ceiling" select). In Chrome, `maxBitrate` alone already drives the rate (the tests measure ~256 kbps with or without this parameter); it is kept so no receiver-side default limit applies. |
| `useinbandfec=1` | Browser default | Already present in Chrome and Firefox offers. Only active when packet loss is reported. |
| `usedtx` | Off (default) | Kept off: DTX would cut quiet passages of music. |
| `opusposition=music` | Not used | Not a real parameter (not in RFC 7587, ignored by browsers). |

Notes:

- Stereo capture in Chrome needs **Echo Cancellation off** (with AEC on, capture is mono) and Channels = Stereo.
- **Stereo is transmitted, mono is played (Chrome, accepted).** Chrome hands a received stereo track to JavaScript
  (`createMediaStreamSource`, `MediaStreamTrackProcessor`) as **1 channel**, even though the packets are stereo
  (observed in the tests, headless and headed). The remote audio graph (EQ/volume, see
  [remote-audio-output.md](remote-audio-output.md)) uses `createMediaStreamSource`, so a Chrome listener hears a
  mono downmix.
  - This does **not** limit audio quality: the stereo setting still makes the encoder run in music mode at the
    selected bitrate (up to 256 kbps). Only the channel count is reduced at playback.
  - Accepted for now: the intended source is guitar, a mono instrument, and users care about quality, not channel count.
  - Future work: real stereo playback would likely require bypassing Web Audio for remote audio (e.g. playing the
    track directly in the sink element when EQ/volume are neutral), verified by a listening test with a hard-panned source.

## Video Settings

| Attribute                       | Layer          | Stream   | Description                                             |
| ------------------------------- | -------------- | -------- | ------------------------------------------------------- |
| `width`                         | Local hardware | Outgoing | Captured pixel width                                    |
| `height`                        | Local hardware | Outgoing | Captured pixel height                                   |
| `frameRate`                     | Local hardware | Outgoing | Target capture rate                                     |
| `aspectRatio`                   | Local hardware | Outgoing | Width divided by height                                 |
| `facingMode`                    | Local hardware | Outgoing | Camera orientation, such as `user` or `environment`     |
| `resizeMode`                    | Local hardware | Outgoing | Whether cropping or scaling occurs                      |
| `frameWidth` / `frameHeight`    | Network        | Both     | Actual transmitted or received dimensions               |
| `framesPerSecond`               | Network        | Both     | Actual network frame rate                               |
| `bytesSent` / `bytesReceived`   | Network        | Both     | Cumulative video data transferred                       |
| `framesSent` / `framesReceived` | Network        | Both     | Total delivered frames                                  |
| `framesDropped`                 | Network        | Incoming | Frames discarded during decoding                        |
| `qualityLimitationReason`       | Network        | Outgoing | Limiting factor: `none`, `cpu`, `bandwidth`, or `other` |
