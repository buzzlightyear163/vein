// One mining thread. Loads the Blood kernel (vein.wasm) and scans nonces in batches.
import { jsMiner } from './sha256.js';

let ex = null;      // wasm exports
let job = null;     // { id, ptr, len, hi, lo, target, batch }
let running = false;
let timer = 0;         // only one scan loop may be queued at a time

async function load(url) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  ex = instance.exports;
}

function place(prefix) {
  const ptr = ex.blood_alloc(prefix.length, 1);
  new Uint8Array(ex.memory.buffer, ptr, prefix.length).set(prefix);
  return ptr;
}

function scanWasm(j, iters) {
  const r = BigInt.asUintN(64, ex.vein_scan(j.ptr, j.len, j.hi, j.lo >>> 0, iters));
  return { best: Number(r >> 32n), bestI: Number(r & 0xffffffffn) };
}

function loop() {
  if (!running || !job) return;
  const j = job;
  const t0 = performance.now();
  const { best, bestI } = scanWasm(j, j.batch);
  const ms = performance.now() - t0;
  const lo = (j.lo + bestI) >>> 0;
  postMessage({ type: 'batch', id: j.id, tries: j.batch, ms, best, hi: j.hi, lo });
  j.lo = (j.lo + j.batch) >>> 0;
  if (j.lo < j.batch) j.hi = (j.hi + 1) >>> 0; // wrapped: move to the next high word
  // keep each batch near 120 ms so the page stays lively
  j.batch = Math.max(2000, Math.min(400000, Math.round(j.batch * (120 / Math.max(ms, 1)))));
  timer = setTimeout(loop, 0);
}

function duel(prefix, ms) {
  const ptr = place(prefix);
  const j = { ptr, len: prefix.length, hi: 1, lo: 0 };
  const run = (fn) => {
    let n = 0, chunk = 2000;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { fn(chunk, n); n += chunk; }
    return n / ((performance.now() - t0) / 1000);
  };
  const blood = run((c, n) => { j.lo = n; scanWasm(j, c); });
  postMessage({ type: 'duel-half', lang: 'blood', rate: blood });
  const js = jsMiner(prefix);
  const jsr = run((c, n) => js.scan(1, n, c));
  ex.blood_free(ptr, prefix.length);
  postMessage({ type: 'duel', blood, js: jsr });
}

onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') { await load(m.url); postMessage({ type: 'ready' }); }
    else if (m.type === 'job') {
      if (job) ex.blood_free(job.ptr, job.len);
      job = { id: m.id, ptr: place(m.prefix), len: m.prefix.length, hi: m.hi >>> 0, lo: 0, target: m.target, batch: 20000 };
      running = true; clearTimeout(timer); loop();
    }
    else if (m.type === 'stop') { running = false; clearTimeout(timer); }
    else if (m.type === 'duel') { running = false; duel(m.prefix, m.ms || 2500); }
  } catch (err) {
    postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
