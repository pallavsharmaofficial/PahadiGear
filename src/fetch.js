// Downloads that cannot hang. A connection that sends nothing for a while is dropped and tried again; a slow one that keeps moving is left alone.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Bytes of a file. */
export async function bytes(url, { tries = 4, idle = 9000, label = url } = {}) {
  for (let n = 1; ; n++) {
    const c = new AbortController(); let t; const arm = () => { clearTimeout(t); t = setTimeout(() => c.abort(), idle); };
    try {
      arm(); const r = await fetch(url, { signal: c.signal }); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.final = r.status === 404; throw e; }
      if (!r.body?.getReader) return await r.arrayBuffer();
      const rd = r.body.getReader(), parts = []; let len = 0; for (;;) { arm(); const { done, value } = await rd.read(); if (done) break; parts.push(value); len += value.length; }
      const o = new Uint8Array(len); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o.buffer;
    } catch (e) { if (n >= tries || e.final) throw new Error(`Could not load ${label}. Check your connection and try again.`); await wait(300 * n); } finally { clearTimeout(t); }
  }
}
/** A decoded image element. */
export async function image(url, opt) { const u = URL.createObjectURL(new Blob([await bytes(url, opt)])); const i = new Image(); try { await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error('Could not read ' + (opt?.label || url))); i.src = u; }); return i; } finally { URL.revokeObjectURL(u); } }
