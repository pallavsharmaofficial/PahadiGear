import test from 'node:test'; import assert from 'node:assert/strict'; import { createServer } from 'node:http';
import { bytes } from '../src/fetch.js';
test('a stalled download is dropped and tried again; a slow one is not; a missing file fails at once', async () => {
  const hits = {}; const s = createServer((q, r) => { const n = hits[q.url] = (hits[q.url] || 0) + 1; if (q.url === '/stall') { r.writeHead(200); r.write('ab'); if (n > 1) r.end('cd'); } else if (q.url === '/slow') { let i = 0; r.writeHead(200); const t = setInterval(() => { r.write('x'); if (++i === 8) { clearInterval(t); r.end(); } }, 60); } else { r.writeHead(404); r.end(); } }); await new Promise((r) => s.listen(0, r)); const u = `http://127.0.0.1:${s.address().port}`;
  assert.equal(new TextDecoder().decode(await bytes(u + '/stall', { idle: 200 })), 'abcd'); assert.equal(hits['/stall'], 2);
  assert.equal((await bytes(u + '/slow', { idle: 200 })).byteLength, 8); assert.equal(hits['/slow'], 1);
  await assert.rejects(bytes(u + '/none', { label: 'the map' }), /Could not load the map/); assert.equal(hits['/none'], 1); s.closeAllConnections(); s.close(); });
