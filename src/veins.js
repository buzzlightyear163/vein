// The hero picture: a vessel network that pulses with every batch of hashes.
// Each pulse runs from the heart (left) to a tip. A proof lights its tip up for good.
export function veins(canvas) {
  const g = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, paths = [], tips = [], pulses = [], blooms = [], lit = [], beat = 0, rate = 0, seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  function grow(x, y, ang, len, w, depth, path) {
    const pts = [...path, [x, y]];
    const seg = 9;
    for (let i = 0; i < len / seg; i++) {
      ang += (rnd() - 0.5) * 0.28;
      x += Math.cos(ang) * seg; y += Math.sin(ang) * seg;
      pts.push([x, y]);
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) break;
    }
    paths.push({ pts, w, depth });
    if (depth < 6 && w > 0.5) {
      const n = depth < 2 ? 3 : 2;
      for (let k = 0; k < n; k++) grow(x, y, ang + (rnd() - 0.5) * 1.3, len * (0.62 + rnd() * 0.25), w * 0.68, depth + 1, pts.slice(-1));
    } else tips.push(pts);
  }

  function build() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.max(300, r.width); H = Math.max(260, r.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    paths = []; tips = []; seed = 7;
    const hx = W * 0.16, hy = H * 0.52;
    const n = 7;
    for (let i = 0; i < n; i++) grow(hx, hy, -1.25 + i * (2.5 / (n - 1)) + (rnd() - 0.5) * 0.15, Math.min(W, 900) * (0.26 + rnd() * 0.08), 8 - Math.abs(i - 3) * 1.2, 0, []);
    grow(hx, hy, Math.PI + 0.3, Math.min(W, 900) * 0.12, 5, 3, []);
    grow(hx, hy, Math.PI - 0.4, Math.min(W, 900) * 0.12, 5, 3, []);
    lit = lit.filter(t => t < tips.length);
  }

  function along(pts, t) {
    const i = Math.min(pts.length - 1, Math.floor(t * (pts.length - 1)));
    return pts[i];
  }

  function draw(now) {
    g.clearRect(0, 0, W, H);
    // heart glow
    const hx = W * 0.16, hy = H * 0.52;
    const pulse = 0.5 + 0.5 * Math.sin(beat);
    const rg = g.createRadialGradient(hx, hy, 0, hx, hy, 120 + pulse * 30);
    rg.addColorStop(0, 'rgba(224,26,60,0.55)'); rg.addColorStop(1, 'rgba(224,26,60,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    // vessels
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of paths) {
      g.strokeStyle = `rgba(${170 + (6 - p.depth) * 8},22,48,${0.38 + 0.22 * (6 - p.depth) / 6})`;
      g.lineWidth = p.w;
      g.beginPath(); p.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
    }
    // lit tips (proofs)
    for (const t of lit) {
      const [x, y] = tips[t][tips[t].length - 1];
      g.fillStyle = '#ffd9de'; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,90,110,.5)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke();
    }
    // pulses
    g.globalCompositeOperation = 'lighter';
    pulses = pulses.filter(p => p.t < 1);
    for (const p of pulses) {
      p.t += p.v;
      const [x, y] = along(tips[p.tip] || tips[0], p.t);
      const gr = g.createRadialGradient(x, y, 0, x, y, 16);
      gr.addColorStop(0, 'rgba(255,120,135,.95)'); gr.addColorStop(1, 'rgba(255,40,70,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill();
    }
    blooms = blooms.filter(b => b.a > 0.01);
    for (const b of blooms) {
      b.r += 2.2; b.a *= 0.955;
      g.strokeStyle = `rgba(255,210,216,${b.a})`; g.lineWidth = 2;
      g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    beat += 0.03 + Math.min(rate / 2e6, 1) * 0.12;
    if (!still) requestAnimationFrame(draw);
  }

  build();
  addEventListener('resize', () => { build(); if (still) draw(0); });
  if (still) draw(0); else requestAnimationFrame(draw);

  return {
    // one pulse per batch; faster mining means more pulses
    batch(hashrate) {
      rate = hashrate;
      if (!tips.length || pulses.length > 60) return;
      pulses.push({ tip: Math.floor(Math.random() * tips.length), t: 0, v: 0.008 + Math.random() * 0.012 });
    },
    proof() {
      if (!tips.length) return;
      const t = Math.floor(Math.random() * tips.length);
      if (!lit.includes(t)) lit.push(t);
      const [x, y] = tips[t][tips[t].length - 1];
      blooms.push({ x, y, r: 4, a: 0.9 });
      if (still) draw(0);
    },
    idle() { rate = 0; }
  };
}
