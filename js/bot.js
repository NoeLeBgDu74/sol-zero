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
  reset() { this.stuckT = 0; this.detour = 0; this.detourT = 0; this.think = 0; this.aimYaw = null; this.task = null; this.pillarT = 0; this.err = new THREE.Vector3(); this.wait = 1 + Math.random(); }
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
        // viser la cellule où seront mes pieds dans ~0,25 s et y poser une plaque (ou un bloc)
        const px = me.pos.x + me.vel.x * 0.25, py = me.pos.y + me.vel.y * 0.25 - 0.6, pz = me.pos.z + me.vel.z * 0.25;
        const cell = [Math.floor(px), Math.floor(py), Math.floor(pz)];
        const r = this.aimAt(_t.set(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5), dt * 5);
        if (r.err < 0.3) { if (me.ammo >= RULES.wallCost + 1 && me.pitch < -0.7) g.fire(this.team, true, r.dist); else this.buildAt(cell, r.dist); }
        if (me.pos.y < -6 && me.ammo >= 3) this.tryHook(dt);
        return;
      }
    }
    // objectif : l'adversaire, ou une orbe de surcharge proche
    let goal = foe.pos;
    if (g.state.gm === 'koth') goal = new THREE.Vector3(0.5, 6, 0.5);
    for (const o of g.orbs.values()) { const d = Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z); if (d < 12 && Math.abs(o.pos.y - me.pos.y - 1) < 2.5 && me.ammo > 4) goal = new THREE.Vector3(o.pos.x, me.pos.y, o.pos.z); }
    const fp = goal, dx = fp.x - me.pos.x, dz = fp.z - me.pos.z, hd = Math.hypot(dx, dz);
    const foeEye = foe.eyePos(new THREE.Vector3());
    const myEye = me.eyePos(new THREE.Vector3());
    const toFoe = foeEye.clone().sub(myEye); const fdist = toFoe.length(); toFoe.normalize();
    const los = !g.world.raycast(myEye, toFoe, fdist);
    this.think -= dt;
    // 1b) je viens d'être touché : me protéger derrière un mur
    this.wallCd = (this.wallCd || 0) - dt;
    const lh = g.lastHit[this.team];
    if (!this.walling && this.level >= 1 && lh && g.clock - lh.t < 0.4 && me.onGround && me.ammo >= RULES.wallCost + 1 && this.wallCd <= 0 && Math.random() < (this.level === 2 ? 0.9 : 0.45)) this.walling = 0.7;
    if (this.walling > 0) {
      this.walling -= dt;
      const hx = toFoe.x, hz = toFoe.z, hl = Math.hypot(hx, hz) || 1;
      const wp = new THREE.Vector3(me.pos.x + hx / hl * 2.6, me.pos.y + 0.5, me.pos.z + hz / hl * 2.6);
      const r = this.aimAt(wp, dt * 2);
      if (r.err < 0.12 && g.fire(this.team, true, r.dist)) { this.walling = 0; this.wallCd = 5; }
      if (this.walling <= 0) this.walling = 0;
      return;
    }
    // 2) attaque
    const koth = g.state.gm === 'koth', kothFight = !koth || fdist < 13 || g.inZone(foe) || g.inZone(me);
    if (fdist < RULES.range - 1 && los && foe.alive && !g.shielded() && kothFight) {
      if (this.think <= 0) { this.think = [0.9, 0.55, 0.3][this.level] + Math.random() * 0.3; this.err.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar([2.2, 1.2, 0.5][this.level]); this.choice = this.pickAttack(fdist); }
      const ffc = this.feetCell(foe);
      const under = g.world.get(ffc[0], ffc[1], ffc[2]);
      let target, wid = 0;
      if (this.choice === 'under' && under && (under & 3) !== this.team && !(under & 4)) target = _t.set(ffc[0] + 0.5, ffc[1] + 0.5, ffc[2] + 0.5).clone();
      else { target = foe.pos.clone().add(new THREE.Vector3(foe.vel.x * fdist / 70, 0.9, foe.vel.z * fdist / 70)).add(this.err); if (this.choice !== 'shot') wid = WIDS()[this.choice] || 0; }
      const r = this.aimAt(target, dt);
      if (r.err < 0.06 + this.err.length() * 0.02) {
        if (wid) g.useWeapon(this.team, wid);
        else {
          // jamais de tir qui collerait un bloc sur ma propre structure (ça me boucherait la route)
          const pl = g.plan(this.team, me.eyePos(new THREE.Vector3()), me.lookDir(new THREE.Vector3()), 12);
          if ((pl.kind === 'player' && !g.shielded()) || pl.kind === 'erase') g.fire(this.team, false, 12);
        }
      }
      // reste au bord sans tomber, avance un peu si loin
      if (hd > 12) this.walkToward(fp, dt);
      return;
    }
    // 2b) un bloc ennemi me bouche la vue ou le chemin : l'effacer
    if (!g.shielded() && me.ammo >= 1) {
      let blk = null;
      if (fdist < RULES.range - 1 && !los) { const bh = g.world.raycast(myEye, toFoe, fdist); if (bh && (bh.v & 3) !== this.team && !(bh.v & 4)) blk = bh.cell; }
      if (!blk) {
        const sx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0, sz = sx ? 0 : Math.sign(dz);
        for (const h of [1, 2]) { const v = g.world.get(fc[0] + sx, fc[1] + h, fc[2] + sz); if (v && (v & 3) !== this.team && !(v & 4)) { blk = [fc[0] + sx, fc[1] + h, fc[2] + sz]; break; } }
      }
      if (blk) {
        const r = this.aimAt(new THREE.Vector3(blk[0] + 0.5, blk[1] + 0.5, blk[2] + 0.5), dt);
        if (r.err < 0.08) { const pl = g.plan(this.team, me.eyePos(new THREE.Vector3()), me.lookDir(new THREE.Vector3()), 12); if (pl.kind === 'erase') g.fire(this.team, false, 12); }
        return;
      }
    }
    // 3) construire un pont vers l'adversaire (avec détour si coincé)
    if (me.ammo < 2) return;
    let dirx = dx / (hd || 1), dirz = dz / (hd || 1);
    { // marche d'un bloc droit devant : sauter dessus
      const sx = Math.abs(dirx) > Math.abs(dirz) ? Math.sign(dirx) : 0, sz = sx ? 0 : Math.sign(dirz);
      if (this.solid(fc[0] + sx, fc[1] + 1, fc[2] + sz) && !this.solid(fc[0] + sx, fc[1] + 2, fc[2] + sz) && !this.solid(fc[0] + sx, fc[1] + 3, fc[2] + sz) && !this.solid(fc[0], fc[1] + 3, fc[2])) {
        this.detourT = 0; me.input.jump = me.onGround; this.walkToward(fp, dt); return;
      }
    }
    if (this.detourT > 0) { this.detourT -= dt; const t = dirx; dirx = -dirz * this.detour; dirz = t * this.detour; }
    let ax = Math.abs(dirx) > Math.abs(dirz) ? Math.sign(dirx) : 0, az = ax ? 0 : Math.sign(dirz);
    // obstacle devant à hauteur du corps
    if (this.solid(fc[0] + ax, fc[1] + 1, fc[2] + az) || this.solid(fc[0] + ax, fc[1] + 2, fc[2] + az)) {
      if (!this.solid(fc[0] + ax, fc[1] + 2, fc[2] + az) && !this.solid(fc[0] + ax, fc[1] + 3, fc[2] + az) && !this.solid(fc[0], fc[1] + 3, fc[2])) me.input.jump = me.onGround;
      else if (this.detourT <= 0) { this.detour = Math.random() < 0.5 ? 1 : -1; this.detourT = 2.2; }
    }
    const hs = Math.hypot(me.vel.x, me.vel.z);
    this.stuckT = hs < 0.4 && this.solid(fc[0] + ax, fc[1], fc[2] + az) ? this.stuckT + dt : 0;
    if (this.stuckT > 1.2 && this.detourT <= 0) { this.detour = Math.random() < 0.5 ? 1 : -1; this.detourT = 2.2; this.stuckT = 0; }
    const nx = fc[0] + ax, nz = fc[2] + az;
    const climb = (goal === foe.pos ? foe.pos.y : goal.y) - me.pos.y > (goal === foe.pos ? 2.5 : 0.5) && (hasGround || (this.pillar && !me.onGround)) && (goal === foe.pos || Math.hypot(goal.x - me.pos.x, goal.z - me.pos.z) < 1.6);
    if (climb) { // pilier : sauter + poser sous soi
      if (me.onGround && Math.hypot(me.vel.x, me.vel.z) > 0.8) { this.pillar = null; return; } // s'arrêter avant de monter
      if (me.onGround) { this.pillar = [fc[0], fc[1], fc[2]]; me.input.jump = true; }
      const pb = this.pillar;
      if (pb) {
        // rester centré sur la colonne
        this.walkToward(new THREE.Vector3(pb[0] + 0.5, 0, pb[2] + 0.5), dt, true);
        const r = this.aimAt(_t.set(pb[0] + 0.5, pb[1] + 1.5, pb[2] + 0.5), dt * 4);
        if (!me.onGround && me.pos.y > pb[1] + 2.03 && r.err < 0.35 && this.buildAt([pb[0], pb[1] + 1, pb[2]], r.dist)) this.pillar = null;
      }
      return;
    }
    if (!me.onGround) { this.walkToward(fp, dt); return; }
    if (!this.solid(nx, fc[1], nz)) {
      const tgt = _t.set(nx + 0.5, fc[1] + 0.5, nz + 0.5).clone();
      const r = this.aimAt(tgt, dt);
      if (r.err < 0.12) this.buildAt([nx, fc[1], nz], r.dist);
      // se rapprocher du bord sans tomber
      this.walkToward(new THREE.Vector3(fc[0] + 0.5 + ax * 0.3, 0, fc[2] + 0.5 + az * 0.3), dt, true);
    } else {
      this.walkToward(fp, dt);
    }
  }
  // ne tire que si le bloc tombera exactement dans la cellule voulue
  buildAt(cell, dist) {
    const g = this.g, me = this.me;
    const o = me.eyePos(new THREE.Vector3()), d = me.lookDir(new THREE.Vector3());
    const pl = g.plan(this.team, o, d, dist);
    if ((pl.kind === 'air' || pl.kind === 'build') && pl.cell[0] === cell[0] && pl.cell[1] === cell[1] && pl.cell[2] === cell[2]) return g.fire(this.team, false, dist);
    // secours : bloc collé à ma structure, tout près (le tir visé toucherait mon propre bloc)
    const [x, y, z] = cell, own = (a, b, c) => { const t = g.world.get(a, b, c) & 3; return t === this.team || t === 3; };
    const touching = own(x + 1, y, z) || own(x - 1, y, z) || own(x, y - 1, z) || own(x, y, z + 1) || own(x, y, z - 1);
    if (touching && dist < 4.5 && me.cd <= 0 && me.ammo >= 1 && g.state.phase === 'play' && g.canPlace(x, y, z)) {
      me.ammo -= 1; me.cd = RULES.cdShot;
      g.spawnProj(this.team, o, _t.set(x + 0.5, y + 0.5, z + 0.5).sub(o).normalize().clone(), { kind: 'hit', dist }, false, dist, false);
      g.build(this.team, cell, d, false);
      return true;
    }
    return false;
  }
  pickAttack(dist) {
    const r = Math.random(), lv = this.level;
    if (dist < 8 && r < 0.25 + lv * 0.1) return 'blast';
    if (dist > 12 && r < 0.12 + lv * 0.05) return 'bomb';
    if (r < 0.45) return 'under';
    if (lv >= 2 && dist > 8 && r < 0.62 && r > 0.55) return 'magnet';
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
