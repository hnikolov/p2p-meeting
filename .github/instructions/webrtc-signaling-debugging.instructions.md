---
applyTo: "**/*.js,**/*.md,**/*.html"
---

# WebRTC signaling + NAT/ICE debugging

## Purpose

Use this skill whenever the task involves WebRTC room setup, peer connection negotiation, Firebase signaling, ICE connectivity, NAT traversal issues, or “looks connected but no video/audio is flowing” failures.

This project is a browser-to-browser meeting app that uses Firebase only for signaling and peer coordination. The actual media path is direct WebRTC between browsers. The important distinction is:

- Firebase carries metadata such as SDP offers/answers and ICE candidates.
- The real audio/video traffic is peer-to-peer and can fail even when signaling succeeds.

## Project-specific context

This repository is a two-person WebRTC meeting app with:

- shared room keys for rendezvous
- Firebase Realtime Database as the signaling channel
- `RTCPeerConnection` negotiation for SDP and ICE
- STUN-only ICE configuration (public Google STUN, no TURN server), built by `buildRtcConfig()` in `app.js`
- browser device selection and audio output tuning
- PWA packaging and service worker lifecycle in separate files

Room signaling, the peer-connection lifecycle and recovery live in `meeting-session.js` (`createMeetingSession()`). `app.js` only supplies local media (`preparePeerConnection`), the ICE configuration and the UI, and reacts to the `onStatus` phases. The signaling design is described in `docs/signaling-design.md`; the overall architecture in `docs/p2p-meeting-architecture.md`.

## Required debugging approach

When debugging a WebRTC issue, do not jump directly to editing the app. First reason through the full lifecycle.

1. Confirm the room/key flow (see `docs/signaling-design.md`)
   - Are both peers listed under `rooms/{roomName}/members`?
   - There are no caller/callee roles: the polite/impolite side follows from comparing the peer ids.
   - Presence comes from server-side `onDisconnect()`. Clients never delete each other's data.
   - Every Call press uses a fresh `peerId` (a `push()` key). A third member is rejected by `runTransaction()` (status `full`).
   - Offer collisions follow perfect negotiation: the polite side (`selfId > remoteId`, the later joiner) rolls back, the impolite side ignores the incoming offer.

2. Trace signaling state
   - Check the Firebase paths:
     - `rooms/{roomName}/members/{peerId}`
     - `rooms/{roomName}/signals/{fromId}/{toId}/{pushId}` (descriptions and candidates)
   - Confirm that the remote side actually receives the SDP and ICE candidate data.
   - Legacy v0.5.x keys (`offer`, `answer`, `participants`, `*Candidates`) are ignored by the app.

3. Trace peer connection state
   - Check `onicecandidate`, `ontrack` and `onconnectionstatechange` in `meeting-session.js` (the session reacts to `connectionState` only). Use the WebRTC debug HUD (key `D`) for live stats.
   - A peer connection is created only once both members are present, and a new one after every rejoin.
   - Verify one peer connection exists per (self peer id, remote peer id) pairing.
   - Look for duplicate listeners, stale state, or reset flows that leave old connections behind.

4. Separate signaling success from media success
   - A Firebase write succeeding does not mean direct media is working.
   - A browser may appear “connected” at the signaling layer while ICE cannot establish a successful direct path.
   - In enterprise or restrictive networks, the signaling path can work while the media plane fails.

5. Inspect NAT/firewall/ICE possibilities
   - Check `rtcConfig` and STUN/TURN server usage.
   - Decide whether the issue is likely:
     - candidate gathering failure
     - answer/offer not exchanged
     - ICE candidate mismatch
     - blocked direct UDP media
     - firewall/VPN/NAT restrictions
     - remote video track never arrives

6. Verify cleanup and stale data
   - When a room is abandoned or a peer disconnects, stale Firebase state can confuse the next attempt.
   - Each peer removes only its own `members/{self}` and `signals/{self}`; the server removes them through `onDisconnect()` when a browser goes away.

## Questions to answer before proposing a fix

When debugging WebRTC here, the assistant should explicitly answer:

- Is the problem in membership (joining), negotiation, or ICE connectivity?
- Did the offer or answer arrive at the expected Firebase path?
- Are the ICE candidates being published and consumed as expected?
- Does the remote side receive a `MediaStreamTrack` via `ontrack`?
- Is the failure caused by browser permissions, network policy, or NAT traversal?
- Are stale room records or old peer state causing the next session to fail?

## Must-check implementation points

The assistant should pay special attention to the following patterns in this codebase:

- `runTransaction()` used to admit at most two members to a room
- `onChildAdded()` or `onValue()` listeners for remote SDP/candidates
- `setLocalDescription()` and `setRemoteDescription()` time ordering
- `addIceCandidate()` usage and the in-order signal processing chain in `meeting-session.js`
- `peerConnection.ontrack` to confirm remote media arrives
- server-side `onDisconnect()` registration (and re-registration after a Firebase reconnect) for `members/{self}` and `signals/{self}`
- the per-peer message chain (`peer.queue`): a message that throws is logged as `[meeting] signal handling failed` and the chain continues
- the recovery ladder: `restartIce()` after more than 5 s `disconnected` or on `failed`, then a full rejoin with a new `peerId` if still not connected 30 s (+0–5 s jitter) after the PC was created or ICE was restarted

## Rules for diagnosis

- Treat signaling and media as separate layers.
- Do not assume a Firebase success means the call is healthy.
- Do not ignore candidate gathering or ICE state transitions.
- Do not propose “just reconnect” fixes without checking stale room state.
- Do not treat every failure as a Firebase bug; many WebRTC failures are network path or browser policy issues.

## Typical issue patterns in this app

The assistant should recognize these patterns:

- both members are present but no answer arrives (check the `signals/{remote}/{self}` mailbox and the console for `signal handling failed`)
- both peers connect to Firebase but never exchange media
- candidates arrive but `addIceCandidate()` throws, e.g. because the matching description was ignored or rolled back in an offer collision
- app says “Connected” but remote audio/video never appears
- “Room is full” right after a reload: the previous tab's member record stays until the server's `onDisconnect()` fires (up to about a minute)
- the status keeps cycling through `recovering` and rejoins: usually ICE cannot find a path (no TURN), not a signaling bug
- peers on different versions (v0.5.x vs v0.6.x) never see each other
- browser is on a restrictive corporate network or behind a VPN and ICE fails

## Example prompts this skill is designed for

- “Why does the call establish signaling but never show remote video?”
- “Trace the join and perfect-negotiation flow and find where the SDP exchange breaks.”
- “Why do ICE candidates keep failing even though the room is created?”
- “The app says connected but the remote track never arrives. Diagnose the likely cause.”
- “Check stale room cleanup and whether a prior session is preventing new WebRTC negotiation.”
- “Explain the difference between a Firebase signaling problem and a NAT/ICE connectivity problem here.”

## Expected output style

When working on a WebRTC issue under this skill, the assistant should:

- explain the relevant flow clearly
- distinguish signaling from media
- point to the exact Firebase paths (`members`, `signals/{from}/{to}`) and API lifecycle points
- identify the most likely cause based on WebRTC semantics
- propose the smallest, safest next debugging step instead of a broad rewrite

## Do not do

- Do not treat this as a generic frontend bug without checking the signaling/ICE path.
- Do not suggest backend replacement when the issue is likely browser networking or ICE.
- Do not change peer-connection logic without first validating the room state and candidate flow.
- Do not forget to consider browser security restrictions and mobile constraints.

This skill is intended to help maintain the correct mental model for this project: direct browser-to-browser media, Firebase-only signaling, and a frequent need to debug connectivity rather than just code syntax.
