# VEIN: mined in Blood

The first miner written in Blood. The page runs a SHA-256 proof-of-work kernel, written in
[Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly, in Web Workers.
Each round starts from Solana's latest blockhash. Proofs are checked again on the server and
scored; creator fees of $VEIN are paid to the top miners once a day.

## Run

```sh
npm install
npm run dev      # local site
npm run build    # static site in dist/
```

## Deploy

The site is static: Vercel builds it on every push. The score server is a Supabase database set up by
`supabase/schema.sql`. It fetches rounds from Solana, checks proofs and keeps the ranking. No secret keys are needed.

## Files

- `index.html`, `docs.html`: the pages. `src/`: page code, the worker, the canvas picture, the JS duel hash.
- `src/config.js`: CA, X link, domain, fee wallet, target bits.
- `public/vein.wasm`: the compiled kernel. `blood/`: its Blood source and package.
- `supabase/schema.sql`: the score server: rounds, proof check, ranking and the 5% cap.
- `scripts/build-wasm.sh`: rebuilds `public/vein.wasm` from `blood/miner.blood`.

Not affiliated with Anomaly or the Blood project.
