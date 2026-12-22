// The ground truth of the world. Pure JS: the renderer's workers, the physics and the tests all ask this
// one class "how high is the ground at x,z", so what you see is what the tyres touch.
export const SURF = { TAR: 0, GRAVEL: 1, DIRT: 2, STONE: 3, GRASS: 4, ROCK: 5, FOREST: 6, SNOW: 7, SAND: 8, MUD: 9, DECK: 10, ICE: 11 };
//                 grip  slide  rolling  sink(m)  roughness for audio
export const GRIP = [
  [0.86, 0.76, 0.013, 0.00, 0.1], [0.66, 0.58, 0.026, 0.00, 0.6], [0.62, 0.54, 0.035, 0.01, 0.7], [0.72, 0.62, 0.028, 0.00, 0.8],
  [0.55, 0.46, 0.050, 0.02, 0.4], [0.76, 0.64, 0.032, 0.00, 0.9], [0.52, 0.45, 0.055, 0.02, 0.5], [0.33, 0.27, 0.085, 0.05, 0.3],
  [0.50, 0.46, 0.110, 0.05, 0.4], [0.40, 0.33, 0.095, 0.04, 0.4], [0.80, 0.70, 0.016, 0.00, 0.3], [0.14, 0.10, 0.015, 0.00, 0.1]];
const WET = [0.78, 0.86, 0.72, 0.72, 0.74, 0.74, 0.76, 0.95, 0.95, 0.85, 0.7, 0.8];

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
export { hash };
export function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
const smooth = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

async function inflate(buf) { return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
function unpack(u8, n, lo, hi) {
  const N = n * n, out = new Float32Array(N), k = (hi - lo) / 65535;
  for (let r = 0, i = 0; r < n; r++) { let v = 0; for (let c = 0; c < n; c++, i++) { v = (v + (u8[i] | (u8[i + N] << 8))) & 65535; out[i] = lo + v * k; } }
  return out;
}
/** Fetch and decode a map pack. `get(file)` returns an ArrayBuffer. */
export async function loadPack(get) {
  const [mj, h, f, c, fc, b] = await Promise.all(['map.json', 'height.bin', 'far.bin', 'cover.bin', 'farcover.bin', 'buildings.bin'].map(get));
  const meta = JSON.parse(new TextDecoder().decode(mj)), [hu, fu, cu, fcu, bu] = await Promise.all([h, f, c, fc, b].map(inflate));
  return { meta, h: unpack(hu, 1025, ...meta.h), far: unpack(fu, 513, ...meta.farH), cover: cu, farCover: fcu, b: new Int16Array(bu.buffer, 0, bu.length >> 1) };
}

const CELL = 32, HALF = 8192, NC = 512, REACH = 40;
function csr(n, add) { // two-pass bucket index
  const cnt = new Uint32Array(NC * NC + 1);
  add((c) => cnt[c + 1]++); for (let i = 0; i < NC * NC; i++) cnt[i + 1] += cnt[i];
  const at = cnt.slice(), it = new Int32Array(cnt[NC * NC]); add((c, i) => { it[at[c]++] = i; }); return { s: cnt, it };
}
const cellRange = (a, b, r) => [Math.max(0, Math.floor((Math.min(a, b) - r + HALF) / CELL)), Math.min(NC - 1, Math.floor((Math.max(a, b) + r + HALF) / CELL))];

const CD = new Float64Array(24), CY = new Float64Array(24);
export class Field {
  /** env: { season: 'summer'|'monsoon'|'winter' } */
  constructor(pack, env = {}) {
    this.pack = pack; this.meta = pack.meta; this.h = pack.h; this.cover = pack.cover; this.setEnv(env);
    this.seed = [...this.meta.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) & 0xffff;
    // roads → flat segment array: x0,y0,z0,x1,y1,z1,halfWidth,surface,bridge,road
    const S = [], W = []; this.S = S;
    this.meta.roads.forEach((r, ri) => {
      const p = r.p, br = new Set([...(r.b || []), ...(r.t || [])]), tn = new Set(r.t || []), n = p.length / 3, K = new Float32Array(n); // hairpins are cut wider, as they are in the hills
      for (let i = 1; i < n - 1; i++) { const a = i * 3, ux = p[a] - p[a - 3], uz = p[a + 2] - p[a - 1], vx = p[a + 3] - p[a], vz = p[a + 5] - p[a + 2]; K[i] = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / (Math.hypot(ux, uz) + Math.hypot(vx, vz)) * 20; }
      const wide = (k) => { let m = 0; for (let j = -3; j <= 4; j++) m = Math.max(m, (K[k + j] || 0) * (1 - Math.abs(j - .5) * .2)); return Math.min(3.2, Math.max(0, m - .03) * 14); };
      if (!r.flat) { r.flat = 1; const o = p.slice(); for (let i = 1; i < n - 1; i++) { const q = wide(i); if (q < 1 || br.has(i) || wide(i - 1) > q || wide(i + 1) >= q) continue; for (const dir of [-1, 1]) { let d = 0; for (let j = i; j >= 0 && j < n && d < 14; j += dir) { if (j !== i) d += Math.hypot(o[j * 3] - o[(j - dir) * 3], o[j * 3 + 2] - o[(j - dir) * 3 + 2]) / 10; if (br.has(j)) break; p[j * 3 + 1] += (o[i * 3 + 1] - p[j * 3 + 1]) * (1 - smooth(2, 14, d)); } } } } // the turn itself is a level pad
      for (let i = 0; i + 5 < p.length; i += 3) { const k = i / 3; S.push(p[i] / 10, p[i + 1] / 10, p[i + 2] / 10, p[i + 3] / 10, p[i + 4] / 10, p[i + 5] / 10, r.w / 2 + wide(k), r.s, tn.has(k) && tn.has(k + 1) ? 2 : br.has(k) && br.has(k + 1) ? 1 : 0, ri); }
    });
    this.S = new Float32Array(S); this.nS = S.length / 10;
    this.meta.water.forEach((r, ri) => { const p = r.p; for (let i = 0; i + 5 < p.length; i += 3) W.push(p[i] / 10, p[i + 1] / 10, p[i + 2] / 10, p[i + 3] / 10, p[i + 4] / 10, p[i + 5] / 10, r.w / 2, r.w > 6 ? 1.1 : 0.35, 0, ri); });
    this.W = new Float32Array(W); this.nW = W.length / 10;
    const idx = (A, n, reach) => csr(n, (f) => { for (let i = 0; i < n; i++) { const o = i * 10, [a, b] = cellRange(A[o], A[o + 3], reach), [c, d] = cellRange(A[o + 2], A[o + 5], reach); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) f(z * NC + x, i); } });
    this.ri = idx(this.S, this.nS, REACH); this.wi = idx(this.W, this.nW, 26);
    this.lakes = this.meta.lakes.map((l) => { const xs = l.p.filter((_, i) => !(i & 1)).map((v) => v / 10), zs = l.p.filter((_, i) => i & 1).map((v) => v / 10); return { y: l.y, xs, zs, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; });
    // buildings: x,z,halfL,halfW,angle,height
    const B = pack.b, nb = B.length / 6; this.B = new Float32Array(nb * 6); this.nB = nb;
    for (let i = 0; i < nb; i++) { const o = i * 6; this.B[o] = B[o] / 2; this.B[o + 1] = B[o + 1] / 2; this.B[o + 2] = B[o + 2] / 20; this.B[o + 3] = B[o + 3] / 20; this.B[o + 4] = B[o + 4] / 1000; this.B[o + 5] = B[o + 5] / 10; }
    this.bi = csr(nb, (f) => { for (let i = 0; i < nb; i++) { const o = i * 6, r = Math.hypot(this.B[o + 2], this.B[o + 3]), [a, b] = cellRange(this.B[o], this.B[o], r), [c, d] = cellRange(this.B[o + 1], this.B[o + 1], r); for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) f(z * NC + x, i); } });
    this.tiles = new Map(); this.rockCells = new Map(); this.treeCells = new Map();
    this.R = { d: 1e9, hw: 0, s: 0, y: 0, b: 0, i: -1, deck: -1e9, tn: 0 }; this.Q = { lvl: -1e9, d: 1e9 };
  }
  setEnv(env) { this.season = env.season || 'summer'; this.snowLine = this.season === 'winter' ? 2500 : this.season === 'monsoon' ? 5600 : 5000; this.tiles?.clear(); }
  /** Raw DEM, Catmull-Rom. */
  dem(x, z) {
    let u = (x + HALF) / 16, v = (z + HALF) / 16; u = u < 0 ? 0 : u > 1023.999 ? 1023.999 : u; v = v < 0 ? 0 : v > 1023.999 ? 1023.999 : v;
    const i = u | 0, j = v | 0, h = this.h; u -= i; v -= j; const u2 = u * u, u3 = u2 * u, v2 = v * v, v3 = v2 * v;
    const a0 = -.5 * u3 + u2 - .5 * u, a1 = 1.5 * u3 - 2.5 * u2 + 1, a2 = -1.5 * u3 + 2 * u2 + .5 * u, a3 = .5 * u3 - .5 * u2, i0 = i > 0 ? i - 1 : 0, i2 = i + 1, i3 = i < 1023 ? i + 2 : 1024;
    const row = (j) => { const o = j * 1025; return a0 * h[o + i0] + a1 * h[o + i] + a2 * h[o + i2] + a3 * h[o + i3]; };
    return (-.5 * v3 + v2 - .5 * v) * row(j > 0 ? j - 1 : 0) + (1.5 * v3 - 2.5 * v2 + 1) * row(j) + (-1.5 * v3 + 2 * v2 + .5 * v) * row(j + 1) + (.5 * v3 - .5 * v2) * row(j < 1023 ? j + 2 : 1024);
  }
  coverAt(x, z) { const i = Math.min(1023, Math.max(0, (x + HALF) / 16 | 0)), j = Math.min(1023, Math.max(0, (z + HALF) / 16 | 0)); return this.cover[j * 1024 + i]; }
  slope(x, z) { const a = this.dem(x + 4, z) - this.dem(x - 4, z), b = this.dem(x, z + 4) - this.dem(x, z - 4); return Math.hypot(a, b) / 8; }
  /** Nearest road at x,z into this.R. Returns the ground height with rivers, cuttings and embankments applied. `fine` adds small relief. */
  height(x, z, fine = true) {
    const s = this.seed; let h = this.dem(x, z);
    const cx = (x + HALF) / CELL | 0, cz = (z + HALF) / CELL | 0, inside = x >= -HALF && z >= -HALF && cx < NC && cz < NC, c = cz * NC + cx, R = this.R; R.d = 1e9; R.i = -1; R.b = 0; R.tn = 0; R.deck = -1e9; this.Q.lvl = -1e9; this.Q.d = 1e9;
    let n = noise(x / 23, z / 23, s) * 1.1 + noise(x / 8.3, z / 8.3, s + 1) * .42; if (fine) n += noise(x / 2.9, z / 2.9, s + 2) * .15 + noise(x / 1.1, z / 1.1, s + 3) * .045;
    if (!inside) return h + n;
    // rivers
    { const W = this.W, a = this.wi.s[c], e = this.wi.s[c + 1]; if (e > a) {
      let bd = 1e9, bl = 0, bw = 0, bdep = 0; const it = this.wi.it;
      for (let k = a; k < e; k++) { const o = it[k] * 10, dx = W[o + 3] - W[o], dz = W[o + 5] - W[o + 2]; let t = ((x - W[o]) * dx + (z - W[o + 2]) * dz) / (dx * dx + dz * dz + 1e-6); t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(x - W[o] - dx * t, z - W[o + 2] - dz * t) - W[o + 6]; if (d < bd) { bd = d; bl = W[o + 1] + (W[o + 4] - W[o + 1]) * t; bw = W[o + 6]; bdep = W[o + 7]; } }
      this.Q.d = bd; if (bd < 0) { this.Q.lvl = bl; const q = 1 + bd / bw; h = bl - .08 - bdep * (1 - q * q); n *= .12; } else if (bd < 24) { const up = bl + .1 + bd * .75, lo = bl + .12 - bd * .6; if (h > up) h += (up - h) * (1 - smooth(14, 24, bd)); if (h < lo) h = lo; n *= smooth(0, 9, bd); }
    } }
    // roads: cut into the hill above, bank up below
    const S = this.S, a = this.ri.s[c], e = this.ri.s[c + 1];
    if (e > a) {
      let tl = -1e9, U = 1e9, L = -1e9, bd = 1e9, bi = -1, bt = 0, by = 0, nc = 0; const it = this.ri.it;
      for (let k = a; k < e; k++) {
        const i = it[k], o = i * 10, dx = S[o + 3] - S[o], dz = S[o + 5] - S[o + 2]; let t = ((x - S[o]) * dx + (z - S[o + 2]) * dz) / (dx * dx + dz * dz + 1e-6); const tr = t; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = x - S[o] - dx * t, pz = z - S[o + 2] - dz * t, d2 = px * px + pz * pz; if (d2 > REACH * REACH) continue; const d = Math.sqrt(d2) - S[o + 6], y = S[o + 1] + (S[o + 4] - S[o + 1]) * t;
        if (S[o + 8]) { if (d < .35 && y > R.deck) R.deck = y; if (d < 0) { if (S[o + 8] > 1) R.tn = 1; else R.b = 1; } if (S[o + 8] > 1 && tr > -.03 && tr < 1.03 && d < 13) tl = Math.max(tl, y + 8.6 - Math.max(0, d - 2.6) * .95); continue; }
        if (d < .6 && nc < 24) { CD[nc] = d; CY[nc++] = y; } if (d < bd) { bd = d; bi = i; bt = t; by = y; } const e1 = d > .7 ? d - .7 : 0, fade = d > 30 ? (d - 30) * 4 : 0, u = y + e1 * 1.25 + fade, l = y - e1 * .8 - fade; if (u < U) U = u; if (l > L) L = l;
      }
      if (tl > h + n) { h = tl; n *= .5; } // rock and fill over a tunnel
      if (nc > 1) { let a = 0, b = 0; for (let k = 0; k < nc; k++) if (Math.abs(CY[k] - by) < 2.6) { const w = (.6 - CD[k]) ** 2; a += w; b += w * CY[k]; } if (a > 1e-6) by = b / a; } // inside a bend the two legs melt together
      if (bi >= 0) {
        const o = bi * 10, hw = S[o + 6], sf = S[o + 7], w = bd > 0 ? smooth(.2, 6, bd) : 0; R.d = bd + hw; R.hw = hw; R.s = sf; R.y = by; R.i = bi;
        if (L > U) { const e1 = bd > .7 ? bd - .7 : 0; U = by + e1 * 1.25; L = by - e1 * .8; }
        const t0 = h + n; h = t0 > U ? U : t0 < L ? L : t0; // relief on the cut faces, none on the carriageway
        if (t0 !== h) h += n * .35 * w;
        if (bd < 1.2) { const k = 1 - smooth(.2, 1.2, bd), dc = bd + hw; let q = 0;
          if (sf === 0) { q = -.012 * dc; if (fine) { const p = noise(x / 1.7, z / 1.7, s + 5); if (p > .72) q -= (p - .72) * .16; q += noise(x / 5, z / 5, s + 6) * .018; } }
          else if (fine) { const am = sf === 1 ? .028 : sf === 2 ? .062 : .04, rut = sf === 3 ? 0 : (sf === 2 ? .085 : .035) * (1 + noise(x / 11, z / 11, s + 7)); const g = Math.abs(dc - .72) / .26; q = noise(x / 1.3, z / 1.3, s + 8) * am + noise(x / 3.6, z / 3.6, s + 9) * am * 1.5 + noise(x / .55, z / .55, s + 10) * am * .3 - (g < 1 ? rut * (1 - g * g) : 0); }
          h = h * (1 - k) + (by + q) * k; }
        return h;
      }
    }
    return h + n;
  }
  /** 0..1 snow cover. */
  snow(x, z, y) { if (this.season !== 'winter' && this.coverAt(x, z) === 7) return this.R.d < this.R.hw + 1 ? .15 : 1; const l = this.snowLine + noise(x / 140, z / 140, 91) * 220 + noise(x / 9, z / 9, 92) * 45; return smooth(l - 60, l + 160, y); }
  /** Surface id at x,z; call after height() for the same point (uses the nearest road found there). */
  surfaceAt(x, z, y) {
    const R = this.R; if (R.b) return SURF.DECK; const on = R.d < R.hw + .3, sn = this.snow(x, z, y);
    if (sn > .5 && !(on && this.season !== 'winter')) return on && noise(x / 6, z / 6, 77) > .62 ? SURF.ICE : SURF.SNOW;
    if (this.Q.d < 0) return SURF.GRAVEL;
    if (on) { if (R.s === 0) return SURF.TAR; if (this.season === 'monsoon' && R.s > 0 && R.s < 3 && noise(x / 7, z / 7, 33) > .1) return SURF.MUD; return R.s; }
    const c = this.coverAt(x, z); if (c === 1) return SURF.FOREST; if (c === 3 || c === 4 || c === 2 || c === 9) return this.season === 'monsoon' && noise(x / 9, z / 9, 34) > .4 ? SURF.MUD : SURF.GRASS; if (c === 8) return SURF.SAND; if (c === 5) return SURF.DIRT; return noise(x / 12, z / 12, 35) > .1 ? SURF.ROCK : SURF.GRAVEL;
  }
  grip(id) { const g = GRIP[id]; return this.season === 'monsoon' ? [g[0] * WET[id], g[1] * WET[id], g[2], g[3], g[4]] : g; }
  /** Water surface level at x,z or -1e9. */
  waterLevel(x, z) {
    for (const l of this.lakes) if (x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1) { let c = false; for (let i = 0, j = l.xs.length - 1; i < l.xs.length; j = i++) if ((l.zs[i] > z) !== (l.zs[j] > z) && x < (l.xs[j] - l.xs[i]) * (z - l.zs[i]) / (l.zs[j] - l.zs[i]) + l.xs[i]) c = !c; if (c) return l.y; }
    const cx = (x + HALF) / CELL | 0, cz = (z + HALF) / CELL | 0; if (cx < 0 || cz < 0 || cx >= NC || cz >= NC) return -1e9; const c = cz * NC + cx, W = this.W; let bd = 0, bl = -1e9;
    for (let k = this.wi.s[c]; k < this.wi.s[c + 1]; k++) { const o = this.wi.it[k] * 10, dx = W[o + 3] - W[o], dz = W[o + 5] - W[o + 2]; let t = ((x - W[o]) * dx + (z - W[o + 2]) * dz) / (dx * dx + dz * dz + 1e-6); t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(x - W[o] - dx * t, z - W[o + 2] - dz * t) - W[o + 6]; if (d < bd) { bd = d; bl = W[o + 1] + (W[o + 4] - W[o + 1]) * t; } }
    if (bl > -1e8) { this.height(x, z, false); const R = this.R; if (!R.b && R.d < R.hw + 4) bl = Math.min(bl, R.y + .17); } // a nala crossing a road runs over it, never above it
    return bl;
  }
  /** Boulders and loose stones in an 8 m cell: flat array of x,y,z,rx,ry,rz,yaw,kind. The tyres climb these. */
  rocks(cx, cz) {
    const key = cx * 8192 + cz; let L = this.rockCells.get(key); if (L) return L; L = [];
    const s = this.seed + 500, X = cx * 8, Z = cz * 8, cv = this.coverAt(X + 4, Z + 4), sl = this.slope(X + 4, Z + 4), clump = noise(X / 46, Z / 46, s) * .5 + .5;
    const dens = (cv === 6 || cv === 10 ? 5 : cv === 7 ? 2.5 : cv === 1 ? 1.6 : cv === 3 ? 1.7 : cv === 2 ? 2 : .4) * (.25 + clump * 1.5) * (1 + Math.min(1, sl)), n = Math.floor(dens + hash(cx, cz, s));
    for (let i = 0; i < n + 2; i++) {
      const x = X + hash(cx, cz, s + i * 5 + 1) * 8, z = Z + hash(cx, cz, s + i * 5 + 2) * 8, q = hash(cx, cz, s + i * 5 + 3); let r = .1 + .75 * q * q * q * q + (q > .985 && cv !== 5 && cv !== 4 ? 1.3 : 0); const y = this.height(x, z), R = this.R;
      if (R.b) continue; const on = R.d < R.hw + .5;
      if (on) { if (R.s === 0 || R.s === 3 && q < .5) continue; r = R.s === 1 ? .04 + q * .05 : .05 + q * q * .13; } else { if (i >= n) continue; if (R.d < R.hw + r + .6) r = Math.min(r, .22); }
      if (this.Q.d < 0) r = Math.min(r, .45);
      L.push(x, y - r * .22, z, r * (.85 + hash(cx, i, s + 7) * .5), r * (.62 + hash(cx, i, s + 8) * .4), r * (.8 + hash(cz, i, s + 9) * .4), hash(cz, i, s + 10) * 6.283, i & 3);
    }
    if (this.rockCells.size > 6000) this.rockCells.clear(); this.rockCells.set(key, L); return L;
  }
  /** Trees in a 32 m cell: x,y,z,height,trunkRadius,species(0 deodar/fir,1 oak/rhododendron,2 birch/poplar,3 shrub). */
  trees(cx, cz) {
    const key = cx * 8192 + cz; let L = this.treeCells.get(key); if (L) return L; L = []; const s = this.seed + 900, X = cx * 32, Z = cz * 32, G = 6, cell = 32 / G;
    if (Math.abs(X + 16) < HALF - 20 && Math.abs(Z + 16) < HALF - 20) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const k = j * G + i, x = X + (i + .12 + .76 * hash(cx * G + i, cz * G + j, s)) * cell, z = Z + (j + .12 + .76 * hash(cx * G + i, cz * G + j, s + 1)) * cell, q = hash(cx * G + i, cz * G + j, s + 2), cv = this.coverAt(x, z);
      const alt = this.dem(x, z), top = alt > 3950; let p = cv === 1 ? .72 : cv === 2 ? .3 : cv === 3 ? (alt < 3400 ? .035 : .012) : cv === 5 ? .06 : cv === 4 ? .05 : 0; if (alt > 3700 && cv !== 5) p *= cv === 1 ? .6 : .25; if (q > p) continue;
      const y = this.height(x, z), R = this.R; if (R.d < R.hw + 1.3 || R.b || this.Q.d < 1.5 || this.slope(x, z) > 1.5) continue;
      const w = hash(k, cx ^ cz, s + 3), t = hash(k, cx + cz, s + 4); let sp, H;
      if (cv === 2 || top || (cv === 3 && alt > 3400)) { sp = 3; H = .7 + w * 1.3; } else if (cv === 5 || cv === 4) { sp = 2; H = 5 + w * 6; } else { const con = smooth(1700, 2500, alt); sp = t < con * .8 ? 0 : t > .93 || (alt > 3300 && t > .8) ? 2 : 1; H = sp === 0 ? 12 + w * w * 20 : sp === 1 ? 6 + w * 8 : 6 + w * 6; if (alt > 3300) H *= .7; }
      if (this.inBuilding(x, z, .8)) continue; L.push(x, y - .15, z, H, sp === 3 ? 0 : .1 + H * .013, sp);
    }
    if (this.treeCells.size > 9000) this.treeCells.clear(); this.treeCells.set(key, L); return L;
  }
  inBuilding(x, z, pad = 0) {
    const cx = (x + HALF) / CELL | 0, cz = (z + HALF) / CELL | 0; if (cx < 0 || cz < 0 || cx >= NC || cz >= NC) return false; const c = cz * NC + cx, B = this.B;
    for (let k = this.bi.s[c]; k < this.bi.s[c + 1]; k++) { const o = this.bi.it[k] * 6, dx = x - B[o], dz = z - B[o + 1], C = Math.cos(B[o + 4]), S = Math.sin(B[o + 4]); if (Math.abs(dx * C + dz * S) < B[o + 2] + pad && Math.abs(-dx * S + dz * C) < B[o + 3] + pad) return true; } return false;
  }
  /** Physics ground, 12.5 cm cache tiles including rocks. Result in this.g: h, id. y is the asker's height (chooses bridge deck or river bed). */
  tile(tx, tz) {
    const key = (tx + 4096) * 16384 + tz + 4096; let t = this.tiles.get(key); if (t) return t;
    const N = 33, H = new Float32Array(N * N), D = new Float32Array(N * N), id = new Uint8Array(81), X = tx * 4, Z = tz * 4; let deck = false;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const x = X + i / 8, z = Z + j / 8, y = H[k] = this.height(x, z), R = this.R; D[k] = R.d < R.hw && Math.abs(R.deck - y) < 1.4 ? -1e9 : R.deck; if (D[k] > -1e8) deck = true; if (!(i & 3) && !(j & 3)) { const b = this.R.b; this.R.b = 0; id[(j >> 2) * 9 + (i >> 2)] = this.surfaceAt(x, z, y); this.R.b = b; } }
    const c0 = Math.floor((X - 2) / 8), c1 = Math.floor((X + 6) / 8), d0 = Math.floor((Z - 2) / 8), d1 = Math.floor((Z + 6) / 8);
    for (let cz = d0; cz <= d1; cz++) for (let cx = c0; cx <= c1; cx++) { const L = this.rocks(cx, cz); for (let i = 0; i < L.length; i += 8) {
      const x = L[i], z = L[i + 2], a = L[i + 3], b = L[i + 4], c = L[i + 5], C = Math.cos(L[i + 6]), S = Math.sin(L[i + 6]), m = Math.max(a, c); const i0 = Math.max(0, Math.ceil((x - m - X) * 8)), i1 = Math.min(32, Math.floor((x + m - X) * 8)), j0 = Math.max(0, Math.ceil((z - m - Z) * 8)), j1 = Math.min(32, Math.floor((z + m - Z) * 8));
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) { const dx = X + q / 8 - x, dz = Z + j / 8 - z, u = (dx * C - dz * S) / a, v = (dx * S + dz * C) / c, r = u * u + v * v; if (r < 1) { const h = L[i + 1] + b * Math.sqrt(1 - r); if (h > H[j * N + q]) H[j * N + q] = h; } } } }
    t = { H, D: deck ? D : null, id }; if (this.tiles.size > 1400) { let n = 500; for (const k of this.tiles.keys()) { if (!n--) break; this.tiles.delete(k); } } this.tiles.set(key, t); return t;
  }
  ground(x, z, y) {
    const tx = Math.floor(x / 4), tz = Math.floor(z / 4), t = (tx === this._tx && tz === this._tz && this._tt && this._tt === this.tiles.get(this._tk)) ? this._tt : (this._tx = tx, this._tz = tz, this._tk = (tx + 4096) * 16384 + tz + 4096, this._tt = this.tile(tx, tz));
    const u = (x - tx * 4) * 8, v = (z - tz * 4) * 8, i = Math.min(31, u | 0), j = Math.min(31, v | 0), a = u - i, b = v - j, o = j * 33 + i;
    if (t.D) { const d = Math.max(t.D[o], t.D[o + 1], t.D[o + 33], t.D[o + 34]); if (d > -1e8 && y > d - 1.3) { const q = t.H[o]; if (q <= d + 1.6 || y < (d + q) / 2 + .8) return d; } }
    const H = t.H; return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + 33] * (1 - a) + H[o + 34] * a) * b;
  }
  groundId(x, z, y) { const tx = Math.floor(x / 4), tz = Math.floor(z / 4), t = this.tile(tx, tz), i = Math.round((x - tx * 4) * 2), j = Math.round((z - tz * 4) * 2); if (t.D) { const o = Math.min(32, j * 4) * 33 + Math.min(32, i * 4), d = t.D[o], q = t.H[o]; if (d > -1e8 && y > d - 1.3 && (q <= d + 1.6 || y < (d + q) / 2 + .8)) return SURF.DECK; } return t.id[j * 9 + i]; }
}
