// Where every touch control sits. Positions are fractions of the screen (centre of the control), sizes scale with it.
import { store } from '../profile.js';
export const CTL = { // name, base width, base height at a 390 px tall screen
  wheel: ['Steering wheel', 156, 156], left: ['Steer left', 78, 92], right: ['Steer right', 78, 92], clutch: ['Clutch', 64, 132], brake: ['Brake', 64, 132], throttle: ['Gas', 64, 132], gate: ['Gear lever', 176, 104], up: ['Gear up', 58, 46], down: ['Gear down', 58, 46],
  dr: ['Drive / Reverse', 92, 46], mode: ['2H 4H 4L', 58, 42], handbrake: ['Handbrake', 58, 42], ignition: ['Engine start', 58, 42], reset: ['Reset', 58, 42], winch: ['Winch', 58, 42], lights: ['Lamps', 58, 42], horn: ['Horn', 58, 42], dash: ['Dials', 190, 121], info: ['Map', 92, 92],
};
const btn = () => ({ mode: [.045, .345], handbrake: [.118, .345], ignition: [.191, .345], lights: [.264, .345], horn: [.045, .47], winch: [.118, .47], reset: [.191, .47] });
const base = { wheel: [.112, .775], clutch: [.752, .80], brake: [.838, .80], throttle: [.930, .80], gate: [.862, .455], up: [.655, .72], down: [.655, .86], dr: [.79, .52], left: [.065, .84], right: [.165, .84], dash: [.5, .84], info: [.062, .135], ...btn() };
const mirror = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [k === 'info' ? v[0] : 1 - v[0], v[1]]]));
export const PRESETS = {
  classic: { name: 'Wheel left, pedals right', steer: 'wheel', el: base, hide: ['up', 'down'] },
  indian: { name: 'Like an Indian car: tilt to steer, left hand on gears', steer: 'tilt', el: { ...base, gate: [.122, .43], clutch: [.055, .80], handbrake: [.140, .72], mode: [.140, .86], ignition: [.215, .72], lights: [.215, .86], horn: [.700, .86], winch: [.700, .72], reset: [.700, .58], dr: [.12, .52], brake: [.825, .80], throttle: [.930, .80], up: [.60, .30], down: [.60, .45] }, hide: ['up', 'down', 'wheel'] },
  arrows: { name: 'Arrow buttons and gear paddles', steer: 'arrows', el: { ...base, up: [.705, .40], down: [.620, .40] }, hide: ['gate'] },
  lefty: { name: 'Left-handed (mirrored)', steer: 'wheel', el: { ...mirror(base), info: base.info, dash: base.dash }, hide: ['up', 'down'] },
};
export const fresh = (p = 'classic') => { const P = PRESETS[p], el = {}; for (const k in CTL) el[k] = { x: P.el[k][0], y: P.el[k][1], s: 1, o: 1, h: P.hide.includes(k) ? 1 : 0 }; return { preset: p, steer: P.steer, el }; };
export const loadLayout = () => { const l = store.get('layout', null), f = fresh(l?.preset in PRESETS ? l.preset : 'classic'); if (!l?.el) return f; for (const k in CTL) if (l.el[k]) Object.assign(f.el[k], l.el[k]); f.steer = ['wheel', 'arrows', 'tilt'].includes(l.steer) ? l.steer : f.steer; return f; };
export const saveLayout = (l) => store.set('layout', l);
export const unit = () => Math.max(.78, Math.min(1.7, Math.min(innerHeight / 390, innerWidth / 760)));
/** Place the controls. ctx: assist, cabin (inside view), keep (which on-screen controls stay in the cabin), edit */
export function applyLayout(root, L, ctx = {}) {
  const u = unit(), a = ctx.assist || 'manual', inside = ctx.cabin && !ctx.edit; for (const k in CTL) { const e = root.querySelector(`[data-ctl="${k}"]`); if (!e) continue; const q = L.el[k], [, w, h] = CTL[k]; let off = q.h; if (k === 'wheel') off = q.h && L.steer === 'wheel' || L.steer !== 'wheel' || inside && ctx.keep === 'none'; if (k === 'left' || k === 'right') off = L.steer !== 'arrows'; if (k === 'clutch') off = off || a !== 'manual'; if (k === 'gate') off = off || a === 'auto' || inside && ctx.keep !== 'all'; if (k === 'up' || k === 'down') off = a === 'auto' || q.h; if (k === 'dr') off = a !== 'auto'; if (k === 'dash' && inside) off = 1;
    e.classList.toggle('off', !!off); if (off && !(ctx.edit && q.h && !(k === 'wheel' && L.steer !== 'wheel'))) { e.style.display = 'none'; continue; } e.style.display = ''; const W = w * u * q.s, H = h * u * q.s; e.style.width = W + 'px'; e.style.height = H + 'px'; e.style.left = Math.max(W / 2 + 2, Math.min(innerWidth - W / 2 - 2, q.x * innerWidth)) + 'px'; e.style.top = Math.max(H / 2 + 2, Math.min(innerHeight - H / 2 - 2, q.y * innerHeight)) + 'px'; e.style.opacity = off ? .25 : Math.max(.15, q.o); e.style.fontSize = 15 * u * q.s + 'px'; }
}
