import { Field, noise, hash } from '../world/field.js';
let F, snowy;
const N = 32, M = N + 1, B = M + 2;
const buf = new Float32Array(B * B), rd = new Float32Array(B * B * 3);
function chunk({ x, z, s }) {
  const st = s / N, fine = s <= 64, det = s <= 256; let k = 0, lo = 1e9, hi = -1e9;
  for (let j = -1; j <= M; j++) for (let i = -1; i <= M; i++, k++) { const y = buf[k] = F.height(x + i * st, z + j * st, det), R = F.R; rd[k * 3] = Math.max(-9, Math.min(20, R.d - R.hw)); rd[k * 3 + 1] = R.s; rd[k * 3 + 2] = Math.min(20, R.d); if (y < lo) lo = y; if (y > hi) hi = y; }
  const V = M * M + 4 * M, P = new Float32Array(V * 3), Nr = new Int8Array(V * 4), R = new Float32Array(V * 4); let v = 0;
  const put = (i, j, dy) => { const c = (j + 1) * B + i + 1, dx = (buf[c - 1] - buf[c + 1]) / (2 * st), dz = (buf[c - B] - buf[c + B]) / (2 * st), l = 127 / Math.hypot(dx, 1, dz); P[v * 3] = i * st; P[v * 3 + 1] = buf[c] - lo - dy; P[v * 3 + 2] = j * st; Nr[v * 4] = dx * l; Nr[v * 4 + 1] = l; Nr[v * 4 + 2] = dz * l; R[v * 4] = rd[c * 3]; R[v * 4 + 1] = rd[c * 3 + 1]; R[v * 4 + 2] = rd[c * 3 + 2]; R[v * 4 + 3] = fine ? 1 : 0; v++; };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) put(i, j, 0); const sk = Math.max(.5, s * .05);
  for (let i = 0; i < M; i++) put(i, 0, sk); for (let i = 0; i < M; i++) put(i, N, sk); for (let j = 0; j < M; j++) put(0, j, sk); for (let j = 0; j < M; j++) put(N, j, sk);
  return [{ P, Nr, R, lo, hi }, [P.buffer, Nr.buffer, R.buffer]];
}
function trees({ x, z }) { // 128 m block
  const out = []; const a = x / 32, b = z / 32; let lo = 1e9, hi = -1e9;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const L = F.trees(a + i, b + j); for (let k = 0; k < L.length; k += 6) { const h = hash(L[k] * 10 | 0, L[k + 2] * 10 | 0, 3); out.push(L[k] - x, L[k + 1], L[k + 2] - z, L[k + 3], L[k + 5], h, F.snow(L[k], L[k + 2], L[k + 1])); lo = Math.min(lo, L[k + 1]); hi = Math.max(hi, L[k + 1] + L[k + 3]); } }
  const T = new Float32Array(out); return [{ T, lo, hi }, [T.buffer]];
}
function detail({ x, z, grass }) { // 16 m block: rocks and grass tufts
  const rocks = [], G = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const L = F.rocks(x / 8 + i, z / 8 + j); for (let k = 0; k < L.length; k += 8) rocks.push(L[k], L[k + 1], L[k + 2], L[k + 3], L[k + 4], L[k + 5], L[k + 6], L[k + 7], F.snow(L[k], L[k + 2], L[k + 1])); }
  if (grass) { const n = 16 * grass | 0, st = 16 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const X = x + (i + hash(i + x * 4, j + z * 4, 41)) * st, Z = z + (j + hash(i + x * 4, j + z * 4, 42)) * st, c = F.coverAt(X, Z), q = hash(i + x * 4, j + z * 4, 43), d = noise(X / 7, Z / 7, 44) * .5 + .5; const p = c === 3 || c === 4 ? .95 : c === 2 ? .7 : c === 1 ? .4 : c === 6 || c === 10 ? .1 : c === 5 ? .25 : 0; if (q > p * (.3 + d)) continue;
    const y = F.height(X, Z), R = F.R; if (R.d < R.hw + .1 + q * .6 || R.b || F.Q.d < .2 || F.snow(X, Z, y) > .4) continue; G.push(X, y, Z, (.5 + q * .7) * (c === 3 || c === 4 ? 1 : .75) * (.6 + d * .6), hash(i, j, 45) * 6.28, d); } }
  const r = new Float32Array(rocks), g = new Float32Array(G); return [{ r, g }, [r.buffer, g.buffer]];
}
onmessage = ({ data: m }) => {
  if (m.t === 'init') { F = new Field(m.pack, m.env); postMessage({ id: m.id, ok: 1 }); return; }
  const [r, tr] = { chunk, trees, detail }[m.t](m); r.id = m.id; postMessage(r, tr);
};
