const settingsToggles = Array.from(document.querySelectorAll('.settings-toggle-btn'));
const microphoneDeviceSelector = document.getElementById('microphoneDeviceSelector');
const cameraDeviceSelector = document.getElementById('cameraDeviceSelector');
const speakerDeviceSelector = document.getElementById('speakerDeviceSelector');

function closeDeviceSelectors() {
  [microphoneDeviceSelector, cameraDeviceSelector, speakerDeviceSelector].forEach((deviceSelector) => {
    if (deviceSelector) {
      deviceSelector.classList.remove('active');
    }
  });
}

settingsToggles.forEach((settingsToggle) => {
  settingsToggle.addEventListener('click', (e) => {
    e.stopPropagation();

    const targetSelectorId = settingsToggle.id === 'microphoneSettingsToggleBtn'
      ? 'microphoneDeviceSelector'
      : settingsToggle.id === 'cameraSettingsToggleBtn'
        ? 'cameraDeviceSelector'
        : settingsToggle.id === 'speakerSettingsToggleBtn'
          ? 'speakerDeviceSelector'
          : null;

    const targetSelector = targetSelectorId ? document.getElementById(targetSelectorId) : null;
    if (!targetSelector) return;

    const shouldOpen = !targetSelector.classList.contains('active');
    closeDeviceSelectors();

    if (shouldOpen) {
      targetSelector.classList.add('active');
    }
  });
});

document.addEventListener('click', (e) => {
  const clickedToggle = e.target.closest('.settings-toggle-btn');
  if (clickedToggle) {
    return;
  }

  // Muting or toggling the camera shouldn't close any panel if it's open.
  if (e.target.closest('#speakerBtn')) { return; }
  if (e.target.closest('#muteBtn'))    { return; }
  if (e.target.closest('#camBtn'))     { return; }

  if (!microphoneDeviceSelector?.contains(e.target) && !cameraDeviceSelector?.contains(e.target) && !speakerDeviceSelector?.contains(e.target)) {
    closeDeviceSelectors();
  }
});

function handleMediaLayoutChange() {
  const isPortrait = window.matchMedia('(orientation: portrait)').matches;
  const connectionCard = document.getElementById('connectionControlsCard');
  const portraitHeaderTarget = document.getElementById('roomHeaderCard');
  const bottomBar = document.querySelector('.bottom-bar');
  const statusText = document.getElementById('statusText');
  const metaStatusBar = document.querySelector('.meta-status-bar');

  if (isPortrait) {
    if (connectionCard.parentElement !== portraitHeaderTarget) {
      portraitHeaderTarget.appendChild(connectionCard);
      portraitHeaderTarget.appendChild(statusText);
    }
  } else {
    if (connectionCard.parentElement !== bottomBar) {
      bottomBar.insertBefore(connectionCard, bottomBar.firstChild);
      metaStatusBar.insertBefore(statusText, metaStatusBar.firstChild);
    }
  }
}

window.addEventListener('resize', handleMediaLayoutChange);
window.addEventListener('orientationchange', handleMediaLayoutChange);
document.addEventListener('DOMContentLoaded', handleMediaLayoutChange);

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js';
import { getDatabase, get, ref } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-database.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js';
import { createMeetingSession } from './meeting-session.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB2F_QfZFAwitJrFEcvCTadOsLOVETkRpg',
  authDomain: 'p2p-meeting-c4e09.firebaseapp.com',
  databaseURL: 'https://p2p-meeting-c4e09-default-rtdb.europe-west1.firebasedatabase.app/',
  projectId: 'p2p-meeting-c4e09',
  storageBucket: 'p2p-meeting-c4e09.firebasestorage.app',
  messagingSenderId: '977559758143',
  appId: '1:977559758143:web:014c42c579988a25555f8a'
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);

async function ensureFirebaseAuth() {
  if (!auth) return false;

  if (auth.currentUser) {
    return true;
  }

  try {
    await signInAnonymously(auth);
    return true;
  } catch (error) {
    console.error('Firebase anonymous sign-in failed:', error);
    statusText.innerText = 'Could not authenticate to Firebase. Please enable Anonymous sign-in in Firebase Authentication.';
    return false;
  }
}

ensureFirebaseAuth();

let localStream;
let remoteStream = null;
let peerConnection;
let activeRoomName = null;
let meetingSession = null;

const webRtcDebugger = new WebRTCDebugger();
webRtcDebugger.bindToggleKey();

const roomSignalDebugger = new RoomSignalDebugger();
roomSignalDebugger.bindToggleKey();
roomSignalDebugger.setSnapshotProvider(async (roomName) => {
  if (!roomName || !db) {
    return { exists: false, data: {} };
  }

  if (!(await ensureFirebaseAuth())) {
    return { exists: false, data: {} };
  }

  const roomSnapshot = await get(ref(db, `rooms/${roomName}`));
  return {
    exists: roomSnapshot.exists(),
    data: roomSnapshot.exists() ? (roomSnapshot.val() || {}) : {}
  };
});
roomSignalDebugger.setRoomsProvider(async () => {
  if (!db) {
    return {};
  }

  if (!(await ensureFirebaseAuth())) {
    return {};
  }

  const roomsSnapshot = await get(ref(db, 'rooms'));
  return roomsSnapshot.exists() ? (roomsSnapshot.val() || {}) : {};
});
roomSignalDebugger.start();

function buildRtcConfig({ forceRelay = false } = {}) {
  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
      // No TURN relay configured: the free openrelay.metered.ca service no longer
      // responds. Add a working TURN server here if a network blocks direct calls.
    ],
    iceTransportPolicy: forceRelay ? 'relay' : 'all'
  };
}

const roomKeyInput = document.getElementById('roomKey');
const callBtn = document.getElementById('callBtn');
const muteBtn = document.getElementById('muteBtn');
const camBtn = document.getElementById('camBtn');
const speakerBtn = document.getElementById('speakerBtn');
const statusText = document.getElementById('statusText');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const mainVideoHost = document.getElementById('mainVideoHost');
const pipVideoHost = document.getElementById('pipVideoHost');
const mainVideoLabel = document.getElementById('mainVideoLabel');
const pipVideoLabel = document.getElementById('pipVideoLabel');
const pipCard = document.getElementById('pipCard');
const audioSource = document.getElementById('audioSource');
const musicSource = document.getElementById('musicSource');
const musicInputControls = document.getElementById('musicInputControls');
const voiceFilterInputs = Array.from(document.querySelectorAll('#voiceFilterToggles input'));
const musicFilterInputs = Array.from(document.querySelectorAll('#musicFilterToggles input'));
const voiceGain = document.getElementById('voiceGain');
const musicGain = document.getElementById('musicGain');
const voiceGainValue = document.getElementById('voiceGainValue');
const musicGainValue = document.getElementById('musicGainValue');
const voiceMuteBtn = document.getElementById('voiceMuteBtn');
const musicMuteBtn = document.getElementById('musicMuteBtn');
const videoSource = document.getElementById('videoSource');
const speakerOutput = document.getElementById('speakerOutput');
const speakerVolume = document.getElementById('speakerVolume');
const speakerVolumeValue = document.getElementById('speakerVolumeValue');
const speakerEqBass = document.getElementById('speakerEqBass');
const speakerEqMid = document.getElementById('speakerEqMid');
const speakerEqTreble = document.getElementById('speakerEqTreble');
const speakerEqBassValue = document.getElementById('speakerEqBassValue');
const speakerEqMidValue = document.getElementById('speakerEqMidValue');
const speakerEqTrebleValue = document.getElementById('speakerEqTrebleValue');
const audioSampleRate = document.getElementById('audioSampleRate');
const audioBitDepth = document.getElementById('audioBitDepth');
const audioChannels = document.getElementById('audioChannels');
const audioBitrateCeiling = document.getElementById('audioBitrateCeiling');
const videoResolution = document.getElementById('videoResolution');
const videoFps = document.getElementById('videoFps');
const videoDegradation = document.getElementById('videoDegradation');
const videoBitrateCeiling = document.getElementById('videoBitrateCeiling');
const moveBtn = document.getElementById('moveBtn');
const swapBtn = document.getElementById('swapBtn');
const sizeBtn = document.getElementById('sizeBtn');
const appVersionText = document.getElementById('appVersion');
const elapsedTimeText = document.getElementById('elapsedTime');

const APP_VERSION = 'v0.7.0';
const ROOM_KEY_STORAGE_KEY = 'p2p-meeting:last-room-key';
const PIP_LAYOUT_STORAGE_KEY = 'p2p-meeting:pip-layout-v1';
const DEVICE_SETTINGS_STORAGE_KEY = 'p2p-meeting:device-settings-v1';
const AUDIO_BITRATE_SPEECH_BPS = 128000;
const AUDIO_BITRATE_MUSIC_BPS = 256000;

const KEYBOARD_SHORTCUTS = {
  call: 'q',
  mute: 'space',
  camera: 'c',
  move: 'm',
  swap: 'x',
  size: 'v'
};

const DEVICE_SELECT_REFOCUS_GUARD_MS = 150;

const PIP_POSITIONS = [
  { key: 'top-right', top: '16px', right: '16px', bottom: 'auto', left: 'auto', transform: 'none' },
  { key: 'top-center', top: '16px', right: 'auto', bottom: 'auto', left: '50%', transform: 'translateX(-50%)' },
  { key: 'top-left', top: '16px', right: 'auto', bottom: 'auto', left: '16px', transform: 'none' },
  { key: 'bottom-left', top: 'auto', right: 'auto', bottom: '16px', left: '16px', transform: 'none' },
  { key: 'bottom-center', top: 'auto', right: 'auto', bottom: '16px', left: '50%', transform: 'translateX(-50%)' },
  { key: 'bottom-right', top: 'auto', right: '16px', bottom: '16px', left: 'auto', transform: 'none' }
];

const PIP_SIZES = [
  { key: 'small', width: 'min(20vw, 240px)', minWidth: '140px' },
  { key: 'medium', width: 'min(24vw, 320px)', minWidth: '190px' },
  { key: 'large', width: 'min(30vw, 400px)', minWidth: '220px' }
];

const pipViewState = {
  positionIndex: PIP_POSITIONS.length - 1,
  sizeIndex: 1,
  mainView: 'remote'
};

const deviceSelectUiState = {
  audioOpenedAt: 0,
  videoOpenedAt: 0
};

let viewportMetricsRafId = 0;
let elapsedTimerId = 0;
let elapsedTimerStartedAt = 0;
let isMediaChanging = false;

function formatElapsedTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function setElapsedTimeMs(ms) {
  if (!elapsedTimeText) return;
  elapsedTimeText.innerText = formatElapsedTime(ms);
}

function startElapsedTimer({ reset = false } = {}) {
  if (reset) {
    elapsedTimerStartedAt = Date.now();
    setElapsedTimeMs(0);
  } else if (!elapsedTimerStartedAt) {
    elapsedTimerStartedAt = Date.now();
  }

  if (elapsedTimerId) {
    clearInterval(elapsedTimerId);
  }

  elapsedTimerId = setInterval(() => {
    setElapsedTimeMs(Date.now() - elapsedTimerStartedAt);
  }, 250);
}

function stopElapsedTimer({ reset = false } = {}) {
  if (elapsedTimerId) {
    clearInterval(elapsedTimerId);
    elapsedTimerId = 0;
  }

  if (reset) {
    elapsedTimerStartedAt = 0;
    setElapsedTimeMs(0);
  }
}

const videoStatusTrackers = {
  main: { labelEl: mainVideoLabel, videoEl: remoteVideo, baseText: 'Remote', rafId: 0 },
  pip: { labelEl: pipVideoLabel, videoEl: localVideo, baseText: 'Local', rafId: 0 }
};

function syncVideoTrackLabel(cardKey, videoEl, baseText) {
  const tracker = videoStatusTrackers[cardKey];
  if (!tracker) return;

  tracker.videoEl = videoEl;
  tracker.baseText = baseText;

  if (tracker.labelEl) {
    tracker.labelEl.innerText = `${baseText}: ? x ?`;
  }
}

function updateVideoTrackLabelState(cardKey) {
  const tracker = videoStatusTrackers[cardKey];
  if (!tracker || !tracker.labelEl || !tracker.videoEl) return;

  const { videoEl } = tracker;
  const windowWidth = Math.max(0, Math.round(videoEl.clientWidth || 0));
  const windowHeight = Math.max(0, Math.round(videoEl.clientHeight || 0));
  const streamWidth = Math.max(0, Math.round(videoEl.videoWidth || 0));
  const streamHeight = Math.max(0, Math.round(videoEl.videoHeight || 0));

  const renderedWidthText = windowWidth > 0 ? windowWidth : '?';
  const renderedHeightText = windowHeight > 0 ? windowHeight : '?';
  const streamWidthText = streamWidth > 0 ? streamWidth : '?';
  const streamHeightText = streamHeight > 0 ? streamHeight : '?';

  tracker.labelEl.innerText = `${tracker.baseText}: ${renderedWidthText} x ${renderedHeightText} (${streamWidthText} x ${streamHeightText})`;
}

function startVideoTrackTelemetry() {
  Object.keys(videoStatusTrackers).forEach((cardKey) => {
    const tracker = videoStatusTrackers[cardKey];
    if (!tracker) return;

    if (tracker.rafId) {
      cancelAnimationFrame(tracker.rafId);
    }

    const tick = () => {
      updateVideoTrackLabelState(cardKey);
      tracker.rafId = requestAnimationFrame(tick);
    };

    tick();
  });
}

startVideoTrackTelemetry();

// STREAM SETTINGS START
// filterInputs: the Echo Cancel / Noise Suppress / Auto Gain checkboxes of one input.
function getAudioFilterInputState(filterInputs = voiceFilterInputs) {
  return {
    echoCancellation: filterInputs[0] ? filterInputs[0].checked : true,
    noiseSuppression: filterInputs[1] ? filterInputs[1].checked : true,
    autoGainControl: filterInputs[2] ? filterInputs[2].checked : true
  };
}

function parseSampleRateFromUi() {
  const value = (audioSampleRate && audioSampleRate.value) || '48000 Hz';
  const match = value.match(/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 48000;
}

function parseBitDepthFromUi() {
  const value = (audioBitDepth && audioBitDepth.value) || '16-bit';
  const match = value.match(/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 16;
}

function parseChannelCountFromUi() {
  const value = (audioChannels && audioChannels.value) || 'Mono';
  return value.toLowerCase() === 'stereo' ? 2 : 1;
}

function parseRateBpsFromUi(selectElement, fallbackBps) {
  const value = selectElement && selectElement.value ? selectElement.value : '';
  const match = value.match(/(\d+)/);
  const parsedValue = match ? Number.parseInt(match[1], 10) : fallbackBps;
  return Number.isFinite(parsedValue) ? parsedValue * 1000 : fallbackBps;
}

function getAudioBitrateBps() {
  return parseRateBpsFromUi(audioBitrateCeiling, 256);
}

function getVideoBitrateBps() {
  return parseRateBpsFromUi(videoBitrateCeiling, 2000);
}

function resolveVideoConstraints() {
  const selectedResolution = (videoResolution && videoResolution.value) || '720p';
  const resolutionMap = {
    '360p': { width: { ideal: 640, max: 640 }, height: { ideal: 360, max: 360 } },
    '720p': { width: { ideal: 1280, max: 1280 }, height: { ideal: 720, max: 720 } },
    '1080p': { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 } }
  };

  return resolutionMap[selectedResolution] || resolutionMap['720p'];
}

function buildVideoConstraints(deviceId = null) {
  const constraints = {
    ...resolveVideoConstraints(),
    frameRate: { ideal: (videoFps && videoFps.value ? Number.parseFloat(videoFps.value) : 30), max: (videoFps && videoFps.value ? Number.parseFloat(videoFps.value) : 30) },
    aspectRatio: { ideal: 1.7777777778 }
  };

  if (deviceId) {
    constraints.deviceId = { exact: deviceId };
  }

  return constraints;
}

function buildAudioConstraints(deviceId = null, fallback = false, filterInputs = voiceFilterInputs) {
  const captureConfig = {
    ...getAudioFilterInputState(filterInputs),
    channelCount: { ideal: parseChannelCountFromUi(), max: parseChannelCountFromUi() },
    sampleRate: { ideal: parseSampleRateFromUi() },
    sampleSize: { ideal: parseBitDepthFromUi() }
  };

  if (fallback) {
    // Drops only the format hints; the input keeps its own filter choice
    // (a music input must not fall back to voice processing).
    const fallbackConfig = getAudioFilterInputState(filterInputs);

    if (deviceId) {
      fallbackConfig.deviceId = { exact: deviceId };
    }

    return fallbackConfig;
  }

  if (deviceId) {
    captureConfig.deviceId = { exact: deviceId };
  }

  return captureConfig;
}

function getPreferredAudioBitrateBps() {
  return getAudioBitrateBps();
}

function applyAudioSenderEncodingPreferences(audioSender) {
  if (!audioSender || typeof audioSender.getParameters !== 'function' || typeof audioSender.setParameters !== 'function') {
    return;
  }

  const preferredBitrateBps = getPreferredAudioBitrateBps();
  if (!Number.isFinite(preferredBitrateBps) || preferredBitrateBps <= 0) {
    return;
  }

  let audioParameters;
  try {
    audioParameters = audioSender.getParameters() || {};
  } catch (err) {
    console.warn('Audio sender parameters are unavailable:', err);
    return;
  }

  audioParameters.encodings = Array.isArray(audioParameters.encodings) && audioParameters.encodings.length > 0
    ? audioParameters.encodings.map(encoding => ({
        ...encoding,
        priority: 'high',
        maxBitrate: preferredBitrateBps
      }))
    : [{ priority: 'high', maxBitrate: preferredBitrateBps }];

  audioSender.setParameters(audioParameters)
    .catch(err => console.warn('Audio sender bitrate tuning skipped by browser:', err));
}

async function getAudioInputStream(deviceId = null, filterInputs = voiceFilterInputs) {
  const primaryConstraints = buildAudioConstraints(deviceId, false, filterInputs);

  try {
    return await navigator.mediaDevices.getUserMedia({ audio: primaryConstraints });
  } catch (err) {
    const fallbackConstraints = buildAudioConstraints(deviceId, true, filterInputs);
    return await navigator.mediaDevices.getUserMedia({ audio: fallbackConstraints });
  }
}

async function executeAutomatedAudioSwap() {
  if (!localStream || isMediaChanging) return;

  isMediaChanging = true;

  try {
    const currentAudioTracks = localStream.getAudioTracks();
    currentAudioTracks.forEach(track => {
      localStream.removeTrack(track);
      track.stop();
    });

    await new Promise(resolve => setTimeout(resolve, 50));

    const newStream = await navigator.mediaDevices.getUserMedia({
      audio: buildAudioConstraints(audioSource.value || null, false)
    });
    const newAudioTrack = newStream.getAudioTracks()[0];

    if (!newAudioTrack) {
      throw new Error('No audio track returned for the selected hardware profile.');
    }

    const isCurrentlyMuted = muteBtn.getAttribute('data-muted') === 'true';
    newAudioTrack.enabled = !isCurrentlyMuted;
    localStream.addTrack(newAudioTrack);

    syncLocalMixer();
    await sendSelectedAudioTrack();

    webRtcDebugger.start(peerConnection, localStream);
    await pushAudioEncodingParameters();
  } catch (err) {
    console.error('Audio configuration update failed:', err);
    alert('Could not apply the selected audio configuration.');
  } finally {
    isMediaChanging = false;
  }
}

async function executeAutomatedVideoScale() {
  if (!localStream) return;

  try {
    const videoTracks = localStream.getVideoTracks();
    if (!videoTracks || videoTracks.length === 0) return;

    await videoTracks[0].applyConstraints(buildVideoConstraints());
    await pushNetworkEncodingParameters();
  } catch (err) {
    console.error('Video configuration update failed:', err);
    alert('Could not apply the selected video configuration.');
  }
}

async function pushNetworkEncodingParameters() {
  if (!peerConnection) return;

  const videoSender = peerConnection.getSenders().find(sender => sender.track && sender.track.kind === 'video');
  if (!videoSender) return;

  try {
    const params = videoSender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }

    const selectedFps = Number.parseFloat((videoFps && videoFps.value) || '30');
    const selectedBitrateBps = getVideoBitrateBps();
    const degradationPreference = videoDegradation && videoDegradation.value === 'Maintain Resolution'
      ? 'maintain-resolution'
      : videoDegradation && videoDegradation.value === 'Balanced Mode'
        ? 'balanced'
        : 'maintain-framerate';

    params.encodings[0].maxFramerate = Number.isFinite(selectedFps) && selectedFps > 0 ? selectedFps : 30;
    params.encodings[0].maxBitrate = Number.isFinite(selectedBitrateBps) && selectedBitrateBps > 0 ? selectedBitrateBps : 2000000;
    params.degradationPreference = degradationPreference;

    await videoSender.setParameters(params);
  } catch (err) {
    console.error('Video sender parameter error:', err);
  }
}

async function pushAudioEncodingParameters() {
  if (!peerConnection) return;

  const audioSender = peerConnection.getSenders().find(sender => sender.track && sender.track.kind === 'audio');
  if (!audioSender) return;

  try {
    const params = audioSender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }

    const selectedBitrateBps = getAudioBitrateBps();
    params.encodings[0].maxBitrate = Number.isFinite(selectedBitrateBps) && selectedBitrateBps > 0 ? selectedBitrateBps : 256000;
    await audioSender.setParameters(params);
  } catch (err) {
    console.error('Audio sender parameter error:', err);
  }
}

async function applyVideoSourceById(videoDeviceId = null) {
  if (!localStream) return;

  const newStream = await navigator.mediaDevices.getUserMedia({
    video: buildVideoConstraints(videoDeviceId)
  });

  const newVideoTrack = newStream.getVideoTracks()[0];
  const oldVideoTrack = localStream.getVideoTracks()[0];

  if (!newVideoTrack) {
    throw new Error('No video track returned for selected profile.');
  }

  if (oldVideoTrack) {
    localStream.removeTrack(oldVideoTrack);
    oldVideoTrack.stop();
  }

  localStream.addTrack(newVideoTrack);
  localVideo.srcObject = localStream;

  if (peerConnection) {
    const senders = peerConnection.getSenders();
    const videoSender = senders.find(s => s.track && s.track.kind === 'video');
    if (videoSender) {
      await videoSender.replaceTrack(newVideoTrack);
      await pushNetworkEncodingParameters();
    }
  }
}

async function applyAudioSourceById(audioDeviceId = null) {
  if (!localStream) return;

  const newStream = await getAudioInputStream(audioDeviceId);
  const newAudioTrack = newStream.getAudioTracks()[0];
  const oldAudioTrack = localStream.getAudioTracks()[0];

  if (!newAudioTrack) {
    throw new Error('No audio track returned for selected profile.');
  }

  const isCurrentlyMuted = muteBtn.getAttribute('data-muted') === 'true';
  newAudioTrack.enabled = !isCurrentlyMuted;

  if (oldAudioTrack) {
    localStream.removeTrack(oldAudioTrack);
    oldAudioTrack.stop();
  }

  localStream.addTrack(newAudioTrack);

  syncLocalMixer();
  await sendSelectedAudioTrack();
  await pushAudioEncodingParameters();

  webRtcDebugger.start(peerConnection, localStream);
}

// LOCAL MIXER START
// Input 2 (music) is mixed with Input 1 (voice) in Web Audio and sent as one
// track. The mixer exists only while Input 2 is on; with Input 2 off the raw
// Input 1 track goes straight to the sender, exactly the single-input path.
let musicInputTrack = null;
let localMixer = null; // { destination, inputs: [{ source, gain }] }, Input 1 first

// The track the audio sender should carry right now.
function getSentAudioTrack() {
  if (localMixer) return localMixer.destination.stream.getAudioTracks()[0];
  return localStream ? localStream.getAudioTracks()[0] || null : null;
}

// Puts getSentAudioTrack() on the audio sender (replaceTrack, no renegotiation).
async function sendSelectedAudioTrack() {
  if (!peerConnection) return;

  const audioSender = peerConnection.getSenders().find(sender => sender.track && sender.track.kind === 'audio');
  const track = getSentAudioTrack();
  if (!audioSender || !track || audioSender.track === track) return;

  await audioSender.replaceTrack(track);
  applyAudioSenderEncodingPreferences(audioSender);
}

// Main Mute mutes everything: the raw Input 1 track and the mixer output.
function syncMainMute() {
  const enabled = muteBtn.getAttribute('data-muted') !== 'true';
  const voiceTrack = localStream ? localStream.getAudioTracks()[0] : null;
  const mixedTrack = localMixer ? localMixer.destination.stream.getAudioTracks()[0] : null;

  [voiceTrack, mixedTrack].forEach(track => {
    if (track) track.enabled = enabled;
  });
}

// Per-input gain (0-200 %) and mute; only applied while the mixer exists.
function syncMixerGains() {
  const controls = [
    [voiceGain, voiceGainValue, voiceMuteBtn],
    [musicGain, musicGainValue, musicMuteBtn]
  ];

  controls.forEach(([slider, valueLabel, muteButton], index) => {
    valueLabel.textContent = `${slider.value}%`;

    const input = localMixer ? localMixer.inputs[index] : null;
    if (!input) return;

    const level = muteButton.getAttribute('data-muted') === 'true' ? 0 : Number(slider.value) / 100;
    input.gain.gain.setTargetAtTime(level, input.gain.context.currentTime, 0.015);
  });
}

// (Re)connects the mixer to the current Input 1 and Input 2 tracks, or removes
// it when Input 2 is off. The output track stays the same while the mixer
// exists, so the sender only switches track when the mixer appears or goes.
function syncLocalMixer() {
  const voiceTrack = localStream ? localStream.getAudioTracks()[0] : null;
  const audioContext = musicInputTrack && voiceTrack ? getOrCreateAudioContext() : null;

  if (localMixer) {
    localMixer.inputs.forEach(({ source, gain }) => {
      source.disconnect();
      gain.disconnect();
    });
    localMixer.inputs = [];
  }

  if (!audioContext) {
    if (localMixer) {
      localMixer.destination.stream.getTracks().forEach(track => track.stop());
      localMixer = null;
    }
    return;
  }

  if (!localMixer) {
    localMixer = { destination: audioContext.createMediaStreamDestination(), inputs: [] };
  }

  localMixer.destination.channelCount = parseChannelCountFromUi();
  localMixer.inputs = [voiceTrack, musicInputTrack].map(track => {
    const source = audioContext.createMediaStreamSource(new MediaStream([track]));
    const gain = audioContext.createGain();
    source.connect(gain).connect(localMixer.destination);
    return { source, gain };
  });

  // A suspended context would send silence.
  resumeSharedAudioContext();
  syncMixerGains();
  syncMainMute();
}

// Starts Input 2 on deviceId, or turns it off when deviceId is empty.
async function applyMusicInput(deviceId) {
  if (musicInputTrack) {
    musicInputTrack.stop();
    musicInputTrack = null;
  }

  try {
    if (deviceId && localStream) {
      const stream = await getAudioInputStream(deviceId, musicFilterInputs);
      musicInputTrack = stream.getAudioTracks()[0] || null;
    }
  } finally {
    musicInputControls.hidden = !musicInputTrack;
    syncLocalMixer();
    await sendSelectedAudioTrack();
    webRtcDebugger.setMusicInputTrack(musicInputTrack);
  }
}
// LOCAL MIXER END
// STREAM SETTINGS END

function updateViewportLayoutMetrics() {
  const visualViewport = window.visualViewport;
  const viewportWidth = Math.round(visualViewport ? visualViewport.width : window.innerWidth);
  const viewportHeight = Math.round(visualViewport ? visualViewport.height : window.innerHeight);
  const isPortraitViewport = viewportHeight >= viewportWidth;

  document.documentElement.style.setProperty('--app-vh', `${viewportHeight}px`);

  const compactViewport = isPortraitViewport && viewportHeight < 700;
  document.body.classList.toggle('compact-viewport', compactViewport);
}

function scheduleViewportLayoutMetricsUpdate() {
  if (viewportMetricsRafId) {
    cancelAnimationFrame(viewportMetricsRafId);
  }

  viewportMetricsRafId = requestAnimationFrame(() => {
    viewportMetricsRafId = 0;
    updateViewportLayoutMetrics();
  });
}

function persistRoomKey() {
  try {
    const roomKeyValue = (roomKeyInput.value || '').trim();
    if (!roomKeyValue) {
      return;
    }

    localStorage.setItem(ROOM_KEY_STORAGE_KEY, roomKeyValue);
  } catch {
    // Ignore storage failures.
  }
}

function restoreRoomKey() {
  try {
    const savedRoomKey = localStorage.getItem(ROOM_KEY_STORAGE_KEY);
    if (typeof savedRoomKey === 'string' && savedRoomKey.trim()) {
      roomKeyInput.value = savedRoomKey;
    }
  } catch {
    // Ignore storage failures.
  }
}

function persistPipLayout() {
  try {
    const payload = {
      positionIndex: pipViewState.positionIndex,
      sizeIndex: pipViewState.sizeIndex
    };
    localStorage.setItem(PIP_LAYOUT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage failures.
  }
}

function restorePipLayout() {
  try {
    const raw = localStorage.getItem(PIP_LAYOUT_STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    const positionIndex = Number(parsed && parsed.positionIndex);
    const sizeIndex = Number(parsed && parsed.sizeIndex);

    if (Number.isInteger(positionIndex) && positionIndex >= 0 && positionIndex < PIP_POSITIONS.length) {
      pipViewState.positionIndex = positionIndex;
    }

    if (Number.isInteger(sizeIndex) && sizeIndex >= 0 && sizeIndex < PIP_SIZES.length) {
      pipViewState.sizeIndex = sizeIndex;
    }
  } catch {
    // Ignore invalid / corrupt storage.
  }
}

function setSelectValueIfPresent(selectElement, value) {
  if (!selectElement || !value) return;

  const hasExactMatch = Array.from(selectElement.options || []).some(option => option.value === value);
  if (hasExactMatch) {
    selectElement.value = value;
  }
}

function persistDeviceSettings() {
  try {
    const payload = {
      audio: {
        sampleRate: (audioSampleRate && audioSampleRate.value) || '48000 Hz',
        bitDepth: (audioBitDepth && audioBitDepth.value) || '16-bit',
        channels: (audioChannels && audioChannels.value) || 'Mono',
        bitrateCeiling: (audioBitrateCeiling && audioBitrateCeiling.value) || '256 kbps',
        filters: getAudioFilterInputState(),
        music: {
          deviceId: musicSource.value,
          filters: getAudioFilterInputState(musicFilterInputs),
          voiceGain: voiceGain.value,
          musicGain: musicGain.value,
          voiceMuted: voiceMuteBtn.getAttribute('data-muted') === 'true',
          musicMuted: musicMuteBtn.getAttribute('data-muted') === 'true'
        }
      },
      video: {
        resolution: (videoResolution && videoResolution.value) || '360p',
        fps: (videoFps && videoFps.value) || '15 FPS',
        degradation: (videoDegradation && videoDegradation.value) || 'Balanced Mode',
        bitrateCeiling: (videoBitrateCeiling && videoBitrateCeiling.value) || '500 kbps'
      }
    };

    localStorage.setItem(DEVICE_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage failures.
  }
}

// Input 2's device is applied once the device list is known (see init()).
let savedMusicDeviceId = '';

function restoreAudioFilterInputState(filterInputs, filterState) {
  ['echoCancellation', 'noiseSuppression', 'autoGainControl'].forEach((key, index) => {
    if (typeof filterState[key] === 'boolean' && filterInputs[index]) {
      filterInputs[index].checked = filterState[key];
    }
  });
}

function restoreDeviceSettings() {
  try {
    const raw = localStorage.getItem(DEVICE_SETTINGS_STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    const audioSettings = parsed && parsed.audio ? parsed.audio : {};
    const videoSettings = parsed && parsed.video ? parsed.video : {};
    const filterState = audioSettings.filters && typeof audioSettings.filters === 'object' ? audioSettings.filters : {};

    setSelectValueIfPresent(audioSampleRate, audioSettings.sampleRate);
    setSelectValueIfPresent(audioBitDepth, audioSettings.bitDepth);
    setSelectValueIfPresent(audioChannels, audioSettings.channels);
    setSelectValueIfPresent(audioBitrateCeiling, audioSettings.bitrateCeiling);

    restoreAudioFilterInputState(voiceFilterInputs, filterState);

    const musicSettings = audioSettings.music && typeof audioSettings.music === 'object' ? audioSettings.music : {};
    restoreAudioFilterInputState(musicFilterInputs, musicSettings.filters || {});
    savedMusicDeviceId = typeof musicSettings.deviceId === 'string' ? musicSettings.deviceId : '';
    if (musicSettings.voiceGain) voiceGain.value = musicSettings.voiceGain;
    if (musicSettings.musicGain) musicGain.value = musicSettings.musicGain;
    voiceMuteBtn.setAttribute('data-muted', musicSettings.voiceMuted === true);
    musicMuteBtn.setAttribute('data-muted', musicSettings.musicMuted === true);
    syncMixerGains();

    setSelectValueIfPresent(videoResolution, videoSettings.resolution);
    setSelectValueIfPresent(videoFps, videoSettings.fps);
    setSelectValueIfPresent(videoDegradation, videoSettings.degradation);
    setSelectValueIfPresent(videoBitrateCeiling, videoSettings.bitrateCeiling);
  } catch {
    // Ignore invalid / corrupt storage.
  }
}

async function registerPwaServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  if (!window.isSecureContext) {
    console.info('PWA install support is disabled on insecure origins. Use HTTPS or localhost.');
    return;
  }

  try {
    await navigator.serviceWorker.register('./sw.js');
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}

let remoteAudioGraph = null;
let sharedAudioContext = null;
let rememberedSpeakerVolume = 1;
let speakerMuteSource = null;

function destroyRemoteAudioGraph() {
  if (!remoteAudioGraph) return;

  try {
    const { mediaSource, gainNode, mediaStreamDestination, sinkEl } = remoteAudioGraph;

    if (mediaSource) {
      try {
        mediaSource.disconnect();
      } catch {
        // Ignore disconnect errors from an already-closed node.
      }
    }

    if (gainNode) {
      try {
        gainNode.disconnect();
      } catch {
        // Ignore disconnect errors from an already-closed node.
      }
    }

    if (mediaStreamDestination) {
      try {
        mediaStreamDestination.disconnect();
      } catch {
        // Ignore disconnect errors from an already-closed node.
      }
    }

    if (sinkEl && sinkEl.parentNode) {
      sinkEl.pause();
      sinkEl.srcObject = null;
      sinkEl.parentNode.removeChild(sinkEl);
    }
  } catch (err) {
    console.warn('Failed to destroy the remote audio graph:', err);
  } finally {
    remoteAudioGraph = null;
    if (webRtcDebugger && typeof webRtcDebugger.setRemoteAudioAnalyser === 'function') {
      webRtcDebugger.setRemoteAudioAnalyser(null);
    }
  }
}

function clampRange(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function formatEqValue(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0';

  if (numeric === 0) return '0';
  if (numeric === 12) return '+12';
  if (numeric === -12) return '-12';
  return `${numeric > 0 ? '+' : ''}${numeric.toFixed(1)}`;
}

// Created/resumed from the Call button click (a real user gesture) so it's
// already running by the time the remote audio track arrives.
function getOrCreateAudioContext() {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }

  if (sharedAudioContext && sharedAudioContext.state === 'closed') {
    sharedAudioContext = null;
  }

  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  sharedAudioContext = new AudioCtor();
  return sharedAudioContext;
}

function resumeSharedAudioContext() {
  const ctx = sharedAudioContext;
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch((err) => console.warn('Failed to resume shared audio context:', err));
  }
}

// Stage 3 graph: RTCRtpReceiver audio track -> MediaStreamSource -> Bass shelf
// -> Mid peak -> Treble shelf -> Gain -> MediaStreamDestination -> sink <audio>.
// Deliberately NOT createMediaElementSource(remoteVideo): tapping the video
// element directly caused Chrome to intermittently stop decoding the inbound
// RTP audio track on real networks (flat 0 audioLevel, total silence). Sourcing
// the graph from the raw MediaStreamTrack instead keeps RTP decoding fully
// independent of remoteVideo's own playback/volume state.
function ensureRemoteAudioGraph() {
  const audioTrack = remoteVideo?.srcObject?.getAudioTracks?.()[0];
  if (!audioTrack) {
    if (remoteAudioGraph) {
      destroyRemoteAudioGraph();
    }
    return null;
  }

  if (remoteAudioGraph && remoteAudioGraph.trackId === audioTrack.id) {
    return remoteAudioGraph;
  }

  if (remoteAudioGraph) {
    destroyRemoteAudioGraph();
  }

  const audioContext = getOrCreateAudioContext();
  if (!audioContext) return null;

  try {
    const audioOnlyStream = new MediaStream([audioTrack]);
    const mediaSource = audioContext.createMediaStreamSource(audioOnlyStream);

    const bass = audioContext.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 250;
    bass.gain.value = 0;

    const mid = audioContext.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 1;
    mid.gain.value = 0;

    const treble = audioContext.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.value = 4000;
    treble.gain.value = 0;

    const gainNode = audioContext.createGain();
    gainNode.gain.value = 1;

    const mediaStreamDestination = audioContext.createMediaStreamDestination();
    const sinkEl = document.createElement('audio');
    sinkEl.style.display = 'none';
    sinkEl.autoplay = true;
    sinkEl.srcObject = mediaStreamDestination.stream;
    document.body.appendChild(sinkEl);

    // getStats() inbound-rtp.audioLevel is unreliable once the track is no
    // longer consumed via an HTMLMediaElement; tap our own analyser instead
    // and feed it to the debug HUD for a live RX level meter.
    const analyserNode = audioContext.createAnalyser();
    analyserNode.fftSize = 256;

    mediaSource.connect(bass);
    mediaSource.connect(analyserNode);
    bass.connect(mid);
    mid.connect(treble);
    treble.connect(gainNode);
    gainNode.connect(mediaStreamDestination);

    // remoteVideo still renders video normally; silence its own audio via
    // volume (proven safe in stage 2) so only the processed sinkEl is audible.
    remoteVideo.volume = 0;

    remoteAudioGraph = { audioContext, mediaSource, bass, mid, treble, gainNode, mediaStreamDestination, sinkEl, analyserNode, trackId: audioTrack.id };
    if (webRtcDebugger && typeof webRtcDebugger.setRemoteAudioAnalyser === 'function') {
      webRtcDebugger.setRemoteAudioAnalyser(analyserNode);
    }
    return remoteAudioGraph;
  } catch (err) {
    console.warn('Remote audio graph setup failed:', err);
    return null;
  }
}

function resumeRemoteAudioContext() {
  const graph = remoteAudioGraph;
  if (!graph) return;

  if (graph.audioContext.state === 'suspended') {
    graph.audioContext.resume().catch((err) => console.warn('Failed to resume remote audio context:', err));
  }

  const playPromise = graph.sinkEl.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {});
  }
}

function syncRemoteAudioEqUi() {
  const bass = Number(speakerEqBass?.value ?? 0);
  const mid = Number(speakerEqMid?.value ?? 0);
  const treble = Number(speakerEqTreble?.value ?? 0);

  if (speakerEqBassValue) speakerEqBassValue.textContent = formatEqValue(bass);
  if (speakerEqMidValue) speakerEqMidValue.textContent = formatEqValue(mid);
  if (speakerEqTrebleValue) speakerEqTrebleValue.textContent = formatEqValue(treble);

  const graph = ensureRemoteAudioGraph();
  if (!graph) return;

  graph.bass.gain.value = bass;
  graph.mid.gain.value = mid;
  graph.treble.gain.value = treble;
  resumeRemoteAudioContext();
}

function applyRemoteEqPreset(presetName) {
  const presetMap = {
    flat: { bass: 0, mid: 0, treble: 0 },
    acoustic: { bass: -2, mid: 4, treble: -2 },
    scooped: { bass: 4, mid: -4, treble: 4 },
    bass: { bass: 6, mid: 0, treble: -2 },
    treble: { bass: -2, mid: 0, treble: 6 }
  };

  const selected = presetMap[presetName] || presetMap.flat;
  if (speakerEqBass) speakerEqBass.value = selected.bass;
  if (speakerEqMid) speakerEqMid.value = selected.mid;
  if (speakerEqTreble) speakerEqTreble.value = selected.treble;

  syncRemoteAudioEqUi();

  document.querySelectorAll('.speaker-preset-btn').forEach((button) => {
    button.classList.toggle('active', button.dataset.preset === presetName);
  });
}

function normalizeSpeakerVolume(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return 1;
  return clampRange(numericValue, 0, 2);
}

// Stage 3: mute drives the graph's gainNode when available, falling back to
// remoteVideo's own muted/volume when no audio track/graph exists yet.
function applySpeakerMuteState(isMuted) {
  if (!speakerBtn) return;

  speakerBtn.setAttribute('data-muted', isMuted ? 'true' : 'false');
  speakerBtn.classList.toggle('btn-toggle-active', isMuted);
  speakerBtn.classList.toggle('btn-strikethrough', isMuted);
  speakerBtn.innerText = 'Spk';
  speakerBtn.title = isMuted ? 'Unmute speaker' : 'Mute speaker';

  const graph = ensureRemoteAudioGraph();
  if (graph) {
    const currentVolume = Number(speakerVolume?.value ?? rememberedSpeakerVolume);
    graph.gainNode.gain.value = isMuted || currentVolume <= 0 ? 0 : currentVolume;
    resumeRemoteAudioContext();
  } else if (remoteVideo) {
    remoteVideo.muted = isMuted;
    remoteVideo.volume = isMuted ? 0 : 1;
  }

  if (isMuted && speakerVolume) {
    speakerVolume.value = 0;
    if (speakerVolumeValue) speakerVolumeValue.textContent = '0.00';
  }
}

function getSpeakerUnmuteVolume() {
  if (speakerMuteSource === 'slider') {
    speakerMuteSource = null;
    return 1;
  }

  const remembered = Number(rememberedSpeakerVolume);
  return Number.isFinite(remembered) && remembered > 0 ? remembered : 1;
}

// Stage 3: volume drives the graph's gainNode when available.
function syncRemoteSpeakerVolume() {
  const clamped = normalizeSpeakerVolume(speakerVolume?.value ?? rememberedSpeakerVolume);

  if (speakerVolume) {
    speakerVolume.value = clamped;
    speakerVolume.dataset.prevVolume = String(clamped);
  }
  if (speakerVolumeValue) {
    speakerVolumeValue.textContent = Number(clamped).toFixed(2);
  }

  const graph = ensureRemoteAudioGraph();
  if (clamped <= 0) {
    rememberedSpeakerVolume = Number.isFinite(Number(speakerVolume?.dataset.prevVolume)) ? Number(speakerVolume.dataset.prevVolume) : rememberedSpeakerVolume || 1;
    speakerMuteSource = 'slider';
    applySpeakerMuteState(true);
    if (graph) {
      graph.gainNode.gain.value = 0;
    }
    return;
  }

  rememberedSpeakerVolume = clamped;
  const shouldMute = speakerBtn?.getAttribute('data-muted') === 'true' && clamped > 0;
  applySpeakerMuteState(false);

  if (graph) {
    graph.gainNode.gain.value = shouldMute ? 0 : clamped;
    resumeRemoteAudioContext();
  }
}

function tryPlayRemoteVideo() {
  const playPromise = remoteVideo.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(err => {
      if (err && err.name === 'AbortError') {
        return;
      }
      console.warn('Remote video playback blocked:', err);
    });
  }

  if (remoteVideo && remoteVideo.srcObject) {
    const graph = ensureRemoteAudioGraph();
    resumeRemoteAudioContext();
    syncRemoteSpeakerVolume();
    syncRemoteAudioEqUi();
    if (graph) {
      webRtcDebugger.setRemoteAudioAnalyser(graph.analyserNode);
    }
    // A freshly created sink element always starts on the default output;
    // reapply whatever device the user had already selected in the picker.
    if (speakerOutput && speakerOutput.value) {
      applySpeakerOutputSelection();
    }
  }
}

function setCallButtonsEnabled(enabled) {
  callBtn.disabled = !enabled;
}

function syncCallButtonMode() {
  const isConnectedOrConnecting = Boolean(activeRoomName);
  callBtn.innerText = isConnectedOrConnecting ? 'Leave' : 'Call';
  callBtn.classList.toggle('btn-call-disconnect', isConnectedOrConnecting);
}

function setDeviceControlsEnabled(enabled) {
  audioSource.disabled = !enabled;
  musicSource.disabled = !enabled;
  videoSource.disabled = !enabled;
  muteBtn.disabled = !enabled;
  camBtn.disabled = !enabled;
}

function setPipControlsEnabled(enabled) {
  moveBtn.disabled = !enabled;
  swapBtn.disabled = !enabled;
  sizeBtn.disabled = !enabled;
}

function syncSelectedDeviceTitles() {
  const audioLabel = audioSource.selectedOptions[0] ? audioSource.selectedOptions[0].text : '';
  const videoLabel = videoSource.selectedOptions[0] ? videoSource.selectedOptions[0].text : '';
  audioSource.title = audioLabel;
  musicSource.title = musicSource.selectedOptions[0] ? musicSource.selectedOptions[0].text : '';
  videoSource.title = videoLabel;
}

function collapseDeviceSelector(selectElement) {
  if (!selectElement) return;

  requestAnimationFrame(() => {
    selectElement.blur();
  });
}

function markDeviceSelectorOpen(selectElement) {
  if (selectElement === audioSource) {
    deviceSelectUiState.audioOpenedAt = Date.now();
    return;
  }

  if (selectElement === videoSource) {
    deviceSelectUiState.videoOpenedAt = Date.now();
  }
}

function getDeviceSelectorOpenTime(selectElement) {
  if (selectElement === audioSource) {
    return deviceSelectUiState.audioOpenedAt;
  }

  if (selectElement === videoSource) {
    return deviceSelectUiState.videoOpenedAt;
  }

  return 0;
}

function handleDeviceSelectorClick(selectElement) {
  const openedAt = getDeviceSelectorOpenTime(selectElement);
  if (!openedAt) return;

  if (Date.now() - openedAt < DEVICE_SELECT_REFOCUS_GUARD_MS) {
    return;
  }

  collapseDeviceSelector(selectElement);
}

function applyPipPosition() {
  const position = PIP_POSITIONS[pipViewState.positionIndex];
  pipCard.style.top = position.top;
  pipCard.style.right = position.right;
  pipCard.style.bottom = position.bottom;
  pipCard.style.left = position.left;
  pipCard.style.transform = position.transform;
}

function applyPipSize() {
  const size = PIP_SIZES[pipViewState.sizeIndex];
  pipCard.style.width = size.width;
  pipCard.style.minWidth = size.minWidth;
  sizeBtn.innerText = 'Size';
  sizeBtn.dataset.currentSize = size.key;
}

function applyMainView() {
  if (pipViewState.mainView === 'remote') {
    if (mainVideoHost.firstElementChild !== remoteVideo) {
      mainVideoHost.appendChild(remoteVideo);
    }
    if (pipVideoHost.firstElementChild !== localVideo) {
      pipVideoHost.appendChild(localVideo);
    }

    syncVideoTrackLabel('main', remoteVideo, 'Remote');
    syncVideoTrackLabel('pip', localVideo, 'Local');
    localVideo.muted = true;
  } else {
    if (mainVideoHost.firstElementChild !== localVideo) {
      mainVideoHost.appendChild(localVideo);
    }
    if (pipVideoHost.firstElementChild !== remoteVideo) {
      pipVideoHost.appendChild(remoteVideo);
    }

    syncVideoTrackLabel('main', localVideo, 'Local');
    syncVideoTrackLabel('pip', remoteVideo, 'Remote');
    localVideo.muted = true;
  }

  swapBtn.classList.toggle('btn-pip-active', pipViewState.mainView === 'local');
}

function applyPipLayoutState() {
  applyPipPosition();
  applyPipSize();
  applyMainView();
}

function updateToggleButtonVisuals() {
  const isMuted = muteBtn.getAttribute('data-muted') === 'true';
  const isCameraOff = camBtn.getAttribute('data-off') === 'true';

  muteBtn.classList.toggle('btn-toggle-active', isMuted);
  camBtn.classList.toggle('btn-toggle-active', isCameraOff);
  muteBtn.classList.toggle('btn-strikethrough', isMuted);
  camBtn.classList.toggle('btn-strikethrough', isCameraOff);

  muteBtn.innerText = 'Mic';
  camBtn.innerText = 'Cam';

  muteBtn.title = isMuted ? 'Unmute (Space)' : 'Mute (Space)';
  camBtn.title = isCameraOff ? 'Turn camera on (C)' : 'Turn camera off (C)';
}

function isTypingIntoControl(target) {
  if (!target) return false;
  const tag = target.tagName ? target.tagName.toLowerCase() : '';
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function triggerButton(button) {
  if (!button || button.disabled) return;
  button.click();
}

function handleKeyboardShortcuts(event) {
  if (event.defaultPrevented || event.repeat) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (isTypingIntoControl(event.target)) return;

  const key = (event.key || '').toLowerCase();
  if (key === KEYBOARD_SHORTCUTS.call) {
    event.preventDefault();
    triggerButton(callBtn);
    return;
  }

  if (event.code === 'Space' || key === ' ' || key === 'spacebar') {
    event.preventDefault();
    triggerButton(muteBtn);
    return;
  }

  if (key === KEYBOARD_SHORTCUTS.camera) {
    event.preventDefault();
    triggerButton(camBtn);
    return;
  }

  if (key === KEYBOARD_SHORTCUTS.move) {
    event.preventDefault();
    triggerButton(moveBtn);
    return;
  }

  if (key === KEYBOARD_SHORTCUTS.swap) {
    event.preventDefault();
    triggerButton(swapBtn);
    return;
  }

  if (key === KEYBOARD_SHORTCUTS.size) {
    event.preventDefault();
    triggerButton(sizeBtn);
  }
}

function ensureLocalStreamReady() {
  if (localStream) return true;

  statusText.innerText = 'Camera and microphone access are required before starting a call.';
  return false;
}

setCallButtonsEnabled(false);
syncCallButtonMode();
setDeviceControlsEnabled(false);
setPipControlsEnabled(false);
setElapsedTimeMs(0);
restoreRoomKey();
restorePipLayout();
restoreDeviceSettings();
updateViewportLayoutMetrics();
applyPipLayoutState();
updateToggleButtonVisuals();
appVersionText.innerText = APP_VERSION;
window.addEventListener('keydown', handleKeyboardShortcuts);
window.addEventListener('resize', scheduleViewportLayoutMetricsUpdate);
window.addEventListener('orientationchange', scheduleViewportLayoutMetricsUpdate);

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleViewportLayoutMetricsUpdate);
  window.visualViewport.addEventListener('scroll', scheduleViewportLayoutMetricsUpdate);
}

function getSpeakerOutputSupportState() {
  const hasEnumerateDevices = Boolean(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices);
  const hasSetSinkId = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  return {
    hasEnumerateDevices,
    hasSetSinkId,
    supported: hasEnumerateDevices && hasSetSinkId
  };
}

function populateSpeakerOutputs() {
  if (!speakerOutput) return;

  speakerOutput.innerHTML = '';
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.text = 'System Default';
  defaultOption.title = 'System Default';
  speakerOutput.appendChild(defaultOption);

  const supportState = getSpeakerOutputSupportState();
  if (!supportState.supported) {
    speakerOutput.disabled = true;
    speakerOutput.title = 'Speaker output switching is unavailable in this browser.';
    return;
  }

  navigator.mediaDevices.enumerateDevices().then((devices) => {
    // Chrome/Windows also expose synthetic 'default' and 'communications' aliases
    // that duplicate a real physical device entry; we already provide our own
    // "System Default" option, so drop those aliases to avoid confusing duplicates.
    const outputDevices = devices.filter(device => device.kind === 'audiooutput'
      && device.deviceId !== 'default'
      && device.deviceId !== 'communications');

    outputDevices.forEach((device) => {
      const option = document.createElement('option');
      option.value = device.deviceId;
      option.text = device.label || `Speaker ${speakerOutput.length}`;
      option.title = option.text;
      speakerOutput.appendChild(option);
    });

    const hasDevices = outputDevices.length > 0;
    speakerOutput.disabled = !hasDevices;
    speakerOutput.title = hasDevices
      ? 'Choose the browser audio output device for the remote stream.'
      : 'No speaker output devices were detected for this browser session.';
  }).catch(() => {
    speakerOutput.disabled = true;
    speakerOutput.title = 'Speaker output devices could not be enumerated; using the system default.';
  });
}

async function applySpeakerOutputSelection() {
  if (!remoteVideo || !speakerOutput) return;

  const supportState = getSpeakerOutputSupportState();
  if (!supportState.supported) {
    speakerOutput.disabled = true;
    return;
  }

  // Once the graph exists, remoteVideo's own audio is silenced (volume 0), so
  // the sink device must be applied to the graph's sink element instead.
  // An empty value means "System Default", which setSinkId('') restores explicitly.
  const graph = ensureRemoteAudioGraph();
  const sinkTarget = graph?.sinkEl ?? remoteVideo;

  try {
    await sinkTarget.setSinkId(speakerOutput.value);
    resumeRemoteAudioContext();
  } catch (err) {
    console.warn('Failed to apply remote audio output device:', err);
    speakerOutput.value = '';
    speakerOutput.title = 'Speaker output device request was rejected; using the system default.';
  }
}

async function discoverDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();

  const selectedMusicDeviceId = musicSource.value || savedMusicDeviceId;
  audioSource.innerHTML = '';
  videoSource.innerHTML = '';
  musicSource.length = 1; // keep "Off"

  // Same 'default'/'communications' alias duplication as audiooutput applies
  // to audioinput devices on Windows/Chrome; drop those aliases here too.
  devices
    .filter(device => device.deviceId !== 'default' && device.deviceId !== 'communications')
    .forEach(device => {
      const option = document.createElement('option');
      option.value = device.deviceId;

      if (device.kind === 'audioinput') {
        option.text = device.label || `Microphone ${audioSource.length + 1}`;
        option.title = option.text;
        audioSource.appendChild(option);
        musicSource.appendChild(option.cloneNode(true));
      } else if (device.kind === 'videoinput') {
        option.text = device.label || `Camera ${videoSource.length + 1}`;
        option.title = option.text;
        videoSource.appendChild(option);
      }
    });

  setSelectValueIfPresent(musicSource, selectedMusicDeviceId);
  populateSpeakerOutputs();
  setDeviceControlsEnabled(true);
  syncSelectedDeviceTitles();
}

async function init() {
  try {
    const constraints = {
      video: buildVideoConstraints(),
      audio: buildAudioConstraints()
    };

    try {
      localStream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      localStream = await navigator.mediaDevices.getUserMedia({
        video: buildVideoConstraints(),
        audio: buildAudioConstraints(null, true)
      });
    }

    localVideo.srcObject = localStream;

    await discoverDevices();
    if (musicSource.value) {
      await applyMusicInput(musicSource.value).catch(err => {
        console.warn('Input 2 could not be restored:', err);
        musicSource.value = '';
      });
    }
    setCallButtonsEnabled(true);
    syncCallButtonMode();
    setPipControlsEnabled(true);
    statusText.innerText = 'Camera active. Enter a key above to connect.';
  } catch (err) {
    statusText.innerText = 'Error: System camera/microphone access denied.';
    setCallButtonsEnabled(false);
    syncCallButtonMode();
    setDeviceControlsEnabled(false);
    setPipControlsEnabled(false);
    console.error(err);
  }
}

function getValidatedKey() {
  const key = roomKeyInput.value.trim().replace(/[^a-zA-Z0-9-_]/g, '');
  if (!key) {
    alert('Please enter a valid alphanumeric key.');
    return null;
  }
  return key;
}

// CALL SESSION START
// Signaling, presence and recovery live in meeting-session.js; this section
// only connects that module to local media and the UI.

const CALL_STATUS_TEXT = {
  joining: roomName => `Joining room "${roomName}"...`,
  waiting: roomName => `In room "${roomName}". Waiting for the other person to join...`,
  connecting: () => 'Connecting...',
  connected: () => 'Connected',
  recovering: () => 'Connection unstable. Reconnecting...',
  'peer-left': roomName => `The other person left. Waiting in room "${roomName}"...`,
  full: roomName => `Room "${roomName}" is full. If you just reloaded, try again in a minute.`,
  error: () => 'Could not join the room. Check Firebase connectivity and try again.'
};

// The elapsed timer has two modes:
//  - 'waiting': counts from pressing Call until the call connects
//  - 'call':    counts the call duration; starts at zero when the call
//               connects and is NOT reset by an ICE restart or rejoin.
// When the call ends (Leave, or the other person leaves) the value freezes,
// so the last call duration stays visible; a new connection starts again at 0.
let elapsedTimerMode = null;

function freezeElapsedTimer() {
  elapsedTimerMode = null;
  stopElapsedTimer();
}

function setElapsedTimerMode(mode) {
  elapsedTimerMode = mode;

  if (!mode) {
    stopElapsedTimer({ reset: true });
  } else {
    startElapsedTimer({ reset: true });
  }

  if (elapsedTimeText) {
    elapsedTimeText.classList.toggle('elapsed-time-waiting', mode === 'waiting');
    elapsedTimeText.title = mode === 'waiting'
      ? 'Waiting time'
      : mode === 'call' ? 'Call duration' : 'Elapsed time';
  }
}

// Adds the local tracks (with our encoding preferences) to a new peer connection.
function attachLocalMedia(pc) {
  const audioTrack = getSentAudioTrack();
  const videoTrack = localStream.getVideoTracks()[0];

  if (audioTrack) {
    const audioSender = pc.addTrack(audioTrack, localStream);
    applyAudioSenderEncodingPreferences(audioSender);
  }

  if (videoTrack) {
    const videoSender = pc.addTrack(videoTrack, localStream);
    const videoParameters = videoSender.getParameters();
    videoParameters.encodings = videoParameters.encodings && videoParameters.encodings.length > 0
      ? videoParameters.encodings.map(encoding => ({ ...encoding, priority: 'high', maxBitrate: getVideoBitrateBps() }))
      : [{ priority: 'high', maxBitrate: getVideoBitrateBps() }];
    videoParameters.degradationPreference = 'maintain-framerate';
    videoSender.setParameters(videoParameters).catch(err => console.error('Video sender parameter error:', err));
  }
}

function handleRemoteTrack(event) {
  if (!remoteStream) {
    remoteStream = new MediaStream();
    remoteVideo.srcObject = remoteStream;
  }

  const existingTrackIds = new Set(remoteStream.getTracks().map(track => track.id));
  if (!existingTrackIds.has(event.track.id)) {
    remoteStream.addTrack(event.track);
  }

  event.track.addEventListener('unmute', () => {
    tryPlayRemoteVideo();
  });

  tryPlayRemoteVideo();
}

// Called by the session whenever the active peer connection changes (or goes away).
function handlePeerConnectionChange(pc) {
  if (peerConnection) {
    webRtcDebugger.stop();
    remoteStream = null;
    remoteVideo.srcObject = null;
    destroyRemoteAudioGraph();
  }

  peerConnection = pc || null;
  if (!peerConnection) return;

  remoteStream = new MediaStream();
  remoteVideo.srcObject = remoteStream;
  tryPlayRemoteVideo();
  webRtcDebugger.start(peerConnection, localStream);
}

function handleCallStatus(phase) {
  if (phase === 'connected' && elapsedTimerMode !== 'call') {
    setElapsedTimerMode('call');
  } else if (phase === 'peer-left' && elapsedTimerMode === 'call') {
    // Usually the end of the meeting: freeze the call duration, as on Leave.
    freezeElapsedTimer();
  }

  const statusFor = CALL_STATUS_TEXT[phase];
  if (statusFor) {
    statusText.innerText = statusFor(activeRoomName);
  }

  // The session has ended by itself; reset the UI but keep the message.
  if (phase === 'full' || phase === 'error') {
    endCallSession();
  }
}

function startCallSession(roomName) {
  activeRoomName = roomName;
  roomSignalDebugger.setRoomName(roomName);
  syncCallButtonMode();
  setElapsedTimerMode('waiting');

  meetingSession = createMeetingSession({
    db,
    roomName,
    rtcConfig: buildRtcConfig(),
    preparePeerConnection: attachLocalMedia,
    onStatus: handleCallStatus,
    onPeerConnection: handlePeerConnectionChange,
    onRemoteTrack: handleRemoteTrack
  });
}

async function endCallSession(statusMessage) {
  const session = meetingSession;
  meetingSession = null;
  activeRoomName = null;
  roomSignalDebugger.setRoomName(null);
  setCallButtonsEnabled(Boolean(localStream));
  syncCallButtonMode();

  freezeElapsedTimer();

  if (statusMessage) {
    statusText.innerText = statusMessage;
  }

  if (session) {
    await session.leave();
  }
  handlePeerConnectionChange(null);
}

callBtn.addEventListener('click', async () => {
  // Prime/resume the shared AudioContext on this guaranteed user gesture so
  // it's already running (not autoplay-suspended) once remote audio arrives.
  getOrCreateAudioContext();
  resumeSharedAudioContext();

  if (activeRoomName) {
    await endCallSession('Disconnected. Enter a key above to call again.');
    return;
  }

  if (!ensureLocalStreamReady()) return;

  const roomName = getValidatedKey();
  if (!roomName) return;

  if (!(await ensureFirebaseAuth())) return;

  startCallSession(roomName);
});

// Best effort; the Firebase server also removes our records via onDisconnect().
window.addEventListener('beforeunload', () => {
  if (meetingSession) {
    meetingSession.leave();
  }
});
// CALL SESSION END

muteBtn.addEventListener('click', () => {
  if (!localStream) return;

  const audioTracks = localStream.getAudioTracks();
  if (audioTracks.length > 0) {
    const isMuted = muteBtn.getAttribute('data-muted') === 'true';
    muteBtn.setAttribute('data-muted', !isMuted);
    syncMainMute();
    updateToggleButtonVisuals();
  }
});

camBtn.addEventListener('click', () => {
  if (!localStream) return;

  const videoTracks = localStream.getVideoTracks();
  if (videoTracks.length > 0) {
    const isCamOff = camBtn.getAttribute('data-off') === 'true';
    videoTracks[0].enabled = isCamOff;
    camBtn.setAttribute('data-off', !isCamOff);
    updateToggleButtonVisuals();
  }
});

if (speakerBtn) {
  speakerBtn.addEventListener('click', () => {
    const currentlyMuted = speakerBtn.getAttribute('data-muted') === 'true';
    const nextMuted = !currentlyMuted;

    if (nextMuted) {
      const current = Number(speakerVolume?.value ?? rememberedSpeakerVolume);
      rememberedSpeakerVolume = Number.isFinite(current) && current > 0 ? current : rememberedSpeakerVolume || 1;
      speakerMuteSource = null;
      if (speakerVolume) {
        speakerVolume.value = 0;
      }
      applySpeakerMuteState(true);
      return;
    }

    const unmuteVolume = getSpeakerUnmuteVolume();
    if (speakerVolume) {
      speakerVolume.value = unmuteVolume;
      if (speakerVolumeValue) speakerVolumeValue.textContent = Number(unmuteVolume).toFixed(2);
      speakerVolume.dataset.prevVolume = String(unmuteVolume);
    }

    applySpeakerMuteState(false);
    syncRemoteSpeakerVolume();
  });
}

if (speakerOutput) {
  speakerOutput.addEventListener('change', applySpeakerOutputSelection);
}

if (speakerVolume) {
  speakerVolume.addEventListener('input', () => {
    const nextVolume = Number(speakerVolume.value);
    const shouldMute = nextVolume <= 0;

    if (shouldMute) {
      speakerMuteSource = 'slider';
      rememberedSpeakerVolume = Number.isFinite(Number(speakerVolume.dataset.prevVolume)) ? Number(speakerVolume.dataset.prevVolume) : rememberedSpeakerVolume || 1;
      applySpeakerMuteState(true);
      return;
    }

    speakerMuteSource = null;
    rememberedSpeakerVolume = nextVolume;
    if (speakerVolume) {
      speakerVolume.dataset.prevVolume = String(nextVolume);
    }

    if (speakerBtn?.getAttribute('data-muted') === 'true') {
      applySpeakerMuteState(false);
    }

    syncRemoteSpeakerVolume();
  });
}

if (speakerEqBass) {
  speakerEqBass.addEventListener('input', syncRemoteAudioEqUi);
}

if (speakerEqMid) {
  speakerEqMid.addEventListener('input', syncRemoteAudioEqUi);
}

if (speakerEqTreble) {
  speakerEqTreble.addEventListener('input', syncRemoteAudioEqUi);
}

document.querySelectorAll('.speaker-preset-btn').forEach((button) => {
  button.addEventListener('click', () => {
    applyRemoteEqPreset(button.dataset.preset || 'flat');
  });
});

applyRemoteEqPreset('flat');
syncRemoteSpeakerVolume();

moveBtn.addEventListener('click', () => {
  pipViewState.positionIndex = (pipViewState.positionIndex + 1) % PIP_POSITIONS.length;
  applyPipPosition();
  persistPipLayout();
});

swapBtn.addEventListener('click', () => {
  pipViewState.mainView = pipViewState.mainView === 'remote' ? 'local' : 'remote';
  applyMainView();
});

sizeBtn.addEventListener('click', () => {
  pipViewState.sizeIndex = (pipViewState.sizeIndex + 1) % PIP_SIZES.length;
  applyPipSize();
  persistPipLayout();
});

const audioSettingsControls = [
  audioSampleRate,
  audioBitDepth,
  audioChannels,
  ...voiceFilterInputs,
  audioBitrateCeiling
];

// Shared by both inputs: a change re-captures Input 2 as well.
const sharedCaptureControls = [audioSampleRate, audioBitDepth, audioChannels];

const videoSettingsControls = [
  videoResolution,
  videoFps,
  videoDegradation,
  videoBitrateCeiling
];

audioSettingsControls.filter(Boolean).forEach(control => {
  control.addEventListener('change', async () => {
    persistDeviceSettings();

    if (!localStream) return;

    if (control === audioBitrateCeiling) {
      await pushAudioEncodingParameters();
      return;
    }

    await executeAutomatedAudioSwap();

    if (musicInputTrack && sharedCaptureControls.includes(control)) {
      await applyMusicInputFromUi();
    }
  });
});

async function applyMusicInputFromUi() {
  try {
    await applyMusicInput(musicSource.value);
  } catch (err) {
    console.error('Failed to switch Input 2:', err);
    musicSource.value = '';
    syncSelectedDeviceTitles();
    alert('Could not use the selected hardware as Input 2.');
  }
}

musicSource.addEventListener('change', async () => {
  syncSelectedDeviceTitles();
  collapseDeviceSelector(musicSource);
  if (!localStream) return;
  await applyMusicInputFromUi();
  persistDeviceSettings();
});

musicFilterInputs.forEach(control => {
  control.addEventListener('change', async () => {
    persistDeviceSettings();
    if (musicInputTrack) {
      await applyMusicInputFromUi();
    }
  });
});

[voiceGain, musicGain].forEach(slider => {
  slider.addEventListener('input', syncMixerGains);
  slider.addEventListener('change', persistDeviceSettings);
});

[voiceMuteBtn, musicMuteBtn].forEach(button => {
  button.addEventListener('click', () => {
    button.setAttribute('data-muted', button.getAttribute('data-muted') !== 'true');
    syncMixerGains();
    persistDeviceSettings();
  });
});

videoSettingsControls.filter(Boolean).forEach(control => {
  control.addEventListener('change', async () => {
    persistDeviceSettings();

    if (!localStream) return;

    if (control === videoFps || control === videoBitrateCeiling || control === videoDegradation) {
      await pushNetworkEncodingParameters();
      return;
    }

    await executeAutomatedVideoScale();
  });
});

roomKeyInput.addEventListener('input', persistRoomKey);
roomKeyInput.addEventListener('change', persistRoomKey);

function bindDeviceSourceEvents(selectElement, { label, sourceApplier }) {
  if (!selectElement) return;

  selectElement.addEventListener('pointerdown', (event) => {
    markDeviceSelectorOpen(event.target);
  });

  selectElement.addEventListener('click', (event) => {
    handleDeviceSelectorClick(event.target);
  });

  selectElement.addEventListener('change', async (event) => {
    if (!localStream) return;

    syncSelectedDeviceTitles();
    collapseDeviceSelector(event.target);

    const deviceId = event.target.value;
    if (!deviceId) return;

    try {
      await sourceApplier(deviceId);
    } catch (err) {
      console.error(`Failed to switch ${label} source:`, err);
      alert(`Could not switch to the selected ${label} hardware.`);
    }
  });
}

bindDeviceSourceEvents(videoSource, {
  label: 'camera',
  sourceApplier: applyVideoSourceById
});

bindDeviceSourceEvents(audioSource, {
  label: 'microphone',
  sourceApplier: applyAudioSourceById
});

registerPwaServiceWorker();
window.onload = init;
