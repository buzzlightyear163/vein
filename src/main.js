import './style.css';
import { CONFIG } from './config.js';
import { veins } from './veins.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + ' G' : n >= 1e6 ? (n / 1e6).toFixed(2) + ' M' : n >= 1e3 ? (n / 1e3).toFixed(1) + ' k' : String(Math.round(n));
const short = (s) => s ? s.slice(0, 4) + '…' + s.slice(-4) : '';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const wasmUrl = new URL('vein.wasm', document.baseURI).href;

// ---------- CA, links ----------
function setupLinks() {
  const ca = CONFIG.ca;
  for (const el of document.querySelectorAll('[data-ca]')) el.textContent = ca ? short(ca) : 'after launch';
  for (const el of document.querySelectorAll('[data-ca-full]')) el.textContent = ca || 'The address appears here at launch.';
  for (const el of document.querySelectorAll('[data-buy]')) el.href = ca ? `https://pump.fun/coin/${ca}` : 'https://pump.fun';
  for (const el of document.querySelectorAll('[data-x]')) el.href = CONFIG.x;
  for (const el of document.querySelectorAll('[data-copy]')) {
    el.addEventListener('click', async () => {
      if (!ca) { el.textContent = 'Not live yet'; setTimeout(() => (el.textContent = 'Copy'), 1400); return; }
      try { await navigator.clipboard.writeText(ca); el.textContent = 'Copied'; } catch { el.textContent = 'Select it'; }
      setTimeout(() => (el.textContent = 'Copy'), 1400);
    });
  }
  $('target').textContent = CONFIG.targetBits;
  for (const el of document.querySelectorAll('[data-target]')) el.textContent = CONFIG.targetBits;
  if (CONFIG.feeWallet) $('wallet').textContent = CONFIG.feeWallet;
}

// ---------- challenge: the latest Solana blockhash ----------
let challenge = null;
async function rpcBlockhash(url) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] }) });
  const j = await r.json();
  return { blockhash: j.result.value.blockhash, slot: j.result.context.slot, source: 'live' };
}
async function getChallenge() {
  try {
    const r = await fetch('api/challenge', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); if (j.blockhash) return { ...j, source: 'live' }; }
  } catch {}
  try { return await rpcBlockhash(CONFIG.publicRpc); } catch {}
  // offline (for example inside a preview that blocks the network): mining still runs, nothing can be sent
  const day = new Date().toISOString().slice(0, 10);
  return { blockhash: 'offline-' + day, slot: 0, source: 'offline' };
}
function showChallenge() {
  $('round').textContent = challenge.source === 'live' ? `slot ${challenge.slot.toLocaleString('en-US')}` : 'offline';
  $('hash').textContent = challenge.source === 'live' ? short(challenge.blockhash) : 'no network: practice round';
  $('net').dataset.state = challenge.source;
}

// ---------- mining ----------
const art = veins($('veins'));
let workers = [], threads = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
let minedFor = ''; // the address this session mines for, fixed at start
let mining = false, jobId = 0, tries = 0, best = 0, proofs = 0, started = 0, window5 = [];
const proofLog = [];

function prefixFor(addr) { return new TextEncoder().encode(`vein1:${challenge.blockhash}:${addr}:`); }

function spawn(n) {
  return Promise.all(Array.from({ length: n }, () => new Promise((res, rej) => {
    const w = new Worker(new URL('./miner.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { if (e.data.type === 'ready') { w.onmessage = onWorker; res(w); } else if (e.data.type === 'error') rej(new Error(e.data.message)); };
    w.onerror = (e) => rej(e);
    w.postMessage({ type: 'init', url: wasmUrl });
  })));
}

function onWorker(e) {
  const m = e.data;
  if (m.type === 'batch' && m.id === jobId && mining) {
    tries += m.tries;
    const now = performance.now();
    window5.push([now, m.tries]); while (window5.length && now - window5[0][0] > 4000) window5.shift();
    const rate = window5.reduce((s, x) => s + x[1], 0) / Math.max(0.5, (now - window5[0][0]) / 1000);
    art.batch(rate);
    if (m.best > best) { best = m.best; showBest(m); }
    if (m.best >= CONFIG.targetBits) foundProof(m);
    $('speed').textContent = fmt(rate) + 'H/s';
    $('tries').textContent = fmt(tries);
    $('best').textContent = best + ' bits';
  }
  if (m.type === 'error') status('The kernel stopped: ' + m.message, true);
}

async function foundProof(m) {
  proofs++;
  $('proofs').textContent = proofs;
  art.proof();
  const addr = minedFor;
  const p = { at: new Date(), bits: m.best, hi: m.hi, lo: m.lo, blockhash: challenge.blockhash, state: 'checking' };
  proofLog.unshift(p); renderProofs();
  if (challenge.source !== 'live') { p.state = 'practice'; renderProofs(); return; }
  try {
    const r = await fetch('api/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: addr, blockhash: p.blockhash, hi: p.hi, lo: p.lo }) });
    const j = await r.json().catch(() => ({}));
    p.state = r.ok && j.ok ? (j.stored ? 'counted' : 'verified') : (j.reason || 'refused');
  } catch { p.state = 'not sent'; }
  renderProofs();
}

async function showBest(m) {
  try {
    const pre = prefixFor(minedFor);
    const buf = new Uint8Array(pre.length + 8); buf.set(pre);
    const dv = new DataView(buf.buffer); dv.setUint32(pre.length, m.lo >>> 0, true); dv.setUint32(pre.length + 4, m.hi >>> 0, true);
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    const bits = [...d].map((x) => x.toString(2).padStart(8, '0')).join('');
    const hex = [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
    const full = Math.floor(m.best / 4); // hex digits that are fully zero
    $('bh').innerHTML = `<b>${hex.slice(0, full)}</b>${hex.slice(full)}`;
    $('bh-label').textContent = `Your best hash so far: ${m.best} zero bits (${bits.slice(0, m.best + 1)}…)`;
  } catch {}
}

function renderProofs() {
  const el = $('log');
  if (!proofLog.length) { el.innerHTML = '<li class="empty">Your proofs show up here.</li>'; return; }
  el.innerHTML = proofLog.slice(0, 6).map((p) => `<li><span>${p.at.toLocaleTimeString('en-GB')}</span><b>${p.bits} bits</b><span>nonce ${p.hi.toString(16)}:${p.lo.toString(16)}</span><i data-s="${esc(p.state)}">${esc(p.state)}</i></li>`).join('');
}

function status(t, bad) { const s = $('status'); s.textContent = t; s.dataset.bad = bad ? '1' : ''; }

async function start() {
  const addr = $('addr').value.trim();
  if (!B58.test(addr)) { status('Paste a Solana address (32 to 44 letters and digits).', true); $('addr').focus(); return; }
  try { localStorage.setItem('vein.addr', addr); } catch {}
  $('go').disabled = true; status('Loading the Blood kernel…');
  try {
    challenge = await getChallenge(); showChallenge();
    if (workers.length !== threads) { workers.forEach((w) => w.terminate()); workers = await spawn(threads); }
  } catch (err) { status('Could not start the kernel: ' + err.message, true); $('go').disabled = false; return; }
  minedFor = addr; mining = true; jobId++; started = performance.now(); window5 = [];
  const prefix = prefixFor(addr);
  const base = (Math.random() * 2 ** 32) >>> 0;
  workers.forEach((w, i) => w.postMessage({ type: 'job', id: jobId, prefix, hi: (base + i * 0x01000000) >>> 0, target: CONFIG.targetBits }));
  document.body.dataset.mining = '1';
  $('go').disabled = false; $('go').textContent = 'Stop mining';
  status(challenge.source === 'live' ? `Mining on ${threads} thread${threads > 1 ? 's' : ''}. New round every 30 seconds.` : 'No network here, so this is a practice round. Proofs are found but not sent.');
}

function stop() {
  mining = false; workers.forEach((w) => w.postMessage({ type: 'stop' }));
  document.body.dataset.mining = ''; art.idle();
  $('go').textContent = 'Start mining'; status('Stopped. Your totals stay until you leave the page.');
}

// a new round every 30 seconds: a blockhash is only valid for about a minute, so proofs need margin
setInterval(async () => {
  if (!mining) return;
  const c = await getChallenge();
  if (c.blockhash === challenge.blockhash) return;
  challenge = c; showChallenge(); jobId++;
  const prefix = prefixFor(minedFor);
  const base = (Math.random() * 2 ** 32) >>> 0;
  workers.forEach((w, i) => w.postMessage({ type: 'job', id: jobId, prefix, hi: (base + i * 0x01000000) >>> 0, target: CONFIG.targetBits }));
}, 30000);

function setThreads(n) {
  threads = Math.max(1, Math.min(navigator.hardwareConcurrency || 8, n));
  $('threads').textContent = threads + (threads > 1 ? ' threads' : ' thread');
  if (mining) { stop(); start(); }
}

// ---------- duel ----------
async function duel() {
  const btn = $('duel-go');
  btn.disabled = true; btn.textContent = 'Running…';
  $('bar-blood').style.width = '0%'; $('bar-js').style.width = '0%';
  $('rate-blood').textContent = '…'; $('rate-js').textContent = 'waiting'; $('verdict').textContent = 'Blood first, then JavaScript. Three seconds each.';
  const [w] = await spawn(1);
  const prefix = new TextEncoder().encode('vein1:duel:So11111111111111111111111111111111111111112:');
  w.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'duel-half') { $('rate-blood').textContent = fmt(m.rate) + 'H/s'; $('bar-blood').style.width = '100%'; $('rate-js').textContent = '…'; }
    if (m.type === 'duel') {
      const max = Math.max(m.blood, m.js);
      $('bar-blood').style.width = (m.blood / max * 100).toFixed(1) + '%';
      $('bar-js').style.width = (m.js / max * 100).toFixed(1) + '%';
      $('rate-js').textContent = fmt(m.js) + 'H/s';
      const x = m.blood / m.js;
      $('verdict').textContent = x >= 1 ? `On this device the Blood kernel hashed ${x.toFixed(1)}× as fast as plain JavaScript.` : `On this device JavaScript was ${(1 / x).toFixed(1)}× as fast. Tell us which browser you use.`;
      btn.disabled = false; btn.textContent = 'Run it again'; w.terminate();
    }
  };
  w.postMessage({ type: 'duel', prefix, ms: 3000 });
}

// ---------- ranking ----------
async function board() {
  const el = $('board');
  try {
    const r = await fetch('api/board', { cache: 'no-store' });
    const j = await r.json();
    if (!j.rows || !j.rows.length) throw new Error(j.reason || 'empty');
    el.innerHTML = j.rows.map((x, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(short(x.address))}</td><td>${esc(x.proofs)}</td><td>${esc(Number(x.score).toLocaleString('en-US'))}</td><td>${(Number(x.share) * 100).toFixed(2)}%</td></tr>`).join('');
  } catch {
    el.innerHTML = '<tr><td colspan="5" class="empty">No proofs stored yet. The ranking starts when mining opens at launch.</td></tr>';
  }
}

// ---------- boot ----------
setupLinks();
renderProofs();
try { const a = localStorage.getItem('vein.addr'); if (a) $('addr').value = a; } catch {}
$('threads').textContent = threads + (threads > 1 ? ' threads' : ' thread');
$('go').addEventListener('click', () => (mining ? stop() : start()));
$('addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); mining ? stop() : start(); } });
$('less').addEventListener('click', () => setThreads(threads - 1));
$('more').addEventListener('click', () => setThreads(threads + 1));
$('duel-go').addEventListener('click', duel);
$('copy-code').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('code').textContent); $('copy-code').textContent = 'Copied'; } catch { $('copy-code').textContent = 'Select it'; }
  setTimeout(() => ($('copy-code').textContent = 'Copy'), 1400);
});
getChallenge().then((c) => { challenge = c; showChallenge(); });
board();
