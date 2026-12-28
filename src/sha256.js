// Plain-JavaScript SHA-256, used only for the duel on the page.
// It hashes the same bytes as the Blood kernel: prefix + 8-byte little-endian nonce.
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);
const W = new Int32Array(64);
const H = new Int32Array(8);

function block(b, o) {
  for (let i = 0; i < 16; i++) W[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15], y = W[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
  }
  H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
}

// Returns leading zero bits of sha256(msg), where msg already has room for padding.
function zerosOf(msg, len) {
  H.set([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const total = msg.length;
  for (let o = 0; o < total; o += 64) block(msg, o);
  let z = 0;
  for (let i = 0; i < 8; i++) {
    const w = H[i] >>> 0;
    if (w === 0) { z += 32; continue; }
    z += Math.clz32(w); break;
  }
  return z;
}

// A reusable hasher for one prefix. scan() mirrors the Blood kernel's vein_scan.
export function jsMiner(prefix) {
  const len = prefix.length + 8;
  const total = Math.ceil((len + 9) / 64) * 64;
  const msg = new Uint8Array(total);
  msg.set(prefix);
  msg[len] = 0x80;
  const bits = len * 8;
  msg[total - 4] = (bits >>> 24) & 255; msg[total - 3] = (bits >>> 16) & 255;
  msg[total - 2] = (bits >>> 8) & 255; msg[total - 1] = bits & 255;
  const p = prefix.length;
  return {
    scan(hi, start, iters) {
      let best = 0, bestI = 0;
      msg[p + 4] = hi & 255; msg[p + 5] = (hi >>> 8) & 255; msg[p + 6] = (hi >>> 16) & 255; msg[p + 7] = (hi >>> 24) & 255;
      for (let i = 0; i < iters; i++) {
        const lo = (start + i) >>> 0;
        msg[p] = lo & 255; msg[p + 1] = (lo >>> 8) & 255; msg[p + 2] = (lo >>> 16) & 255; msg[p + 3] = (lo >>> 24) & 255;
        const z = zerosOf(msg, len);
        if (z > best) { best = z; bestI = i; }
      }
      return { best, bestI };
    }
  };
}
