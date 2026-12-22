// Drives a Vehicle along a real road: used for race opponents and for the automated tests.
export function pathFrom(field, route) {
  const P = []; let s = 0; for (let i = 0; i < route.p.length; i += 2) { const x = route.p[i] / 10, z = route.p[i + 1] / 10, l = P[P.length - 1]; if (l) { const d = Math.hypot(x - l.x, z - l.z); if (d < 1) continue; s += d; } P.push({ x, z, s }); }
  for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 2)], b = P[i], c = P[Math.min(P.length - 1, i + 2)], u = Math.atan2(b.z - a.z, b.x - a.x), v = Math.atan2(c.z - b.z, c.x - b.x); let d = i ? v - u : 0; d = Math.atan2(Math.sin(d), Math.cos(d)); b.k = Math.abs(d) / Math.max(4, (c.s - a.s) / 2); field.height(b.x, b.z); b.srf = field.R.s; b.hw = field.R.hw || 1.5; }
  P.trek = route.k === 'trek'; return P;
}
export function project(P, x, z, hint = 0, win = 25) { let bd = 1e9, bi = hint, bt = 0; const a = Math.max(0, hint - win), b = Math.min(P.length - 2, hint + win); for (let i = a; i <= b; i++) { const p = P[i], q = P[i + 1], dx = q.x - p.x, dz = q.z - p.z; let t = ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t); if (d < bd) { bd = d; bi = i; bt = t; } } return { i: bi, d: bd, s: P[bi].s + (P[bi + 1].s - P[bi].s) * bt }; }
export class Driver {
  constructor(v, path, skill = .8) { this.v = v; this.P = path; this.skill = skill; this.i = 0; v.assist = 'auto'; v.want = 'D'; v.setMode(path[0].srf > 0 ? '4H' : '2H'); this.stuck = 0; this.rev = 0; this.lane = 0; this.steep = path.trek; if (path.trek) v.setMode('4L'); }
  step(dt) {
    const v = this.v, P = this.P, pr = project(P, v.p[0], v.p[2], this.i); this.i = pr.i; this.prog = pr.s; this.off = pr.d; const sp = v.speed, I = v.in;
    if (pr.i >= P.length - 3) { I.throttle = 0; I.brake = 1; I.steer = 0; this.done = true; return; }
    const la = Math.max(4.5, 3 + Math.abs(sp) * .62); let j = pr.i; while (j < P.length - 1 && P[j].s < pr.s + la) j++; const t = P[j], u = P[Math.max(0, j - 1)], L = Math.hypot(t.x - u.x, t.z - u.z) || 1, off = this.lane * Math.min(1.2, t.hw * .35), tx = t.x - (t.z - u.z) / L * off, tz = t.z + (t.x - u.x) / L * off;
    const dx = tx - v.p[0], dz = tz - v.p[2], m = v.m, lx = dx * m[0] + dz * m[6], lz = -(dx * m[2] + dz * m[8]), d2 = lx * lx + lz * lz, k = 2 * lx / Math.max(9, d2);
    let steer = Math.atan(k * 2.59) / .6; if (lz < 0) steer = Math.sign(lx); 
    const grip = [7.2, 4.4, 3.6, 3.8][P[pr.i].srf] * this.skill; let vt = [23, 14, 9, 7][P[pr.i].srf] * (.7 + this.skill * .4); for (let q = pr.i; q < P.length && P[q].s < pr.s + 60; q++) { const c = Math.sqrt(grip / Math.max(P[q].k, .004)), d = P[q].s - pr.s; vt = Math.min(vt, Math.sqrt(c * c + 2 * grip * .45 * Math.max(0, d - 4))); } if (P.trek) vt = Math.min(vt * .7, 3.2); vt = Math.max(vt, P.trek ? 1.4 : 2.2); this.vt = vt;
    if (this.rev > 0) { this.rev -= dt; v.want = 'R'; I.steer = -Math.sign(steer) * Math.min(1, Math.abs(steer) * 1.6); if (Math.abs(sp) < .1 && this.rev < 1.2 || pr.d > 2.6) this.rev = Math.min(this.rev, dt); I.throttle = sp < -1.6 ? 0 : .4; I.brake = sp > .5 ? .6 : sp < -2.2 ? .3 : 0; if (this.rev <= 0) v.want = 'D'; return; }
    v.want = 'D'; I.steer += (Math.max(-1, Math.min(1, steer)) - I.steer) * Math.min(1, dt * 7); const e = vt - sp; I.throttle = e > 0 ? Math.min(1, .25 + e * .28) : 0; I.brake = e < -.8 ? Math.min(1, -e * .16) : 0; if (sp < -.4) { I.brake = .8; I.throttle = 0; } else if (sp < 1 && Math.abs(v.m[5]) > .2) I.brake = v.autoClutch > .3 && v.rpm < 1350 ? .5 : 0;
    if (sp < .5) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2); if (this.stuck > 2) { if (v.mode === '2H') v.setMode('4H'); else if (v.mode === '4H') v.setMode('4L'); this.stuck = 0; this.rev = 2.2; this.resets = (this.resets || 0) + 1; if (this.resets % 4 === 0) this.respawn(); }
    if (pr.d > 12 || m[4] < .25) this.respawn();
  }
  respawn() { if (this.i < (this.ri || 0) + 6) this.i = Math.min(this.P.length - 4, this.i + Math.min(8, this.again = (this.again || 0) + 2)); else this.again = 0; this.ri = this.i; const a = this.P[this.i], b = this.P[Math.min(this.P.length - 1, this.i + 1)]; this.v.reset(a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z))); this.respawns = (this.respawns || 0) + 1; this.rev = 0; this.stuck = 0; }
}
