# VEIN: mined in Blood

The first miner written in Blood. The page runs a SHA-256 proof-of-work kernel, written in
[Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly, in Web Workers.
Each round starts from Solana's latest blockhash. Proofs are checked again on the server and
scored; creator fees of $VEIN are paid to the top miners once a day.

## Run

```sh
npm install
npm run dev      # local site (the API routes run on Vercel, or with `vercel dev`)
npm run build    # static site in dist/
```

## Deploy (Vercel)

Import the repo in Vercel. `vercel.json` sets the build. Add the variables from `.env.example`
(Upstash Redis for the ranking; without it proofs are verified but not stored).

## Files

- `index.html`, `docs.html`: the pages. `src/`: page code, the worker, the canvas picture, the JS duel hash.
- `src/config.js`: CA, X link, domain, fee wallet, target bits.
- `public/vein.wasm`: the compiled kernel. `blood/`: its Blood source and package.
- `api/`: `challenge` (latest blockhash), `submit` (checks and counts a proof), `board` (today's top 50).
- `scripts/build-wasm.sh`: rebuilds `public/vein.wasm` from `blood/miner.blood`.

Not affiliated with Anomaly or the Blood project.
