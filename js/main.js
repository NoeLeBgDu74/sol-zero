// Démarrage : menus, création/connexion en ligne, entraînement contre l'IA, entrées clavier/souris, boucle.
import * as THREE from 'three';
import { Game, WEAPONS } from './game.js';
import { Net } from './net.js';
import { initAudio, setVolume, setVoice } from './audio.js';
import { SKINS } from './world.js';

const $ = id => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// ---------- réglages ----------
const store = { get(k, d) { try { const v = localStorage.getItem('solzero_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('solzero_' + k, JSON.stringify(v)); } catch (e) { } } };
const settings = { blockStyle: store.get('blockStyle', 'neon'), invY: store.get('invY', false), xcol: store.get('xcol', '#ffffff'), voice: store.get('voice', true), music: store.get('music', true), quality: store.get('quality', matchMedia('(pointer: coarse)').matches ? 'moyenne' : 'haute'), name: store.get('name', ''), sens: store.get('sens', 1), fov: store.get('fov', 85), vol: store.get('vol', 0.5) };
$('name').value = settings.name;
for (const k of ['sens', 'fov', 'vol']) {
  const el = $(k), lab = $(k + 'V');
  el.value = settings[k]; lab.textContent = k === 'vol' ? Math.round(settings[k] * 100) + ' %' : settings[k];
  el.oninput = () => { settings[k] = +el.value; store.set(k, settings[k]); lab.textContent = k === 'vol' ? Math.round(settings[k] * 100) + ' %' : settings[k]; if (k === 'vol') setVolume(settings.vol); if (k === 'fov' && game) { game.camera.fov = settings.fov; game.camera.updateProjectionMatrix(); } };
}
function applyQuality() {
  const q = settings.quality;
  renderer.setPixelRatio(q === 'basse' ? 0.75 : q === 'moyenne' ? 1 : Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  const sh = q !== 'basse';
  if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; for (const gm of [game, idleGame]) gm?.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); }
}
$('quality').value = settings.quality;
$('music').checked = settings.music;
$('blockStyle').value = settings.blockStyle; $('blockStyle').onchange = () => { settings.blockStyle = $('blockStyle').value; store.set('blockStyle', settings.blockStyle); };
$('invY').checked = settings.invY; $('invY').onchange = () => { settings.invY = $('invY').checked; store.set('invY', settings.invY); };
$('xcol').value = settings.xcol; document.documentElement.style.setProperty('--xcol', settings.xcol);
$('xcol').oninput = () => { settings.xcol = $('xcol').value; store.set('xcol', settings.xcol); document.documentElement.style.setProperty('--xcol', settings.xcol); };
$('voice').checked = settings.voice; setVoice(settings.voice);
$('voice').onchange = () => { settings.voice = $('voice').checked; store.set('voice', settings.voice); setVoice(settings.voice); };
$('music').onchange = () => { settings.music = $('music').checked; store.set('music', settings.music); if (game) game.opts.music = settings.music; };
$('quality').onchange = () => { settings.quality = $('quality').value; store.set('quality', settings.quality); applyQuality(); };
// ---------- profil : niveau, XP, statistiques, motifs de blocs ----------
const profile = Object.assign({ xp: 0, wins: 0, losses: 0, built: 0, erased: 0, hits: 0, skin: 0, streak: 0, best: 0 }, store.get('profile', {}));
const levelOf = xp => Math.floor(Math.sqrt(xp / 120)) + 1;
const xpFor = lvl => 120 * (lvl - 1) * (lvl - 1);
function renderProfile() {
  const lvl = levelOf(profile.xp), a = xpFor(lvl), b = xpFor(lvl + 1);
  $('pLvl').textContent = lvl; $('pXp').style.width = Math.round((profile.xp - a) / (b - a) * 100) + '%';
  $('pXpT').textContent = `${profile.xp - a} / ${b - a} XP`;
  $('pStats').innerHTML = `<span><b>${profile.wins}</b> victoires</span><span><b>${profile.losses}</b> défaites</span><span><b>${profile.best}</b> série max</span><span><b>${profile.erased}</b> blocs effacés</span>`;
  $('pSkins').innerHTML = SKINS.map(s => `<button class="skin ${s.id === profile.skin ? 'on' : ''} ${lvl < s.lvl ? 'locked' : ''}" data-id="${s.id}" title="${lvl < s.lvl ? 'Niveau ' + s.lvl : s.name}"><canvas width="48" height="48" data-skin="${s.id}"></canvas><span>${lvl < s.lvl ? '🔒 niv. ' + s.lvl : s.name}</span></button>`).join('');
  $('pSkins').querySelectorAll('canvas').forEach(c => drawSkinPreview(c, +c.dataset.skin));
  const got = profile.ach || {};
  $('pAch').innerHTML = ACH.map(a => `<span class="ach ${got[a.id] ? 'on' : ''}" title="${a.name} — ${a.desc}">${a.icon}</span>`).join('') + `<span class="small" style="align-self:center">${Object.keys(got).length} / ${ACH.length}</span>`;
  $('pSkins').querySelectorAll('.skin').forEach(b => b.onclick = () => { const s = SKINS[+b.dataset.id]; if (levelOf(profile.xp) < s.lvl) return; profile.skin = s.id; store.set('profile', profile); renderProfile(); });
}
function drawSkinPreview(c, id) {
  const g = c.getContext('2d'); g.fillStyle = '#156f87'; g.fillRect(0, 0, 48, 48);
  g.strokeStyle = '#2fd6ff'; g.lineWidth = 2;
  if (id === 1) for (let i = -48; i < 96; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 48, 48); g.stroke(); }
  if (id === 2) for (let y = 4; y < 52; y += 12) for (let x = 4 + (y / 12 % 2) * 6; x < 52; x += 12) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.stroke(); }
  if (id === 3) for (let y = 0; y < 48; y += 6) for (let x = 0; x < 48; x += 6) { g.fillStyle = (x + y) / 6 % 2 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.1)'; g.fillRect(x, y, 6, 3); }
  if (id === 4) { g.beginPath(); g.moveTo(6, 10); g.lineTo(24, 10); g.lineTo(24, 30); g.lineTo(42, 30); g.moveTo(10, 40); g.lineTo(30, 40); g.stroke(); }
  if (id === 5) { const gr = g.createLinearGradient(0, 0, 48, 48); gr.addColorStop(0, '#ffd76a'); gr.addColorStop(1, '#a8741c'); g.fillStyle = gr; g.fillRect(0, 0, 48, 48); }
  g.strokeStyle = id === 5 ? '#fff2b0' : '#2fd6ff'; g.lineWidth = 4; g.strokeRect(2, 2, 44, 44);
}
const ACH = [
  { id: 'first', icon: '🏆', name: 'Première victoire', desc: 'Gagner un match' },
  { id: 'flawless', icon: '💎', name: 'Sans faute', desc: 'Gagner sans perdre une manche' },
  { id: 'streak3', icon: '🔥', name: 'En feu', desc: '3 victoires d’affilée' },
  { id: 'hard', icon: '🤖', name: 'Plus fort que la machine', desc: 'Battre l’IA difficile' },
  { id: 'online', icon: '🌐', name: 'Duelliste', desc: 'Gagner un match en ligne' },
  { id: 'koth', icon: '👑', name: 'Roi du sommet', desc: 'Gagner un match Roi du sommet' },
  { id: 'magnet', icon: '🧲', name: 'Attraction fatale', desc: 'Gagner une manche à l’Aimant' },
  { id: 'sol10', icon: '🕳', name: 'Tapis volé', desc: 'Effacer 10 fois le sol sous l’adversaire' },
  { id: 'bomb5', icon: '💣', name: 'Artificier', desc: 'Faire sauter l’adversaire 5 fois' },
  { id: 'build500', icon: '🧱', name: 'Architecte', desc: 'Poser 500 blocs' },
  { id: 'erase200', icon: '✂', name: 'Gomme humaine', desc: 'Effacer 200 blocs' },
];
function onMatchEnd({ won, stats, score, winKinds = [], gm, mode, level, me }) {
  profile.ach ||= {}; profile.sol = (profile.sol || 0) + winKinds.filter(k => k === 'sol').length; profile.bombs = (profile.bombs || 0) + winKinds.filter(k => k === 'bombe').length;
  const unlock = id => { if (!profile.ach[id]) { profile.ach[id] = Date.now(); const a = ACH.find(x => x.id === id); setTimeout(() => game?.toast(`${a.icon} Succès débloqué : ${a.name}`), 2800); } };
  if (won) { unlock('first'); if (score[3 - me] === 0) unlock('flawless'); if (mode === 'solo' && level === 2) unlock('hard'); if (mode !== 'solo') unlock('online'); if (gm === 'koth') unlock('koth'); }
  if (winKinds.includes('aimant')) unlock('magnet');
  const before = levelOf(profile.xp);
  const gain = (won ? 150 : 50) + Math.min(80, stats.erased * 2) + Math.min(40, Math.round(stats.built * 0.3)) + Math.min(40, stats.hits * 3);
  profile.xp += gain; profile.built += stats.built; profile.erased += stats.erased; profile.hits += stats.hits;
  if (won) { profile.wins++; profile.streak++; profile.best = Math.max(profile.best, profile.streak); } else { profile.losses++; profile.streak = 0; }
  if (profile.streak >= 3) unlock('streak3'); if (profile.sol >= 10) unlock('sol10'); if (profile.bombs >= 5) unlock('bomb5'); if (profile.built >= 500) unlock('build500'); if (profile.erased >= 200) unlock('erase200');
  store.set('profile', profile);
  const after = levelOf(profile.xp);
  game?.toast(after > before ? `⭐ NIVEAU ${after} ! +${gain} XP` + (SKINS.find(s => s.lvl === after) ? ` · motif « ${SKINS.find(s => s.lvl === after).name} » débloqué` : '') : `+${gain} XP`);
  renderProfile();
}
renderProfile();
$('name').oninput = () => { settings.name = $('name').value.trim(); store.set('name', settings.name); };
const myName = () => settings.name || 'Joueur';
$('wlist').innerHTML = WEAPONS.map((w, i) => `<div><span class="ic">${w.icon}</span><b>${i + 1}. ${w.name}</b><span>${w.desc} · ${w.cost} énergie</span></div>`).join('');
$('weapons').innerHTML = WEAPONS.map((w, i) => `<div><span class="k">${i + 1}</span><span class="ic">${w.icon}</span><span class="c">${w.cost}</span></div>`).join('');
$('ammo').innerHTML = '<i></i>'.repeat(20);
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) $('code').value = urlCode.toUpperCase();

// ---------- entrées ----------
const input = { btype: 0, mdx: 0, mdy: 0, zoom: false, f: 0, r: 0, jump: false, yaw: 0, pitch: 0, fire: false, wall: false, wallHeld: false, weapon: 0, poseDist: 5 };
const keys = new Set(); let mouseL = false, wallClick = false;
window.__input = input;
let wheelAcc = 0, wheelT = 0;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (!game) return;
  if (e.code.startsWith('Digit')) { const n = +e.code.slice(5) - 1; if (n >= 0 && n < WEAPONS.length) input.weapon = n; const c = { Digit7: 0, Digit8: 1, Digit9: 2, Digit0: 3 }[e.code]; if (c != null) game.chat(c); }
  if (e.code === 'KeyR') input.poseDist = Math.min(10, input.poseDist + 1);
  if (e.code === 'KeyF') input.poseDist = Math.max(2, input.poseDist - 1);
  if (e.code === 'Enter') game.restart();
  if (e.code === 'KeyH') $('help').classList.toggle('hide');
  if (e.code === 'KeyE') { input.btype = (input.btype + 1) % 5; if (input.weapon !== 0) input.weapon = 0; }
  if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseL = false; });
canvas.addEventListener('mousedown', e => {
  if (!game) return;
  if (document.pointerLockElement !== canvas) { lock(); return; }
  if (e.button === 0) mouseL = true;
  if (e.button === 2) { wallClick = true; input.wallHeld = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) input.wallHeld = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas) return;
  const k = 0.0022 * settings.sens;
  const zk = game && game.zoom > 0.5 ? (game.shownWeapon === 3 ? 0.4 : 0.75) : 1;
  input.mdx += e.movementX; input.mdy += e.movementY;
  input.yaw -= e.movementX * k * zk; input.pitch = Math.max(-1.55, Math.min(1.55, input.pitch - e.movementY * k * zk * (settings.invY ? -1 : 1)));
});
addEventListener('wheel', e => {
  if (!game || document.pointerLockElement !== canvas) return;
  // molette amortie : un cran = une arme (les pavés tactiles envoient des dizaines de petits événements)
  wheelAcc += e.deltaY; const now = performance.now();
  if (Math.abs(wheelAcc) < 40 || now - wheelT < 140) return;
  const dir = wheelAcc > 0 ? 1 : -1; wheelAcc = 0; wheelT = now;
  if (e.shiftKey) input.poseDist = Math.max(2, Math.min(10, input.poseDist - dir));
  else input.weapon = (input.weapon + dir + WEAPONS.length) % WEAPONS.length;
}, { passive: true });
function lock() { initAudio(); setVolume(settings.vol); if (isTouch) { $('clickTo').classList.add('hide'); return; } canvas.requestPointerLock?.(); }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (game) $('clickTo').classList.toggle('hide', locked || game.state.phase === 'over');
});
$('bResume').onclick = () => lock();
$('bQuit').onclick = () => quit();
$('clickTo').addEventListener('click', e => { if (e.target === $('clickTo')) lock(); });

// ---------- parties ----------
let game = null, net = null;
function start(mode, opts = {}) {
  $('menu').classList.add('hide'); $('lobby').classList.add('hide');
  $('hud').classList.remove('hide');
  const tuto = !store.get('tutoDone', false); if (tuto) store.set('tutoDone', true);
  const rules = { winScore: +$('rWin').value, erosionStart: +$('rEro').value, gameMode: $('rMode').value, arena: $('rArena').value };
  game = new Game(renderer, mode, net, { fov: settings.fov, tuto, skin: profile.skin, onMatchEnd, music: settings.music, blockStyle: settings.blockStyle, ...rules, ...opts });
  window.__game = game;
  const me = game.me;
  document.documentElement.style.setProperty('--me', me === 1 ? 'var(--c1)' : 'var(--c2)');
  input.yaw = game.players[me].yaw; input.pitch = game.players[me].pitch; input.weapon = 0;
  game.resize(innerWidth, innerHeight);
  $('pauseTitle').textContent = 'PRÊT ?'; $('pauseSub').textContent = isTouch ? 'Touche « Reprendre » pour jouer' : 'Clique pour verrouiller la souris et jouer';
  $('clickTo').classList.remove('hide');
}
function quit(msg) {
  game?.dispose(); game = null; window.__game = null;
  if (net) { net.off(); net.leave(); net = null; }
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').classList.add('hide'); $('clickTo').classList.add('hide'); $('touch').classList.add('hide'); $('lobby').classList.add('hide');
  $('menu').classList.remove('hide');
  $('err').textContent = msg || '';
}
$('bSand').onclick = () => { initAudio(); setVolume(settings.vol); net = null; start('solo', { name1: myName(), name2: 'Mannequin', sandbox: true, difficulty: 0, gameMode: 'duel' }); game.toast('🧪 Bac à sable : énergie infinie, essaie toutes les armes sur le mannequin'); };
$('bSolo').onclick = () => { initAudio(); setVolume(settings.vol); net = null; start('solo', { name1: myName(), name2: ['IA facile', 'IA', 'IA difficile'][+$('diff').value], difficulty: +$('diff').value }); };
$('bHost').onclick = async () => {
  initAudio(); setVolume(settings.vol); $('err').textContent = '';
  net = new Net();
  $('menu').classList.add('hide'); $('lobby').classList.remove('hide'); $('lobbyCode').textContent = '····'; $('lobbyStatus').textContent = 'Création de la partie…';
  try {
    const code = await net.hostGame();
    $('lobbyCode').textContent = code; $('lobbyStatus').textContent = 'En attente du joueur 2…';
    net.on('connected', () => { start('host', { name1: myName(), name2: 'Joueur 2' }); });
    net.on('closed', () => quit('📴 Ton adversaire a quitté la partie.'));
    net.on('error', m => { $('lobbyStatus').textContent = m; });
  } catch (e) { quit('Impossible de créer la partie : ' + (e.message || e.type || e)); }
};
$('bCopy').onclick = () => {
  const url = location.origin + location.pathname + '?code=' + $('lobbyCode').textContent;
  navigator.clipboard?.writeText(url).then(() => { $('bCopy').textContent = 'Lien copié ✔'; setTimeout(() => $('bCopy').textContent = 'Copier le lien d’invitation', 1500); });
};
$('bCancel').onclick = () => quit();
$('bJoin').onclick = async () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('err').textContent = 'Le code fait 4 caractères.'; return; }
  initAudio(); setVolume(settings.vol); $('err').textContent = 'Connexion…';
  net = new Net();
  try {
    await net.joinGame(code);
    start('guest', { name1: 'Hôte', name2: myName() });
    net.send({ t: 'hello', name: myName(), skin: profile.skin });
    net.on('closed', () => quit('📴 La partie est terminée (l’hôte est parti).'));
  } catch (e) { net.leave(); net = null; $('err').textContent = 'Échec : ' + (e.message || e); }
};

// ---------- boucle ----------
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); game?.resize(innerWidth, innerHeight); });
let last = performance.now(), wasOver = false;
$('bRematch').onclick = () => { game?.restart(); if (game?.auth) lock(); };
$('bMenu').onclick = () => quit();
const idleCam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
let idleGame = null;
// ---------- tactile (téléphone / tablette) ----------
const isTouch = matchMedia('(pointer: coarse)').matches;
const touch = { f: 0, r: 0, fire: false, wall: false, jump: false, zoom: false, stick: null, look: null };
if (isTouch) {
  const tz = $('touch'), stick = $('tStick'), knob = $('tKnob');
  const btn = (id, on, off) => { const el = $(id); el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); initAudio(); on(); el.classList.add('down'); }, { passive: false }); el.addEventListener('touchend', e => { e.preventDefault(); off?.(); el.classList.remove('down'); }, { passive: false }); };
  btn('tFire', () => touch.fire = true, () => touch.fire = false);
  btn('tWall', () => touch.wall = true);
  btn('tJump', () => touch.jump = true, () => touch.jump = false);
  btn('tZoom', () => touch.zoom = !touch.zoom);
  btn('tWeap', () => input.weapon = (input.weapon + 1) % WEAPONS.length);
  btn('tBlock', () => { input.btype = (input.btype + 1) % 5; input.weapon = 0; });
  btn('tSneak', () => { touch.sneak = !touch.sneak; $('tSneak').classList.toggle('on', touch.sneak); });
  btn('tPause', () => { $('clickTo').classList.remove('hide'); });
  tz.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && !touch.stick) { touch.stick = { id: t.identifier, x: t.clientX, y: t.clientY }; stick.style.left = t.clientX + 'px'; stick.style.top = t.clientY + 'px'; stick.classList.add('on'); }
      else if (!touch.look) touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
    e.preventDefault();
  }, { passive: false });
  tz.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (touch.stick && t.identifier === touch.stick.id) {
        let dx = t.clientX - touch.stick.x, dy = t.clientY - touch.stick.y; const l = Math.hypot(dx, dy), m = 55;
        if (l > m) { dx *= m / l; dy *= m / l; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`; touch.r = dx / m; touch.f = -dy / m;
      } else if (touch.look && t.identifier === touch.look.id) {
        const dx = t.clientX - touch.look.x, dy = t.clientY - touch.look.y; touch.look.x = t.clientX; touch.look.y = t.clientY;
        const zk = game && game.zoom > 0.5 ? (game.shownWeapon === 3 ? 0.35 : 0.7) : 1, k = 0.0055 * settings.sens * zk;
        input.yaw -= dx * k; input.pitch = Math.max(-1.55, Math.min(1.55, input.pitch - dy * k)); input.mdx += dx; input.mdy += dy;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { if (touch.stick && t.identifier === touch.stick.id) { touch.stick = null; touch.f = touch.r = 0; knob.style.transform = ''; stick.classList.remove('on'); } if (touch.look && t.identifier === touch.look.id) touch.look = null; } };
  tz.addEventListener('touchend', end); tz.addEventListener('touchcancel', end);
  document.body.classList.add('touch');
}
// ---------- manette (Gamepad API) ----------
const pad = { prev: {}, active: false };
function readPad(dt) {
  const gp = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected);
  if (!gp) { pad.active = false; return null; }
  const dz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
  const b = i => !!gp.buttons[i]?.pressed, t = i => gp.buttons[i]?.value || 0;
  const edge = i => { const p = b(i) && !pad.prev[i]; return p; };
  const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
  const any = lx || ly || rx || ry || gp.buttons.some(x => x.pressed);
  if (any) pad.active = true;
  if (!pad.active) return null;
  const zk = game && game.zoom > 0.5 ? (game.shownWeapon === 3 ? 0.35 : 0.7) : 1;
  const sens = 3.2 * settings.sens * zk;
  input.yaw -= rx * Math.abs(rx) * sens * dt; input.pitch = Math.max(-1.55, Math.min(1.55, input.pitch - ry * Math.abs(ry) * sens * 0.75 * dt));
  input.mdx += rx * 6; input.mdy += ry * 6;
  if (edge(4)) input.weapon = (input.weapon + WEAPONS.length - 1) % WEAPONS.length;  // LB
  if (edge(5)) input.weapon = (input.weapon + 1) % WEAPONS.length;                     // RB
  if (edge(3)) { input.btype = (input.btype + 1) % 5; input.weapon = 0; }              // Y
  if (edge(12)) input.poseDist = Math.min(10, input.poseDist + 1);                     // croix haut
  if (edge(13)) input.poseDist = Math.max(2, input.poseDist - 1);                      // croix bas
  if (edge(9)) { if (game?.state.phase === 'over') game.restart(); }                     // Start
  const out = { sneak: b(1), f: -ly, r: lx, jump: b(0), fire: t(7) > 0.4, wall: t(6) > 0.4 && !pad.prev.lt, zoom: b(2) || b(10) };
  pad.prev = {}; gp.buttons.forEach((x, i) => pad.prev[i] = x.pressed); pad.prev.lt = t(6) > 0.4;
  return out;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (game) {
    const locked = document.pointerLockElement === canvas;
    input.f = locked ? (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) : 0;
    input.r = locked ? (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) : 0;
    input.jump = locked && keys.has('Space');
    input.sneak = locked && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    input.fire = locked && mouseL; input.wall = locked && wallClick; wallClick = false;
    input.zoom = locked && keys.has('KeyC');
    if (isTouch) {
      if (touch.stick) { input.f = touch.f; input.r = touch.r; } input.jump ||= touch.jump; input.fire ||= touch.fire; input.wall ||= touch.wall; touch.wall = false; input.zoom ||= touch.zoom; input.sneak ||= touch.sneak;
      $('touch').classList.toggle('hide', !$('clickTo').classList.contains('hide'));
    }
    const gp = readPad(dt);
    if (gp) {
      if (!locked) $('clickTo').classList.add('hide');
      input.f = Math.max(-1, Math.min(1, input.f + gp.f)); input.r = Math.max(-1, Math.min(1, input.r + gp.r));
      input.jump ||= gp.jump; input.sneak ||= gp.sneak; input.fire ||= gp.fire; input.wall ||= gp.wall; input.zoom ||= gp.zoom;
    }
    game.showTab = keys.has('Tab');
    game.update(dt, input);
    input.mdx = 0; input.mdy = 0;
    game.render();
    // fin de match : libérer la souris et proposer Revanche / Menu
    const over = game.state.phase === 'over';
    if (over && !wasOver && document.pointerLockElement) document.exitPointerLock();
    if (over !== wasOver) { $('overBtns').classList.toggle('hide', !over); $('clickTo').classList.add('hide'); $('bRematch').textContent = game.auth ? 'Revanche' : 'Demander la revanche'; }
    wasOver = over;
    $('net').textContent = net ? (net.conn ? `En ligne · ${net.ping} ms` : 'Hors ligne') : 'Entraînement';
  } else {
    // fond animé du menu : arène vide qui tourne
    if (!idleGame) { idleGame = new Game(renderer, 'menu', null, {}); idleGame.world.reset(); }
    const t = now / 1000;
    idleCam.aspect = innerWidth / innerHeight; idleCam.updateProjectionMatrix();
    idleCam.position.set(Math.cos(t * 0.05) * 40, 12, Math.sin(t * 0.05) * 40); idleCam.lookAt(0, -6, 0);
    idleGame.world.update(dt);
    for (const c of idleGame.clouds) { c.position.x += dt * 1.2; if (c.position.x > 280) c.position.x = -280; }
    renderer.render(idleGame.scene, idleCam);
  }
}
applyQuality();
requestAnimationFrame(frame);
