// Play together from anywhere. Players meet through public MQTT brokers using a room code, then talk directly over WebRTC.
// If the two networks refuse a direct link (common on mobile data), the same encrypted messages keep flowing through the brokers.
import mqtt from 'mqtt';
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', enc = new TextEncoder(), dec = new TextDecoder();
export const MAX_PLAYERS = 4;
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => AB[b & 31]).join('');
export const cleanCode = (s) => (s || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6);
export class Net {
  /** handlers: peer(id,p), leave(id), msg(id,m), state(id,arr,t), status(text) */
  constructor(code, me, h, opt = {}) { this.code = code; this.me = me; this.h = h; this.id = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join(''); this.peers = new Map(); this.seen = new Set(); this.brokers = opt.brokers || BROKERS; this.noRtc = opt.noRtc; this.t0 = performance.now(); this.n = 0; }
  get now() { return performance.now() + (this.offset || 0); }
  async open() {
    const base = await crypto.subtle.importKey('raw', enc.encode(this.code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('pahadigear-room-v1'), iterations: 60000 }, base, 384)); this.key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']); this.topic = 'pahadigear/v1/' + Array.from(bits.slice(32), (b) => b.toString(16).padStart(2, '0')).join('');
    this.cl = this.brokers.map((u) => { const c = mqtt.connect(u, { clientId: 'pg_' + this.id + (Math.random() * 1e4 | 0), clean: true, reconnectPeriod: 4000, connectTimeout: 8000, keepalive: 25 }); c.on('connect', () => { c.subscribe(this.topic, { qos: 0 }); this.status(); this.hello(); }); c.on('message', (_, d) => this.recv(d)); c.on('error', () => {}); c.on('close', () => this.status()); return c; });
    this.iv = setInterval(() => this.tick(), 1000); addEventListener('pagehide', this.bye = () => this.send({ t: 'bye' })); return new Promise((ok, no) => { const t = setInterval(() => { if (this.live.length) { clearInterval(t); clearTimeout(f); ok(); } }, 100), f = setTimeout(() => { clearInterval(t); if (!this.closed) no(new Error('Could not reach a meeting server. Check your internet connection.')); }, 14000); });
  }
  get live() { return (this.cl || []).filter((c) => c.connected); }
  status() { this.h.status?.(); }
  hello(to) { this.send({ t: 'hi', to, me: this.me() }); }
  tick() { const n = performance.now(); if (!this.peers.size || ++this.n % 5 === 0) this.hello(); for (const [id, p] of this.peers) { if (n - p.seen > 14000) this.drop(id); else this.to(id, { t: 'ping', a: n }); } }
  async pub(m) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify(m)))), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); for (const b of this.live) b.publish(this.topic, o, { qos: 0 }); }
  /** To everyone (or m.to), through the brokers. */
  send(m) { return this.pub({ ...m, f: this.id, k: Math.random().toString(36).slice(2, 10) }); }
  /** Reliable message to one peer: direct when possible. */
  to(id, m) { const p = this.peers.get(id); if (p?.rc?.readyState === 'open') { try { p.rc.send(JSON.stringify(m)); return; } catch {} } this.send({ ...m, to: id }); }
  all(m) { for (const id of this.peers.keys()) this.to(id, m); }
  state(arr) { const n = performance.now(); let relay = false; const s = JSON.stringify([Math.round(this.now), ...arr]); for (const p of this.peers.values()) { if (p.sc?.readyState === 'open') { if (p.sc.bufferedAmount < 4000) try { p.sc.send(s); } catch {} } else relay = true; } if (relay && n - (this.lr || 0) > 95) { this.lr = n; this.send({ t: 's', s }); } }
  async recv(d) { let m; try { d = new Uint8Array(d); m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, this.key, d.slice(12)))); } catch { return; } if (m.f === this.id || (m.to && m.to !== this.id) || this.seen.has(m.k)) return; this.seen.add(m.k); if (this.seen.size > 3000) this.seen = new Set([...this.seen].slice(-1000)); this.got(m.f, m); }
  got(id, m) {
    let p = this.peers.get(id); if (m.t === 'bye') { if (p) this.drop(id); return; } if (m.t === 'full') { this.h.full?.(); return; }
    if (!p) { if (m.t !== 'hi') return; if (this.peers.size >= MAX_PLAYERS - 1) { if (this.me().host) this.send({ t: 'full', to: id }); return; } p = { id, seen: 0, off: 0, rtt: 999, info: m.me }; this.peers.set(id, p); this.hello(id); if (!this.noRtc) this.rtc(p, this.id < id); this.h.peer?.(id, m.me, true); this.status(); }
    p.seen = performance.now();
    switch (m.t) { case 'hi': p.info = m.me; this.h.peer?.(id, m.me, false); break; case 's': this.onState(p, m.s); break;
      case 'ping': this.to(id, { t: 'pong', a: m.a, b: this.now }); break; case 'pong': { const n = performance.now(), r = n - m.a; p.rtt = p.rtt > 900 ? r : p.rtt * .8 + r * .2; if (p.info?.host && (!p.best || r < p.best * 1.15)) { p.best = p.best ? Math.min(p.best * 1.03, r) : r; this.offset = m.b + r / 2 - n; } break; }
      case 'sdp': this.sdp(p, m.d); break; case 'ice': p.pc?.addIceCandidate(m.c).catch(() => {}); break; default: this.h.msg?.(id, m); } }
  onState(p, s) { try { const a = typeof s === 'string' ? JSON.parse(s) : s; if (Array.isArray(a) && a.length > 20 && a.every((v) => typeof v === 'number' && isFinite(v)) && !(a[0] <= p.last)) { p.last = a[0]; p.seen = performance.now(); this.h.state?.(p.id, a.slice(1), a[0]); } } catch {} }
  rtc(p, offer) {
    if (!window.RTCPeerConnection) return; const pc = p.pc = new RTCPeerConnection({ iceServers: ICE }); pc.onicecandidate = (e) => e.candidate && this.send({ t: 'ice', to: p.id, c: e.candidate }); pc.onconnectionstatechange = () => { this.status(); if (pc.connectionState === 'failed' && offer && this.peers.get(p.id) === p && (p.tries = (p.tries || 0) + 1) < 4) { pc.close(); setTimeout(() => this.peers.get(p.id) === p && this.rtc(p, true), 2500); } };
    const ch = (c) => { if (c.label === 's') { p.sc = c; c.onmessage = (e) => this.onState(p, e.data); } else { p.rc = c; c.onmessage = (e) => { try { this.got(p.id, JSON.parse(e.data)); } catch {} }; } c.onopen = c.onclose = () => this.status(); };
    if (offer) { ch(pc.createDataChannel('s', { ordered: false, maxRetransmits: 0 })); ch(pc.createDataChannel('r')); pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => this.send({ t: 'sdp', to: p.id, d: pc.localDescription })).catch(() => {}); } pc.ondatachannel = (e) => ch(e.channel); }
  async sdp(p, d) { try { if (d.type === 'offer') { if (p.pc && p.pc.signalingState !== 'stable' || p.pc?.remoteDescription) { p.pc.close(); this.rtc(p, false); } else if (!p.pc) this.rtc(p, false); await p.pc.setRemoteDescription(d); await p.pc.setLocalDescription(await p.pc.createAnswer()); this.send({ t: 'sdp', to: p.id, d: p.pc.localDescription }); } else await p.pc.setRemoteDescription(d); } catch (e) { console.warn('rtc', e.message); } }
  direct(id) { return this.peers.get(id)?.sc?.readyState === 'open'; }
  drop(id) { const p = this.peers.get(id); if (!p) return; p.pc?.close(); this.peers.delete(id); this.h.leave?.(id); this.status(); }
  close() { this.closed = true; this.send({ t: 'bye' }).catch(() => {}); clearInterval(this.iv); removeEventListener('pagehide', this.bye); setTimeout(() => { for (const p of this.peers.values()) p.pc?.close(); this.cl?.forEach((c) => c.end(true)); }, 250); }
}
