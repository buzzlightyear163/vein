// GET /api/board: today's top 50 miners.
import { json, redis, today } from './_lib.js';

const CAP = 0.05;

export default async function handler(req, res) {
  const day = (req.query && req.query.day) || today();
  try {
    const top = await redis([['ZREVRANGE', `vein:board:${day}`, '0', '49', 'WITHSCORES']]);
    if (top === null) return json(res, 200, { day, rows: [], reason: 'no store yet' });
    const flat = top[0] || [];
    const addrs = flat.filter((_, i) => i % 2 === 0);
    const counts = addrs.length ? (await redis([['HMGET', `vein:proofs:${day}`, ...addrs]]))[0] : [];
    const rows = addrs.map((a, i) => ({ address: a, score: Number(flat[i * 2 + 1]), proofs: Number(counts[i] || 0) }));
    // share of the day's fees: in proportion to score, never more than CAP per wallet
    const total = rows.reduce((s, r) => s + r.score, 0);
    for (const r of rows) r.share = total ? Math.min(CAP, r.score / total) : 0;
    json(res, 200, { day, cap: CAP, rows });
  } catch { json(res, 502, { day, rows: [], reason: 'store busy' }); }
}
