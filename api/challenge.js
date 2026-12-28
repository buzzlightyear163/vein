// GET /api/challenge: the current round (Solana's latest blockhash) and the target.
import { rpcCached, json, TARGET } from './_lib.js';

export default async function handler(req, res) {
  try {
    const r = await rpcCached('getLatestBlockhash', [{ commitment: 'confirmed' }], 3000);
    json(res, 200, { blockhash: r.value.blockhash, slot: r.context.slot, targetBits: TARGET });
  } catch (e) {
    json(res, 502, { error: 'Could not reach Solana right now.' });
  }
}
