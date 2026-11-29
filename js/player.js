// Joueur : physique boîte contre voxels, déplacement FPS, poussée, modèle 3D (adversaire) avec silhouette à travers les murs.
import * as THREE from 'three';
import { TEAM_COL } from './world.js';

export const P = { hw: 0.3, h: 1.8, eye: 1.6, speed: 6.2, air: 0.35, jump: 8.2, grav: 22, fallY: -26 };

export class Player {
  constructor(team) {
    this.team = team;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.onGround = false;
    this.input = { f: 0, r: 0, jump: false };
    this.knock = 0; // temps pendant lequel le contrôle au sol est réduit après une poussée
    this.alive = true; this.crouch = 0;
  }
  spawn(cell, yaw) { this.pos.set(cell[0] + 0.5, cell[1] + 1.001, cell[2] + 0.5); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = -0.15; this.alive = true; this.knock = 0; }
  eyePos(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + P.eye - this.crouch * 0.35, this.pos.z); }
  lookDir(out = new THREE.Vector3()) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  box() { return { min: { x: this.pos.x - P.hw, y: this.pos.y, z: this.pos.z - P.hw }, max: { x: this.pos.x + P.hw, y: this.pos.y + P.h, z: this.pos.z + P.hw } }; }
  overlapsCell(x, y, z) { const b = this.box(); return b.max.x > x && b.min.x < x + 1 && b.max.y > y && b.min.y < y + 1 && b.max.z > z && b.min.z < z + 1; }
  push(dx, dy, dz) { this.vel.x += dx; this.vel.y = Math.max(this.vel.y, 0) + dy; this.vel.z += dz; this.knock = 0.6; this.onGround = false; }

  step(dt, world) {
    const inp = this.input;
    // direction voulue dans le plan
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let wx = -s * inp.f + c * inp.r, wz = -c * inp.f - s * inp.r;
    const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
    const ctrl = this.onGround ? (this.knock > 0 ? 0.12 : this.onIce ? 0.06 : 1) : P.air;
    const k = Math.min(1, dt * 14 * ctrl);
    const sneak = !!inp.sneak && this.onGround && this.knock <= 0;
    this.crouch += ((inp.sneak ? 1 : 0) - this.crouch) * Math.min(1, dt * 12);
    const spd = P.speed * (inp.sneak ? 0.38 : 1);
    this.vel.x += (wx * spd - this.vel.x) * k;
    this.vel.z += (wz * spd - this.vel.z) * k;
    if (this.knock > 0) this.knock -= dt;
    if (inp.jump && this.onGround) { this.vel.y = P.jump; this.onGround = false; this.jumped = true; }
    this.vel.y -= P.grav * dt; if (this.vel.y < -40) this.vel.y = -40;
    // déplacement axe par axe avec sous-pas
    const n = Math.ceil(Math.max(Math.abs(this.vel.x), Math.abs(this.vel.y), Math.abs(this.vel.z)) * dt / 0.3) || 1;
    const h = dt / n; let ground = false;
    for (let i = 0; i < n; i++) {
      // accroupi : on ne peut pas quitter le bord (comme se pencher au-dessus du vide)
      for (const a of ['x', 'z']) {
        const old = this.pos[a];
        this.moveAxis(a, this.vel[a] * h, world);
        if (sneak && !this.groundBelow(world)) { this.pos[a] = old; this.vel[a] = 0; }
      }
      if (this.moveAxis('y', this.vel.y * h, world) && this.vel.y <= 0) ground = true;
    }
    this.onGround = ground || this.groundBelow(world);
    // bloc rebond sous les pieds
    if (this.onGround && this.vel.y <= 0.1) {
      const y = Math.floor(this.pos.y - 0.05), b = this.box();
      for (let x = Math.floor(b.min.x + 0.01); x <= Math.floor(b.max.x - 0.01); x++) for (let z = Math.floor(b.min.z + 0.01); z <= Math.floor(b.max.z - 0.01); z++)
        if (world.get(x, y, z) & 8) { this.vel.y = 15.5; this.onGround = false; this.bounced = true; break; }
    }
    // glace sous les pieds
    this.onIce = false;
    if (this.onGround) {
      const y = Math.floor(this.pos.y - 0.05), b = this.box();
      for (let x = Math.floor(b.min.x + 0.01); x <= Math.floor(b.max.x - 0.01); x++) for (let z = Math.floor(b.min.z + 0.01); z <= Math.floor(b.max.z - 0.01); z++) if (world.get(x, y, z) & 64) this.onIce = true;
    }
    if (this.onGround && this.vel.y < 0) this.vel.y = 0;
  }
  groundBelow(world) {
    const y = Math.floor(this.pos.y - 0.02);
    if (this.pos.y - Math.floor(this.pos.y) > 0.03 && this.pos.y - y > 0.03) { /* pas posé pile sur une face */ }
    const b = this.box();
    for (let x = Math.floor(b.min.x + 0.01); x <= Math.floor(b.max.x - 0.01); x++)
      for (let z = Math.floor(b.min.z + 0.01); z <= Math.floor(b.max.z - 0.01); z++)
        if (world.solid(x, y, z) && Math.abs(this.pos.y - (y + 1)) < 0.03) return true;
    return false;
  }
  // Déplace sur un axe, renvoie true si collision
  moveAxis(a, d, world) {
    if (!d) return false;
    this.pos[a] += d;
    const b = this.box(), e = 1e-4;
    const x0 = Math.floor(b.min.x + e), x1 = Math.floor(b.max.x - e);
    const y0 = Math.floor(b.min.y + e), y1 = Math.floor(b.max.y - e);
    const z0 = Math.floor(b.min.z + e), z1 = Math.floor(b.max.z - e);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      if (!world.solid(x, y, z)) continue;
      if (a === 'x') this.pos.x = d > 0 ? x - P.hw - e : x + 1 + P.hw + e;
      else if (a === 'z') this.pos.z = d > 0 ? z - P.hw - e : z + 1 + P.hw + e;
      else this.pos.y = d > 0 ? y - P.h - e : y + 1;
      this.vel[a] = 0;
      return true;
    }
    return false;
  }
}

// Modèle visible de l'adversaire (+ silhouette visible à travers les blocs)
export function buildAvatar(team) {
  const col = TEAM_COL[team];
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.6, metalness: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.75, 6, 12), suit); body.position.y = 0.85; g.add(body);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.04, 8, 20), glow); belt.rotation.x = Math.PI / 2; belt.position.y = 0.8; g.add(belt);
  const head = new THREE.Group(); head.position.y = 1.55; g.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.4), suit); head.add(skull);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.05), glow); visor.position.set(0, 0.03, -0.21); head.add(visor);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.55), suit); gun.position.set(0.26, -0.25, -0.3); head.add(gun);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.08), glow); tip.position.set(0.26, -0.22, -0.58); head.add(tip);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  // silhouette
  const ghostMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false });
  const ghost = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.2, 4, 10), ghostMat); ghost.position.y = 0.92; ghost.renderOrder = 10; ghost.userData.isGhost = true; g.add(ghost);
  g.userData.head = head;
  return g;
}

// Arme en vue à la première personne
export function buildViewGun(team) {
  const col = TEAM_COL[team];
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.45, metalness: 0.6 });
  const glow = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.5), dark); g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.32, 12), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.38); g.add(barrel);
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.3), glow); core.position.set(0, 0.075, -0.02); g.add(core);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), glow); cube.position.set(0, 0.12, 0.12); g.add(cube);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.1), dark); grip.position.set(0, -0.14, 0.12); grip.rotation.x = 0.25; g.add(grip);
  g.position.set(0.28, -0.26, -0.55);
  g.userData.cube = cube; g.userData.core = core;
  return g;
}
