// Monde voxel : grille de blocs (équipe 1 / 2, blocs de départ), rendu instancié, lancer de rayon voxel, érosion.
import * as THREE from 'three';

export const TEAM_COL = { 1: 0x2fd6ff, 2: 0xff7a2f };
export const START_CELLS = { 1: [-15, -1, 0], 2: [14, -1, 0] };
const OFF = 128, SPAN = 256;
export const key = (x, y, z) => ((x + OFF) * SPAN + (y + OFF)) * SPAN + (z + OFF);
export const unkey = k => { const z = k % SPAN - OFF; k = (k - (z + OFF)) / SPAN; const y = k % SPAN - OFF; const x = (k - (y + OFF)) / SPAN - OFF; return [x, y, z]; };

// Valeur d'une cellule : équipe (1|2) + 4 départ + 8 rebond + 16 blindé + 32 fissuré
export const B_START = 4, B_BOUNCE = 8, B_ARMOR = 16, B_CRACK = 32, B_ICE = 64, B_EXPLO = 128;
export const BLOCK_TYPES = [
  { id: 0, name: 'Normal', cost: 1, flag: 0 },
  { id: 1, name: 'Rebond', cost: 3, flag: B_BOUNCE },
  { id: 2, name: 'Blindé', cost: 3, flag: B_ARMOR },
  { id: 3, name: 'Glace', cost: 2, flag: B_ICE },
  { id: 4, name: 'Explosif', cost: 4, flag: B_EXPLO },
];
function specialTex(col, kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const base = new THREE.Color(col);
  if (kind === 'ice') {
    const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#d9f4ff'); gr.addColorStop(1, '#7cc6ea'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); const x = Math.random() * 128, y = Math.random() * 128; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 50); g.stroke(); }
    g.strokeStyle = '#' + base.getHexString(); g.lineWidth = 6; g.strokeRect(4, 4, 120, 120);
  } else if (kind === 'explo') {
    g.fillStyle = '#2a0d0d'; g.fillRect(0, 0, 128, 128);
    g.save(); g.beginPath(); g.rect(10, 10, 108, 108); g.clip(); g.fillStyle = '#e8b21a'; for (let i = -128; i < 256; i += 28) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 14, 0); g.lineTo(i + 142, 128); g.lineTo(i + 128, 128); g.fill(); } g.restore();
    g.fillStyle = '#d11f2a'; g.beginPath(); g.arc(64, 64, 24, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 64, 66);
    g.strokeStyle = '#' + base.getHexString(); g.lineWidth = 6; g.strokeRect(4, 4, 120, 120);
  } else if (kind === 'bounce') {
    g.fillStyle = '#' + base.clone().multiplyScalar(0.35).getHexString(); g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#7dff9a'; g.strokeStyle = '#7dff9a'; g.lineWidth = 6; g.strokeRect(6, 6, 116, 116);
    for (const y of [30, 62]) { g.beginPath(); g.moveTo(34, y + 26); g.lineTo(64, y); g.lineTo(94, y + 26); g.stroke(); }
  } else {
    g.fillStyle = '#3a3f48'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
    g.strokeStyle = '#' + base.getHexString(); g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 118); g.moveTo(118, 10); g.lineTo(10, 118); g.stroke();
    g.fillStyle = '#9aa3ad'; for (const [x, y] of [[18, 18], [110, 18], [18, 110], [110, 110]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    if (kind === 'crack') { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, 64); g.lineTo(50, 52); g.lineTo(62, 78); g.lineTo(90, 60); g.lineTo(112, 80); g.moveTo(62, 78); g.lineTo(58, 110); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const SKINS = [
  { id: 0, name: 'Standard', lvl: 1 }, { id: 1, name: 'Rayures', lvl: 2 }, { id: 2, name: 'Hexagones', lvl: 3 },
  { id: 3, name: 'Carbone', lvl: 5 }, { id: 4, name: 'Circuit', lvl: 7 }, { id: 5, name: 'Or', lvl: 10 },
];
function skinPattern(g, base, skin) {
  const hex = '#' + base.getHexString();
  if (skin === 1) { g.save(); g.globalAlpha = 0.28; g.fillStyle = hex; for (let i = -128; i < 256; i += 24) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 12, 0); g.lineTo(i + 140, 128); g.lineTo(i + 128, 128); g.fill(); } g.restore(); }
  else if (skin === 2) { g.save(); g.strokeStyle = hex; g.globalAlpha = 0.45; g.lineWidth = 2; const r = 11; for (let y = 0; y < 140; y += r * 1.5) for (let x = 0; x < 140; x += r * 1.732) { const ox = (Math.round(y / (r * 1.5)) % 2) * r * 0.866; g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; g.lineTo(x + ox + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.stroke(); } g.restore(); }
  else if (skin === 3) { g.save(); for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.07)'; g.fillRect(x, y, 8, 4); g.fillRect(x + 4, y + 4, 4, 4); } g.restore(); }
  else if (skin === 4) { g.save(); g.strokeStyle = hex; g.globalAlpha = 0.6; g.lineWidth = 2; for (let i = 0; i < 9; i++) { let x = 14 + Math.random() * 100, y = 14 + Math.random() * 100; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 3; k++) { if (Math.random() < 0.5) x += (Math.random() - 0.5) * 60; else y += (Math.random() - 0.5) * 60; x = Math.max(14, Math.min(114, x)); y = Math.max(14, Math.min(114, y)); g.lineTo(x, y); } g.stroke(); g.fillStyle = hex; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } g.restore(); }
  else if (skin === 5) { const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, 'rgba(255,215,110,.55)'); gr.addColorStop(0.5, 'rgba(255,245,200,.2)'); gr.addColorStop(1, 'rgba(200,140,40,.55)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
}
// Style réaliste : béton peint, éclats, traces d'usure (texture 256 + carte de relief)
function realTex(col, starter, skin = 0) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const base = new THREE.Color(col).lerp(new THREE.Color(0x707070), starter ? 0.1 : 0.62).multiplyScalar(0.4);
  if (starter) base.set(0xb08a3a);
  g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, N, N);
  // grain du béton
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 34 + (Math.sin(i * 0.0007) * 6); d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  // taches et coulures
  for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(30,25,20,${Math.random() * 0.12})`; g.beginPath(); g.arc(Math.random() * N, Math.random() * N, 6 + Math.random() * 28, 0, 7); g.fill(); }
  for (let i = 0; i < 6; i++) { const x = Math.random() * N; const gr = g.createLinearGradient(0, 0, 0, N); gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + Math.random() * 4, N * (0.3 + Math.random() * 0.6)); }
  if (skin) { g.save(); g.scale(2, 2); skinPattern(g, new THREE.Color(col).multiplyScalar(0.8), skin); g.restore(); }
  // arêtes écaillées (peinture partie, béton gris dessous)
  g.strokeStyle = 'rgba(150,145,138,.9)'; g.lineWidth = 7; g.strokeRect(3, 3, N - 6, N - 6);
  for (let i = 0; i < 40; i++) { const side = Math.random() * 4 | 0, t = Math.random() * N, w = 4 + Math.random() * 14; g.fillStyle = 'rgba(140,135,128,.95)'; if (side === 0) g.fillRect(t, 0, w, 6 + Math.random() * 8); else if (side === 1) g.fillRect(t, N - 10, w, 10); else if (side === 2) g.fillRect(0, t, 8, w); else g.fillRect(N - 9, t, 9, w); }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, N - 2, N - 2);
  // fissures fines
  g.strokeStyle = 'rgba(20,18,16,.35)'; g.lineWidth = 1;
  for (let i = 0; i < 3; i++) { let x = Math.random() * N, y = Math.random() * N; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function bumpTex() {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 70; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(img, 0, 0); g.strokeStyle = '#303030'; g.lineWidth = 6; g.strokeRect(0, 0, N, N);
  return new THREE.CanvasTexture(c);
}
function blockTex(col, starter, skin = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const base = new THREE.Color(col);
  g.fillStyle = '#' + base.clone().multiplyScalar(0.55).getHexString(); g.fillRect(0, 0, 128, 128);
  // bruit léger
  for (let i = 0; i < 900; i++) { const v = Math.random() * 30 - 15; g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 160})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const grd = g.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, 'rgba(255,255,255,.18)'); grd.addColorStop(1, 'rgba(0,0,0,.18)');
  g.fillStyle = grd; g.fillRect(8, 8, 112, 112);
  if (skin) skinPattern(g, base, skin);
  g.strokeStyle = starter ? '#ffe27a' : skin === 5 ? '#ffd76a' : '#' + base.getHexString(); g.lineWidth = starter ? 12 : 7; g.strokeRect(5, 5, 118, 118);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.strokeRect(14, 14, 100, 100);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function glowTex(col, starter) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = starter ? '#ffd04a' : '#' + new THREE.Color(col).getHexString(); g.lineWidth = starter ? 10 : 5; g.strokeRect(5, 5, 118, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class World {
  constructor(scene, style = 'neon') {
    this.style = style;
    this.scene = scene;
    this.cells = new Map(); // key -> team (1|2) + 4 si bloc de départ
    this.born = new Map(); // key -> instant d'apparition (animation)
    this.dirty = true;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.meshes = {};
    for (const [team, starter] of [[1, 0], [2, 0], [1, 1], [2, 1]]) {
      const col = TEAM_COL[team];
      const mat = style === 'real'
        ? new THREE.MeshStandardMaterial({ map: realTex(col, starter), bumpMap: bumpTex(), bumpScale: 1.2, roughness: starter ? 0.4 : 0.88, metalness: starter ? 0.75 : 0.02, emissive: col, emissiveMap: glowTex(col, starter), emissiveIntensity: starter ? 0.5 : 0.12 })
        : new THREE.MeshStandardMaterial({ map: blockTex(col, starter), emissive: 0xffffff, emissiveMap: glowTex(col, starter), emissiveIntensity: starter ? 1.2 : 0.9, roughness: 0.55, metalness: 0.1 });
      const m = new THREE.InstancedMesh(geo, mat, starter ? 4 : 4000);
      m.castShadow = true; m.receiveShadow = true; m.count = 0; m.frustumCulled = false;
      scene.add(m); this.meshes[team + starter * 4] = m;
    }
    for (const team of [1, 2]) for (const [flag, kind] of [[B_BOUNCE, 'bounce'], [B_ARMOR, 'armor'], [B_ARMOR | B_CRACK, 'crack'], [B_ICE, 'ice'], [B_EXPLO, 'explo']]) {
      const col = TEAM_COL[team], tex = specialTex(col, kind);
      const mat = kind === 'ice' ? new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.88, emissive: 0x9fdcff, emissiveIntensity: 0.15 })
        : kind === 'explo' ? new THREE.MeshStandardMaterial({ map: tex, emissive: 0xff3020, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.3 })
        : new THREE.MeshStandardMaterial({ map: tex, emissive: kind === 'bounce' ? 0x7dff9a : col, emissiveMap: kind === 'bounce' ? tex : glowTex(col, 0), emissiveIntensity: kind === 'bounce' ? 0.8 : 0.5, roughness: kind === 'bounce' ? 0.4 : 0.35, metalness: kind === 'bounce' ? 0.1 : 0.85 });
      const m = new THREE.InstancedMesh(geo, mat, 1500); m.castShadow = true; m.receiveShadow = true; m.count = 0; m.frustumCulled = false;
      scene.add(m); this.meshes[team + flag] = m;
    }
    // pierre neutre (arènes) : valeur 7 = équipe 3 + indestructible
    {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = '#6d6a72'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1600; i++) { const v = Math.random(); g.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 128, 3, 3); }
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.strokeRect(2, 2, 124, 124); g.beginPath(); g.moveTo(0, 64); g.lineTo(128, 64); g.moveTo(64, 0); g.lineTo(64, 64); g.moveTo(32, 64); g.lineTo(32, 128); g.moveTo(96, 64); g.lineTo(96, 128); g.stroke();
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.05 }), 2500); m.castShadow = true; m.receiveShadow = true; m.count = 0; m.frustumCulled = false;
      scene.add(m); this.meshes[7] = m;
    }
    this.erosionR = 99;
    this.debris = [];
    this.debrisGeo = new THREE.BoxGeometry(0.33, 0.33, 0.33);
  }
  setSkin(team, skin) {
    const m = this.meshes[team]; if (!m || m.userData.skin === skin) return;
    m.userData.skin = skin; m.material.map?.dispose(); m.material.map = this.style === 'real' ? realTex(TEAM_COL[team], 0, skin) : blockTex(TEAM_COL[team], 0, skin); m.material.needsUpdate = true;
  }
  clear() { this.cells.clear(); this.born.clear(); this.dirty = true; }
  get(x, y, z) { return this.cells.get(key(x, y, z)) || 0; }
  solid(x, y, z) { return this.cells.has(key(x, y, z)); }
  set(x, y, z, v) { this.setKey(key(x, y, z), v); }
  setKey(k, v) { if (v) { if (!this.cells.has(k) && this.animate) this.born.set(k, performance.now()); this.cells.set(k, v); } else { this.cells.delete(k); this.born.delete(k); } this.dirty = true; }
  reset(arena = 'vide') {
    this.clear();
    const S = (x, y, z) => { if (!this.cells.has(key(x, y, z))) this.cells.set(key(x, y, z), 7); };
    const sym = (x, y, z) => { S(x, y, z); S(-1 - x, y, z); }; // miroir gauche/droite (équitable pour les 2 joueurs)
    if (arena === 'piliers') {
      for (const [x, z, h] of [[-8, -6, 5], [-8, 6, 5], [-3, -10, 4], [-3, 10, 4], [-4, 0, 7], [-11, -2, 3]]) for (let y = -6; y < h - 6; y++) sym(x, y, z);
      for (let x = -1; x <= 0; x++) for (let z = -1; z <= 0; z++) for (let y = -6; y < 2; y++) S(x, y, z);
    } else if (arena === 'archipel') {
      for (const [cx, cz, r] of [[-9, -5, 1], [-9, 6, 1], [-5, 0, 1], [-3, -8, 1], [-3, 9, 1], [-1, 0, 2]]) for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) { if (Math.hypot(x - cx, z - cz) <= r + 0.5) { sym(x, -1, z); if (Math.hypot(x - cx, z - cz) <= r - 0.5) sym(x, -2, z); } }
    } else if (arena === 'ponts') {
      for (let x = -12; x <= -1; x++) if (x % 4 !== 0) { sym(x, -1, -4); sym(x, -1, 4); }
      for (let z = -3; z <= 3; z++) if (Math.abs(z) !== 1) sym(-6, -1, z);
    }
    for (const t of [1, 2]) { const [x, y, z] = START_CELLS[t]; this.cells.set(key(x, y, z), t + 4); }
    this.dirty = true;
    this.erosionR = 99;
  }
  snapshot() { return [...this.cells.entries()]; }
  load(list) { this.cells = new Map(list); this.born.clear(); this.dirty = true; }
  rebuild() {
    if (!this.dirty && !this.born.size) return; this.dirty = false;
    const now = performance.now();
    const counts = {}; for (const v in this.meshes) counts[v] = 0;
    const m4 = new THREE.Matrix4();
    for (const [k, v] of this.cells) {
      const [x, y, z] = unkey(k);
      const mesh = this.meshes[v]; if (!mesh || counts[v] >= mesh.instanceMatrix.count) continue;
      const b = this.born.get(k);
      if (b !== undefined) {
        const t = (now - b) / 160;
        if (t >= 1) { this.born.delete(k); m4.makeTranslation(x + 0.5, y + 0.5, z + 0.5); }
        else { const e = 1 - Math.pow(1 - t, 3), sc = 0.2 + 0.8 * e + Math.sin(t * Math.PI) * 0.12; m4.makeScale(sc, sc, sc).setPosition(x + 0.5, y + 0.5, z + 0.5); }
      } else m4.makeTranslation(x + 0.5, y + 0.5, z + 0.5);
      mesh.setMatrixAt(counts[v]++, m4);
    }
    for (const v in counts) { const mesh = this.meshes[v]; mesh.count = counts[v]; mesh.instanceMatrix.needsUpdate = true; }
  }
  // Débris qui tombent quand un bloc est effacé / érodé
  crumble(x, y, z, team, n = 6) {
    const mat = this.meshes[team & ~B_START]?.material || this.meshes[team & 3]?.material || this.meshes[1].material;
    for (let i = 0; i < n; i++) {
      const d = new THREE.Mesh(this.debrisGeo, mat);
      d.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
      d.userData.v = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4);
      d.userData.r = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.userData.t = 2.5;
      this.scene.add(d); this.debris.push(d);
    }
    if (this.debris.length > 260) for (const d of this.debris.splice(0, this.debris.length - 260)) this.scene.remove(d);
  }
  update(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i], u = d.userData;
      u.v.y -= 18 * dt; d.position.addScaledVector(u.v, dt);
      d.rotation.x += u.r.x * dt; d.rotation.y += u.r.y * dt; d.rotation.z += u.r.z * dt;
      u.t -= dt; d.scale.setScalar(Math.max(0.01, Math.min(1, u.t)));
      if (u.t <= 0) { this.scene.remove(d); this.debris.splice(i, 1); }
    }
    this.rebuild();
  }
  // Cellules hors du rayon d'érosion (distance horizontale du centre de la cellule)
  eroded(r) {
    const out = [];
    for (const [k, v] of this.cells) { const [x, , z] = unkey(k); if (Math.hypot(x + 0.5, z + 0.5) > r) out.push([k, v]); }
    return out;
  }
  // Lancer de rayon voxel (Amanatides & Woo). Renvoie la première cellule pleine + la cellule d'avant.
  raycast(o, d, maxDist) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = sx ? Math.abs(1 / d.x) : Infinity, tdy = sy ? Math.abs(1 / d.y) : Infinity, tdz = sz ? Math.abs(1 / d.z) : Infinity;
    let tmx = sx > 0 ? (x + 1 - o.x) * tdx : sx < 0 ? (o.x - x) * tdx : Infinity;
    let tmy = sy > 0 ? (y + 1 - o.y) * tdy : sy < 0 ? (o.y - y) * tdy : Infinity;
    let tmz = sz > 0 ? (z + 1 - o.z) * tdz : sz < 0 ? (o.z - z) * tdz : Infinity;
    let px = x, py = y, pz = z, t = 0;
    if (this.solid(x, y, z)) return { cell: [x, y, z], prev: null, dist: 0, v: this.get(x, y, z) };
    while (t <= maxDist) {
      px = x; py = y; pz = z;
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; }
      else { z += sz; t = tmz; tmz += tdz; }
      if (t > maxDist) break;
      if (this.solid(x, y, z)) return { cell: [x, y, z], prev: [px, py, pz], dist: t, v: this.get(x, y, z) };
    }
    return null;
  }
}

// Rayon contre boîte (joueur) : renvoie la distance ou null
export function rayBox(o, d, min, max, maxDist) {
  let t0 = 0, t1 = maxDist;
  for (const a of ['x', 'y', 'z']) {
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < min[a] || o[a] > max[a]) return null; continue; }
    let ta = (min[a] - o[a]) / d[a], tb = (max[a] - o[a]) / d[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return t0;
}
