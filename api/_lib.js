// Shared helpers for the VEIN API (files starting with _ are not routes on Vercel).
import { createHash } from 'node:crypto';

export const TARGET = Number(process.env.TARGET_BITS || 26);
export const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
export const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'rpc error');
  return j.result;
}

// Remember answers for a few seconds so many miners in the same round share one Solana call.
const memo = new Map();
export async function rpcCached(method, params, ms) {
  const key = method + JSON.stringify(params), hit = memo.get(key), now = Date.now();
  if (hit && now - hit.at < ms) return hit.value;
  const value = await rpc(method, params);
  if (memo.size > 500) memo.clear();
  memo.set(key, { at: now, value });
  return value;
}

// Same bytes as the Blood kernel: "vein1:" + blockhash + ":" + address + ":" + nonce (8 bytes LE)
export function proofBits(blockhash, address, hi, lo) {
  const prefix = Buffer.from(`vein1:${blockhash}:${address}:`);
  const n = Buffer.alloc(8);
  n.writeUInt32LE(lo >>> 0, 0); n.writeUInt32LE(hi >>> 0, 4);
  const d = createHash('sha256').update(Buffer.concat([prefix, n])).digest();
  let z = 0;
  for (const b of d) { if (b === 0) { z += 8; continue; } z += Math.clz32(b) - 24; break; }
  return { bits: z, digest: d.toString('hex') };
}

export const today = () => new Date().toISOString().slice(0, 10);

// Upstash Redis over REST. Returns null when no store is set up.
export async function redis(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(commands) });
  if (!r.ok) throw new Error('store error ' + r.status);
  return (await r.json()).map((x) => x.result);
}

export function json(res, code, body) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}
