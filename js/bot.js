// IA d'entraînement : construit un pont vers toi, efface le bloc sous tes pieds, te pousse, se rattrape quand elle tombe.
import * as THREE from 'three';
import { RULES, WEAPONS } from './game.js';

const _o = new THREE.Vector3(), _t = new THREE.Vector3();
let _wid = null;
const WIDS = () => _wid || (_wid = Object.fromEntries(WEAPONS.map((w, i) => [w.id, i])));

export class Bot {
  constructor(game, team, level = 1) {
    this.g = game; this.team = team; this.level = level; // 0 facile, 1 normal, 2 dur
    this.reset();
  }
  reset() { this.think = 0; this.aimYaw = null; this.task = null; this.pillarT = 0; this.err = new THREE.Vector3(); this.wait = 1 + Math.random(); }
  get me() { return this.g.players[this.team]; }
  get foe() { return this.g.players[3 - this.team]; }
  solid(x, y, z) { return this.g.world.solid(x, y, z); }
  feetCell(p) { return [Math.floor(p.pos.x), Math.floor(p.pos.y - 0.05), Math.floor(p.pos.z)]; }
  // vise un point ; renvoie l'erreur angulaire restante
  aimAt(pt, dt) {
    const me = this.me; me.eyePos(_o);
    const d = _t.copy(pt).sub(_o); const len = d.length() || 1; d.multiplyScalar(1 / len);
    const yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    let dy = yaw - me.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    const rate = [4, 7, 11][this.level] * dt;
    me.yaw += Math.max(-rate, Math.min(rate, dy));
    me.pitch += Math.max(-rate, Math.min(rate, pitch - me.pitch));
    return { err: Math.abs(dy) + Math.abs(pitch - me.pitch), dist: len };
  }
  update(dt) {
    const g = this.g, me = this.me, foe = this.foe, st = g.state;
    me.input.f = 0; me.input.r = 0; me.input.jump = false;
    if (st.phase !== 'play') { this.wait = 0.6 + Math.random() * 0.8; return; }
    if (this.wait > 0) { this.wait -= dt; return; }
    const fc = this.feetCell(me);
    const hasGround = this.solid(fc[0], fc[1], fc[2]);
    // 1) je tombe : construire sous moi
    if (!me.onGround && me.vel.y < -3) {
      let below = false; for (let i = 1; i < 5; i++) if (this.solid(fc[0], fc[1] - i, fc[2])) below = true;
      if (!below) {
        const r = this.aimAt(_t.set(me.pos.x + me.vel.x * 0.12, me.pos.y - 1.6, me.pos.z + me.vel.z * 0.12), dt * 3);
        if (r.err < 0.5) g.fire(this.team, me.ammo >= RULES.wallCost + 1, 2);
        if (me.pos.y < -6 && me.ammo >= 3) this.tryHook(dt);
        return;
      }
    }
    const fp = foe.pos, dx = fp.x - me.pos.x, dz = fp.z - me.pos.z, hd = Math.hypot(dx, dz);
    const foeEye = foe.eyePos(new THREE.Vector3());
    const myEye = me.eyePos(new THREE.Vector3());
    const toFoe = foeEye.clone().sub(myEye); const fdist = toFoe.length(); toFoe.normalize();
    const los = !g.world.raycast(myEye, toFoe, fdist);
    this.think -= dt;
    // 2) attaque
    if (fdist < RULES.range - 1 && los && foe.alive) {
      if (this.think <= 0) { this.think = [0.9, 0.55, 0.3][this.level] + Math.random() * 0.3; this.err.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar([2.2, 1.2, 0.5][this.level]); this.choice = this.pickAttack(fdist); }
      const ffc = this.feetCell(foe);
      const under = g.world.get(ffc[0], ffc[1], ffc[2]);
      let target, wid = 0;
      if (this.choice === 'under' && under && (under & 3) !== this.team && !(under & 4)) target = _t.set(ffc[0] + 0.5, ffc[1] + 0.5, ffc[2] + 0.5).clone();
      else { target = foe.pos.clone().add(new THREE.Vector3(foe.vel.x * fdist / 70, 0.9, foe.vel.z * fdist / 70)).add(this.err); if (this.choice !== 'shot') wid = WIDS()[this.choice] || 0; }
      const r = this.aimAt(target, dt);
      if (r.err < 0.06 + this.err.length() * 0.02) { if (wid) g.useWeapon(this.team, wid); else g.fire(this.team, false); }
      // reste au bord sans tomber, avance un peu si loin
      if (hd > 12) this.walkToward(fp, dt);
      return;
    }
    // 3) construire un pont vers l'adversaire
    if (me.ammo < 2) return;
    const dirx = dx / (hd || 1), dirz = dz / (hd || 1);
    const ax = Math.abs(dirx) > Math.abs(dirz) ? Math.sign(dirx) : 0, az = ax ? 0 : Math.sign(dirz);
    const nx = fc[0] + ax, nz = fc[2] + az;
    const climb = foe.pos.y - me.pos.y > 2.5 && hasGround;
    if (climb) { // pilier : sauter + poser sous soi
      me.input.jump = me.onGround;
      if (!me.onGround && me.vel.y < 1) { const r = this.aimAt(_t.set(me.pos.x, me.pos.y - 0.6, me.pos.z), dt * 3); if (r.err < 0.3) g.fire(this.team, false, 1.6); }
      return;
    }
    if (!this.solid(nx, fc[1], nz)) {
      const tgt = _t.set(nx + 0.5, fc[1] + 0.5, nz + 0.5).clone();
      const r = this.aimAt(tgt, dt);
      if (r.err < 0.12) g.fire(this.team, false, Math.max(1.5, r.dist));
      // se rapprocher du bord sans tomber
      this.walkToward(new THREE.Vector3(fc[0] + 0.5 + ax * 0.3, 0, fc[2] + 0.5 + az * 0.3), dt, true);
    } else {
      this.walkToward(fp, dt);
    }
  }
  pickAttack(dist) {
    const r = Math.random(), lv = this.level;
    if (dist < 8 && r < 0.25 + lv * 0.1) return 'blast';
    if (dist > 12 && r < 0.12 + lv * 0.05) return 'bomb';
    if (r < 0.45) return 'under';
    if (lv >= 1 && r < 0.55) return 'rail';
    return 'shot';
  }
  tryHook(dt) {
    const me = this.me, f = this.foe;
    const r = this.aimAt(f.pos.clone().setY(f.pos.y - 0.5), dt * 3);
    if (r.err < 0.2) this.g.useWeapon(this.team, WIDS().hook);
  }
  walkToward(pt, dt, careful) {
    const me = this.me;
    const dx = pt.x - me.pos.x, dz = pt.z - me.pos.z, l = Math.hypot(dx, dz);
    if (l < 0.25) return;
    // déplacement exprimé dans le repère du regard
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    const fx = -s, fz = -c, rx = c, rz = -s;
    let f = (dx * fx + dz * fz) / l, r = (dx * rx + dz * rz) / l;
    // ne pas marcher dans le vide
    const nx = me.pos.x + dx / l * 0.7, nz = me.pos.z + dz / l * 0.7;
    if (!this.g.world.solid(Math.floor(nx), Math.floor(me.pos.y - 0.05), Math.floor(nz))) { if (careful || me.onGround) { f *= 0.0; r *= 0.0; } }
    const k = careful ? 0.4 : 1;
    me.input.f = f * k; me.input.r = r * k;
  }
}
