import W from './worker.js?worker';
export class Pool {
  constructor(n, pack, env) { this.q = []; this.cb = new Map(); this.id = 1; this.ws = Array.from({ length: n }, () => { const w = new W(); w.busy = 0; w.onmessage = ({ data }) => { w.busy--; const c = this.cb.get(data.id); this.cb.delete(data.id); c?.(data); this.pump(); }; w.onerror = (e) => { console.error('worker', e.message); this.fail?.(new Error('Could not start the map builder. Check your connection and try again.')); }; return w; }); this.ready = Promise.race([new Promise((_, no) => this.fail = no), Promise.all(this.ws.map((w) => new Promise((r) => this.send(w, { t: 'init', pack, env }, r))))]); this.ready.catch(() => {}); }
  send(w, m, cb) { m.id = this.id++; this.cb.set(m.id, cb); w.busy++; w.postMessage(m); }
  /** pri: lower runs first. */
  run(m, pri, cb) { this.q.push({ m, pri, cb }); this.dirty = true; this.pump(); }
  pump() { for (const w of this.ws) while (w.busy < 2 && this.q.length) { if (this.dirty) { this.q.sort((a, b) => b.pri - a.pri); this.dirty = false; } const j = this.q.pop(); this.send(w, j.m, j.cb); } }
  get pending() { return this.cb.size + this.q.length; }
  dispose() { this.ws.forEach((w) => w.terminate()); this.q = []; this.cb.clear(); }
}
