// Audio quality tests. Open tests/audio-quality.html in a browser, or run tests/run_tests.py.
import { tuneOpusSdp } from '../meeting-session.js';

const results = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function test(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, pass: true, detail: detail || '' });
  } catch (err) {
    results.push({ name, pass: false, detail: err.message });
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------- unit: tuneOpusSdp

const CHROME_SDP = [
  'v=0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9',
  'a=rtpmap:111 opus/48000/2',
  'a=fmtp:111 minptime=10;useinbandfec=1',
  'a=rtpmap:63 red/48000/2',
  'a=fmtp:63 111/111',
  'a=rtpmap:9 G722/8000',
  'm=video 9 UDP/TLS/RTP/SAVPF 96',
  'a=rtpmap:96 VP8/90000',
  'a=fmtp:96 x-google-start-bitrate=800',
  ''
].join('\r\n');

const FIREFOX_SDP = [
  'v=0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 109 9',
  'a=rtpmap:109 opus/48000/2',
  'a=fmtp:109 maxplaybackrate=48000;stereo=1;useinbandfec=1',
  'a=rtpmap:9 G722/8000',
  ''
].join('\r\n');

function fmtpOf(sdp, payloadType) {
  const line = sdp.split('\r\n').find(l => l.startsWith(`a=fmtp:${payloadType} `));
  return line ? line.slice(`a=fmtp:${payloadType} `.length).split(';') : [];
}

await test('Chrome-style Opus fmtp gets stereo, sprop-stereo and maxaveragebitrate', () => {
  const params = fmtpOf(tuneOpusSdp(CHROME_SDP), 111);
  for (const p of ['minptime=10', 'useinbandfec=1', 'stereo=1', 'sprop-stereo=1', 'maxaveragebitrate=510000']) {
    assert(params.includes(p), `missing ${p} in ${params.join(';')}`);
  }
  return params.join(';');
});

await test('Firefox-style fmtp with stereo=1 gets no duplicate key', () => {
  const params = fmtpOf(tuneOpusSdp(FIREFOX_SDP), 109);
  assert(params.filter(p => p.startsWith('stereo=')).length === 1, `duplicate stereo: ${params.join(';')}`);
  assert(params.includes('maxaveragebitrate=510000'), 'missing maxaveragebitrate');
  return params.join(';');
});

await test('Opus on a non-111 payload type is found', () => {
  assert(fmtpOf(tuneOpusSdp(FIREFOX_SDP), 109).includes('sprop-stereo=1'), 'payload 109 not tuned');
});

await test('Other codecs and video lines are untouched', () => {
  const tuned = tuneOpusSdp(CHROME_SDP).split('\r\n');
  const original = CHROME_SDP.split('\r\n');
  const changed = original.filter((line, i) => line !== tuned[i]);
  assert(changed.length === 1 && changed[0].startsWith('a=fmtp:111 '), `changed lines: ${changed.join(' | ')}`);
});

await test('SDP without Opus is returned unchanged', () => {
  const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 9\r\na=rtpmap:9 G722/8000\r\n';
  assert(tuneOpusSdp(sdp) === sdp, 'SDP was modified');
});

await test('tuneOpusSdp is idempotent', () => {
  const once = tuneOpusSdp(CHROME_SDP);
  assert(tuneOpusSdp(once) === once, 'second pass changed the SDP');
});

// ---------------------------------------------------------------- integration: loopback call
// Two RTCPeerConnections in this page (no Firebase, no microphone). Chrome/Edge only:
// the receiver reads each Opus packet's TOC byte via encoded insertable streams.

const SEND_BITRATE_BPS = 256000;

// Stereo test signal: a different tone per channel plus quiet noise so Opus VBR has something to spend bits on.
function createStereoSource(ctx) {
  const merger = ctx.createChannelMerger(2);
  [440, 1760].forEach((hz, channel) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    osc.connect(merger, 0, channel);
    osc.start();

    const noise = ctx.createBufferSource();
    noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    noise.buffer.getChannelData(0).forEach((_, i, data) => { data[i] = (Math.random() * 2 - 1) * 0.05; });
    noise.loop = true;
    noise.connect(merger, 0, channel);
    noise.start();
  });

  const destination = ctx.createMediaStreamDestination();
  destination.channelCount = 2;
  merger.connect(destination);
  return destination.stream;
}

// Bit 2 of the Opus TOC byte (RFC 6716, 3.1) is the stereo flag of the encoded packet.
function countOpusPackets(receiver, counts) {
  const { readable, writable } = receiver.createEncodedStreams();
  readable.pipeThrough(new TransformStream({
    transform(frame, controller) {
      const toc = new Uint8Array(frame.data)[0];
      counts[(toc >> 2) & 1 ? 'stereo' : 'mono']++;
      controller.enqueue(frame);
    }
  })).pipeTo(writable);
}

async function measureCall(tune) {
  const ctx = new AudioContext({ sampleRate: 48000 });
  const stream = createStereoSource(ctx);
  const pc1 = new RTCPeerConnection();
  const pc2 = new RTCPeerConnection({ encodedInsertableStreams: true });
  pc1.onicecandidate = e => e.candidate && pc2.addIceCandidate(e.candidate);
  pc2.onicecandidate = e => e.candidate && pc1.addIceCandidate(e.candidate);

  const packets = { stereo: 0, mono: 0 };
  pc2.ontrack = e => countOpusPackets(e.receiver, packets);
  const sender = pc1.addTrack(stream.getAudioTracks()[0], stream);
  const toRemote = d => ({ type: d.type, sdp: tune ? tuneOpusSdp(d.sdp) : d.sdp });

  await pc1.setLocalDescription();
  await pc2.setRemoteDescription(toRemote(pc1.localDescription));
  await pc2.setLocalDescription();
  await pc1.setRemoteDescription(toRemote(pc2.localDescription));

  const params = sender.getParameters();
  params.encodings[0].maxBitrate = SEND_BITRATE_BPS;
  await sender.setParameters(params);

  const outbound = async () => {
    const stats = await pc1.getStats();
    return [...stats.values()].find(s => s.type === 'outbound-rtp' && s.kind === 'audio');
  };

  await sleep(4000); // let the encoder ramp up
  const start = await outbound();
  await sleep(3000);
  const end = await outbound();
  const kbps = ((end.bytesSent - start.bytesSent) * 8) / (end.timestamp - start.timestamp);
  const codec = (await pc1.getStats()).get(end.codecId);

  pc1.close();
  pc2.close();
  await ctx.close();
  return { kbps, packets, fmtp: codec ? codec.sdpFmtpLine || '' : '' };
}

const tuned = await measureCall(true).catch(error => ({ error }));
const untuned = await measureCall(false).catch(error => ({ error }));
const describe = m => `${m.kbps.toFixed(0)} kbps, packets: ${m.packets.stereo} stereo / ${m.packets.mono} mono`;
const mostlyStereo = m => m.packets.stereo > 0.9 * (m.packets.stereo + m.packets.mono);

await test('Loopback: negotiated Opus fmtp has stereo, maxaveragebitrate and useinbandfec', () => {
  if (tuned.error) throw tuned.error;
  for (const p of ['stereo=1', 'maxaveragebitrate=510000', 'useinbandfec=1']) {
    assert(tuned.fmtp.split(';').includes(p), `missing ${p} in "${tuned.fmtp}"`);
  }
  return tuned.fmtp;
});

await test('Loopback: encoder sends stereo Opus packets', () => {
  if (tuned.error) throw tuned.error;
  assert(mostlyStereo(tuned), describe(tuned));
  return describe(tuned);
});

await test('Loopback: send bitrate follows the 256 kbps ceiling (> 96 kbps)', () => {
  if (tuned.error) throw tuned.error;
  assert(tuned.kbps > 96, describe(tuned));
  return describe(tuned);
});

await test('Negative control: without tuning the encoder sends mono packets', () => {
  if (untuned.error) throw untuned.error;
  assert(untuned.packets.mono > 0.9 * (untuned.packets.stereo + untuned.packets.mono), describe(untuned));
  return describe(untuned);
});

// ---------------------------------------------------------------- integration: dual input (local mix)
// Same route as the app's local mixer (app.js, LOCAL MIXER): the call starts with the raw
// Input 1 track; Input 2 on = per-input gain nodes into one MediaStreamDestination whose
// track replaces the raw one on the sender; Input 2 off = the raw track goes back.
// Input 1 is a 440 Hz tone, Input 2 a 1000 Hz tone; the receiver measures both.

function toneTrack(ctx, hz) {
  const osc = ctx.createOscillator();
  osc.frequency.value = hz;
  const destination = ctx.createMediaStreamDestination();
  destination.channelCount = 1;
  osc.connect(destination);
  osc.start();
  return destination.stream.getAudioTracks()[0];
}

// Returns the output track and the input nodes (kept referenced, as the app does in localMixer.inputs).
function buildMixer(ctx, tracks) {
  const destination = ctx.createMediaStreamDestination();
  destination.channelCount = 1;
  const inputs = tracks.map(track => {
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const gain = ctx.createGain();
    source.connect(gain).connect(destination);
    return { source, gain };
  });
  return { track: destination.stream.getAudioTracks()[0], inputs };
}

// Level (dB) of the received audio at each frequency.
function toneLevels(analyser, frequencies) {
  const bins = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(bins);
  const binHz = analyser.context.sampleRate / analyser.fftSize;
  return frequencies.map(hz => bins[Math.round(hz / binHz)]);
}

async function measureDualInputCall() {
  const sendCtx = new AudioContext({ sampleRate: 48000 });
  const receiveCtx = new AudioContext({ sampleRate: 48000 });
  const voiceTrack = toneTrack(sendCtx, 440);
  const musicTrack = toneTrack(sendCtx, 1000);

  const pc1 = new RTCPeerConnection();
  const pc2 = new RTCPeerConnection();
  pc1.onicecandidate = e => e.candidate && pc2.addIceCandidate(e.candidate);
  pc2.onicecandidate = e => e.candidate && pc1.addIceCandidate(e.candidate);

  const analyser = receiveCtx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0; // smoothing only advances on reads; read once per phase
  const sinkEl = new Audio(); // Chrome only feeds a remote track to Web Audio while a media element plays it
  sinkEl.muted = true;
  let receiveSource; // keep a reference: an unreferenced source node can be garbage-collected (silence)
  pc2.ontrack = e => {
    sinkEl.srcObject = new MediaStream([e.track]);
    sinkEl.play().catch(() => {});
    receiveSource = receiveCtx.createMediaStreamSource(sinkEl.srcObject);
    receiveSource.connect(analyser);
  };

  const sender = pc1.addTrack(voiceTrack, new MediaStream([voiceTrack]));
  const toRemote = d => ({ type: d.type, sdp: tuneOpusSdp(d.sdp) });
  await pc1.setLocalDescription();
  await pc2.setRemoteDescription(toRemote(pc1.localDescription));
  await pc2.setLocalDescription();
  await pc1.setRemoteDescription(toRemote(pc2.localDescription));

  const params = sender.getParameters();
  params.encodings[0].maxBitrate = SEND_BITRATE_BPS;
  await sender.setParameters(params);

  const outbound = async () => {
    const stats = await pc1.getStats();
    return [...stats.values()].find(s => s.type === 'outbound-rtp' && s.kind === 'audio');
  };
  const phase = async () => {
    await sleep(3000);
    const start = await outbound();
    await sleep(2000);
    const end = await outbound();
    const codec = (await pc1.getStats()).get(end.codecId);
    return {
      levels: toneLevels(analyser, [440, 1000]),
      kbps: ((end.bytesSent - start.bytesSent) * 8) / (end.timestamp - start.timestamp),
      fmtp: codec ? codec.sdpFmtpLine || '' : '',
      maxBitrate: sender.getParameters().encodings[0].maxBitrate
    };
  };

  const single = await phase();
  const mixer = buildMixer(sendCtx, [voiceTrack, musicTrack]);
  await sender.replaceTrack(mixer.track);
  const mixed = await phase();
  mixer.track.stop(); // as the app: stop the mixer output, then put the raw track back
  await sender.replaceTrack(voiceTrack);
  const off = await phase();

  pc1.close();
  pc2.close();
  await sendCtx.close();
  await receiveCtx.close();
  return { single, mixed, off };
}

const dual = await measureDualInputCall().catch(error => ({ error }));
const HEARD_DB = -50; // a tone at full scale lands around -10 dB; silence is below -100 dB
const describeLevels = p => `440 Hz ${p.levels[0].toFixed(0)} dB, 1000 Hz ${p.levels[1].toFixed(0)} dB, ${p.kbps.toFixed(0)} kbps`;

await test('Dual input: single-input path sends Input 1 only', () => {
  if (dual.error) throw dual.error;
  const [voice, music] = dual.single.levels;
  assert(voice > HEARD_DB && music < HEARD_DB, describeLevels(dual.single));
  return describeLevels(dual.single);
});

await test('Dual input: mixer output carries both inputs', () => {
  if (dual.error) throw dual.error;
  const [voice, music] = dual.mixed.levels;
  assert(voice > HEARD_DB && music > HEARD_DB, describeLevels(dual.mixed));
  return describeLevels(dual.mixed);
});

await test('Dual input: swapping to the mixer keeps the Opus fmtp and bitrate ceiling', () => {
  if (dual.error) throw dual.error;
  const { single, mixed } = dual;
  assert(mixed.fmtp === single.fmtp, `fmtp changed: "${single.fmtp}" -> "${mixed.fmtp}"`);
  assert(mixed.maxBitrate === SEND_BITRATE_BPS, `maxBitrate is ${mixed.maxBitrate}`);
  assert(mixed.kbps > 96, describeLevels(mixed));
  return `${mixed.fmtp}; ${mixed.kbps.toFixed(0)} kbps`;
});

await test('Dual input: Input 2 off returns to Input 1 only', () => {
  if (dual.error) throw dual.error;
  const [voice, music] = dual.off.levels;
  assert(voice > HEARD_DB && music < HEARD_DB, describeLevels(dual.off));
  return describeLevels(dual.off);
});

// ---------------------------------------------------------------- report

const failed = results.filter(r => !r.pass).length;
document.getElementById('results').innerHTML = results
  .map(r => `<li class="${r.pass ? 'pass' : 'fail'}">${r.name}<small>${r.detail}</small></li>`)
  .join('');
document.getElementById('summary').textContent = failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`;
document.title = failed ? `FAIL ${failed}` : 'PASS';

if (new URLSearchParams(location.search).has('report')) {
  fetch('/__results', { method: 'POST', body: JSON.stringify(results) });
}
