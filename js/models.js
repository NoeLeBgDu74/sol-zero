// Modèles réalistes : soldat animé (GLB officiel three.js, Mixamo), armes détaillées en matériaux PBR, mains gantées.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { TEAM_COL } from './world.js';

const SOLDIER_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Soldier.glb';
let soldierP = null;
export function loadSoldier() {
  if (!soldierP) soldierP = new GLTFLoader().loadAsync(SOLDIER_URL).catch(e => { console.warn('Soldat non chargé', e); return null; });
  return soldierP;
}

// ---------- matériaux ----------
const M = {
  gunmetal: new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.9, roughness: 0.34 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xa4abb4, metalness: 1, roughness: 0.22 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x121418, metalness: 0.6, roughness: 0.45 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x1a1c20, metalness: 0.05, roughness: 0.78 }),
  tan: new THREE.MeshStandardMaterial({ color: 0x6b5d46, metalness: 0.05, roughness: 0.8 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc07a45, metalness: 1, roughness: 0.3 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, metalness: 0, roughness: 0.95 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.05, roughness: 0.85 }),
  sleeve: new THREE.MeshStandardMaterial({ color: 0x3b4233, metalness: 0, roughness: 0.92 }),
  lens: new THREE.MeshPhysicalMaterial({ color: 0x0a1a2a, metalness: 0.2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 }),
};
const glowMats = {};
const glow = team => glowMats[team] ||= new THREE.MeshStandardMaterial({ color: TEAM_COL[team], emissive: TEAM_COL[team], emissiveIntensity: 2.2, roughness: 0.3 });
const glassMats = {};
const glass = team => glassMats[team] ||= new THREE.MeshPhysicalMaterial({ color: new THREE.Color(TEAM_COL[team]).multiplyScalar(0.4), metalness: 0, roughness: 0.05, transparent: true, opacity: 0.35, clearcoat: 1 });

const rb = (w, h, d, r = 0.008) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
function add(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; }
const cylZ = (r1, r2, len, seg = 20) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateX(Math.PI / 2);

// Rails de fixation (picatinny)
function rail(g, len, y, z) { add(g, rb(0.026, 0.008, len, 0.002), M.dark, 0, y, z); for (let i = 0; i < len / 0.012; i++) add(g, new THREE.BoxGeometry(0.03, 0.006, 0.005), M.dark, 0, y + 0.006, z - len / 2 + i * 0.012 + 0.006); }
function scope(g, y, z, len = 0.16, r = 0.022) {
  add(g, cylZ(r, r, len), M.gunmetal, 0, y, z);
  add(g, cylZ(r * 1.35, r, 0.04), M.gunmetal, 0, y, z - len / 2);
  add(g, cylZ(r * 1.15, r, 0.035), M.gunmetal, 0, y, z + len / 2);
  add(g, new THREE.CircleGeometry(r * 1.2, 20).rotateY(Math.PI), M.lens, 0, y, z + len / 2 + 0.018);
  add(g, new THREE.CircleGeometry(r * 1.3, 20), M.lens, 0, y, z - len / 2 - 0.021);
  add(g, rb(0.02, 0.03, 0.02, 0.004), M.gunmetal, 0, y - r - 0.01, z - len * 0.3);
  add(g, rb(0.02, 0.03, 0.02, 0.004), M.gunmetal, 0, y - r - 0.01, z + len * 0.3);
  add(g, cylZ(0.008, 0.008, 0.02).rotateY(Math.PI / 2), M.gunmetal, r, y, z); // tourelle
  add(g, cylZ(0.008, 0.008, 0.02).rotateX(Math.PI / 2), M.gunmetal, 0, y + r, z);
}
function grip(g, z) { const p = add(g, rb(0.032, 0.11, 0.045, 0.01), M.polymer, 0, -0.08, z, 0.28); for (let i = 0; i < 4; i++) add(g, new THREE.BoxGeometry(0.034, 0.004, 0.04), M.rubber, 0, -0.05 - i * 0.022, z + 0.004 + i * 0.006, 0.28); return p; }
function trigger(g, z) { add(g, new THREE.TorusGeometry(0.022, 0.004, 6, 16, Math.PI), M.dark, 0, -0.045, z, 0, Math.PI / 2, Math.PI); add(g, rb(0.006, 0.025, 0.008, 0.002), M.steel, 0, -0.045, z + 0.004, 0.2); }

// Armes : canon vers -Z, origine à la poignée. Renvoie { group, muzzle (Vector3 local), cell (mesh lumineux) }
export function buildGun(wid, team) {
  const g = new THREE.Group(); let muzzle = new THREE.Vector3(0, 0, -0.6), cell = null;
  if (wid === 0) { // Bâtisseur : fusil compact avec chambre de blocs
    add(g, rb(0.058, 0.08, 0.34, 0.01), M.gunmetal, 0, 0, -0.05);
    add(g, rb(0.062, 0.03, 0.2, 0.008), M.tan, 0, -0.035, -0.08);
    add(g, rb(0.06, 0.065, 0.2, 0.012), M.polymer, 0, -0.005, -0.3); // garde-main
    for (let i = 0; i < 5; i++) add(g, rb(0.062, 0.012, 0.022, 0.003), M.dark, 0, -0.005, -0.23 - i * 0.035);
    add(g, cylZ(0.012, 0.012, 0.2), M.steel, 0, 0.012, -0.48);
    add(g, cylZ(0.02, 0.02, 0.05, 6), M.dark, 0, 0.012, -0.58);
    rail(g, 0.22, 0.045, -0.1);
    add(g, rb(0.05, 0.05, 0.11, 0.01), glass(team), 0, 0.012, 0.04); // chambre
    cell = add(g, rb(0.026, 0.026, 0.026, 0.004), glow(team), 0, 0.012, 0.04);
    add(g, rb(0.045, 0.06, 0.16, 0.012), M.polymer, 0, -0.01, 0.2); // crosse
    add(g, rb(0.05, 0.075, 0.025, 0.008), M.rubber, 0, -0.012, 0.29);
    add(g, rb(0.034, 0.13, 0.05, 0.008), M.gunmetal, 0, -0.1, -0.13, -0.2); // chargeur
    grip(g, 0.06); trigger(g, -0.01);
    scope(g, 0.09, -0.08, 0.12, 0.018);
    muzzle.set(0, 0.012, -0.61);
  } else if (wid === 1) { // Pousseur : canon évasé à bobines
    add(g, rb(0.07, 0.09, 0.3, 0.012), M.gunmetal, 0, 0, -0.04);
    add(g, cylZ(0.035, 0.035, 0.26), M.dark, 0, 0.01, -0.3);
    for (let i = 0; i < 6; i++) add(g, new THREE.TorusGeometry(0.04, 0.008, 8, 24), M.copper, 0, 0.01, -0.2 - i * 0.035);
    add(g, cylZ(0.085, 0.04, 0.09, 24), M.steel, 0, 0.01, -0.47);
    cell = add(g, new THREE.TorusGeometry(0.07, 0.006, 8, 30), glow(team), 0, 0.01, -0.51);
    add(g, rb(0.075, 0.05, 0.12, 0.012), M.polymer, 0, -0.05, -0.22); // pompe
    add(g, rb(0.05, 0.07, 0.18, 0.012), M.polymer, 0, -0.015, 0.18);
    add(g, cylZ(0.022, 0.022, 0.1), glass(team), 0.045, 0.02, 0.02);
    grip(g, 0.06); trigger(g, -0.01); rail(g, 0.12, 0.05, -0.04);
    muzzle.set(0, 0.01, -0.53);
  } else if (wid === 2) { // Bombe : lance-grenades à barillet
    add(g, rb(0.065, 0.075, 0.26, 0.01), M.gunmetal, 0, 0.01, -0.02);
    const drum = add(g, cylZ(0.075, 0.075, 0.12, 6), M.tan, 0, -0.02, -0.12);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(g, cylZ(0.018, 0.018, 0.122), M.dark, Math.cos(a) * 0.048, -0.02 + Math.sin(a) * 0.048, -0.12); }
    add(g, cylZ(0.036, 0.036, 0.22), M.gunmetal, 0, 0.02, -0.3);
    add(g, cylZ(0.04, 0.04, 0.03), M.steel, 0, 0.02, -0.42);
    cell = add(g, new THREE.SphereGeometry(0.02, 16, 12), glow(team), 0, 0.072, -0.02);
    add(g, rb(0.04, 0.012, 0.12, 0.004), M.dark, 0, 0.065, -0.02);
    add(g, rb(0.05, 0.06, 0.2, 0.012), M.polymer, 0, -0.01, 0.2);
    add(g, rb(0.03, 0.08, 0.04, 0.008), M.polymer, 0, -0.07, -0.3, -0.15);
    grip(g, 0.06); trigger(g, -0.01);
    muzzle.set(0, 0.02, -0.44);
  } else if (wid === 3) { // Rail : long fusil électromagnétique
    add(g, rb(0.06, 0.085, 0.38, 0.01), M.gunmetal, 0, 0, -0.05);
    for (const s of [-1, 1]) add(g, rb(0.012, 0.03, 0.5, 0.004), M.steel, s * 0.022, 0.012, -0.47);
    for (let i = 0; i < 5; i++) add(g, rb(0.06, 0.05, 0.02, 0.006), M.dark, 0, 0.012, -0.3 - i * 0.09);
    cell = add(g, new THREE.BoxGeometry(0.02, 0.012, 0.46), glow(team), 0, 0.012, -0.47);
    add(g, rb(0.05, 0.07, 0.2, 0.012), M.polymer, 0, -0.01, 0.22);
    add(g, rb(0.055, 0.09, 0.03, 0.01), M.rubber, 0, -0.015, 0.33);
    add(g, rb(0.04, 0.1, 0.06, 0.008), M.copper, 0, -0.08, -0.1);
    grip(g, 0.06); trigger(g, -0.01); rail(g, 0.26, 0.048, -0.06);
    scope(g, 0.1, -0.07, 0.24, 0.026);
    for (const s of [-1, 1]) add(g, cylZ(0.006, 0.006, 0.14).rotateX(0.9), M.dark, s * 0.03, -0.1, -0.5); // bipied
    muzzle.set(0, 0.012, -0.72);
  } else if (wid === 5) { // Aimant : électroaimant en U
    add(g, rb(0.065, 0.085, 0.28, 0.012), M.gunmetal, 0, 0, -0.04);
    add(g, cylZ(0.03, 0.03, 0.14), M.dark, 0, 0.01, -0.24);
    for (let i = 0; i < 4; i++) add(g, new THREE.TorusGeometry(0.036, 0.01, 8, 20), M.copper, 0, 0.01, -0.2 - i * 0.025);
    const red = new THREE.MeshStandardMaterial({ color: 0xc8202a, metalness: 0.4, roughness: 0.35 });
    const u = add(g, new THREE.TorusGeometry(0.06, 0.022, 10, 24, Math.PI), red, 0, 0.01, -0.36, Math.PI / 2, 0, 0);
    for (const sx of [-1, 1]) { add(g, rb(0.045, 0.045, 0.06, 0.006), red, sx * 0.06, 0.01, -0.39); add(g, rb(0.046, 0.046, 0.025, 0.004), M.steel, sx * 0.06, 0.01, -0.43); }
    cell = add(g, new THREE.SphereGeometry(0.018, 12, 10), glow(team), 0, 0.06, -0.06);
    add(g, rb(0.05, 0.065, 0.17, 0.012), M.polymer, 0, -0.01, 0.18);
    grip(g, 0.06); trigger(g, -0.01); rail(g, 0.12, 0.05, -0.04);
    muzzle.set(0, 0.01, -0.45);
  } else { // Grappin : lanceur à harpon et bobine
    add(g, rb(0.06, 0.08, 0.28, 0.01), M.gunmetal, 0, 0, -0.04);
    add(g, cylZ(0.028, 0.028, 0.3), M.dark, 0, 0.01, -0.3);
    const spool = add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 24).rotateZ(Math.PI / 2), M.steel, 0.0, -0.06, -0.12);
    add(g, new THREE.TorusGeometry(0.045, 0.012, 8, 24).rotateY(Math.PI / 2), M.tan, 0, -0.06, -0.12);
    add(g, cylZ(0.01, 0.01, 0.12), M.steel, 0, 0.01, -0.5);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; add(g, new THREE.ConeGeometry(0.012, 0.06, 8), M.steel, Math.cos(a) * 0.02, 0.01 + Math.sin(a) * 0.02, -0.53, -Math.PI / 2 - 0.5 * Math.sin(a), 0, 0.5 * Math.cos(a)); }
    add(g, new THREE.ConeGeometry(0.016, 0.06, 12).rotateX(-Math.PI / 2), M.steel, 0, 0.01, -0.59);
    cell = add(g, cylZ(0.03, 0.03, 0.012), glow(team), 0, 0.01, -0.15);
    add(g, rb(0.045, 0.06, 0.15, 0.012), M.polymer, 0, -0.01, 0.17);
    grip(g, 0.06); trigger(g, -0.01); rail(g, 0.12, 0.045, -0.06);
    muzzle.set(0, 0.01, -0.62);
  }
  g.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  return { group: g, muzzle, cell };
}

// Mains gantées + manches pour la vue à la première personne
export function buildHands() {
  const g = new THREE.Group();
  const hand = (x, y, z, rx, ry) => {
    const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.set(rx, ry, 0); g.add(h);
    add(h, rb(0.075, 0.035, 0.085, 0.015), M.glove, 0, 0, 0);
    for (let i = 0; i < 4; i++) add(h, rb(0.016, 0.018, 0.06, 0.007), M.glove, -0.027 + i * 0.018, -0.012, -0.06, 0.6);
    add(h, rb(0.018, 0.018, 0.05, 0.007), M.glove, 0.045, 0.005, -0.02, 0, -0.6);
    add(h, rb(0.08, 0.04, 0.02, 0.01), M.dark, 0, 0.002, 0.045); // poignet
    add(h, new THREE.CylinderGeometry(0.045, 0.055, 0.32, 14).rotateX(Math.PI / 2), M.sleeve, 0, 0.005, 0.21);
    return h;
  };
  g.userData.right = hand(0.0, -0.075, 0.085, -0.3, 0);
  g.userData.left = hand(-0.02, -0.04, -0.26, -0.2, 0.25);
  return g;
}

// Personnage : soldat animé + accessoires d'équipe + arme dans la main. Renvoie un objet avec update().
export async function buildSoldier(team) {
  const gltf = await loadSoldier();
  if (!gltf) return null;
  const root = SkeletonUtils.clone(gltf.scene);
  const col = new THREE.Color(TEAM_COL[team]);
  root.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone();
      o.material.color = o.material.color.clone().lerp(col, 0.12);
      o.material.envMapIntensity = 0.8;
    }
  });
  const wrap = new THREE.Group(); wrap.add(root);
  // le modèle regarde déjà -Z comme le jeu
  const mixer = new THREE.AnimationMixer(root);
  const clip = n => gltf.animations.find(a => a.name === n);
  const acts = {};
  for (const n of ['Idle', 'Walk', 'Run']) { const c = clip(n); if (c) { acts[n] = mixer.clipAction(c); acts[n].play(); acts[n].setEffectiveWeight(n === 'Idle' ? 1 : 0); } }
  const bone = n => root.getObjectByName(n);
  const spine = bone('mixamorigSpine2') || bone('mixamorigSpine1'), head = bone('mixamorigHead');
  // brassard + visière lumineux de l'équipe
  const arm = bone('mixamorigLeftArm');
  if (arm) { const b = new THREE.Mesh(new THREE.TorusGeometry(6.5, 1.6, 8, 20), glow(team)); b.rotation.x = Math.PI / 2; b.position.y = 12; arm.add(b); }
  if (head) { const v = new THREE.Mesh(new THREE.BoxGeometry(11, 3.2, 3), glow(team)); v.position.set(0, 9, 9.5); head.add(v); }
  // arme tenue à hauteur de poitrine (fixée au corps, suit le regard vertical)
  const holder = new THREE.Group(); holder.position.set(0.16, 1.3, -0.12); wrap.add(holder);
  let gun = buildGun(0, team).group; gun.position.set(0, 0, -0.12); holder.add(gun);
  let walk = 0;
  // bras qui tiennent l'arme (cinématique inverse CCD sur bras + avant-bras)
  const chains = [['Right', new THREE.Vector3(0, -0.07, -0.05)], ['Left', new THREE.Vector3(-0.01, -0.03, -0.4)]]
    .map(([side, grip]) => ({ arm: bone(`mixamorig${side}Arm`), fore: bone(`mixamorig${side}ForeArm`), hand: bone(`mixamorig${side}Hand`), grip }))
    .filter(c => c.arm && c.fore && c.hand);
  const _b = new THREE.Vector3(), _e = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _a = new THREE.Vector3(), _c = new THREE.Vector3();
  function ccd(c) {
    holder.localToWorld(_t.copy(c.grip));
    for (let it = 0; it < 6; it++) {
      for (const b of [c.fore, c.arm]) {
        b.getWorldPosition(_b); c.hand.getWorldPosition(_e);
        _a.subVectors(_e, _b).normalize(); _c.subVectors(_t, _b).normalize();
        if (_a.dot(_c) > 0.9999) continue;
        _q.setFromUnitVectors(_a, _c);
        b.getWorldQuaternion(_wq); b.parent.getWorldQuaternion(_pq);
        b.quaternion.copy(_pq.invert().multiply(_q.multiply(_wq)));
        b.updateMatrixWorld(true);
      }
      c.hand.getWorldPosition(_e); if (_e.distanceTo(_t) < 0.01) break;
    }
  }
  return {
    object: wrap,
    setWeapon(wid) { holder.remove(gun); gun = buildGun(wid, team).group; gun.position.set(0, 0, -0.12); holder.add(gun); },
    update(dt, speed, pitch, air) {
      const target = air ? 0.2 : Math.min(1, speed / 6);
      walk += (target - walk) * Math.min(1, dt * 8);
      if (acts.Idle) acts.Idle.setEffectiveWeight(Math.max(0, 1 - walk * 2));
      if (acts.Walk) acts.Walk.setEffectiveWeight(Math.max(0, Math.min(1, walk * 2)) * (1 - Math.max(0, walk - 0.5) * 2));
      if (acts.Run) acts.Run.setEffectiveWeight(Math.max(0, walk - 0.5) * 2);
      mixer.update(dt);
      holder.rotation.x = pitch;
      if (spine) spine.rotation.x += -pitch * 0.5;
      if (head) head.rotation.x += -pitch * 0.4;
      wrap.updateWorldMatrix(true, true);
      for (const c of chains) ccd(c);
    },
  };
}
