// Cœur du jeu : scène, tirs (construire / effacer / pousser), manches, érosion, réseau (hôte = autorité), HUD, radar.
import * as THREE from 'three';
import { World, TEAM_COL, START_CELLS, key, unkey, rayBox, BLOCK_TYPES, B_ARMOR, B_CRACK, B_EXPLO } from './world.js';
import { Player, P, buildAvatar } from './player.js';
import { sfx, setWind, setMusic, say } from './audio.js';
import { Bot } from './bot.js';
import { buildGun, buildHands, buildSoldier } from './models.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const RULES = { range: 26, ammoMax: 20, regen: 4, wallCost: 5, cdShot: 0.15, cdWall: 0.55, projSpeed: 70,
  winScore: 5, countdown: 3, erosionStart: 60, erosionDur: 50, erosionR0: 34, erosionR1: 2, shield: 8, buildMinY: -20, buildMaxY: 60, push: 10.5, pushUp: 5 };
// Armes (énergie partagée). Clic droit = mur avec n'importe quelle arme.
export const WEAPONS = [
  { id: 'build', name: 'Bâtisseur', icon: '▣', cost: 1, cd: 0.15, desc: 'Construit · efface un bloc ennemi · pousse' },
  { id: 'blast', name: 'Pousseur', icon: '◎', cost: 4, cd: 0.75, desc: 'Souffle à courte portée (9 m) · vers le sol = super saut' },
  { id: 'bomb', name: 'Bombe', icon: '●', cost: 6, cd: 1.0, desc: 'Lancer en cloche · efface les blocs ennemis autour' },
  { id: 'rail', name: 'Rail', icon: '━', cost: 5, cd: 1.1, desc: 'Rayon 45 m · efface jusqu’à 3 blocs ennemis alignés (ne pousse pas)' },
  { id: 'hook', name: 'Grappin', icon: '⚓', cost: 3, cd: 0.8, desc: 'S’accroche à un bloc (30 m) et te tire dessus' },
  { id: 'magnet', name: 'Aimant', icon: '🧲', cost: 5, cd: 1.4, desc: 'Attire l’adversaire vers toi (30 m)… au-dessus du vide' },
];
// Ambiances : une par manche (même ordre chez les deux joueurs)
const THEMES = [
  { name: 'Crépuscule', top: 0x0d1636, mid: 0xff9d6b, low: 0x3a2550, bot: 0x020308, fog: 0x5a4064, hemiS: 0xc6d6ff, hemiG: 0x2a1830, hemiI: 0.75, sun: 0xffe2c4, sunI: 2.2, sunDir: [0.6, 0.12, -0.8], cloud: [0.9, 0.4, 0.75], exp: 1.05 },
  { name: 'Aube glacée', top: 0x2f62b0, mid: 0xffd9b0, low: 0x8ea6cf, bot: 0x0e1422, fog: 0x9fb0cc, hemiS: 0xe6f0ff, hemiG: 0x405070, hemiI: 0.95, sun: 0xfff3dc, sunI: 2.4, sunDir: [-0.7, 0.18, -0.6], cloud: [0.6, 0.25, 0.9], exp: 1.0 },
  { name: 'Nuit néon', top: 0x02030a, mid: 0x4a1478, low: 0x170a36, bot: 0x000000, fog: 0x1c0e38, hemiS: 0x7a6cff, hemiG: 0x200a30, hemiI: 0.55, sun: 0x9fb2ff, sunI: 1.0, sunDir: [0.3, 0.35, 0.8], cloud: [0.78, 0.5, 0.45], exp: 1.25 },
  { name: 'Orage', top: 0x1a2027, mid: 0x5e6a75, low: 0x2b3138, bot: 0x06080a, fog: 0x48525b, hemiS: 0xc8d4e0, hemiG: 0x20262c, hemiI: 0.8, sun: 0xd2dce6, sunI: 1.1, sunDir: [0.2, 0.5, -0.8], cloud: [0.58, 0.08, 0.55], exp: 1.1, storm: true },
];
export const QUICK = ['GG 👏', 'Viens si t’es cap !', 'Bien joué', 'Oups 😅'];
const KOTH = { x: 0.5, y: 6, z: 0.5, r: 2.2, time: 15 };
const BOMB_V = 22, BOMB_UP = 5, BOMB_G = 18;
const START_YAW = { 1: -Math.PI / 2, 2: Math.PI / 2 };
const $ = id => document.getElementById(id);
const _v = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();

export class Game {
  constructor(renderer, mode, net, opts = {}) {
    this.R = renderer; this.mode = mode; this.net = net; this.opts = opts;
    this.auth = mode !== 'guest';
    this.me = mode === 'guest' ? 2 : 1; this.foe = 3 - this.me;
    this.names = { 1: opts.name1 || 'Joueur 1', 2: opts.name2 || 'Joueur 2' };
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(opts.fov || 80, innerWidth / innerHeight, 0.05, 900);
    this.camera.rotation.order = 'YXZ';
    this.buildEnv();
    this.world = new World(this.scene, opts.blockStyle || 'neon');
    this.world.animate = mode !== 'menu';
    this.players = { 1: new Player(1), 2: new Player(2) };
    for (const t of [1, 2]) { this.players[t].ammo = RULES.ammoMax; this.players[t].cd = 0; }
    this.avatar = buildAvatar(this.foe); this.scene.add(this.avatar);
    this.foeTarget = new THREE.Vector3(); this.foeYaw = 0; this.foePitch = 0;
    // arme en vue
    this.viewScene = new THREE.Scene();
    this.viewScene.add(new THREE.HemisphereLight(0xdde8ff, 0x302020, 1.4));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(1, 2, 1); this.viewScene.add(dl);
    this.viewCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.01, 10);
    this.gun = new THREE.Group(); this.viewScene.add(this.gun);
    this.viewScene.environment = this.scene.environment;
    this.viewGuns = WEAPONS.map((_, w) => { const m = buildGun(w, this.me); m.group.visible = w === 0; this.gun.add(m.group); return m; });
    this.hands = buildHands(); this.gun.add(this.hands); this.gun.scale.setScalar(0.62);
    this.gunSwap = 0; this.shownWeapon = 0;
    this.gun.userData.core = { material: { set emissiveIntensity(v) { } } }; this.gun.userData.cube = new THREE.Object3D();
    // personnage réaliste de l'adversaire (chargé en arrière-plan)
    this.soldier = null;
    if (mode !== 'menu') buildSoldier(this.foe).then(s => { if (!s || this.disposed) return; this.soldier = s; this.avatar.children.forEach(c => { if (!c.userData.isGhost) c.visible = false; }); this.avatar.add(s.object); });
    this.foeLast = new THREE.Vector3(); this.foeSpeed = 0;
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), new THREE.MeshBasicMaterial({ color: TEAM_COL[this.foe], transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.bubble.position.y = 0.95; this.avatar.add(this.bubble);
    // pseudo au-dessus de l'adversaire
    this.tagCanvas = document.createElement('canvas'); this.tagCanvas.width = 256; this.tagCanvas.height = 64;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(this.tagCanvas), transparent: true, depthTest: false, depthWrite: false }));
    this.tag.scale.set(1.6, 0.4, 1); this.tag.position.y = 2.3; this.tag.renderOrder = 13; this.tag.userData.isGhost = true; this.avatar.add(this.tag);
    this.drawTag();
    this.tutoT = opts.tuto ? 0 : -1; this.tutoStep = 0;
    this.sandbox = !!opts.sandbox;
    this.skins = { 1: 0, 2: 0 }; this.skins[this.me] = opts.skin || 0; if (mode === 'solo') this.skins[2] = Math.floor(Math.random() * 3);
    this.world.setSkin(1, this.skins[1]); this.world.setSkin(2, this.skins[2]);
    this.recoil = 0; this.bob = 0;
    // aperçu
    const gm = new THREE.MeshBasicMaterial({ color: TEAM_COL[this.me], transparent: true, opacity: 0.22, depthWrite: false });
    this.ghost = new THREE.Group();
    this.ghostCells = [];
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), gm);
      b.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)), new THREE.LineBasicMaterial({ color: TEAM_COL[this.me], transparent: true, opacity: 0.9 })));
      this.ghost.add(b); this.ghostCells.push(b);
    }
    this.scene.add(this.ghost);
    this.target = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.06, 1.06, 1.06)), new THREE.LineBasicMaterial({ color: 0xff3355, depthTest: false }));
    this.target.renderOrder = 11; this.scene.add(this.target);
    // anneau d'érosion
    const rm = new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 80, 96, 1, true), rm); this.ring.visible = false; this.scene.add(this.ring);
    this.projs = []; this.flashes = [];
    this.poseDist = 5;
    this.state = { phase: 'count', t: 0, round: 0, score: { 1: 0, 2: 0 }, R: 99, winner: 0, lastWin: 0, win: opts.winScore || RULES.winScore, eroS: opts.erosionStart || RULES.erosionStart, gm: opts.gameMode || 'duel', hold: { 1: 0, 2: 0 } };
    this.buildCrown();
    this.mm = $('minimap').getContext('2d');
    this.hitMarkT = 0; this.shake = 0; this.fellSent = false; this.netT = 0; this.erodeT = 0;
    this.stats = { 1: { built: 0, erased: 0, hits: 0 }, 2: { built: 0, erased: 0, hits: 0 } };
    this.clock = 0; this.lastHit = { 1: null, 2: null }; this.orbs = new Map(); this.orbT = 10; this.orbId = 0; this.stepAcc = 0; this.foeStepAcc = 0; this.zoom = 0;
    if (mode === 'solo') this.bot = new Bot(this, 2, opts.difficulty || 1);
    if (net) this.bindNet();
    if (this.auth) this.newRound(true);
  }

  // ---------- décor ----------
  buildEnv() {
    const s = this.scene;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 40, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x0d1636) }, mid: { value: new THREE.Color(0xff9d6b) }, low: { value: new THREE.Color(0x3a2550) }, bot: { value: new THREE.Color(0x020308) }, sunDir: { value: new THREE.Vector3(0.6, 0.12, -0.8).normalize() }, flash: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top, mid, low, bot, sunDir; uniform float flash;
        void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, smoothstep(0., .55, h)) : mix(mid, low, smoothstep(0., .18, -h));
          if (h < -.18) c = mix(low, bot, smoothstep(.18, .7, -h));
          float sun = pow(max(dot(vP, sunDir), 0.), 220.); c += vec3(1.,.8,.55)*sun*2.; c += vec3(.75,.8,1.)*flash*.6;
          gl_FragColor = vec4(c, 1.); }` }));
    s.add(sky); this.sky = sky;
    const pm = new THREE.PMREMGenerator(this.R);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.55;
    s.fog = new THREE.Fog(0x5a4064, 45, 330);
    this.hemi = new THREE.HemisphereLight(0xc6d6ff, 0x2a1830, 0.75); s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffe2c4, 2.2);
    sun.position.set(30, 45, -40); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -42; sc.right = sc.top = 42; sc.near = 1; sc.far = 160;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    s.add(sun); s.add(sun.target);
    // nuages sous l'arène
    const cc = document.createElement('canvas'); cc.width = cc.height = 128; const g = cc.getContext('2d');
    const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62); rg.addColorStop(0, 'rgba(255,240,235,.9)'); rg.addColorStop(0.5, 'rgba(240,200,210,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
    this.clouds = [];
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, opacity: 0.35 + Math.random() * 0.35, depthWrite: false, color: new THREE.Color().setHSL(0.9 + Math.random() * 0.1, 0.4, 0.75) }));
      const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 260;
      m.position.set(Math.cos(a) * r, -38 - Math.random() * 40, Math.sin(a) * r);
      m.scale.setScalar(40 + Math.random() * 70); s.add(m); this.clouds.push(m);
    }
    // rochers flottants lointains
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6c5a78, roughness: 0.95, flatShading: true });
    const grass = new THREE.MeshStandardMaterial({ color: 0x5a7a5a, roughness: 1, flatShading: true });
    this.rocks = [];
    for (let i = 0; i < 34; i++) {
      const r = 2 + Math.random() * 9;
      const grp = new THREE.Group();
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r, r * (1.5 + Math.random()), 7, 1), rockMat); rock.rotation.x = Math.PI; rock.position.y = -r * 0.8; grp.add(rock);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r, r * 0.25, 7), grass); grp.add(top);
      const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 220;
      grp.position.set(Math.cos(a) * d, -25 + Math.random() * 60, Math.sin(a) * d);
      grp.rotation.y = Math.random() * 6; grp.userData.spin = (Math.random() - 0.5) * 0.05; grp.userData.bob = Math.random() * 6;
      s.add(grp); this.rocks.push(grp);
    }
    // lueur du gouffre
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gg = gc.getContext('2d');
    const gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,90,150,1)'); gr.addColorStop(1, 'rgba(255,90,150,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(gc);
    const abyss = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    abyss.position.set(0, -260, 0); abyss.scale.setScalar(500); s.add(abyss);
  }

  applyTheme(i) {
    const T = THEMES[((i % THEMES.length) + THEMES.length) % THEMES.length]; this.theme = T;
    const u = this.sky.material.uniforms;
    u.top.value.setHex(T.top); u.mid.value.setHex(T.mid); u.low.value.setHex(T.low); u.bot.value.setHex(T.bot);
    if (u.sunDir) u.sunDir.value.set(...T.sunDir).normalize();
    this.scene.fog.color.setHex(T.fog);
    this.hemi.color.setHex(T.hemiS); this.hemi.groundColor.setHex(T.hemiG); this.hemi.intensity = T.hemiI;
    this.sun.color.setHex(T.sun); this.sun.intensity = T.sunI;
    for (const c of this.clouds) c.material.color.setHSL(T.cloud[0] + Math.random() * 0.05, T.cloud[1], T.cloud[2]);
    this.R.toneMappingExposure = T.exp;
    this.lightningT = 3 + Math.random() * 5;
    if (this.mode !== 'menu') this.toast(`Ambiance : ${T.name}`);
  }
  // pluie autour de la caméra (ambiance orage)
  updateRain(dt) {
    const on = this.theme && this.theme.storm;
    if (!this.rain) {
      if (!on) return;
      const N = 2500, pos = new Float32Array(N * 6);
      for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 40 - 15, z = (Math.random() - 0.5) * 60; pos.set([x, y, z, x + 0.05, y - 0.7, z], i * 6); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0.35, depthWrite: false }));
      this.rain.frustumCulled = false; this.scene.add(this.rain);
    }
    this.rain.visible = !!on; if (!on) return;
    const p = this.rain.geometry.attributes.position, a = p.array, cam = this.camera.position;
    for (let i = 0; i < a.length; i += 6) {
      a[i + 1] -= 32 * dt; a[i + 4] -= 32 * dt;
      if (a[i + 1] < cam.y - 15) { const x = cam.x + (Math.random() - 0.5) * 60, z = cam.z + (Math.random() - 0.5) * 60, y = cam.y + 25; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = x + 0.05; a[i + 4] = y - 0.7; a[i + 5] = z; }
    }
    p.needsUpdate = true;
  }
  updateWeather(dt) {
    if (!this.theme || !this.theme.storm) { this.hemi.intensity = this.theme ? this.theme.hemiI : 0.75; return; }
    this.lightningT -= dt;
    if (this.lightningT <= 0) { this.lightningT = 4 + Math.random() * 7; this.flashT = 0.25; setTimeout(() => sfx.thunder?.(), 300 + Math.random() * 900); }
    this.flashT = Math.max(0, (this.flashT || 0) - dt);
    const f = this.flashT > 0 ? (Math.sin(this.flashT * 60) > 0 ? 1 : 0.3) : 0;
    this.hemi.intensity = this.theme.hemiI + f * 3.5;
    this.sky.material.uniforms.flash && (this.sky.material.uniforms.flash.value = f);
  }
  drawTag() {
    const g = this.tagCanvas.getContext('2d'), name = this.names[this.foe] || '';
    g.clearRect(0, 0, 256, 64); g.font = '600 30px Chakra Petch, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(250, g.measureText(name).width + 28);
    g.fillStyle = 'rgba(8,10,20,.6)'; g.beginPath(); g.roundRect(128 - w / 2, 10, w, 44, 12); g.fill();
    g.fillStyle = '#' + new THREE.Color(TEAM_COL[this.foe]).getHexString(); g.fillText(name, 128, 33);
    this.tag.material.map.needsUpdate = true; this.tagName = name;
  }
  // indicateur de direction quand je suis poussé (v = vecteur de poussée)
  hitFrom(v) {
    const me = this.players[this.me];
    const a = Math.atan2(v[0], v[2]) - me.yaw; // direction d'où vient le tir (opposée à la poussée)
    const el = $('hitdir'); el.style.transform = `translate(-50%,-50%) rotate(${-a}rad)`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
  tutorial(dt) {
    if (this.tutoT < 0 || this.state.phase !== 'play') return;
    this.tutoT += dt;
    const steps = [[0.5, '🎯 Vise le vide et clic gauche : un bloc se pose (R / F = distance)'], [6, '🧱 Construis un pont vers l’adversaire · clic droit = mur de protection'],
      [12, '💥 Tire sur ses blocs pour les effacer… et le faire tomber !'], [18, '🔁 1 à 5 = armes · E = bloc rebond / blindé · C = viser'], [24, '⚡ Attrape les orbes dorées pour une surcharge d’énergie']];
    if (this.tutoStep < steps.length && this.tutoT >= steps[this.tutoStep][0]) this.toast(steps[this.tutoStep++][1]);
    if (this.tutoStep >= steps.length) this.tutoT = -1;
  }
  pickArena() {
    const a = this.opts.arena || 'vide';
    if (a !== 'hasard') return a;
    const list = ['vide', 'piliers', 'archipel', 'ponts']; return list[(this.state.round - 1 + (this.arenaOff ??= Math.floor(Math.random() * 4))) % list.length];
  }
  // mannequin du bac à sable : sur une petite plateforme ennemie posée au hasard
  dummySpot() {
    const x = 2 + Math.floor(Math.random() * 10), z = -6 + Math.floor(Math.random() * 13), y = -1 + Math.floor(Math.random() * 4);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!this.world.solid(x + i, y, z + j)) { this.world.set(x + i, y, z + j, 2); }
    if (this.net) this.net.send({ t: 'grid', list: this.world.snapshot() });
    return [x, y, z];
  }
  // ---------- manches ----------
  newRound(first) {
    const st = this.state;
    if (first) { st.score = { 1: 0, 2: 0 }; st.round = 0; }
    st.round++; st.phase = 'count'; st.t = 0; st.R = 99; st.winner = 0; st.cause = ''; st.hold = { 1: 0, 2: 0 };
    this.lastHit = { 1: null, 2: null }; this.clearOrbs(); this.orbT = 12;
    this.world.reset(this.pickArena());
    for (const t of [1, 2]) { const p = this.players[t]; p.spawn(START_CELLS[t], START_YAW[t]); p.ammo = RULES.ammoMax; p.cd = 0; }
    this.projs.forEach(p => this.scene.remove(p.mesh)); this.projs = [];
    this.fellSent = false;
    if (this.net && this.auth) { this.net.send({ t: 'grid', list: this.world.snapshot() }); this.net.send({ t: 'spawn' }); this.sendState(); }
    if (this.bot) this.bot.reset();
    if (this.sandbox) { const d = this.players[2]; d.spawn(this.dummySpot(), Math.PI / 2); }
  }
  markHit(victim, kind) { this.lastHit[victim] = { kind, t: this.clock }; }
  // un bloc effacé était-il sous les pieds de l'adversaire ?
  checkUnder(changes, team) {
    const v = this.players[3 - team]; if (!changes.length) return;
    const b = v.box(), y = Math.floor(v.pos.y - 0.05);
    for (const [k, nv] of changes) { if (nv) continue; const [x, cy, z] = unkey(k); if (cy === y && b.max.x > x && b.min.x < x + 1 && b.max.z > z && b.min.z < z + 1) { this.markHit(3 - team, 'sol'); return; } }
  }
  // ---------- mode Roi du sommet ----------
  buildCrown() {
    const g = this.crown = new THREE.Group(); g.position.set(KOTH.x, KOTH.y, KOTH.z); g.visible = false; this.scene.add(g);
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffb020, emissiveIntensity: 1.6, metalness: 0.8, roughness: 0.25 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(KOTH.r, 0.06, 8, 48), gold); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
    const crownG = new THREE.Group(); crownG.position.y = 2.6; g.add(crownG);
    crownG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 20, 1, true), gold));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), gold); sp.position.set(Math.cos(a) * 0.4, 0.26, Math.sin(a) * 0.4); crownG.add(sp); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(KOTH.r, KOTH.r, 3, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 1.5; g.add(beam);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 60, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); pillar.position.y = -30; g.add(pillar);
    g.userData = { crownG, beam, ring };
  }
  inZone(p) { return Math.hypot(p.pos.x - KOTH.x, p.pos.z - KOTH.z) < KOTH.r && p.pos.y > KOTH.y - 0.6 && p.pos.y < KOTH.y + 2.5 && p.pos.y > P.fallY + 1; }
  updateKoth(dt) {
    const st = this.state, on = st.gm === 'koth';
    this.crown.visible = on; $('koth').classList.toggle('hide', !on);
    if (!on) return;
    const u = this.crown.userData; u.crownG.rotation.y += dt; u.crownG.position.y = 2.6 + Math.sin(performance.now() / 400) * 0.1;
    if (!st.hold) st.hold = { 1: 0, 2: 0 };
    const a = this.inZone(this.players[1]), b = this.inZone(this.players[2]);
    const owner = a && !b ? 1 : b && !a ? 2 : 0;
    u.beam.material.color.setHex(owner ? TEAM_COL[owner] : (a && b ? 0xffffff : 0xffd76a)); u.ring.material.emissive.setHex(owner ? TEAM_COL[owner] : 0xffb020);
    if (this.auth && st.phase === 'play' && owner) {
      st.hold[owner] += dt;
      if (st.hold[owner] >= KOTH.time) this.endRound(owner, `${this.names[owner]} a tenu le sommet ${KOTH.time} s`);
    }
    for (const t of [1, 2]) $('kb' + t).style.width = Math.min(100, (st.hold[t] || 0) / KOTH.time * 100) + '%';
    $('kothTxt').textContent = owner ? (owner === this.me ? '👑 Tu tiens le sommet !' : `👑 ${this.names[owner]} tient le sommet !`) : a && b ? '⚔ Sommet disputé' : '👑 Monte au sommet et tiens-le 15 s';
    if (owner === this.me && !this.kothBeepT) { this.kothBeepT = 1; } if (owner === this.me) { this.kothBeepT -= dt; if (this.kothBeepT <= 0) { this.kothBeepT = 1; sfx.beep(false); } } else this.kothBeepT = 0;
  }
  causeText(winner) {
    const L = 3 - winner, lh = this.lastHit[L], W = this.names[winner], N = this.names[L];
    if (lh && this.clock - lh.t < 5) return ({ tir: `${W} a poussé ${N} dans le vide`, souffle: `${W} a soufflé ${N} d’un coup de Pousseur`, bombe: `${W} a fait sauter ${N}`, sol: `${W} a effacé le sol sous ${N}`, aimant: `${W} a aspiré ${N} dans le vide` })[lh.kind] || `${N} est tombé`;
    if (this.state.R < 90) return `${N} a été avalé par l’érosion`;
    return `${N} est tombé tout seul`;
  }
  endRound(winner, cause) {
    const st = this.state; if (st.phase !== 'play' && st.phase !== 'count') return;
    st.cause = cause || this.causeText(winner);
    if (winner === this.me) { const lh = this.lastHit[3 - winner]; (this.winKinds ||= []).push(cause ? 'koth' : lh && this.clock - lh.t < 5 ? lh.kind : 'other'); }
    st.score[winner]++; st.winner = winner; st.t = 0;
    st.phase = st.score[winner] >= (st.win || RULES.winScore) ? 'over' : 'end';
    this.sendState();
    this.onRoundEnd(winner, st.phase === 'over');
  }
  onRoundEnd(winner, over) {
    if (!this.auth && winner === this.me) (this.winKinds ||= []).push(/sommet/.test(this.state.cause || '') ? 'koth' : /aspiré/.test(this.state.cause || '') ? 'aimant' : /sol sous/.test(this.state.cause || '') ? 'sol' : /fait sauter/.test(this.state.cause || '') ? 'bombe' : 'other');
    if (over && this.opts.onMatchEnd && !this.reported) { this.reported = true; this.opts.onMatchEnd({ won: winner === this.me, stats: this.stats[this.me], score: { ...this.state.score }, winKinds: this.winKinds || [], gm: this.state.gm, mode: this.mode, level: this.opts.difficulty, me: this.me }); this.winKinds = []; }
    if (winner === this.me) sfx.win(); else sfx.lose();
    say(over ? (winner === this.me ? 'Victoire !' : 'Défaite.') : (winner === this.me ? 'Manche gagnée' : 'Manche perdue'));
    const box = $('stats');
    if (over) {
      const S = this.stats, row = (lab, k) => `<tr><td>${S[1][k]}</td><th>${lab}</th><td>${S[2][k]}</td></tr>`;
      box.innerHTML = `<table><tr><td class="c1">${this.names[1]}</td><th></th><td class="c2">${this.names[2]}</td></tr>${row('blocs posés', 'built')}${row('blocs effacés', 'erased')}${row('tirs au but', 'hits')}</table>`;
      box.classList.remove('hide');
    } else box.classList.add('hide');
    this.showMsg(over ? (winner === this.me ? 'VICTOIRE' : 'DÉFAITE') : (winner === this.me ? 'MANCHE GAGNÉE' : 'MANCHE PERDUE'),
      over ? `${this.state.score[1]} – ${this.state.score[2]}` + (this.auth ? ' · Entrée pour rejouer' : ' · en attente de l’hôte') : (this.state.cause || `${this.names[3 - winner]} est tombé dans le vide`), winner === this.me ? 'good' : 'bad');
  }
  // ---------- revanche ----------
  restart() { if (this.state.phase === 'over' && !this.auth && this.net) { this.net.send({ t: 'rematch' }); this.toast('🔁 Demande de revanche envoyée'); return; }
    if (!this.auth || this.state.phase !== 'over') return; $('stats').classList.add('hide'); this.stats = { 1: { built: 0, erased: 0, hits: 0 }, 2: { built: 0, erased: 0, hits: 0 } }; this.reported = false; this.newRound(true); this.hideMsg(); }
  sendState() { if (this.net && this.auth) this.net.send({ t: 'st', s: this.state, stats: this.stats }); }

  // ---------- tirs ----------
  plan(team, o, d, poseDist) {
    const foe = this.players[3 - team];
    const bh = this.world.raycast(o, d, RULES.range);
    const fb = foe.box();
    const ph = foe.alive ? rayBox(o, d, fb.min, fb.max, RULES.range) : null;
    if (ph != null && (!bh || ph < bh.dist)) return { kind: 'player', dist: ph };
    if (bh) {
      const own = (bh.v & 3) === team || (bh.v & 3) === 3; // on peut construire sur la pierre neutre
      if (own) return bh.prev ? { kind: 'build', cell: bh.prev, dist: bh.dist } : { kind: 'none', dist: bh.dist };
      if (bh.v & 4) return { kind: 'immune', cell: bh.cell, dist: bh.dist };
      return { kind: 'erase', cell: bh.cell, dist: bh.dist };
    }
    _v.copy(o).addScaledVector(d, poseDist);
    return { kind: 'air', cell: [Math.floor(_v.x), Math.floor(_v.y), Math.floor(_v.z)], dist: poseDist };
  }
  // cellules d'un tir (bloc simple, mur 3×2 ou plaque 3×3)
  shape(cell, d, wall) {
    if (!wall) return [cell];
    const [x, y, z] = cell, out = [];
    if (d.y < -0.6) { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push([x + i, y, z + j]); return out; }
    const alongX = Math.abs(d.z) > Math.abs(d.x);
    for (let i = -1; i <= 1; i++) for (let h = 0; h <= 1; h++) out.push(alongX ? [x + i, y + h, z] : [x, y + h, z + i]);
    return out;
  }
  canPlace(x, y, z) {
    if (y < RULES.buildMinY || y > RULES.buildMaxY || this.world.solid(x, y, z)) return false;
    if (Math.hypot(x + 0.5, z + 0.5) > Math.min(this.state.R, 60)) return false;
    for (const t of [1, 2]) if (this.players[t].overlapsCell(x, y, z)) return false;
    return true;
  }
  fire(team, wall, poseDist = this.poseDist, bt = 0) {
    const p = this.players[team];
    if (this.state.phase !== 'play' || !p.alive) return false;
    if (wall) bt = 0;
    const cost = wall ? RULES.wallCost : BLOCK_TYPES[bt].cost;
    if (p.cd > 0) return false;
    if (p.ammo < cost) { if (team === this.me) sfx.dry(); p.cd = 0.2; return false; }
    p.ammo -= cost; p.cd = wall ? RULES.cdWall : RULES.cdShot; if (!wall) p.wid = 0;
    const o = p.eyePos(new THREE.Vector3()), d = p.lookDir(new THREE.Vector3());
    const pl = this.plan(team, o, d, poseDist);
    // départ visuel au bout du canon pour le joueur local
    this.spawnProj(team, o, d, pl, wall, poseDist, this.auth, bt);
    if (team === this.me) { this.recoil = wall ? 1.4 : 1; (wall ? sfx.wall : sfx.shoot)(); }
    else this.sound3d(wall ? 'wall' : 'shoot', o);
    if (this.net) this.net.send(this.auth ? { t: 'proj', o: o.toArray(), d: d.toArray(), team, len: pl.dist, w: wall } : { t: 'fire', o: o.toArray(), d: d.toArray(), pd: poseDist, w: wall, bt });
    return true;
  }
  // position du bout du canon (visuel) : arme en vue pour moi, approximation pour l'adversaire
  muzzleFor(team, o, d) {
    if (team === this.me && this.viewGuns) {
      const vg = this.viewGuns[this.shownWeapon];
      this.gun.updateMatrixWorld(true); this.camera.updateMatrixWorld(true);
      return vg.muzzle.clone().applyMatrix4(vg.group.matrixWorld).applyMatrix4(this.camera.matrixWorld);
    }
    const r = new THREE.Vector3(-d.z, 0, d.x).normalize();
    return o.clone().addScaledVector(d, 0.55).addScaledVector(r, -0.18).add(new THREE.Vector3(0, -0.3, 0));
  }
  muzzleFlash(team) {
    if (team !== this.me || !this.viewGuns) return;
    const vg = this.viewGuns[this.shownWeapon];
    if (!this.mflash) {
      this.mflash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: TEAM_COL[this.me], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.mflashL = new THREE.PointLight(TEAM_COL[this.me], 0, 3); this.viewScene.add(this.mflashL);
    }
    vg.group.add(this.mflash); this.mflash.position.copy(vg.muzzle); this.mflash.scale.setScalar(0.25 + Math.random() * 0.1);
    this.mflash.material.rotation = Math.random() * 6; this.mflashT = 0.06;
  }
  spawnProj(team, o, d, pl, wall, poseDist, auth, bt = 0) {
    const col = TEAM_COL[team];
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(wall ? 0.32 : 0.2, wall ? 0.32 : 0.2, wall ? 0.32 : 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    mesh.add(core);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(wall ? 1.6 : 1.1); mesh.add(glow);
    const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    trail.rotation.x = Math.PI / 2; mesh.add(trail);
    mesh.position.copy(o).addScaledVector(d, 0.6);
    const vis = this.muzzleFor(team, o, d).sub(mesh.position); // décalage visuel canon → trajectoire réelle
    mesh.position.add(vis);
    mesh.lookAt(_v.copy(mesh.position).add(d));
    this.scene.add(mesh);
    this.muzzleFlash(team);
    if (team !== this.me) this.flash(mesh.position, TEAM_COL[team], 0.9);
    this.projs.push({ team, pos: o.clone().addScaledVector(d, 0.6), vis, dir: d.clone(), trav: 0.6, mode: pl.kind === 'air' ? 'air' : 'hit', len: pl.dist, poseDist, wall, mesh, core, trail, auth, bt });
  }
  updateProjs(dt) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i];
      if (pr.bomb) { if (this.updateBomb(pr, dt)) { this.scene.remove(pr.mesh); this.projs.splice(i, 1); } continue; }
      const seg = RULES.projSpeed * dt;
      let done = false;
      if (pr.auth) done = this.resolveProj(pr, seg);
      else if (pr.trav + seg >= pr.len) done = true;
      if (!done) {
        pr.pos.addScaledVector(pr.dir, seg); pr.trav += seg;
        if (pr.trav > RULES.range + 2) done = true;
      }
      pr.mesh.position.copy(pr.pos).addScaledVector(pr.vis, Math.max(0, 1 - pr.trav / 7));
      pr.core.rotation.x += dt * 20; pr.core.rotation.y += dt * 14;
      const tl = Math.min(pr.trav, 3); pr.trail.scale.set(1, tl, 1); pr.trail.position.set(0, 0, -tl / 2);
      if (done) { this.scene.remove(pr.mesh); this.projs.splice(i, 1); }
    }
  }
  // autorité : renvoie true si le projectile s'arrête
  resolveProj(pr, seg) {
    const team = pr.team, foeT = 3 - team, foe = this.players[foeT];
    const fb = foe.box();
    const ph = foe.alive ? rayBox(pr.pos, pr.dir, fb.min, fb.max, seg) : null;
    const bh = this.world.raycast(pr.pos, pr.dir, seg);
    if (ph != null && (!bh || ph < bh.dist)) {
      const hx = pr.dir.x, hz = pr.dir.z, hl = Math.hypot(hx, hz) || 1;
      const k = pr.wall ? 1.35 : 1;
      this.applyPush(foeT, hx / hl * RULES.push * k, RULES.pushUp * k, hz / hl * RULES.push * k);
      _v.copy(pr.pos).addScaledVector(pr.dir, ph);
      this.fx('hit', _v.toArray(), team);
      this.stats[team].hits++;
      return true;
    }
    if (bh) {
      if ((bh.v & 3) === team || (bh.v & 3) === 3) { if (bh.prev) this.build(team, bh.prev, pr.dir, pr.wall, pr.bt); }
      else if (bh.v & 4) this.fx('immune', [bh.cell[0] + 0.5, bh.cell[1] + 0.5, bh.cell[2] + 0.5], team);
      else this.erase(team, bh.cell, pr.wall, pr.dir);
      return true;
    }
    if (pr.mode === 'air' && pr.trav + seg >= pr.poseDist) {
      _v.copy(pr.pos).addScaledVector(pr.dir, pr.poseDist - pr.trav);
      this.build(team, [Math.floor(_v.x), Math.floor(_v.y), Math.floor(_v.z)], pr.dir, pr.wall, pr.bt);
      return true;
    }
    return false;
  }
  build(team, cell, d, wall, bt = 0) {
    const val = team | (BLOCK_TYPES[bt]?.flag || 0);
    const changes = [];
    for (const c of this.shape(cell, d, wall)) if (this.canPlace(...c)) { this.world.set(c[0], c[1], c[2], val); changes.push([key(...c), val]); }
    if (!changes.length) { this.fx('fizzle', [cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5], team); return; }
    this.stats[team].built += changes.length;
    this.applyFx('place', [cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5], team, changes);
    if (this.net) this.net.send({ t: 'b', c: changes, fx: 'place', at: [cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5], team });
  }
  erase(team, cell, wall, d) {
    // le tir de mur efface aussi les blocs ennemis voisins (croix)
    const list = wall ? [cell, [cell[0] + 1, cell[1], cell[2]], [cell[0] - 1, cell[1], cell[2]], [cell[0], cell[1] + 1, cell[2]], [cell[0], cell[1] - 1, cell[2]], [cell[0], cell[1], cell[2] + 1], [cell[0], cell[1], cell[2] - 1]] : [cell];
    const changes = [];
    for (const c of list) { const v = this.world.get(...c); if (v && (v & 3) !== team && !(v & 4)) { const nv = (v & B_ARMOR) && !(v & B_CRACK) ? v | B_CRACK : 0; this.world.set(c[0], c[1], c[2], nv); changes.push([key(...c), nv, v]); } }
    if (!changes.length) return;
    this.stats[team].erased += changes.length; this.checkUnder(changes, team);
    this.applyFx('erase', [cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5], team, changes);
    if (this.net) this.net.send({ t: 'b', c: changes, fx: 'erase', at: [cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5], team });
    for (const [k, nv, v] of changes) if (!nv && (v & B_EXPLO)) { const [x, y, z] = unkey(k); this.blockBlast(team, new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5)); }
  }
  // bloc explosif touché : explosion qui efface tout autour (sauf blocs de départ) et projette les deux joueurs
  blockBlast(team, at) {
    const changes = [], r = 1.9;
    for (let x = Math.floor(at.x - r); x <= Math.floor(at.x + r); x++) for (let y = Math.floor(at.y - r); y <= Math.floor(at.y + r); y++) for (let z = Math.floor(at.z - r); z <= Math.floor(at.z + r); z++) {
      const v = this.world.get(x, y, z); if (!v || (v & 4)) continue;
      if (Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y, z + 0.5 - at.z) > r) continue;
      this.world.set(x, y, z, 0); changes.push([key(x, y, z), 0, v]);
    }
    for (const t of [1, 2]) {
      const p = this.players[t], c = p.pos.clone(); c.y += 0.9; const dv = c.sub(at), dist = dv.length();
      if (dist < 4.2) { const k = 7 + 10 * (1 - dist / 4.2), hl = Math.hypot(dv.x, dv.z) || 1; this.applyPush(t, dv.x / hl * k, 5 + k * 0.4, dv.z / hl * k, 'bombe'); }
    }
    this.applyFx('boom', at.toArray(), team, changes);
    if (this.net) this.net.send({ t: 'b', c: changes, fx: 'boom', at: at.toArray(), team });
    for (const [k, , v] of changes) if (v & B_EXPLO) { const [x, y, z] = unkey(k); setTimeout(() => this.blockBlast(team, new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5)), 120); } // réaction en chaîne
  }
  // ---------- armes secondaires ----------
  useWeapon(team, wid) {
    const p = this.players[team], W = WEAPONS[wid];
    if (!W || this.state.phase !== 'play' || !p.alive || p.cd > 0) return false;
    if (p.ammo < W.cost) { if (team === this.me) sfx.dry(); p.cd = 0.2; return false; }
    p.ammo -= W.cost; p.cd = W.cd; p.wid = wid;
    const o = p.eyePos(new THREE.Vector3()), d = p.lookDir(new THREE.Vector3());
    // effets sur soi (le tireur simule son propre corps)
    if (W.id === 'hook') {
      const h = this.world.raycast(o, d, 30);
      if (h) p.hook = { pt: o.clone().addScaledVector(d, h.dist), t: 1.1 };
    }
    if (W.id === 'blast') { const h = this.world.raycast(o, d, 3.2); if (h) p.push(-d.x * 9, Math.max(0, -d.y) * 14, -d.z * 9); }
    this.weaponFx(team, wid, o, d);
    if (team === this.me) this.recoil = W.id === 'rail' ? 2 : W.id === 'blast' || W.id === 'magnet' ? 1.8 : 1.2;
    if (this.auth) { this.resolveWeapon(team, wid, o, d); if (this.net) this.net.send({ t: 'usefx', team, w: wid, o: o.toArray(), d: d.toArray() }); }
    else this.net.send({ t: 'use', w: wid, o: o.toArray(), d: d.toArray() });
    return true;
  }
  stepHook(p, dt) {
    if (!p.hook) return;
    const h = p.hook; h.t -= dt;
    _v.copy(h.pt).sub(p.pos); _v.y += 0.6;
    const dist = _v.length();
    if (h.t <= 0 || dist < 1.1) { p.hook = null; return; }
    _v.multiplyScalar(1 / dist);
    p.vel.lerp(_v.multiplyScalar(24), Math.min(1, dt * 8)); p.vel.y += 6 * dt; p.onGround = false; p.knock = 0.1;
  }
  weaponFx(team, wid, o, d) {
    const W = WEAPONS[wid], col = TEAM_COL[team];
    const start = this.muzzleFor(team, o, d);
    if (W.id !== 'bomb') this.muzzleFlash(team);
    if (W.id === 'magnet') {
      const foe = this.players[3 - team], fb = foe.box();
      const h = this.world.raycast(o, d, 30), ph = rayBox(o, d, fb.min, fb.max, 30);
      const dist = ph != null && (!h || ph < h.dist) ? ph : h ? h.dist : 30;
      const end = o.clone().addScaledVector(d, dist);
      for (let i = 0; i < 3; i++) this.beam(start, end, 0xc77dff, 0.03 + i * 0.03, 0.25 + i * 0.1);
      this.flash(end, 0xc77dff, 2);
    } else if (W.id === 'rail' || W.id === 'hook') {
      const maxD = W.id === 'rail' ? 45 : 30;
      const h = this.world.raycast(o, d, maxD);
      const end = o.clone().addScaledVector(d, h ? h.dist : maxD);
      this.beam(start, end, W.id === 'rail' ? col : 0xdddddd, W.id === 'rail' ? 0.09 : 0.03, W.id === 'rail' ? 0.35 : (h ? 0.8 : 0.15));
      if (h) this.flash(end, col, 1.2);
    } else if (W.id === 'blast') {
      for (let i = 1; i <= 4; i++) this.flash(o.clone().addScaledVector(d, i * 2), col, 1 + i * 0.9);
    } else if (W.id === 'bomb') {
      this.spawnBomb(team, o.clone().addScaledVector(d, 0.8).add(new THREE.Vector3(0, -0.15, 0)), d, this.auth, start);
    }
    const snd = W.id === 'rail' ? 'rail' : W.id === 'blast' ? 'blast' : W.id === 'hook' ? 'hook' : W.id === 'magnet' ? 'magnet' : 'wall';
    if (team === this.me) sfx[snd]?.(); else this.sound3d(snd, o);
  }
  beam(a, b, col, w, life) {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w, w, len, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.copy(b).sub(a).normalize());
    m.userData = { t: life, life, beam: true }; this.scene.add(m); this.flashes.push(m);
  }
  spawnBomb(team, o, d, auth, visStart) {
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: 0x222831, emissive: TEAM_COL[team], emissiveIntensity: 0.8, flatShading: true })));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: TEAM_COL[team], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.setScalar(1.2); mesh.add(glow);
    mesh.position.copy(visStart || o); this.scene.add(mesh);
    this.projs.push({ bomb: true, team, pos: o.clone(), vis: visStart ? visStart.clone().sub(o) : new THREE.Vector3(), vel: d.clone().multiplyScalar(BOMB_V).add(new THREE.Vector3(0, BOMB_UP, 0)), mesh, auth, t: 0 });
  }
  updateBomb(pr, dt) {
    pr.t += dt; pr.vel.y -= BOMB_G * dt;
    const seg = pr.vel.length() * dt, dir = _d.copy(pr.vel).normalize();
    const foe = this.players[3 - pr.team], fb = foe.box();
    const ph = rayBox(pr.pos, dir, fb.min, fb.max, seg);
    const bh = this.world.raycast(pr.pos, dir, seg);
    let hitD = null;
    if (ph != null) hitD = ph;
    if (bh && (hitD == null || bh.dist < hitD)) hitD = bh.dist;
    if (hitD != null || pr.t > 4) {
      const at = pr.pos.clone().addScaledVector(dir, hitD || 0);
      if (pr.auth) this.explode(pr.team, at);
      return true;
    }
    pr.pos.addScaledVector(dir, seg); pr.mesh.position.copy(pr.pos).addScaledVector(pr.vis, Math.max(0, 1 - pr.t * 4)); pr.mesh.rotation.x += dt * 8;
    return false;
  }
  explode(team, at) {
    const changes = [], r = 2.3;
    for (let x = Math.floor(at.x - r); x <= Math.floor(at.x + r); x++) for (let y = Math.floor(at.y - r); y <= Math.floor(at.y + r); y++) for (let z = Math.floor(at.z - r); z <= Math.floor(at.z + r); z++) {
      const v = this.world.get(x, y, z);
      if (!v || (v & 3) === team || (v & 4)) continue;
      if (Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y, z + 0.5 - at.z) > r) continue;
      this.world.set(x, y, z, 0); changes.push([key(x, y, z), 0, v]);
    }
    this.stats[team].erased += changes.length; this.checkUnder(changes, team);
    const foeT = 3 - team, foe = this.players[foeT];
    const c = foe.pos.clone(); c.y += 0.9;
    const dv = c.sub(at), dist = dv.length();
    if (dist < 4.8) { const k = 6 + 11 * (1 - dist / 4.8); const hl = Math.hypot(dv.x, dv.z) || 1; this.applyPush(foeT, dv.x / hl * k, 4 + k * 0.4, dv.z / hl * k, 'bombe'); this.stats[team].hits++; }
    this.applyFx('boom', at.toArray(), team, changes);
    if (this.net) this.net.send({ t: 'b', c: changes, fx: 'boom', at: at.toArray(), team });
    for (const [k, , v] of changes) if (v & B_EXPLO) { const [x, y, z] = unkey(k); setTimeout(() => this.blockBlast(team, new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5)), 120); }
  }
  resolveWeapon(team, wid, o, d) {
    const W = WEAPONS[wid], foeT = 3 - team, foe = this.players[foeT];
    if (W.id === 'blast') {
      const c = foe.pos.clone(); c.y += 0.9;
      const v = c.sub(o), dist = v.length(); v.normalize();
      if (dist < 9 && v.dot(d) > Math.cos(0.5) && !this.world.raycast(o, v, dist)) {
        const hl = Math.hypot(v.x, v.z) || 1, k = 17 * (1 - dist / 14);
        this.applyPush(foeT, v.x / hl * k, 6.5, v.z / hl * k, 'souffle');
        this.fx('hit', foe.pos.clone().setY(foe.pos.y + 1).toArray(), team); this.stats[team].hits++;
      }
    } else if (W.id === 'magnet') {
      const fb = foe.box(), ph = rayBox(o, d, fb.min, fb.max, 30), bh = this.world.raycast(o, d, 30);
      if (ph != null && (!bh || ph < bh.dist)) {
        const v = o.clone().sub(foe.pos), hl = Math.hypot(v.x, v.z) || 1;
        this.applyPush(foeT, v.x / hl * 13, 3.5, v.z / hl * 13, 'aimant');
        this.fx('hit', foe.pos.clone().setY(foe.pos.y + 1).toArray(), team); this.stats[team].hits++;
      }
    } else if (W.id === 'rail') {
      const pos = o.clone(); let rem = 45, pierced = 0; const changes = [];
      while (rem > 0) {
        const bh = this.world.raycast(pos, d, rem); // le rayon traverse les joueurs
        if (!bh) break;
        if ((bh.v & 3) === team || (bh.v & 4) || pierced >= 3) break;
        const [x, y, z] = bh.cell;
        if ((bh.v & B_ARMOR) && !(bh.v & B_CRACK)) { this.world.set(x, y, z, bh.v | B_CRACK); changes.push([key(x, y, z), bh.v | B_CRACK, bh.v]); break; }
        this.world.set(x, y, z, 0); changes.push([key(x, y, z), 0, bh.v]); pierced++;
        pos.addScaledVector(d, bh.dist + 0.01); rem -= bh.dist + 0.01;
      }
      if (changes.length) {
        this.stats[team].erased += changes.length; this.checkUnder(changes, team);
        const [x, y, z] = unkey(changes[0][0]);
        this.applyFx('erase', [x + 0.5, y + 0.5, z + 0.5], team, changes);
        if (this.net) this.net.send({ t: 'b', c: changes, fx: 'erase', at: [x + 0.5, y + 0.5, z + 0.5], team });
      }
    }
  }
  clearOrbs() { for (const o of this.orbs.values()) this.scene.remove(o.mesh); this.orbs.clear(); }
  spawnOrb(id, pos) {
    const g = new THREE.Group(); g.position.fromArray(pos);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshStandardMaterial({ color: 0xfff2b0, emissive: 0xffc94a, emissiveIntensity: 2.4, flatShading: true }));
    const cage = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: 0xffd76a, wireframe: true, transparent: true, opacity: 0.7 }));
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffc94a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.setScalar(2.4);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 30, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 15;
    g.add(core, cage, gl, beam); g.userData = { core, cage };
    this.scene.add(g); this.orbs.set(id, { id, pos: new THREE.Vector3().fromArray(pos), mesh: g });
    this.sound3d('orbSpawn', g.position);
  }
  takeOrb(id, team) {
    const o = this.orbs.get(id); if (!o) return;
    this.scene.remove(o.mesh); this.orbs.delete(id);
    this.flash(o.pos, 0xffd76a, 4);
    const p = this.players[team];
    if (team === this.me || (this.bot && team === this.bot.team)) { p.ammo = RULES.ammoMax; p.boostT = 8; }
    if (team === this.me) { sfx.orb(); this.toast('⚡ SURCHARGE — énergie ×3 pendant 8 s'); say('Surcharge !'); }
    else { this.sound3d('orb', o.pos); if (this.foe === team) this.toast(`⚡ ${this.names[team]} a pris la surcharge`); }
  }
  updateOrbs(dt) {
    const t = performance.now() / 1000;
    for (const o of this.orbs.values()) { o.mesh.userData.core.rotation.y += dt * 2; o.mesh.userData.cage.rotation.y -= dt; o.mesh.userData.cage.rotation.x += dt * 0.7; o.mesh.position.y = o.pos.y + Math.sin(t * 2 + o.id) * 0.15; }
    if (!this.auth || this.state.phase !== 'play') return;
    this.orbT -= dt;
    if (this.orbT <= 0 && this.orbs.size < 2) {
      this.orbT = 14;
      const a = Math.random() * Math.PI * 2, r = Math.random() * Math.max(1, Math.min(8, this.state.R - 3));
      const pos = [Math.cos(a) * r, 1 + Math.random() * 4, Math.sin(a) * r];
      const id = ++this.orbId; this.spawnOrb(id, pos);
      if (this.net) this.net.send({ t: 'orb', id, pos });
    }
    for (const o of [...this.orbs.values()]) for (const t2 of [1, 2]) {
      const p = this.players[t2];
      if (Math.hypot(p.pos.x - o.pos.x, p.pos.y + 0.9 - o.pos.y, p.pos.z - o.pos.z) < 1.4) { this.takeOrb(o.id, t2); if (this.net) this.net.send({ t: 'orbT', id: o.id, team: t2 }); break; }
    }
  }
  chat(i) { if (!this.chatT || performance.now() - this.chatT > 1200) { this.chatT = performance.now(); this.showChat(this.me, i); if (this.net) this.net.send({ t: 'chat', i }); } }
  showChat(team, i) { const msg = QUICK[i]; if (!msg) return; sfx.chat(); this.toast(`${team === this.me ? 'Toi' : this.names[team]} : ${msg}`); }
  toast(txt) { const el = $('toast'); el.textContent = txt; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  shielded() { return this.state.phase !== 'play' || this.state.t < RULES.shield; }
  applyPush(team, x, y, z, kind = 'tir') {
    if (this.shielded()) { const p = this.players[team].pos; this.fx('immune', [p.x, p.y + 1, p.z], 3 - team); return; }
    this.markHit(team, kind);
    if (team === this.me || (this.bot && team === this.bot.team)) { this.players[team].push(x, y, z); if (team === this.me) { this.shake = 0.35; sfx.hit(); this.hitFrom([x, y, z]); } }
    else if (this.net) this.net.send({ t: 'push', v: [x, y, z] });
  }
  fx(kind, at, team) { this.applyFx(kind, at, team); if (this.net && this.auth) this.net.send({ t: 'fx', kind, at, team }); }
  applyFx(kind, at, team, changes) {
    const pos = _v.fromArray(at);
    if (kind === 'place') { this.flash(pos, TEAM_COL[team], 1.6); this.sound3d('place', pos); }
    else if (kind === 'erase') { for (const [k, nv, v] of changes) { const [x, y, z] = unkey(k); this.world.crumble(x, y, z, v, nv ? 2 : 6); } this.flash(pos, 0xff3355, 2); this.sound3d('erase', pos); }
    else if (kind === 'hit') {
      this.flash(pos, 0xffffff, 2.4);
      if (team === this.me) { this.hitMarkT = 0.25; sfx.hitMark(); } else this.sound3d('hit', pos);
    } else if (kind === 'boom') {
      for (const [k, , v] of changes || []) { const [x, y, z] = unkey(k); this.world.crumble(x, y, z, v, 4); }
      this.flash(pos, 0xffffff, 5); this.flash(pos, TEAM_COL[team], 8);
      this.sound3d('boom', pos);
      const dd = this.players[this.me].pos.distanceTo(pos); if (dd < 14) this.shake = Math.max(this.shake, 0.3 * (1 - dd / 14));
    } else if (kind === 'immune') { this.flash(pos, 0xffd04a, 1.4); this.sound3d('dry', pos); }
    else if (kind === 'fizzle') this.flash(pos, 0x888888, 0.8);
  }
  // nuage de poussière à l'atterrissage
  dust(pos, k) {
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xd8d2c8, transparent: true, opacity: 0.5 * k, depthWrite: false }));
      const a = i / 8 * Math.PI * 2; s.position.set(pos.x + Math.cos(a) * 0.3, pos.y + 0.1, pos.z + Math.sin(a) * 0.3); s.scale.setScalar(0.5);
      s.userData = { t: 0.5, s: 0.5 + k, dust: new THREE.Vector3(Math.cos(a) * 2.2 * k, 0.4, Math.sin(a) * 2.2 * k) };
      this.scene.add(s); this.flashes.push(s);
    }
  }
  flash(pos, col, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.copy(pos); s.scale.setScalar(size); s.userData = { t: 0.3, s: size };
    this.scene.add(s); this.flashes.push(s);
  }
  sound3d(name, pos) {
    const me = this.players[this.me];
    const dist = me.pos.distanceTo(pos);
    const near = Math.max(0.08, 1 - dist / 45);
    // panoramique gauche/droite selon l'orientation
    const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    const pan = ((pos.x - me.pos.x) * rx + (pos.z - me.pos.z) * rz) / Math.max(dist, 1);
    sfx[name]?.(near, pan);
  }

  // ---------- réseau ----------
  bindNet() {
    const n = this.net;
    n.on('msg', m => {
      switch (m.t) {
        case 'p': this.foeTarget.set(m.x, m.y, m.z); this.foeYaw = m.yaw; this.foePitch = m.pitch; this.players[this.foe].wid = m.w; if (this.auth) { const f = this.players[this.foe]; f.pos.set(m.x, m.y, m.z); f.yaw = m.yaw; f.pitch = m.pitch; f.alive = true; } break;
        case 'fire': if (this.auth) {
          const o = new THREE.Vector3().fromArray(m.o), d = new THREE.Vector3().fromArray(m.d).normalize();
          const pl = this.plan(this.foe, o, d, m.pd); this.spawnProj(this.foe, o, d, pl, m.w, m.pd, true, m.bt | 0); this.sound3d(m.w ? 'wall' : 'shoot', o);
        } break;
        case 'use': if (this.auth && this.state.phase === 'play') {
          const o = new THREE.Vector3().fromArray(m.o), d = new THREE.Vector3().fromArray(m.d).normalize();
          this.weaponFx(this.foe, m.w, o, d); this.resolveWeapon(this.foe, m.w, o, d);
        } break;
        case 'usefx': if (!this.auth) this.weaponFx(m.team, m.w, new THREE.Vector3().fromArray(m.o), new THREE.Vector3().fromArray(m.d)); break;
        case 'proj': if (!this.auth) { const o = new THREE.Vector3().fromArray(m.o), d = new THREE.Vector3().fromArray(m.d); this.spawnProj(m.team, o, d, { kind: 'hit', dist: m.len }, m.w, m.len, false); this.sound3d(m.w ? 'wall' : 'shoot', o); } break;
        case 'b': if (!this.auth) { for (const [k, v] of m.c) this.world.setKey(k, v); this.applyFx(m.fx, m.at, m.team, m.c); } break;
        case 'grid': if (!this.auth) this.world.load(m.list); break;
        case 'erode': if (!this.auth) for (const [k, v] of m.c) { this.world.setKey(k, 0); const [x, y, z] = unkey(k); this.world.crumble(x, y, z, v, 3); } break;
        case 'spawn': if (!this.auth) { $('stats').classList.add('hide'); this.clearOrbs(); const p = this.players[this.me]; p.spawn(START_CELLS[this.me], START_YAW[this.me]); p.ammo = RULES.ammoMax; this.fellSent = false; this.projs.forEach(q => this.scene.remove(q.mesh)); this.projs = []; this.hideMsg(); } break;
        case 'st': if (!this.auth) { if (m.stats) this.stats = m.stats; const prev = this.state.phase, prevScore = this.state.score[1] + this.state.score[2]; this.state = m.s; if ((m.s.phase === 'end' || m.s.phase === 'over') && (prev !== m.s.phase || prevScore !== m.s.score[1] + m.s.score[2])) this.onRoundEnd(m.s.winner, m.s.phase === 'over'); } break;
        case 'push': this.players[this.me].push(...m.v); this.shake = 0.35; sfx.hit(); this.hitFrom(m.v); break;
        case 'rematch': if (this.auth) this.toast(`🔁 ${this.names[this.foe]} veut une revanche · Entrée pour relancer`); break;
        case 'fx': if (!this.auth) this.applyFx(m.kind, m.at, m.team); break;
        case 'fell': if (this.auth && this.state.phase === 'play') this.endRound(this.me); break;
        case 'hello': if (this.auth) { this.names[2] = m.name || 'Joueur 2'; this.skins[2] = m.skin | 0; this.world.setSkin(2, this.skins[2]); this.net.send({ t: 'names', n: this.names, sk: this.skins }); this.newRound(true); } break;
        case 'names': this.names = m.n; if (m.sk) { this.skins = m.sk; this.world.setSkin(1, m.sk[1]); this.world.setSkin(2, m.sk[2]); } break;
        case 'chat': this.showChat(this.foe, m.i); break;
        case 'orb': if (!this.auth) this.spawnOrb(m.id, m.pos); break;
        case 'orbT': if (!this.auth) this.takeOrb(m.id, m.team); break;
      }
    });
  }

  // ---------- boucle ----------
  update(dt, input) {
    const st = this.state, me = this.players[this.me];
    st.t += dt;
    // entrées locales
    me.yaw = input.yaw; me.pitch = input.pitch;
    const canMove = st.phase === 'play' || st.phase === 'end' || st.phase === 'over';
    me.input.f = canMove ? input.f : 0; me.input.r = canMove ? input.r : 0; me.input.jump = canMove && input.jump; me.input.sneak = !!input.sneak;
    this.poseDist = input.poseDist;
    const wasGround = me.onGround, vy = me.vel.y;
    this.clock += dt;
    for (const t of [1, 2]) { const p = this.players[t]; p.cd -= dt; if (p.boostT > 0) p.boostT -= dt; p.ammo = Math.min(RULES.ammoMax, p.ammo + RULES.regen * (p.boostT > 0 ? 3 : 1) * dt); }
    if (st.phase !== 'count') me.step(dt, this.world);
    if (me.jumped) { me.jumped = false; sfx.jump(); }
    if (me.bounced) { me.bounced = false; sfx.bounce?.(); }
    if (!wasGround && me.onGround && vy < -6) { sfx.land(); this.dust(me.pos, Math.min(1, -vy / 18)); }
    this.weapon = input.weapon || 0;
    const swapping = this.gunSwap > 0.15 || this.weapon !== this.shownWeapon;
    this.btype = input.btype || 0;
    if (input.fire && !swapping) { if (this.weapon === 0) this.fire(this.me, false, this.poseDist, this.btype); else this.useWeapon(this.me, this.weapon); }
    if (input.wall) this.fire(this.me, true);
    this.stepHook(me, dt);
    // IA
    if (this.bot) { if (!this.sandbox) this.bot.update(dt); else { const d = this.players[2]; d.input.f = d.input.r = 0; d.input.jump = false; } this.stepHook(this.players[2], dt); if (st.phase !== 'count') this.players[2].step(dt, this.world); }
    // bac à sable : énergie infinie, pas d'érosion, on réapparaît au lieu de perdre
    if (this.sandbox) {
      me.ammo = RULES.ammoMax; st.eroS = 1e9; if (st.phase === 'play') st.t = Math.min(st.t, 30) + (st.t < RULES.shield ? 0 : 0); st.t = Math.max(st.t, RULES.shield + 0.01);
      if (me.pos.y < P.fallY) { me.spawn(START_CELLS[this.me], START_YAW[this.me]); input.yaw = me.yaw; this.toast('Tu es tombé — retour au départ'); sfx.fall(); }
      const d = this.players[2];
      if (d.pos.y < P.fallY) { this.dummyFalls = (this.dummyFalls || 0) + 1; d.spawn(this.dummySpot(), Math.PI / 2); d.vel.set(0, 0, 0); this.toast(`🎯 Mannequin éjecté ! (${this.dummyFalls})`); sfx.win(); }
    }
    // chute
    if (me.pos.y < P.fallY && st.phase === 'play' && !this.sandbox) {
      if (this.auth) { this.endRound(this.foe); sfx.fall(); }
      else if (!this.fellSent) { this.fellSent = true; this.net.send({ t: 'fell' }); sfx.fall(); }
    }
    if (this.bot && !this.sandbox && this.players[2].pos.y < P.fallY && st.phase === 'play') this.endRound(1);
    // autorité : phases et érosion
    if (this.auth) {
      if (st.phase === 'count' && st.t >= RULES.countdown) { st.phase = 'play'; st.t = 0; this.sendState(); }
      else if (st.phase === 'end' && st.t >= 2.8) this.newRound(false);
      if (st.phase === 'play') {
        const es = st.eroS || RULES.erosionStart; st.R = st.t < es ? 99 : Math.max(RULES.erosionR1, RULES.erosionR0 - (st.t - es) * (RULES.erosionR0 - RULES.erosionR1) / RULES.erosionDur);
        this.erodeT -= dt;
        if (st.R < 90 && this.erodeT <= 0) {
          this.erodeT = 0.25;
          const gone = this.world.eroded(st.R);
          if (gone.length) {
            for (const [k, v] of gone) { this.world.setKey(k, 0); const [x, y, z] = unkey(k); this.world.crumble(x, y, z, v, 3); }
            sfx.crumble(0.5);
            if (this.net) this.net.send({ t: 'erode', c: gone });
          }
        }
      }
      this.netT -= dt; if (this.net && this.netT <= 0) { this.netT = 0.2; this.sendState(); }
    }
    // compte à rebours (bips)
    if (st.phase === 'count') { const n = Math.ceil(RULES.countdown - st.t); if (n !== this.lastBeep) { this.lastBeep = n; if (n > 0) sfx.beep(false); if (n === 3) say(st.round === 1 ? 'Construisez !' : `Manche ${st.round}`); } }
    else if (this.lastBeep !== 0 && st.phase === 'play') { this.lastBeep = 0; sfx.beep(true); this.hideMsg(); }
    if (st.phase === 'play' && st.R < 90 && !this.warned) { this.warned = true; sfx.warn(); say('Attention, le vide avance !'); }
    if (st.phase !== 'play') this.warned = false;
    // envoi de ma position
    if (this.net) { this.posT = (this.posT || 0) - dt; if (this.posT <= 0) { this.posT = 0.05; this.net.send({ t: 'p', x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, pitch: me.pitch, w: this.weapon }); } }
    if (this.themeRound !== st.round) { this.themeRound = st.round; this.applyTheme(st.round - 1); }
    this.updateWeather(dt);
    this.updateKoth(dt);
    setWind(Math.min(1, Math.max(0, -me.vel.y - 6) / 25) + (this.theme && this.theme.storm ? 0.15 : 0));
    this.tutorial(dt);
    if (this.mode !== 'menu') setMusic(this.opts.music !== false, st.phase === 'play' && st.R < 90 ? 1 : st.phase === 'play' ? 0.35 : 0);
    this.updateRain(dt);
    if (this.tagName !== this.names[this.foe]) this.drawTag();
    this.updateProjs(dt);
    this.updateOrbs(dt);
    // bruits de pas
    const hs = Math.hypot(me.vel.x, me.vel.z);
    if (me.onGround && hs > 2) { this.stepAcc += hs * dt; if (this.stepAcc > 2.2) { this.stepAcc = 0; sfx.step(); } }
    if (this.foeSpeed > 2 && Math.abs(this.players[this.foe].pos.y - (this.foeAirY ?? 0)) < 0.02) { this.foeStepAcc += this.foeSpeed * dt; if (this.foeStepAcc > 2.2) { this.foeStepAcc = 0; this.sound3d('step', this.players[this.foe].pos); } }
    this.world.update(dt);
    this.updateVisuals(dt, input);
    this.updateHud(dt);
  }

  updateVisuals(dt, input) {
    const me = this.players[this.me], foe = this.players[this.foe];
    // adversaire
    if (this.net) { foe.pos.lerp(this.foeTarget, Math.min(1, dt * 15)); foe.yaw = this.foeYaw; foe.pitch = this.foePitch; }
    this.avatar.position.copy(foe.pos); this.avatar.rotation.y = foe.yaw; this.avatar.userData.head.rotation.x = foe.pitch;
    this.avatar.visible = foe.pos.y > P.fallY - 30;
    this.bubble.visible = this.shielded(); this.bubble.material.opacity = 0.08 + Math.sin(performance.now() / 120) * 0.04;
    if (dt > 0) { const sp = Math.hypot(foe.pos.x - this.foeLast.x, foe.pos.z - this.foeLast.z) / dt; this.foeSpeed += (sp - this.foeSpeed) * Math.min(1, dt * 10); this.foeLast.copy(foe.pos); }
    if (this.soldier) {
      this.avatar.userData.head.rotation.x = 0;
      this.soldier.update(dt, this.foeSpeed, foe.pitch, Math.abs(foe.pos.y - this.foeAirY) > 0.05);
      if (foe.wid !== this.foeShownW && foe.wid != null) { this.foeShownW = foe.wid; this.soldier.setWeapon(foe.wid); }
    }
    this.foeAirY = foe.pos.y;
    // caméra
    me.eyePos(this.camera.position);
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.shake * 0.08;
    this.camera.rotation.set(me.pitch + (Math.random() - 0.5) * sh, me.yaw + (Math.random() - 0.5) * sh, 0);
    // caméra cinématique : je suis tombé → orbite autour du vainqueur pendant la fin de manche
    const st2 = this.state;
    this.deathCam = (st2.phase === 'end' || st2.phase === 'over') && st2.winner && st2.winner !== this.me && me.pos.y < P.fallY + 6;
    if (this.deathCam) {
      const w = this.players[st2.winner].pos, t = performance.now() / 1000;
      this.camera.position.set(w.x + Math.cos(t * 0.5) * 6.5, w.y + 3.2, w.z + Math.sin(t * 0.5) * 6.5);
      this.camera.lookAt(w.x, w.y + 1.1, w.z);
    }
    // arme
    const spd = Math.hypot(me.vel.x, me.vel.z);
    this.bob += dt * (me.onGround ? spd * 1.6 : 0);
    this.recoil = Math.max(0, this.recoil - dt * 7);
    // changement d'arme : l'arme descend puis remonte
    if (this.weapon !== this.shownWeapon) { this.gunSwap += dt * 6; if (this.gunSwap >= 1) { this.viewGuns[this.shownWeapon].group.visible = false; this.shownWeapon = this.weapon; this.viewGuns[this.weapon].group.visible = true; } }
    else this.gunSwap = Math.max(0, this.gunSwap - dt * 6);
    const sw = Math.min(1, this.gunSwap), bobA = 0.01 * Math.min(1, spd / 4);
    this.gun.position.set(0.15 + Math.sin(this.bob) * bobA, -0.155 + Math.abs(Math.cos(this.bob)) * bobA * 0.8 + this.recoil * 0.01 - sw * 0.25, -0.34 + this.recoil * 0.05);
    this.gun.rotation.set(this.recoil * 0.1 - sw * 0.5, 0.04 + Math.sin(this.bob * 0.5) * bobA, 0);
    const cell = this.viewGuns[this.shownWeapon].cell; if (cell) { cell.rotation.z += dt * 2; cell.material.emissiveIntensity = 0.6 + (me.ammo / RULES.ammoMax) * 2.2; }
    // balancement de l'arme avec la souris
    this.swayX = (this.swayX || 0) * Math.exp(-dt * 10) + (input.mdx || 0) * 0.0006;
    this.swayY = (this.swayY || 0) * Math.exp(-dt * 10) + (input.mdy || 0) * 0.0006;
    this.swayX = Math.max(-0.08, Math.min(0.08, this.swayX)); this.swayY = Math.max(-0.08, Math.min(0.08, this.swayY));
    this.gun.position.x -= this.swayX; this.gun.position.y += this.swayY; this.gun.rotation.y += this.swayX * 1.5; this.gun.rotation.x += this.swayY;
    // visée (touche C) : lunette pour le Rail, zoom léger sinon
    const zt = input.zoom && st_play(this.state) ? 1 : 0;
    this.zoom += (zt - this.zoom) * Math.min(1, dt * 14);
    const scoped = this.shownWeapon === 3 && this.zoom > 0.85;
    const baseF = this.opts.fov || 80, zf = this.shownWeapon === 3 ? 28 : baseF * 0.75;
    const fov = baseF + (zf - baseF) * this.zoom;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.gun.visible = !scoped && !this.deathCam;
    this.gun.position.x -= this.zoom * 0.15; this.gun.position.y += this.zoom * 0.04;
    $('scope').classList.toggle('on', scoped);
    const ammoF = me.ammo / RULES.ammoMax;
    this.gun.userData.core.material.emissiveIntensity = 0.4 + ammoF * 1.6;
    this.gun.userData.cube.rotation.y += dt * 3; this.gun.userData.cube.rotation.x += dt * 2;
    // aperçu fantôme / cible
    const o = me.eyePos(_o), d = me.lookDir(_d);
    const pl = this.plan(this.me, o, d, this.poseDist);
    this.aim = pl.kind;
    this.ghostCells.forEach(b => b.visible = false); this.target.visible = false;
    const builder = this.weapon === 0 || input.wallHeld;
    const gcol = input.wallHeld || !this.btype ? TEAM_COL[this.me] : [0, 0x7dff9a, 0xaab4c0, 0xbfeaff, 0xff4a3a][this.btype]; if (this.ghostCol !== gcol) { this.ghostCol = gcol; this.ghostCells.forEach(b => { b.material.color.setHex(gcol); b.children[0].material.color.setHex(gcol); }); }
    if (!builder) this.aim = 'w';
    if (st_play(this.state) && builder && (pl.kind === 'build' || pl.kind === 'air')) {
      const cells = this.shape(pl.cell, d, input.wallHeld);
      cells.forEach((c, i) => { const b = this.ghostCells[i]; if (!b) return; b.position.set(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5); b.visible = this.canPlace(...c); });
    } else if (builder && (pl.kind === 'erase' || pl.kind === 'immune')) {
      this.target.position.set(pl.cell[0] + 0.5, pl.cell[1] + 0.5, pl.cell[2] + 0.5); this.target.visible = true;
      this.target.material.color.set(pl.kind === 'erase' ? 0xff3355 : 0xffd04a);
    }
    // anneau d'érosion
    // éclair de canon
    if (this.mflash) { this.mflashT -= dt; this.mflash.visible = this.mflashT > 0; this.mflashL.intensity = this.mflashT > 0 ? 6 : 0; }
    // corde du grappin
    if (me.hook) {
      if (!this.rope) { this.rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xe8e8e8 })); this.rope.frustumCulled = false; this.scene.add(this.rope); }
      const a = this.muzzleFor(this.me, me.eyePos(new THREE.Vector3()), me.lookDir(new THREE.Vector3()));
      const pos = this.rope.geometry.attributes.position; pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, me.hook.pt.x, me.hook.pt.y, me.hook.pt.z); pos.needsUpdate = true;
      this.rope.visible = true;
    } else if (this.rope) this.rope.visible = false;
    // trajectoire prévue de la bombe
    this.updateArc(st_play(this.state) && this.weapon === 2 && me.ammo >= WEAPONS[2].cost - 0.01, me);
    const R = this.state.R;
    this.ring.visible = R < 60; if (this.ring.visible) { this.ring.scale.set(R, 1, R); this.ring.position.y = 0; this.ring.material.opacity = 0.12 + Math.sin(performance.now() / 150) * 0.05; }
    // éclats
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.userData.t -= dt;
      if (f.userData.dust) { f.position.addScaledVector(f.userData.dust, dt); const k = Math.max(0, f.userData.t / 0.5); f.scale.setScalar(f.userData.s * (1.6 - k)); f.material.opacity = 0.45 * k; if (f.userData.t <= 0) { this.scene.remove(f); this.flashes.splice(i, 1); } continue; }
      if (f.userData.beam) { f.material.opacity = Math.max(0, f.userData.t / f.userData.life) * 0.9; if (f.userData.t <= 0) { this.scene.remove(f); f.geometry.dispose(); this.flashes.splice(i, 1); } continue; } const k = f.userData.t / 0.3; f.scale.setScalar(f.userData.s * (1.6 - k * 0.6)); f.material.opacity = Math.max(0, k); if (f.userData.t <= 0) { this.scene.remove(f); this.flashes.splice(i, 1); } }
    // décor
    const t = performance.now() / 1000;
    for (const r of this.rocks) { r.rotation.y += r.userData.spin * dt; r.position.y += Math.sin(t * 0.4 + r.userData.bob) * 0.01; }
    for (const c of this.clouds) { c.position.x += dt * 1.2; if (c.position.x > 280) c.position.x = -280; }
    this.sky.position.copy(this.camera.position);
    const sd = this.theme ? this.theme.sunDir : [0.6, 0.12, -0.8]; this.sun.position.set(sd[0] * 60, Math.max(25, sd[1] * 160), sd[2] * 60); this.sun.target.position.set(0, 0, 0);
  }

  updateArc(on, me) {
    if (!this.arc) {
      const N = 90;
      this.arcPts = new Float32Array(N * 3);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.arcPts, 3));
      const dc = document.createElement('canvas'); dc.width = dc.height = 32; const dg = dc.getContext('2d'); dg.fillStyle = '#fff'; dg.beginPath(); dg.arc(16, 16, 13, 0, 7); dg.fill();
      this.arc = new THREE.Points(g, new THREE.PointsMaterial({ color: TEAM_COL[this.me], size: 0.16, map: new THREE.CanvasTexture(dc), transparent: true, alphaTest: 0.3, depthTest: false }));
      this.arc.frustumCulled = false; this.arc.renderOrder = 12; this.scene.add(this.arc);
      this.arcEnd = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.3, 32), new THREE.MeshBasicMaterial({ color: TEAM_COL[this.me], transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false }));
      this.arcEnd.renderOrder = 12; this.scene.add(this.arcEnd);
    }
    this.arc.visible = this.arcEnd.visible = on;
    if (!on) return;
    const o = me.eyePos(new THREE.Vector3()), d = me.lookDir(new THREE.Vector3());
    const p = o.clone().addScaledVector(d, 0.8).add(new THREE.Vector3(0, -0.15, 0));
    const v = d.clone().multiplyScalar(BOMB_V).add(new THREE.Vector3(0, BOMB_UP, 0));
    const dtS = 1 / 60;
    const foe = this.players[this.foe], fb = foe.box(), dir = new THREE.Vector3();
    let n = 0, hit = null; const dt = 1 / 30; // un point tous les 1/30 s
    for (; n < 90; n++) {
      this.arcPts[n * 3] = p.x; this.arcPts[n * 3 + 1] = p.y; this.arcPts[n * 3 + 2] = p.z;
      v.y -= BOMB_G * dt; const seg = v.length() * dt; dir.copy(v).normalize();
      const bh = this.world.raycast(p, dir, seg), ph = rayBox(p, dir, fb.min, fb.max, seg);
      const hd = ph != null && (!bh || ph < bh.dist) ? ph : bh ? bh.dist : null;
      if (hd != null) { p.addScaledVector(dir, hd); hit = p.clone(); n++; this.arcPts[n * 3] = p.x; this.arcPts[n * 3 + 1] = p.y; this.arcPts[n * 3 + 2] = p.z; n++; break; }
      p.addScaledVector(dir, seg);
      if (n * dt > 4) break;
    }
    this.arc.geometry.setDrawRange(4, Math.max(0, n - 4)); this.arc.geometry.attributes.position.needsUpdate = true;
    this.arcEnd.visible = !!hit;
    if (hit) { this.arcEnd.position.copy(hit); this.arcEnd.lookAt(hit.x, hit.y + 1, hit.z); this.arcEnd.scale.setScalar(1); }
  }
  // ---------- HUD ----------
  showMsg(big, small, cls = '') { const m = $('msg'); m.className = 'show ' + cls; $('msgBig').textContent = big; $('msgSmall').textContent = small || ''; }
  hideMsg() { $('msg').className = ''; }
  updateHud(dt) {
    const st = this.state, me = this.players[this.me];
    if (st.phase === 'count') { const n = Math.ceil(RULES.countdown - st.t); this.showMsg(n > 0 ? String(n) : 'GO', `Manche ${st.round} · construis ta base !`); }
    $('s1').textContent = st.score[1]; $('s2').textContent = st.score[2];
    $('n1').textContent = this.names[1]; $('n2').textContent = this.names[2];
    const tt = st.phase === 'play' ? st.t : 0;
    const left = (st.eroS || RULES.erosionStart) - tt;
    $('firstTo').textContent = `PREMIER À ${st.win || RULES.winScore}`;
    $('timer').textContent = st.phase !== 'play' ? `Manche ${st.round}` : tt < RULES.shield ? `🛡 Boucliers actifs encore ${Math.ceil(RULES.shield - tt)} s · construis !` : left > 0 ? `Érosion dans ${Math.ceil(left)} s` : `⚠ Le vide ronge l’arène · ${st.R.toFixed(0)} m`;
    $('timer').classList.toggle('warn', st.phase === 'play' && left <= 10);
    // munitions
    const segs = $('ammo').children, a = me.ammo;
    for (let i = 0; i < segs.length; i++) segs[i].className = a >= i + 1 ? 'on' : a > i ? 'part' : '';
    $('ammoN').textContent = Math.floor(a);
    const bt = BLOCK_TYPES[this.btype || 0]; $('btype').textContent = `Bloc : ${bt.name} (${bt.cost}) · E`; $('btype').className = 'bt' + (this.btype || 0);
    $('ammo').classList.toggle('boost', me.boostT > 0);
    // alerte énergie basse
    if (a < 3 && !this.lowWarned && st.phase === 'play') { this.lowWarned = true; sfx.dry(); }
    if (a > 6) this.lowWarned = false;
    $('ammoWrap').classList.toggle('low', a < 3);
    // statistiques en direct (Tab)
    const tab = $('tabStats');
    if (this.showTab) {
      const S = this.stats, r = (lab, k) => `<tr><td>${S[1][k]}</td><th>${lab}</th><td>${S[2][k]}</td></tr>`;
      tab.innerHTML = `<table><tr><td class="c1">${this.names[1]}</td><th>Manche ${st.round} · ${st.score[1]} – ${st.score[2]}</th><td class="c2">${this.names[2]}</td></tr>${r('blocs posés', 'built')}${r('blocs effacés', 'erased')}${r('tirs au but', 'hits')}</table>` + (this.net ? `<div class="small" style="text-align:center;margin-top:6px">Ping ${this.net.ping || 0} ms</div>` : '');
      tab.classList.remove('hide');
    } else tab.classList.add('hide');
    const ws = $('weapons').children;
    for (let i = 0; i < ws.length; i++) { ws[i].classList.toggle('on', i === this.weapon); ws[i].classList.toggle('poor', WEAPONS[i].cost > a); }
    if (this.weapon !== this.lastWeapon) { this.lastWeapon = this.weapon; $('wname').textContent = WEAPONS[this.weapon].name + ' — ' + WEAPONS[this.weapon].desc; $('wname').classList.remove('fade'); void $('wname').offsetWidth; $('wname').classList.add('fade'); }
    $('pose').textContent = this.aim === 'air' ? `${this.poseDist} m` : this.aim === 'build' ? 'coller' : this.aim === 'erase' ? 'effacer' : this.aim === 'player' ? 'pousser' : this.aim === 'immune' ? 'protégé' : '';
    const ch = $('cross'); ch.className = this.aim === 'player' ? 'foe' : this.aim === 'erase' ? 'erase' : '';
    this.hitMarkT -= dt; $('hitmark').style.opacity = this.hitMarkT > 0 ? 1 : 0;
    // altitude / vide
    const danger = this.deathCam ? 0 : me.pos.y < -4 ? Math.min(1, (-4 - me.pos.y) / 18) : 0;
    $('cross').style.display = $('pose').style.display = this.deathCam ? 'none' : '';
    $('vignette').style.opacity = danger;
    this.mmT = (this.mmT || 0) - dt; if (this.mmT <= 0) { this.mmT = 0.08; this.drawMinimap(); }
  }
  drawMinimap() {
    const g = this.mm, W = 180, S = W / 76, cx = W / 2;
    g.clearRect(0, 0, W, W);
    g.fillStyle = 'rgba(8,10,20,.55)'; g.beginPath(); g.arc(cx, cx, cx - 1, 0, 7); g.fill();
    const top = new Map();
    for (const [k, v] of this.world.cells) { const [x, y, z] = unkey(k); const kk = x * 1000 + z; const o = top.get(kk); if (!o || o.y < y) top.set(kk, { x, y, z, v }); }
    for (const c of top.values()) {
      g.fillStyle = (c.v & 3) === 3 ? '#8d8a94' : (c.v & 4) ? '#ffd04a' : (c.v & 3) === 1 ? '#2fd6ff' : '#ff7a2f';
      g.globalAlpha = 0.55 + Math.max(-0.3, Math.min(0.45, c.y / 20));
      g.fillRect(cx + c.x * S, cx + c.z * S, S + 0.4, S + 0.4);
    }
    g.globalAlpha = 1;
    const R = this.state.R;
    if (R < 60) { g.strokeStyle = '#ff2a4a'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cx, R * S, 0, 7); g.stroke(); }
    for (const t of [1, 2]) {
      const p = this.players[t]; const x = cx + p.pos.x * S, z = cx + p.pos.z * S;
      g.fillStyle = t === 1 ? '#bff4ff' : '#ffd9c2'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x - Math.sin(p.yaw) * 7, z - Math.cos(p.yaw) * 7);
      g.lineTo(x + Math.cos(p.yaw) * 4, z - Math.sin(p.yaw) * 4); g.lineTo(x - Math.cos(p.yaw) * 4, z + Math.sin(p.yaw) * 4); g.closePath(); g.fill(); g.stroke();
    }
  }

  render() {
    const R = this.R;
    R.autoClear = true;
    R.render(this.scene, this.camera);
    R.autoClear = false; R.clearDepth();
    R.render(this.viewScene, this.viewCam);
    R.autoClear = true;
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.viewCam.aspect = w / h; this.viewCam.updateProjectionMatrix(); }
  dispose() { this.disposed = true; setWind(0); setMusic(false); }
}
const st_play = s => s.phase === 'play';
