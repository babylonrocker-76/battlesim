// Rumore deterministico (value noise con hash, senza periodo) e fBm.
// Condiviso fra server e browser: stessa mappa ovunque.

function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function makeNoise(seed = 1) {
  const sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0);
    const a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed), c = hash(x0, y0 + 1, seed), d = hash(x0 + 1, y0 + 1, seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  // fBm normalizzato in [0,1]
  const fbm = (x, y, oct = 5) => {
    let s = 0, amp = 1, norm = 0, f = 1;
    for (let i = 0; i < oct; i++) { s += amp * noise(x * f + i * 17.3, y * f - i * 9.1); norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  };
  // creste montuose: 1 sulle creste, 0 nelle valli
  const ridged = (x, y, oct = 5) => {
    let s = 0, amp = 1, norm = 0, f = 1;
    for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(2 * noise(x * f + i * 31.7, y * f + i * 5.3) - 1); s += amp * n * n; norm += amp; amp *= 0.5; f *= 2.1; }
    return s / norm;
  };
  return { noise, fbm, ridged };
}
