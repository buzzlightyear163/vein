// POST /api/submit {address, blockhash, hi, lo}: checks a proof again and counts it once.
import { rpcCached, json, proofBits, redis, today, TARGET, B58 } from './_lib.js';

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let s = ''; for await (const c of req) s += c; return JSON.parse(s || '{}');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, reason: 'POST only' });
  let b;
  try { b = await body(req); } catch { return json(res, 400, { ok: false, reason: 'bad json' }); }
  const { address, blockhash } = b; const hi = Number(b.hi) >>> 0, lo = Number(b.lo) >>> 0;
  if (!B58.test(String(address)) || !B58.test(String(blockhash))) return json(res, 400, { ok: false, reason: 'bad address' });
  const { bits, digest } = proofBits(blockhash, address, hi, lo);
  if (bits < TARGET) return json(res, 400, { ok: false, reason: 'too few bits' });
  try {
    const v = await rpcCached('isBlockhashValid', [blockhash, { commitment: 'processed' }], 5000);
    if (!v.value) return json(res, 400, { ok: false, reason: 'round over' });
  } catch { return json(res, 502, { ok: false, reason: 'solana busy' }); }
  const score = 2 ** Math.min(bits - TARGET, 20);
  const day = today();
  try {
    const first = await redis([['SET', `vein:proof:${digest}`, '1', 'NX', 'EX', '172800']]);
    if (first === null) return json(res, 200, { ok: true, stored: false, bits, score, reason: 'no store yet' });
    if (first[0] !== 'OK') return json(res, 409, { ok: false, reason: 'already counted' });
    const [, n] = await redis([
      ['ZINCRBY', `vein:board:${day}`, String(score), address],
      ['HINCRBY', `vein:proofs:${day}`, address, '1']
    ]);
    // a miner's first proof of the day also sets the expiry; doing it every time would burn store quota
    if (Number(n) === 1) await redis([
      ['EXPIRE', `vein:board:${day}`, String(60 * 60 * 24 * 14)],
      ['EXPIRE', `vein:proofs:${day}`, String(60 * 60 * 24 * 14)]
    ]);
    return json(res, 200, { ok: true, stored: true, bits, score });
  } catch { return json(res, 502, { ok: false, reason: 'store busy' }); }
}
