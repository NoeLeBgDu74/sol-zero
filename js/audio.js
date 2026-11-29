// Sons de synthèse (WebAudio) : tir, pose, effacement, impact, saut, chute, bips.
let ctx = null, master = null, noiseBuf = null;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
// Annonceur vocal (synthèse vocale du navigateur, voix française si disponible)
let voiceOn = true, frVoice = null;
export function setVoice(on) { voiceOn = on; }
export function say(text, rate = 1.05) {
  if (!voiceOn || !window.speechSynthesis) return;
  try {
    if (!frVoice) { const vs = speechSynthesis.getVoices(); frVoice = vs.find(v => /fr/i.test(v.lang) && /google|natural|online/i.test(v.name)) || vs.find(v => /fr/i.test(v.lang)) || null; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; if (frVoice) u.voice = frVoice; u.rate = rate; u.pitch = 0.9; u.volume = master ? Math.min(1, master.gain.value * 1.6) : 0.8;
    speechSynthesis.speak(u);
  } catch (e) { }
}
let music = null;
// Nappe d'accords lente + pulsation basse ; change d'accord toutes les 4 mesures.
export function setMusic(on, intensity = 0) {
  if (!ctx) return;
  if (!music) {
    const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(out);
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.42; const fb = ctx.createGain(); fb.gain.value = 0.35; dl.connect(fb).connect(dl); dl.connect(lp);
    const voices = [0, 1, 2, 3].map(() => { const o = ctx.createOscillator(); o.type = 'sawtooth'; const g = ctx.createGain(); g.gain.value = 0.035; o.connect(g); g.connect(lp); g.connect(dl); o.start(); return o; });
    const bass = ctx.createOscillator(); bass.type = 'triangle'; const bg = ctx.createGain(); bg.gain.value = 0; bass.connect(bg).connect(out); bass.start();
    music = { out, lp, voices, bass, bg, step: 0, chord: 0, timer: null };
    const CH = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 64]]; // Am7 Fmaj7 G7 Em
    const f = n => 440 * Math.pow(2, (n - 69) / 12);
    const tick = () => {
      const t = ctx.currentTime, c = CH[music.chord];
      if (music.step % 16 === 0) { music.voices.forEach((o, i) => o.frequency.setTargetAtTime(f(c[i]) * (i === 3 ? 0.5 : 1), t, 0.6)); music.bass.frequency.setTargetAtTime(f(c[0] - 24), t, 0.05); music.chord = (music.chord + 1) % CH.length; }
      if (music.step % 2 === 0) { music.bg.gain.cancelScheduledValues(t); music.bg.gain.setValueAtTime(0.0001, t); music.bg.gain.exponentialRampToValueAtTime(0.09 + music.intensity * 0.08, t + 0.02); music.bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); }
      music.step++;
    };
    music.intensity = 0; music.timer = setInterval(tick, 250); tick();
  }
  if (music.lastOn === on && Math.abs((music.lastI ?? -1) - intensity) < 0.05) return;
  music.lastOn = on; music.lastI = intensity;
  music.intensity = intensity;
  const t = ctx.currentTime;
  music.out.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.8);
  music.lp.frequency.setTargetAtTime(700 + intensity * 1600, t, 0.5);
}
let wind = null;
export function setWind(level) {
  if (!ctx) return;
  if (!wind) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(master); src.start();
    wind = { f, g };
  }
  level = Math.round(level * 20) / 20; if (wind.last === level) return; wind.last = level;
  const t = ctx.currentTime;
  wind.g.gain.setTargetAtTime(0.03 + level * 0.35, t, 0.2);
  wind.f.frequency.setTargetAtTime(300 + level * 1800, t, 0.2);
}
export function setVolume(v) { if (master) master.gain.value = v; }
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, vol = 0.3, pan = 0) {
  if (!ctx) return; const t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.005, vol, dur); p.pan.value = pan;
  o.connect(g).connect(p).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, freq, q, vol = 0.3, type = 'bandpass', pan = 0) {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.003, vol, dur);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  s.connect(f).connect(g).connect(p).connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
const clampPan = p => Math.max(-1, Math.min(1, p || 0));
export const sfx = {
  shoot(near = 1, pan = 0) { tone('square', 900, 220, 0.09, 0.12 * near, clampPan(pan)); noise(0.06, 3000, 1, 0.1 * near, 'highpass', clampPan(pan)); },
  wall(near = 1, pan = 0) { tone('sawtooth', 500, 120, 0.18, 0.13 * near, clampPan(pan)); noise(0.1, 1500, 1, 0.12 * near, 'bandpass', clampPan(pan)); },
  place(near = 1, pan = 0) { tone('sine', 260, 140, 0.12, 0.28 * near, clampPan(pan)); noise(0.05, 600, 2, 0.15 * near, 'bandpass', clampPan(pan)); },
  erase(near = 1, pan = 0) { noise(0.25, 2400, 0.8, 0.28 * near, 'bandpass', clampPan(pan)); tone('triangle', 700, 90, 0.2, 0.12 * near, clampPan(pan)); },
  hit(near = 1, pan = 0) { tone('square', 180, 60, 0.18, 0.3 * near, clampPan(pan)); noise(0.15, 400, 1, 0.3 * near, 'lowpass', clampPan(pan)); },
  hitMark() { tone('sine', 1300, 1600, 0.06, 0.18); },
  jump() { tone('sine', 300, 520, 0.12, 0.08); },
  land() { noise(0.08, 300, 1, 0.12, 'lowpass'); },
  dry() { tone('square', 140, 120, 0.05, 0.08); },
  fall() { tone('sawtooth', 600, 50, 1.4, 0.18); },
  beep(hi) { tone('sine', hi ? 1320 : 660, hi ? 1320 : 660, hi ? 0.4 : 0.15, 0.22); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone('triangle', f, f, 0.25, 0.2), i * 110)); },
  lose() { [392, 330, 262].forEach((f, i) => setTimeout(() => tone('triangle', f, f * 0.98, 0.3, 0.2), i * 150)); },
  rail(near = 1, pan = 0) { tone('sawtooth', 2400, 300, 0.35, 0.16 * near, clampPan(pan)); tone('sine', 120, 60, 0.4, 0.25 * near, clampPan(pan)); },
  blast(near = 1, pan = 0) { noise(0.4, 500, 0.6, 0.4 * near, 'lowpass', clampPan(pan)); tone('sine', 90, 40, 0.35, 0.3 * near, clampPan(pan)); },
  hook(near = 1, pan = 0) { tone('square', 1200, 400, 0.12, 0.08 * near, clampPan(pan)); noise(0.25, 4000, 2, 0.08 * near, 'bandpass', clampPan(pan)); },
  boom(near = 1, pan = 0) { noise(0.9, 180, 0.5, 0.55 * near, 'lowpass', clampPan(pan)); tone('sine', 70, 30, 0.8, 0.4 * near, clampPan(pan)); },
  step(near = 1, pan = 0) { noise(0.06, 900 + Math.random() * 500, 1.2, 0.1 * near, 'bandpass', clampPan(pan)); tone('sine', 110, 70, 0.06, 0.06 * near, clampPan(pan)); },
  orb(near = 1, pan = 0) { [660, 880, 1320].forEach((f, i) => setTimeout(() => tone('triangle', f, f * 1.01, 0.18, 0.18 * near, clampPan(pan)), i * 60)); },
  orbSpawn(near = 1, pan = 0) { tone('sine', 1500, 1800, 0.5, 0.08 * Math.max(near, 0.4), clampPan(pan)); },
  thunder() { noise(2.2, 120, 0.4, 0.5, 'lowpass'); setTimeout(() => noise(1.4, 260, 0.5, 0.25, 'lowpass'), 180); },
  bounce() { tone('sine', 200, 900, 0.25, 0.25); tone('triangle', 400, 1400, 0.2, 0.1); },
  magnet(near = 1, pan = 0) { tone('sawtooth', 80, 160, 0.5, 0.22 * near, clampPan(pan)); tone('sine', 900, 300, 0.4, 0.1 * near, clampPan(pan)); },
  chat() { tone('sine', 880, 1100, 0.12, 0.12); },
  crumble(near = 1) { noise(0.35, 200, 0.7, 0.18 * near, 'lowpass'); },
  warn() { tone('sawtooth', 220, 200, 0.5, 0.12); },
};
