// ============================================================================
//  AUDIO — musica medievale ed effetti sonori generati con la Web Audio API.
//  Tutto è sintetizzato al momento: nessun file audio, nessuna licenza esterna.
//  - Musica: bordone (ghironda/cornamusa), melodia di liuto in modo dorico,
//    tamburo a cornice. Due sezioni che si alternano, in loop.
//  - Effetti: selezione, movimento, corno di guerra, colpi di spada, caduti,
//    fine turno (campana), trombe di vittoria, corno di sconfitta, errore.
// ============================================================================
const prefs = JSON.parse(localStorage.getItem('bs-audio') || '{"music":true,"sfx":true,"volume":0.7}');
const save = () => localStorage.setItem('bs-audio', JSON.stringify(prefs));

let ctx = null, master, musicBus, sfxBus, noiseBuf, analyser;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = prefs.volume;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048; comp.connect(analyser);
  // riverbero semplice (sala di pietra)
  const verb = ctx.createConvolver(); verb.buffer = impulse(2.4, 2.8);
  const wet = ctx.createGain(); wet.gain.value = 0.28; verb.connect(wet).connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? 0.55 : 0;
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.9 : 0;
  for (const b of [musicBus, sfxBus]) { b.connect(master); b.connect(verb); }
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
function impulse(sec, decay) {
  const len = ctx.sampleRate * sec, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return buf;
}

// ---------------------------------------------------------------- strumenti
function env(g, t, a, peak, dur, rel = 0.08) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
// liuto: corda pizzicata (Karplus-Strong semplificato con onde + filtro che si chiude)
function lute(bus, t, midi, dur = 0.6, vel = 0.22) {
  const f = mtof(midi);
  const g = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
  for (const [type, mul, amp] of [['triangle', 1, 1], ['sawtooth', 2, 0.18], ['sine', 3, 0.12]]) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = type; o.frequency.value = f * mul; o.detune.value = (Math.random() - 0.5) * 6;
    og.gain.value = amp; o.connect(og).connect(lp); o.start(t); o.stop(t + dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g).connect(bus);
}
// bordone di ghironda/cornamusa
function drone(bus, t, midi, dur, vel = 0.05) {
  const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 2;
  for (const [m, a] of [[midi, 1], [midi + 7, 0.6], [midi - 12, 0.5]]) {
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 4.5 + Math.random(); lg.gain.value = 2.5;
    lfo.connect(lg).connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.1);
    og.gain.value = a; o.connect(og).connect(lp); o.start(t); o.stop(t + dur + 0.1);
  }
  env(g, t, 0.6, vel, dur, 0.6); lp.connect(g).connect(bus);
}
// flauto dolce / cennamella per la melodia alta
function recorder(bus, t, midi, dur, vel = 0.07) {
  const o = ctx.createOscillator(), g = ctx.createGain(), n = noiseSrc(t, dur), ng = ctx.createGain(), bp = ctx.createBiquadFilter();
  o.type = 'sine'; o.frequency.value = mtof(midi);
  const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.2; vg.gain.value = 6;
  vib.connect(vg).connect(o.detune); vib.start(t + 0.15); vib.stop(t + dur);
  bp.type = 'bandpass'; bp.frequency.value = mtof(midi) * 2; bp.Q.value = 8; ng.gain.value = 0.25;
  n.connect(bp).connect(ng).connect(g);
  o.connect(g); env(g, t, 0.04, vel, dur, 0.1); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noiseSrc(t, dur) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t); s.stop(t + dur + 0.05); return s; }
// tamburo a cornice
function drum(bus, t, low = true, vel = 0.5) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(low ? 110 : 190, t); o.frequency.exponentialRampToValueAtTime(low ? 48 : 90, t + 0.18);
  g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (low ? 0.35 : 0.15));
  o.connect(g).connect(bus); o.start(t); o.stop(t + 0.4);
  const n = noiseSrc(t, 0.06), ng = ctx.createGain(), hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = low ? 600 : 1800;
  ng.gain.setValueAtTime(vel * 0.4, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); n.connect(hp).connect(ng).connect(bus);
}
// ottone (tromba naturale / corno)
function brass(bus, t, midi, dur, vel = 0.2, bright = 6) {
  const f = mtof(midi), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 1.5;
  lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.linearRampToValueAtTime(f * bright, t + 0.07); lp.frequency.exponentialRampToValueAtTime(f * (bright * 0.6), t + dur);
  for (const det of [-5, 4]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.985, t); o.frequency.linearRampToValueAtTime(f, t + 0.05);
    o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
  }
  env(g, t, 0.03, vel, dur, 0.12); lp.connect(g).connect(bus);
}

// ---------------------------------------------------------------- musica
// modo dorico in Re: note della melodia (midi), 0 = pausa. Ogni passo = croma.
const SECTIONS = [
  { root: 50, mel: [62, 0, 65, 64, 62, 60, 62, 0, 69, 0, 67, 65, 64, 62, 64, 0, 65, 67, 69, 72, 71, 69, 67, 0, 65, 64, 62, 60, 62, 0, 0, 0], flute: false },
  { root: 50, mel: [69, 0, 69, 71, 72, 71, 69, 67, 65, 0, 67, 69, 67, 65, 64, 0, 62, 64, 65, 67, 69, 67, 65, 64, 62, 0, 60, 0, 62, 0, 0, 0], flute: true },
  { root: 48, mel: [60, 0, 64, 67, 72, 0, 71, 69, 67, 0, 65, 64, 65, 67, 64, 0, 62, 0, 65, 64, 62, 60, 59, 0, 60, 0, 62, 0, 62, 0, 0, 0], flute: false },
  { root: 50, mel: [74, 72, 71, 69, 67, 0, 69, 71, 72, 0, 69, 0, 67, 65, 64, 0, 65, 64, 62, 64, 65, 67, 69, 0, 62, 0, 0, 64, 62, 0, 0, 0], flute: true },
];
const STEP = 60 / 96 / 2; // 96 bpm, crome
let musicTimer = null, nextT = 0, step = 0, sec = 0;
function scheduleMusic() {
  while (nextT < ctx.currentTime + 0.4) {
    const S = SECTIONS[sec], i = step % 32;
    if (i === 0) drone(musicBus, nextT, S.root, STEP * 32 + 0.4);
    const n = S.mel[i];
    if (n) {
      lute(musicBus, nextT, n - 12 * (S.flute ? 1 : 0), 0.7, 0.16);
      if (S.flute && i % 2 === 0) recorder(musicBus, nextT, n, STEP * 1.9, 0.045);
    }
    if (i % 4 === 0) lute(musicBus, nextT, S.root + 12 + (i % 8 ? 7 : 0), 0.9, 0.07); // accompagnamento
    if (i % 8 === 0) drum(musicBus, nextT, true, 0.32);
    if (i % 8 === 5 || i % 8 === 6) drum(musicBus, nextT, false, 0.14);
    nextT += STEP; step++;
    if (step % 32 === 0) sec = (sec + 1) % SECTIONS.length;
  }
}
function startMusic() {
  if (!ensure() || musicTimer) return;
  nextT = ctx.currentTime + 0.1; step = 0;
  musicTimer = setInterval(scheduleMusic, 100);
}

// ---------------------------------------------------------------- effetti
const FX = {
  select() { const t = ctx.currentTime; lute(sfxBus, t, 74, 0.3, 0.32); lute(sfxBus, t + 0.05, 81, 0.25, 0.18); },
  group() { const t = ctx.currentTime; lute(sfxBus, t, 69, 0.3, 0.14); lute(sfxBus, t + 0.06, 74, 0.3, 0.14); lute(sfxBus, t + 0.12, 78, 0.35, 0.14); },
  move() { const t = ctx.currentTime; for (let i = 0; i < 4; i++) drum(sfxBus, t + i * 0.14, i % 2 === 0, 0.35); },
  error() { const t = ctx.currentTime; brass(sfxBus, t, 38, 0.25, 0.12, 2); },
  horn() { // corno di guerra all'inizio dell'assalto
    const t = ctx.currentTime; brass(sfxBus, t, 45, 0.9, 0.2, 3); brass(sfxBus, t + 0.95, 52, 1.2, 0.22, 3.5);
    for (let i = 0; i < 10; i++) drum(sfxBus, t + 0.3 + i * 0.09, true, 0.18 + i * 0.03);
  },
  clash(n = 6) { // colpi di spada sugli scudi
    const t0 = ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.07 + Math.random() * 0.09);
      const n1 = noiseSrc(t, 0.12), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      bp.type = 'bandpass'; bp.frequency.value = 2500 + Math.random() * 2500; bp.Q.value = 9;
      g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); n1.connect(bp).connect(g).connect(sfxBus);
      for (const f of [1800, 2650, 3900]) {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * (0.95 + Math.random() * 0.1);
        og.gain.setValueAtTime(0.05, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(og).connect(sfxBus); o.start(t); o.stop(t + 0.4);
      }
    }
  },
  fall(n = 3) { // caduti: tonfi sordi
    const t0 = ctx.currentTime + 0.2;
    for (let i = 0; i < Math.min(n, 8); i++) drum(sfxBus, t0 + i * 0.16 + Math.random() * 0.05, true, 0.45);
  },
  endTurn() { // campana
    const t = ctx.currentTime;
    for (const [m, a] of [[1, 0.2], [2.76, 0.08], [5.4, 0.05], [0.5, 0.1]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 330 * m;
      g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2); o.connect(g).connect(sfxBus); o.start(t); o.stop(t + 2.3);
    }
  },
  yourTurn() { const t = ctx.currentTime; brass(sfxBus, t, 60, 0.18, 0.14); brass(sfxBus, t + 0.2, 67, 0.4, 0.16); },
  victory() { // fanfara di trombe
    const t = ctx.currentTime;
    const notes = [[60, 0, 0.18], [60, 0.2, 0.18], [60, 0.4, 0.18], [67, 0.6, 0.55], [64, 1.2, 0.18], [67, 1.4, 0.18], [72, 1.6, 1.3]];
    for (const [m, d, len] of notes) { brass(sfxBus, t + d, m, len, 0.2, 7); brass(sfxBus, t + d, m - 12, len, 0.1, 4); }
    for (const [m, d] of [[64, 1.6], [67, 1.6]]) brass(sfxBus, t + d, m, 1.3, 0.12, 6);
    for (let i = 0; i < 12; i++) drum(sfxBus, t + 1.0 + i * 0.05, true, 0.2 + i * 0.02);
    drum(sfxBus, t + 1.6, true, 0.7);
  },
  defeat() { // corno lento e discendente
    const t = ctx.currentTime;
    for (const [m, d, len] of [[57, 0, 0.9], [55, 1, 0.9], [53, 2, 0.9], [50, 3, 2]]) brass(sfxBus, t + d, m, len, 0.16, 2.5);
    drum(sfxBus, t + 3, true, 0.5);
  },
};

export const sound = {
  prefs,
  // va chiamato da un gesto dell'utente (regole di autoplay dei browser)
  unlock() { if (!ensure()) return; if (prefs.music) startMusic(); },
  play(name, ...args) { if (!prefs.sfx || !ensure()) return; try { FX[name]?.(...args); } catch { /* audio non disponibile */ } },
  setMusic(on) { prefs.music = on; save(); if (!ensure()) return; musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, 0.3); if (on) startMusic(); },
  setSfx(on) { prefs.sfx = on; save(); if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); },
  setVolume(v) { prefs.volume = v; save(); if (ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
  // per i test: stato del motore audio
  status() { return { ctx: ctx?.state ?? 'none', music: !!musicTimer, ...prefs }; },
  // livello del segnale in uscita (0..1), per verificare che suoni davvero
  level() { if (!analyser) return 0; const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length); },
};
