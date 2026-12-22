// Jimny (JB74, 5-door, 1.5 K15B, 5MT) on ladder-frame style rigid axles.
// 480 Hz: brush tyres, friction clutch, open diffs with brake LSD, a locked 4WD transfer case, engine that really stalls.
export const SPEC = {
  gears: [-5.151, 0, 4.425, 2.304, 1.674, 1.190, 1.000], final: 4.090, xfer: { '2H': 1, '4H': 1, N: 0, '4L': 2.002 },
  torque: [[0, 0], [500, 60], [800, 86], [1500, 113], [2000, 121], [2500, 127], [3000, 131], [4000, 134.2], [4800, 131], [5500, 128], [6000, 122], [6400, 100], [6700, 0]],
  redline: 6000, cut: 6450, idle: 780, mass: 1195, load: 150, axle: 105, track: 1.40, zf: -1.25, zr: 1.34, R: 0.348, hub: -0.335, // hub height below body origin (the CoM) at rest
  len: 1.99, wid: 0.80, steer: 0.60,
};
const G = 9.81, DT = 1 / 480;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const curve = (r) => { const T = SPEC.torque; if (r <= 0) return 0; for (let i = 1; i < T.length; i++) if (r < T[i][0]) { const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]); } return 0; };
// body contact points: x, y, z (relative to CoM); underside, bumpers, sills, roof
const HULL = [[-.7, -0.18, -1.83], [.7, -0.18, -1.83], [0, -0.14, -1.88], [-.62, -0.14, 2.0], [.62, -0.14, 2.0], [-.78, -0.27, -.62], [.78, -0.27, -.62], [-.78, -0.27, .7], [.78, -0.27, .7], [0, -0.24, .1], [-.3, -0.21, -.7], [.3, -0.21, .75],
  [-.76, 0.36, -1.7], [.76, 0.36, -1.7], [-.62, 1.08, -.42], [.62, 1.08, -.42], [-.62, 1.08, 1.62], [.62, 1.08, 1.62], [0, 1.12, .6], [-.78, 0.38, 1.9], [.78, 0.38, 1.9]];
const RIM = [[-.8, -1.95], [0, -1.98], [.8, -1.95], [.81, -1], [.81, 0], [.81, 1], [.8, 1.95], [0, 1.99], [-.8, 1.95], [-.81, 1], [-.81, 0], [-.81, -1]];
const ANG = [0, -14, 14, -28, 28, -44, 44, -62, 62].map((d) => [Math.sin(d * Math.PI / 180), Math.cos(d * Math.PI / 180)]);

export class Vehicle {
  constructor(field) {
    this.f = field; this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.m = new Float64Array(9);
    this.mass = SPEC.mass + SPEC.load; this.ms = this.mass - 2 * SPEC.axle; this.I = [1560, 1720, 520];
    this.ax = [0, 1].map((i) => ({ z: i ? SPEC.zr : SPEC.zf, y: 0, yd: 0, a: 0, ad: 0, k: i ? 25500 : 24500, pre: 0, cb: i ? 1500 : 1450, cr: i ? 2500 : 2350, arb: i ? 0 : 7800, s: i ? .47 : .42 }));
    const wb = SPEC.zr - SPEC.zf; this.ax[0].pre = this.ms * G * SPEC.zr / wb / 2; this.ax[1].pre = this.ms * G * -SPEC.zf / wb / 2;
    this.wh = [0, 1, 2, 3].map((i) => ({ ax: i >> 1, sd: i & 1 ? 1 : -1, w: 0, rot: 0, zx: 0, zy: 0, N: 0, st: 0, id: 0, slip: 0, slipA: 0, wet: 0, cx: 0, cy: 0, cz: 0, dig: 0, tq: 0 }));
    this.in = { throttle: 0, brake: 0, clutch: 0, steer: 0, hand: 0 }; this.rev = 0; this.reset(0, 0, 0);
    this.ign = true; this.gear = 1; this.mode = '2H'; this.assist = 'manual'; this.tc = true; this.cranking = 0; this.colliders = null; this.other = null; this.winch = null;
    this.ev = []; this.hill = 0; this.air = 1; this.thr = 0; this.drown = 0; this.auto = { t: 0, target: 1, cl: 0 }; this.acc = 0; this.load = 0; this.scrape = 0; this.odo = 0; this.fuel = 40; this.clutchT = 60; this.brakeT = 60; this.psi = 29; this.snorkel = true;
  }
  reset(x, z, yaw) {
    const y = this.f.height(x, z) + SPEC.R - SPEC.hub + .12, F = this.f.R; this.p = [x, F.tn && F.d > F.hw ? F.deck + .9 : Math.max(y, F.deck + .9), z]; this.v.fill(0); this.w.fill(0);
    const h = .8, s = Math.sin(yaw), c = Math.cos(yaw), gy = (a, b) => this.f.ground(x + a, z + b, this.p[1]); // settle on the slope
    const f = [-s * 1.3, -c * 1.3], r = [c * .7, -s * .7], pf = Math.atan2(gy(f[0], f[1]) - gy(-f[0], -f[1]), 2.6), pr = Math.atan2(gy(r[0], r[1]) - gy(-r[0], -r[1]), 1.4);
    const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    this.q = mul(mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pf / 2), 0, 0, Math.cos(pf / 2)]), [0, 0, Math.sin(pr / 2), Math.cos(pr / 2)]); this.p[1] = Math.max(this.p[1], gy(0, 0) + .9 - h * 0);
    this.ax.forEach((a) => { a.y = a.yd = a.a = a.ad = 0; }); this.wh.forEach((w) => { w.w = w.zx = w.zy = 0; }); this.we = this.ign === false ? 0 : SPEC.idle * Math.PI / 30; this.drown = 0; this.winch = null; this.mat();
  }
  mat() { const [x, y, z, w] = this.q, m = this.m; m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - w * z); m[2] = 2 * (x * z + w * y); m[3] = 2 * (x * y + w * z); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - w * x); m[6] = 2 * (x * z - w * y); m[7] = 2 * (y * z + w * x); m[8] = 1 - 2 * (x * x + y * y); }
  get rpm() { return this.we * 30 / Math.PI; }
  get speed() { const m = this.m, v = this.v; return -(v[0] * m[2] + v[1] * m[5] + v[2] * m[8]); }
  get running() { return this.ign && this.we > 30; }
  get stalled() { return !this.ign; }
  get yaw() { return Math.atan2(this.m[2], this.m[8]); }
  start() { if (!this.ign) { this.cranking = .9; this.ev.push('crank'); } }
  stop() { this.ign = false; this.ev.push('off'); }
  /** H-pattern lever. gear index: 0 = R, 1 = N, 2.. = 1st.. Needs the clutch (or matched revs), like the real one. */
  shift(g) {
    if (g < 0 || g > 6 || g === this.gear) return true;
    if (g !== 1 && this.assist === 'manual' && this.in.clutch < .6) { const wi = Math.abs(this.drive(g)), ok = g > 1 && this.running && Math.abs(wi - this.we) < 22; if (!ok) { this.ev.push('grind'); return false; } }
    if (g === 0 && this.speed > 1.6) { this.ev.push('grind'); return false; }
    this.gear = g; this.ev.push('shift'); return true;
  }
  /** Transfer lever. 2H-4H on the move under 100 km/h; 4L only when nearly stopped with the clutch in or neutral. */
  setMode(m) {
    if (m === this.mode) return true; const low = m === '4L' || this.mode === '4L';
    if (low && (Math.abs(this.speed) > .8 || (this.assist === 'manual' && this.gear !== 1 && this.in.clutch < .6))) { this.ev.push('nolow'); return false; }
    if (Math.abs(this.speed) > 28) return false; this.mode = m; this.ev.push('xfer'); return true;
  }
  drive(g) { const k = SPEC.gears[g] * SPEC.xfer[this.mode] * SPEC.final, w = this.wh; return k * (this.mode === '2H' ? (w[2].w + w[3].w) / 2 : (w[0].w + w[1].w + w[2].w + w[3].w) / 4); }
  step(dt) { this.near = this.collect(); this.acc = Math.min(this.acc + dt, .1); this.scrape = 0; while (this.acc >= DT) { this.sub(DT); this.acc -= DT; } if (this.assist !== 'manual') this.autoGear(dt); this.odo += Math.abs(this.speed) * dt; }
  collect() { // trunks and buildings near the body
    const f = this.f, [x, , z] = this.p, T = [], a = Math.floor((x - 4) / 32), b = Math.floor((x + 4) / 32), c = Math.floor((z - 4) / 32), d = Math.floor((z + 4) / 32);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const L = f.trees(i, j); for (let k = 0; k < L.length; k += 6) if (L[k + 4] > 0 && Math.abs(L[k] - x) < 3.2 && Math.abs(L[k + 2] - z) < 3.2) T.push([L[k], L[k + 2], L[k + 4], L[k + 1] + L[k + 3]]); }
    if (this.colliders) this.colliders(x, z, T); return T;
  }
  autoGear(dt) {
    const A = this.auto, I = this.in, v = this.speed, rpm = this.rpm; let cl = 0;
    if (this.gear !== 1) { const wi = Math.abs(this.drive(this.gear)) * 30 / Math.PI; if (wi < 1150) cl = I.throttle > .04 || Math.abs(v) > .4 && this.mode === '4L' ? clamp(.72 - (rpm - 850 - I.throttle * (this.mode === '4L' ? 900 : 1300)) / 700 - Math.max(0, wi - 500) / 1500, .2, .72) : (wi < 820 ? 1 : 0); }
    if (A.t > 0) { A.t -= dt; cl = 1; if (A.t < .16 && this.gear !== A.target) { this.gear = A.target; this.ev.push('shift'); } }
    if (this.assist === 'auto' && A.t <= 0) {
      if (this.want === 'R') { if (v < .8 && this.gear !== 0) this.autoTo(0); } else if (this.gear < 2) { if (v > -.8) this.autoTo(2); }
      else { const load = I.throttle, up = 2400 + load * 2700, dn = 1350 + load * 1500, slip = Math.max(...this.wh.map((w) => w.slip)); A.hold = (A.hold || 0) - dt; const wr = Math.abs(this.drive(this.gear)) * 30 / Math.PI; if (wr > up && this.gear < 6 && slip < .5 && A.hold < 0 && !(this.mode === '4L' && load < .3 && this.gear > 3)) { this.autoTo(this.gear + 1); A.hold = 1; } else if (wr < dn && this.gear > 2 && A.hold < .4) { this.autoTo(this.gear - 1); A.hold = .9; } }
    }
    this.autoClutch = cl;
    if (this.assist !== 'manual' && !this.ign && this.cranking <= 0 && this.drown < 1) this.start();
  }
  autoTo(g) { this.auto.target = g; this.auto.t = .34; }
  autoShift(g) { if (this.assist === 'manual') return this.shift(g); if (g === 0 && this.speed > 1.6 || g < 0 || g > 6) { this.ev.push('grind'); return false; } this.autoTo(g); return true; }
  sub(dt) {
    const f = this.f, m = this.m, p = this.p, v = this.v, w = this.w, I = this.in, S = SPEC, ax = this.ax, wh = this.wh;
    const clutch = this.assist === 'manual' ? I.clutch : Math.max(this.autoClutch || 0, I.clutch);
    let fx = 0, fz = 0, fy = 0, tx = 0, ty = 0, tz = 0; // world force on whole car (horizontal in body frame handled below) and world torque
    let Fu = 0, Fw0 = 0, Fw1 = 0, Fw2 = 0; // Fu: along body up via springs; Fw: rest
    const ux = m[1], uy = m[4], uz = m[7], rx = m[0], ry = m[3], rz = m[6], bx = m[2], by = m[5], bz = m[8];
    const addT = (lx, ly, lz, Fx, Fy, Fz) => { const X = rx * lx + ux * ly + bx * lz, Y = ry * lx + uy * ly + by * lz, Z = rz * lx + uz * ly + bz * lz; tx += Y * Fz - Z * Fy; ty += Z * Fx - X * Fz; tz += X * Fy - Y * Fx; };
    // hill hold: brake lingers 2 s when you lift off on a slope, clutch in
    if (I.brake > .25 && Math.abs(this.speed) < .3 && Math.abs(by) > .05) this.hill = 2; else this.hill = Math.max(0, this.hill - dt); let brake = I.brake; if (this.hill > 0 && (I.throttle < .12 || (this.assist === 'manual' && clutch > .55))) brake = Math.max(brake, .45); 
    const sp = this.speed;
    // steering with Ackermann
    const st = -I.steer * S.steer, wb = S.zr - S.zf; for (let i = 0; i < 2; i++) { const s = wh[i].sd; wh[i].st = Math.abs(st) < 1e-4 ? 0 : Math.atan(wb / (wb / Math.tan(st) + s * S.track / 2)); }
    let maxDepth = 0;
    for (let ai = 0; ai < 2; ai++) {
      const A = ax[ai], sa = Math.sin(A.a), ca = Math.cos(A.a); let Fax = -S.axle * G * uy, Max = 0;
      for (let s = -1; s <= 1; s += 2) { // springs, dampers, bump and droop stops
        const c = A.y + s * A.s * sa, cd = A.yd + s * A.s * A.ad * ca; let F = A.pre + A.k * c + (cd > 0 ? A.cb : A.cr) * cd; if (c > .095) F += (c - .095) * 260000 + cd * 3500; if (c < -.135) F += (c + .135) * 200000 + cd * 2500; if (F < 0 && c > -.135) F = 0;
        Fu += F; addT(s * A.s, S.hub + .1, A.z, ux * F, uy * F, uz * F); Fax -= F; Max -= s * A.s * F;
      }
      Max -= A.arb * A.a; { const T = A.arb * A.a; tx -= bx * -T; ty -= by * -T; tz -= bz * -T; }
      for (let k = 0; k < 2; k++) {
        const W = wh[ai * 2 + k], lx = W.sd * S.track / 2 * ca, ly = S.hub + A.y + W.sd * S.track / 2 * sa, lz = A.z, cs = Math.cos(W.st), sn = Math.sin(W.st);
        const ox = rx * lx + ux * ly + bx * lz, oy = ry * lx + uy * ly + by * lz, oz = rz * lx + uz * ly + bz * lz, X = p[0] + ox, Y = p[1] + oy, Z = p[2] + oz;
        // wheel frame: forward (body -z turned by steer), axle direction
        const Fx = -bx * cs - rx * sn, Fy = -by * cs - ry * sn, Fz = -bz * cs - rz * sn, Lx = Fy * uz - Fz * uy, Ly = Fz * ux - Fx * uz, Lz = Fx * uy - Fy * ux; // L = F × up = right
        let N = 0, nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
        for (let q = 0; q < 9; q++) {
          const sA = ANG[q][0], cA = ANG[q][1], dx = Fx * sA - ux * cA, dy = Fy * sA - uy * cA, dz = Fz * sA - uz * cA; let hi = S.R, hh = f.ground(X + dx * hi, Z + dz * hi, Y) - Y - dy * hi; if (hh <= 0 || hh > 1.6) continue;
          let lo = .06, hl = f.ground(X + dx * lo, Z + dz * lo, Y) - Y - dy * lo; if (hl >= 0) hi = lo; else for (let it = 0; it < 4; it++) { const md = lo + (hi - lo) * clamp(-hl / (hh - hl), .1, .9), h = f.ground(X + dx * md, Z + dz * md, Y) - Y - dy * md; if (h > 0) { hi = md; hh = h; } else { lo = md; hl = h; } }
          const pen = S.R - hi, F = pen * 150000 * (1 + pen * 5); N += F; nx -= dx * F; ny -= dy * F; nz -= dz * F; cx += dx * hi * F; cy += dy * hi * F; cz += dz * hi * F;
        }
        W.N = 0; W.wet = 0;
        if (N > 0) {
          cx /= N; cy /= N; cz /= N; const gx = X + cx, gz = Z + cz, gy = Y + cy, id = f.groundId(gx, gz, Y), g0 = f.grip(id), soft = (29 - this.psi) / 13, hard = id === 0 || id === 9, km = hard ? 1 - soft * .05 : 1 + soft * .11, g = soft ? [g0[0] * km, g0[1] * km, g0[2] * (1 + soft * (hard ? .5 : -.12)), g0[3] * (1 - soft * .3), g0[4]] : g0; W.id = id; W.cx = gx; W.cy = gy; W.cz = gz;
          const lat = (f.ground(gx + Lx * .1, gz + Lz * .1, Y) - f.ground(gx - Lx * .1, gz - Lz * .1, Y)) / .2 - Ly / Math.max(.3, Math.hypot(Lx, Lz)), l2 = clamp(lat, -1.2, 1.2); let nl = Math.hypot(nx, ny, nz); nx = nx / nl - Lx * l2; ny = ny / nl - Ly * l2; nz = nz / nl - Lz * l2; nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
          const ex = ox + cx, ey = oy + cy, ez = oz + cz, au = A.yd + W.sd * S.track / 2 * A.ad; // velocity of the contact patch
          const vx = v[0] + w[1] * ez - w[2] * ey + ux * au, vy = v[1] + w[2] * ex - w[0] * ez + uy * au, vz = v[2] + w[0] * ey - w[1] * ex + uz * au, vn = vx * nx + vy * ny + vz * nz;
          N = Math.min(26000, N - clamp(vn, -2.5, 2.5) * 1700); if (N < 0) N = 0;
          let lxx = Ly * nz - Lz * ny, lyy = Lz * nx - Lx * nz, lzz = Lx * ny - Ly * nx; { const l = -Math.hypot(lxx, lyy, lzz) * Math.sign(lxx * Fx + lyy * Fy + lzz * Fz || 1) * -1; lxx /= l; lyy /= l; lzz /= l; } // along the ground, rolling direction
          const sx = lyy * nz - lzz * ny, sy = lzz * nx - lxx * nz, sz = lxx * ny - lyy * nx; // sideways
          const vl = vx * lxx + vy * lyy + vz * lzz, vs = vx * sx + vy * sy + vz * sz, vr = W.w * S.R, sl = vl - vr, roll = Math.max(Math.abs(vr), Math.abs(vl) * .5);
          const sigx = .17, sigy = .33, kx = 15 * N / sigx, ky = 9.5 * N / sigy; W.zx += (sl - W.zx * roll / sigx) * dt; W.zy += (vs - W.zy * roll / sigy) * dt;
          let fl = -(kx * W.zx + N * .09 * sl), fs = -(ky * W.zy + N * .09 * vs); const slide = Math.hypot(sl, vs), mu = (g[1] + (g[0] - g[1]) * Math.exp(-slide / 2.2)) * (N > 5200 ? 1 - (N - 5200) * 1.2e-5 : 1), mx = mu * N, mg = Math.hypot(fl, fs);
          if (mg > mx) { const r = mx / mg; fl *= r; fs *= r; W.zx = clamp(W.zx, -mx / kx, mx / kx); W.zy = clamp(W.zy, -mx / ky, mx / ky); }
          W.slip = slide; W.slipA = vs; W.N = N; W.dig = g[3];
          const dep = f.waterLevel(gx, gz) - gy; if (dep > 0) { W.wet = dep; if (dep > maxDepth) maxDepth = dep; }
          W.tq = -fl * S.R; W.rr = (g[2] * N * S.R * (1 + Math.abs(vl) * .012)) + (g[3] > 0 ? g[3] * N * .12 : 0); 
          // total contact force → up part through the axle, the rest straight into the body
          const Tx = nx * N + lxx * fl + sx * fs, Ty = ny * N + lyy * fl + sy * fs, Tz = nz * N + lzz * fl + sz * fs, up = Tx * ux + Ty * uy + Tz * uz, rt = Tx * rx + Ty * ry + Tz * rz, bk = Tx * bx + Ty * by + Tz * bz;
          Fax += up; Max += W.sd * S.track / 2 * up; const ly2 = ly + (cx * ux + cy * uy + cz * uz), rc = S.hub + .06;
          Fw0 += rx * rt + bx * bk; Fw1 += ry * rt + by * bk; Fw2 += rz * rt + bz * bk;
          Max += -(ly2 - rc) * rt; addT(0, rc, lz, rx * rt, ry * rt, rz * rt); addT(lx, ly2, lz, bx * bk, by * bk, bz * bk);
        } else { W.zx = W.zy = 0; W.tq = 0; W.rr = .5; W.slip = 0; }
      }
      // differential housing: the lowest hard point, hangs up on rocks
      { const lx = ai ? 0 : .22, ly = S.hub + A.y - .135, X = p[0] + rx * lx + ux * ly + bx * A.z, Y = p[1] + ry * lx + uy * ly + by * A.z, Z = p[2] + rz * lx + uz * ly + bz * A.z, d = f.ground(X, Z, Y) - Y; if (d > 0 && d < .6) { const F = d * 160000; Fax += F; const vv = v[0] * bx + v[1] * by + v[2] * bz, fr = -Math.tanh(vv * 6) * F * .45; Fw0 += bx * fr; Fw1 += by * fr; Fw2 += bz * fr; addT(lx, ly, A.z, bx * fr, by * fr, bz * fr); this.scrape = Math.max(this.scrape, Math.min(1, Math.abs(vv) * d * 12)); } }
      A.yd += (Fax / S.axle) * dt; A.ad += (Max / 34) * dt; A.y += A.yd * dt; A.a += A.ad * dt; A.y = clamp(A.y, -.24, .2); A.a = clamp(A.a, -.42, .42);
    }
    // hull against ground
    for (let i = 0; i < HULL.length; i++) {
      const h = HULL[i], ex = rx * h[0] + ux * h[1] + bx * h[2], ey = ry * h[0] + uy * h[1] + by * h[2], ez = rz * h[0] + uz * h[1] + bz * h[2], X = p[0] + ex, Y = p[1] + ey, Z = p[2] + ez; const d = f.ground(X, Z, p[1]) - Y; if (d <= 0 || d > 2) continue;
      const a = f.ground(X + .15, Z, p[1]) - f.ground(X - .15, Z, p[1]), b = f.ground(X, Z + .15, p[1]) - f.ground(X, Z - .15, p[1]); let nx = -clamp(a / .3, -3, 3), nz = -clamp(b / .3, -3, 3), l = 1 / Math.hypot(nx, 1, nz); nx *= l; nz *= l; const ny = l;
      this.hit(ex, ey, ez, nx, ny, nz, Math.min(d * ny, .3), .5, 140000);
    }
    // trunks, posts
    for (const t of this.near) { const dx = t[0] - p[0], dz = t[1] - p[2]; if (p[1] > t[3] + 1) continue; let lx = dx * rx + dz * rz, lz = dx * bx + dz * bz; const qx = clamp(lx, -S.wid, S.wid), qz = clamp(lz, -S.len, S.len); let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez); if (d < t[2] && d > 1e-4) { const nx = -(rx * ex + bx * ez) / d, nz = -(rz * ex + bz * ez) / d; this.hit(rx * qx + bx * qz, -.1, rz * qx + bz * qz, nx, 0, nz, t[2] - d, .35, 300000); } }
    // buildings and the other car
    if ((this._n = (this._n || 0) + 1) & 1) this.boxes = this.boxHits(); for (const h of this.boxes) this.hit(h[0], h[1], h[2], h[3], 0, h[4], h[5], .35, 220000);
    if (this.hf) { fx += this.hf[0]; fy += this.hf[1]; fz += this.hf[2]; tx += this.hf[3]; ty += this.hf[4]; tz += this.hf[5]; this.hf = null; }
    // air, water
    { const s = Math.hypot(v[0], v[1], v[2]), k = .5 * 1.2 * this.air * 1.13 * s; fx -= v[0] * k; fy -= v[1] * k; fz -= v[2] * k; }
    this.depth = maxDepth; if (maxDepth > .12) { const s = Math.hypot(v[0], v[2]), k = 480 * Math.min(1.1, maxDepth) * s; fx -= v[0] * k; fz -= v[2] * k; if (maxDepth > .4) fy += (maxDepth - .4) * 14000 - v[1] * 1500; }
    if (maxDepth > (this.snorkel ? 1.15 : .78) && this.ign) { this.drown += dt; if (this.drown > 1.2) { this.stop(); this.ev.push('hydro'); } }
    if (this.winch) { const W = this.winch, dx = W.x - p[0], dy = W.y - p[1], dz = W.z - p[2], L = Math.hypot(dx, dy, dz) || 1; if (W.on) W.len = Math.max(1.5, Math.min(W.len, L + .05) - .22 * dt); if (L > W.len) { const nx = dx / L, ny = dy / L, nz = dz / L, F = clamp((L - W.len) * 60000 - (v[0] * nx + v[1] * ny + v[2] * nz) * 5000, 0, 26000); fx += nx * F; fy += ny * F; fz += nz * F; addT(0, -.12, -1.9, nx * F, ny * F, nz * F); W.T = F; } else W.T = 0; }
    // integrate the body
    const im = 1 / this.mass, is = 1 / this.ms; v[0] += ((Fw0 + fx) * im + ux * Fu * is - ux * uy * -0) * dt; v[1] += ((Fw1 + fy) * im + uy * Fu * is - G) * dt; v[2] += ((Fw2 + fz) * im + uz * Fu * is) * dt;
    { const a = tx * rx + ty * ry + tz * rz, b = tx * ux + ty * uy + tz * uz, c = tx * bx + ty * by + tz * bz, wa = w[0] * rx + w[1] * ry + w[2] * rz, wb2 = w[0] * ux + w[1] * uy + w[2] * uz, wc = w[0] * bx + w[1] * by + w[2] * bz, J = this.I;
      const na = wa + (a - (J[2] - J[1]) * wb2 * wc) / J[0] * dt, nb = wb2 + (b - (J[0] - J[2]) * wc * wa) / J[1] * dt, nc = wc + (c - (J[1] - J[0]) * wa * wb2) / J[2] * dt; w[0] = rx * na + ux * nb + bx * nc; w[1] = ry * na + uy * nb + by * nc; w[2] = rz * na + uz * nb + bz * nc; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; { const q = this.q, h = dt / 2, [x, y, z, s] = q; q[0] += h * (w[0] * s + w[1] * z - w[2] * y); q[1] += h * (w[1] * s + w[2] * x - w[0] * z); q[2] += h * (w[2] * s + w[0] * y - w[1] * x); q[3] += h * (-w[0] * x - w[1] * y - w[2] * z); const l = 1 / Math.hypot(...q); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; } this.mat();
    this.driveline(dt, clutch, brake, I, sp);
  }
  hit(ex, ey, ez, nx, ny, nz, pen, mu, k) {
    const v = this.v, w = this.w, vx = v[0] + w[1] * ez - w[2] * ey, vy = v[1] + w[2] * ex - w[0] * ez, vz = v[2] + w[0] * ey - w[1] * ex, vn = vx * nx + vy * ny + vz * nz, F = clamp(pen * k - vn * 7500, 0, 90000); if (!F) return; const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, s = Math.hypot(tx, ty, tz), fr = F * mu * Math.tanh(s * 5) / (s + 1e-6), X = nx * F - tx * fr, Y = ny * F - ty * fr, Z = nz * F - tz * fr;
    if (vn < -1.6 && !(this.bang > 0)) { this.ev.push({ bang: -vn }); this.bang = 90; } if (this.bang > 0) this.bang--; this.scrape = Math.max(this.scrape, Math.min(1, s * .25)); const H = this.hf || (this.hf = [0, 0, 0, 0, 0, 0]); H[0] += X; H[1] += Y; H[2] += Z; H[3] += ey * Z - ez * Y; H[4] += ez * X - ex * Z; H[5] += ex * Y - ey * X;
  }
  boxHits() {
    const out = [], f = this.f, p = this.p, m = this.m, B = f.B, HALF = 8192, c = (((p[2] + HALF) / 32) | 0) * 512 + (((p[0] + HALF) / 32) | 0), L = [];
    if (f.bi.s[c + 1] > 0) for (let k = f.bi.s[c]; k < f.bi.s[c + 1]; k++) { const o = f.bi.it[k] * 6; if (Math.hypot(B[o] - p[0], B[o + 1] - p[2]) < Math.hypot(B[o + 2], B[o + 3]) + 2.4) L.push([B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], 1]); }
    for (const O of this.others || []) if (Math.hypot(O.x - p[0], O.z - p[2]) < 5 && Math.abs(O.y - p[1]) < 1.9) L.push([O.x, O.z, SPEC.len, SPEC.wid, O.ang, 0, O]);
    for (const b of L) { const C = Math.cos(b[4]), S = Math.sin(b[4]);
      for (const r of RIM) { const ex = m[0] * r[0] + m[2] * r[1], ez = m[6] * r[0] + m[8] * r[1], dx = p[0] + ex - b[0], dz = p[2] + ez - b[1], u = dx * C + dz * S, w = -dx * S + dz * C, a = b[2] - Math.abs(u), d = b[3] - Math.abs(w); if (a > 0 && d > 0) { const s = a < d; const nu = s ? Math.sign(u) : 0, nw = s ? 0 : Math.sign(w); out.push([ex, -.1, ez, nu * C - nw * S, nu * S + nw * C, Math.min(s ? a : d, .35)]); } }
      if (b[6]) for (const r of RIM) { const O = b[6], ex = O.m[0] * r[0] + O.m[2] * r[1] + O.x - p[0], ez = O.m[6] * r[0] + O.m[8] * r[1] + O.z - p[2], u = ex * m[0] + ez * m[6], w = ex * m[2] + ez * m[8], a = SPEC.wid - Math.abs(u), d = SPEC.len - Math.abs(w); if (a > 0 && d > 0) { const s = a < d, nu = s ? -Math.sign(u) : 0, nw = s ? 0 : -Math.sign(w); out.push([ex, -.1, ez, nu * m[0] + nw * m[2], nu * m[6] + nw * m[8], Math.min(s ? a : d, .35)]); } }
    } return out;
  }
  driveline(dt, clutch, brake, I, sp) {
    const S = SPEC, wh = this.wh, Iw = 1.15, Ie = .16; let we = this.we, rpm = we * 30 / Math.PI;
    // engine
    this.air = Math.exp(-this.p[1] / 8800); const fr = we > 1 ? 11 + rpm * .0044 : 0; let T = -fr;
    if (this.cranking > 0) { this.cranking -= dt; T += we < 27 ? 60 : 0; if (this.cranking < .35 && we > 18) { this.ign = true; this.cranking = 0; this.drown = 0; we = Math.max(we, 85); rpm = we * 30 / Math.PI; this.ev.push('fire'); } }
    if (this.ign) { let th = this.assist !== 'manual' && this.auto.t > 0 ? 0 : 1 - Math.pow(1 - clamp(I.throttle, 0, 1), 1 + 2.6 * Math.max(0, 1 - rpm / 5600)); const cut = rpm > S.cut; if (cut) th = 0; else th = Math.max(th, clamp((S.idle + 60 - rpm) * .0042 + .075, 0, .42)); this.thr += (th - this.thr) * Math.min(1, dt * 14); T += this.thr * (curve(rpm) * this.air + fr); this.load = cut ? 0 : this.thr; if (rpm < 330 && this.cranking <= 0) { this.ign = false; this.ev.push('stall'); } this.fuel = Math.max(0, this.fuel - this.thr * we * dt * 7e-7 * 1.1); } else { this.thr = this.load = 0; }
    we = Math.max(0, we + T / Ie * dt);
    // tyre torque and free wheels
    for (const w of wh) w.w += w.tq / Iw * dt;
    const k = S.gears[this.gear] * S.xfer[this.mode] * S.final, four = this.mode !== '2H', cap = 235 * (clutch < .28 ? 1 : clutch > .72 ? 0 : 1 - (clutch - .28) / .44) * dt * (1 - clamp((this.clutchT - 260) / 260, 0, .55)); let J0 = 0; this.jc = 0;
    // brakes: discs front, drums rear, ABS above walking pace; handbrake on the rear; brake LSD across each axle in 4WD
    const fade = 1 - clamp((this.brakeT - 340) / 420, 0, .6); const B = wh.map((w, i) => { let t = brake * (i < 2 ? 1750 : 950) * fade; if (brake > .1 && Math.abs(sp) > 2.2 && Math.abs(w.w * S.R) < Math.abs(sp) * .78) t *= .15; if (i > 1) t += I.hand * 1500; return t + (w.rr || 0); });
    if (four && this.tc && !brake) for (let a = 0; a < 4; a += 2) { const d = Math.abs(wh[a].w) - Math.abs(wh[a + 1].w), t = clamp((Math.abs(d) - 2.2) * 120, 0, 750); if (t > 0) B[d > 0 ? a : a + 1] += t; }
    const left = B.map((t) => t * dt / Iw);
    for (let it = 0; it < 4; it++) {
      if (k) { const n = four ? 4 : 2; let mean = 0; for (let i = four ? 0 : 2; i < 4; i++) mean += wh[i].w; mean /= n; const wi = k * mean, J = (we - wi) / (1 / Ie + k * k / (n * Iw)), j = clamp(J0 + J, -cap, cap) - J0; J0 += j; we -= j / Ie; for (let i = four ? 0 : 2; i < 4; i++) wh[i].w += j * k / n / Iw; }
      if (four) { const d = (wh[0].w + wh[1].w - wh[2].w - wh[3].w) / 2, j = d / 2; wh[0].w -= j; wh[1].w -= j; wh[2].w += j; wh[3].w += j; }
      for (let i = 0; i < 4; i++) { const W = wh[i], s = Math.min(left[i], Math.abs(W.w)); W.w -= Math.sign(W.w) * s; left[i] -= s; }
    }
    { const wi = k ? k * (four ? (wh[0].w + wh[1].w + wh[2].w + wh[3].w) / 4 : (wh[2].w + wh[3].w) / 2) : we; this.clutchT += (Math.abs(we - wi) * Math.abs(J0) / 1500) - (this.clutchT - 60) * dt / 70; let P = 0; if (brake > 0) for (let i = 0; i < 4; i++) P += brake * (i < 2 ? 1750 : 950) * fade * Math.abs(wh[i].w); this.brakeT += (Math.min(P, 160000) / 9000 - (this.brakeT - 60) * (1 + Math.abs(sp) * .12) / 170) * dt; }
    this.jc = J0 / dt; this.we = Math.max(0, we); for (const w of wh) w.rot = (w.rot + w.w * dt) % 6.283185307;
  }
  /** Compact state for the network. */
  state() { const r = (x, k) => Math.round(x * k) / k; return [...this.p.map((x) => r(x, 1000)), ...this.q.map((x) => r(x, 1e4)), ...this.v.map((x) => r(x, 100)), ...this.w.map((x) => r(x, 100)), ...this.ax.flatMap((a) => [r(a.y, 1000), r(a.a, 1000)]), r(this.wh[0].st, 1000), ...this.wh.map((w) => r(w.w, 10)), Math.round(this.rpm), this.gear, r(this.load, 100), r(this.in.brake, 10)]; }
}
