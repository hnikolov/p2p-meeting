# Lightweight Serverless P2P Meeting App

A minimalist, high-performance, 2-person video conferencing application built with vanilla HTML5, CSS3, and JavaScript. This application connects peers directly using **WebRTC** and utilizes **Firebase Realtime Database** as a completely serverless signaling channel, requiring no heavy backend infrastructure.

Available [here](https://hnikolov.github.io/p2p-meeting)

## 🚀 Key Features

*   **100% Peer-to-Peer:** Audio and video streams travel straight between browsers whenever the network allows.
*   **Smaller Trust Boundary:** Only room metadata and connection signals pass through Firebase; the live media stream stays closer to the participants.
*   **Shared Secret Rooms:** Enter an agreed-upon passphrase (e.g., `hristo-room`) to connect securely without sharing complex URL paths.
*   **Audio-First Bandwidth Optimization:** Automatically hard-caps video bandwidth (~500kbps) and sets audio streams to high network priority (`high`). If your connection drops, video quality degrades gracefully so audio never stutters.
*   **Hot-Swappable Hardware Selectors:** Switch between multiple microphones or webcams mid-call instantly without dropping the connection.
*   **Reliable Room Joining:** Both participants run identical code (no caller/callee roles) using the W3C *perfect negotiation* pattern. The peer connection is created only when both people are in the room, so it works no matter how long the first person has been waiting.
*   **Automatic Recovery:** If the connection drops, the app first restarts ICE; if that does not help within ~30 s, it rejoins the room automatically. When the other person leaves, you stay in the room and they can simply press **Call** again.
*   **Server-Side Cleanup:** Each participant registers Firebase `onDisconnect()` handlers for its own records, so the Firebase server removes them when the tab is closed, the browser crashes or the network is lost. No client ever deletes another client's data. See [docs/signaling-design.md](docs/signaling-design.md).

---

## 🛠️ Tech Stack

*   **Frontend:** Vanilla HTML5, JavaScript (ES6 Modules), CSS Grid.
*   **P2P Core:** Native Browser WebRTC API (`RTCPeerConnection`).
*   **Signaling Channel:** Firebase Realtime Database (Client-SDK driven).
*   **Hosting Deployment:** GitHub Pages (Static site hosting).

---

## ⚙️ Firebase Setup

Before deploying to GitHub Pages or running locally, configure a Firebase project for the signaling database and enable the minimum secure access needed for browser-based peers.

1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Create a project (for example, `p2p-meeting`) and disable Google Analytics unless you want it enabled for other reasons.
3. Open the project and register a web app from the project overview page.
4. Copy the generated `firebaseConfig` values and place them in the browser app configuration used by this project.

```javascript
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.REGION.firebasedatabase.app",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

5. In Firebase, open **Build** > **Authentication** > **Sign-in method** and enable **Anonymous**.
6. Open **Build** > **Realtime Database** and create the database.
7. Set the database rules to authenticated access scoped to the room tree. The app writes under `rooms/{room}/members` and `rooms/{room}/signals`.

**NOTE:** The parent `rooms` node must also be readable if we want the room debug HUD (key `F`) to list all room names, because `get(ref(db, 'rooms'))` reads the whole collection, not only a single child node:

```json
{
  "rules": {
    "rooms": {
      ".read": "auth != null",
      ".write": "auth != null",
      "$roomId": {
        ".read": "auth != null",
        ".write": "auth != null"
      }
    }
  }
}
```

If the room debug HUD would not be used, then the rules are simplified to the individual room IDs (recommended):

```json
{
  "rules": {
    "rooms": {
      "$roomId": {
        ".read": "auth != null",
        ".write": "auth != null"
      }
    }
  }
}
```

This is the recommended pattern for a browser-based WebRTC signaling app: anonymous clients authenticate with Firebase, and each room is limited to authenticated reads and writes. The app performs this anonymous authentication automatically when it starts, which keeps the signaling flow simple for peer-to-peer meetings while avoiding the insecure global open-database model.

---

## ⚠️ Known issue: peer-to-peer call failure behind a company firewall

This app relies on direct WebRTC peer-to-peer media exchange. In some real-world network conditions, especially when one participant is on a corporate network or behind a strict firewall/VPN/NAT, signaling succeeds but the media path still fails.

Typical symptoms observed in practice:

- both peers join the room and exchange offer/answer through Firebase
- the status stays at “Connecting...” or switches to “Connection unstable. Reconnecting...”
- no audio/video arrives; the app keeps retrying (ICE restart, then rejoining the room) without success

This is a WebRTC ICE/NAT traversal issue rather than a Firebase or room-creation bug. Firebase is only used for signaling; it does not carry the actual audio/video traffic. If the browser cannot find a valid ICE route between the two devices, signaling succeeds but media cannot flow end-to-end.

The app currently configures only public Google STUN servers and **no TURN server** (the free `openrelay.metered.ca` TURN service was removed because it no longer responds). A TURN relay is what normally makes calls work on such networks.

This issue is especially common when:

- one side is on a company network or VPN
- one side is behind a restrictive corporate firewall or symmetric NAT
- the other side is on a mobile carrier network or another NAT domain

In such cases, direct browser-to-browser UDP media is often blocked or unusable, even though the signaling data is exchanged successfully.

This is a known limitation of pure peer-to-peer WebRTC in restrictive enterprise environments. Without a working TURN server, the app is not guaranteed to work when direct media paths are blocked by network policy.

---

## ⚠️ Known issue: Android Chrome cannot switch browser audio output device

On desktop browsers, the app can enumerate `audiooutput` devices and allow the user to select a different speaker or headset through the built-in output selector. On Android Chrome, this is not generally supported by the browser Web API.

Symptoms observed in practice:

- the selector shows `System Default` as selected
- the browser reports no selectable output devices
- the browser disables the speaker-output dropdown on Android Chrome
- the device effectively falls back to the OS-controlled default output (earpiece or loudspeaker), rather than letting the web app choose a specific output route

This is not a bug in the app's selector logic. The root cause is browser capability: on Android Chrome, `HTMLMediaElement.setSinkId()` is not implemented, so the Web app cannot programmatically force the output to a different device like it can on desktop Chrome/Edge. In practice, the browser decides whether audio goes through the earpiece or loudspeaker, and the app must respect that limitation.

If the application requires explicit earpiece vs loudspeaker switching on Android, that needs to be implemented in a native Android wrapper or WebView integration, not in standard browser JavaScript alone.

---

## 📱 PWA Install Mode (Fullscreen App)
This project uses a PWA setup modeled after the following working pattern:

* `manifest.json` for app metadata and install prompts.
* `sw.js` service worker with a versioned cache and stale cache cleanup. The app's own files are fetched **network-first**, so when online both peers always run the latest code (the signaling protocol must match); the cache is only an offline fallback.
* App icons: `icon.svg`, `icon-192.png`, `icon-512.png`.
* Mobile app meta tags in `index.html` (`theme-color`, Apple standalone tags).

The install entry point is the top-level `index.html` page, while the application logic is loaded from the separate JavaScript module, so the service worker and install metadata are still rooted at the app entry page rather than the script file itself.

Important requirements:

1. PWA install only works on secure origins (`https://`) or `http://localhost`.
2. Opening `index.html` via `file:///` will not provide reliable install behavior.
3. After deploy/update, refresh once so the latest service worker version is activated. When upgrading from v0.5.x (cache-first worker), reload once more.

Install flow:

1. Open the app on `https://...` (or `http://localhost` for local testing).
2. In Chrome/Edge Android, use **Install app** / **Add to Home screen**.
3. On iOS Safari, use **Share** -> **Add to Home Screen**.
4. Launch from the home-screen icon to run without browser controls.

---

## 💻 Local Testing

Due to modern browser security restrictions, JavaScript Modules (`type="module"`) cannot run via the local file system protocol (`file:///`). You must serve the application through a local web server layer.

Open your terminal in the repository folder and run:

```bash
# Using Python 3
python -m http.server 8000
```
Then navigate your browser to `http://localhost:8000`.

### ⚠️ Important for local testing without using the Service Worker!

### - Bypass Service Worker (Recommended)
1. Open DevTools (`F12` / `Ctrl+Shift+I` / `Cmd+Opt+I`).
2. Go to **Application** (Chrome/Edge) or **Storage** (Firefox) tab.
3. Select **Service Workers** in the left sidebar.
4. Check **Bypass for network** (forces direct server fetch).
5. Check **Update on reload** (forces script re-evaluation).

### - Disable Browser Cache
1. Open DevTools.
2. Go to the **Network** tab.
3. Check **Disable cache** (only works while DevTools remains open).

### - Use Incognito Mode
1. Close all active Incognito windows.
2. Open a fresh **Incognito window** to test.
3. Close and reopen a new Incognito window after code changes to wipe the cache.

### - Hard Refresh Shortcuts
* **Windows/Linux:** `Ctrl + F5` or `Shift + F5`
* **Mac:** `Cmd + Shift + R`

---

## 📞 How to Start a Call

1. Both users open the live GitHub Pages deployment link.
2. Grant camera and microphone permissions when prompted by your browser.
3. Agree on a custom key (e.g., `our-private-room`).
4. Both users type the *exact same* key into the input box and click **Call**, in any order. There is no "create" or "join" step: whoever is first waits in the room (“Waiting for the other person to join...”) and the call connects as soon as the second person arrives.
5. The timer shows the waiting time first, then the call duration once connected. It freezes when the call ends.
6. The same button toggles to **Leave** while connecting or connected. Click it to leave and return to **Call** mode.
7. If the other person leaves, you stay in the room; they can press **Call** again to reconnect.
8. A room holds two people. A third person gets “Room ... is full”. Right after a reload, your previous record may still be present for up to a minute, so try again shortly.

**Note:** v0.6.x is not compatible with v0.5.x. Both people must run the same version (shown in the app).

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|---|---|
| `Q` | Call / Leave |
| `Space` | Mute / unmute microphone |
| `C` | Camera on / off |
| `M` | Move the self-view (PiP) |
| `X` | Swap main and self-view video |
| `V` | Change self-view size |
| `D` | Toggle the WebRTC debug HUD |
| `F` | Toggle the room signaling debug panel |

---

## 📚 Further Documentation

* [docs/signaling-design.md](docs/signaling-design.md) — room signaling, presence and recovery design
* [docs/p2p-meeting-architecture.md](docs/p2p-meeting-architecture.md) — overall architecture
* [docs/audio-video-parameters.md](docs/audio-video-parameters.md) — audio/video settings and statistics
* [docs/parameter-tuning.md](docs/parameter-tuning.md) — tuning parameters for live calls
* [docs/remote-audio-output.md](docs/remote-audio-output.md) — remote audio output control
