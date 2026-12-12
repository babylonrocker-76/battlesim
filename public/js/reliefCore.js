// Calcolo del rilievo pixel per pixel (senza DOM): usato dai worker in parallelo
// e, se i worker non sono disponibili, direttamente nella pagina.
import { pixelToHex } from '/shared/hex.js';
import { theatreOf } from '/shared/campaignMap.js';
import { makeNoise } from '/shared/noise.js';

export const BASE_RES = 6;   // pixel per unità nel calcolo del rilievo (poi ingrandito)
export function reliefSize(T = theatreOf('italia')) { return { w: Math.ceil(T.worldW * BASE_RES), h: Math.ceil(T.worldH * BASE_RES) }; }

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const clamp01 = x => Math.max(0, Math.min(1, x));
const COL = {
  deep: [34, 72, 98], sea: [52, 104, 128], shallow: [92, 146, 152], lagoon: [104, 150, 140], lake: [56, 108, 130],
  beach: [196, 184, 140],
  plain: [124, 146, 78], plainDry: [150, 152, 88], farm: [150, 150, 84], forest: [58, 86, 44], marsh: [104, 118, 84],
  hill: [138, 140, 86], rock: [134, 124, 108], rockDark: [98, 92, 84], snow: [238, 240, 242],
  sand: [214, 190, 132], sandDark: [190, 160, 104], steppe: [168, 160, 98],
};

// righe [y0, y1): restituisce i pixel RGBA e la maschera delle acque di quelle righe
export function computeRelief(map, y0, y1) {
  const TH = theatreOf(map.theatre), { sampleGeo, forestValue } = TH;
  const R = BASE_RES, { w, h } = reliefSize(TH);
  const e0 = Math.max(0, y0 - 1), e1 = Math.min(h, y1 + 1), rows = e1 - e0;
  const E = new Float32Array(w * rows), Wt = new Uint8Array(w * rows), D = new Float32Array(w * rows), A = new Float32Array(w * rows);
  for (let y = e0; y < e1; y++) for (let x = 0; x < w; x++) {
    const g = sampleGeo(x / R, y / R), i = (y - e0) * w + x;
    E[i] = g.e; D[i] = g.depth; A[i] = g.arid ?? 0;
    Wt[i] = g.water === 'sea' ? 1 : g.water === 'lake' ? 2 : g.water === 'lagoon' ? 3 : 0;
  }
  const n = makeNoise(99);
  const px = new Uint8ClampedArray(w * (y1 - y0) * 4);
  const T = (c, r) => (c < 0 || r < 0 || c >= map.cols || r >= map.rows) ? 'plain' : map.terrain[r * map.cols + c];
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const i = (y - e0) * w + x, wx = x / R, wy = y / R;
    let col;
    if (Wt[i] === 1 || Wt[i] === 2) {
      const d = Wt[i] === 1 ? clamp01(D[i] / 0.35) : clamp01(D[i] / 0.05);
      col = Wt[i] === 1 ? (d < 0.15 ? mix(COL.shallow, COL.sea, d / 0.15) : mix(COL.sea, COL.deep, (d - 0.15) / 0.85)) : mix(COL.shallow, COL.lake, d);
      const ripple = n.noise(wx * 3, wy * 9) * 10 - 5;
      col = [col[0] + ripple, col[1] + ripple, col[2] + ripple];
    } else if (Wt[i] === 3) {
      const k = n.fbm(wx * 1.5, wy * 1.5, 3);
      col = k > 0.58 ? mix(COL.marsh, COL.beach, 0.3) : COL.lagoon;
    } else {
      // bioma dall'esagono più vicino, con bordi irregolari
      const jx = (n.fbm(wx * 0.9, wy * 0.9, 3) - 0.5) * 1.6, jy = (n.fbm(wx * 0.9 + 50, wy * 0.9, 3) - 0.5) * 1.6;
      const hx = pixelToHex(wx + jx, wy + jy, 1), t = T(hx.col, hx.row);
      const e = E[i];
      const tex = n.fbm(wx * 2.2, wy * 2.2, 4);
      let base = mix(COL.plain, COL.plainDry, clamp01(n.fbm(wx * 0.25, wy * 0.25, 3) * 1.6 - 0.5));
      // steppa e deserto (solo dove la geografia è arida: in Italia non cambia nulla)
      if (A[i] > 0.05) {
        const sand = mix(COL.sand, COL.sandDark, clamp01(tex * 1.4 - 0.2));
        base = mix(base, A[i] < 0.6 ? COL.steppe : sand, clamp01(A[i] * 1.5) * (A[i] < 0.6 ? 0.75 : 0.92));
      }
      if (t === 'farmland' || t === 'city' || t === 'castle') base = mix(base, COL.farm, 0.55);
      if (t === 'marsh') base = mix(COL.marsh, COL.shallow, n.noise(wx * 4, wy * 4) > 0.62 ? 0.6 : 0);
      if (t === 'forest' || ((t === 'hill' || t === 'mountain') && map.wooded[hx.row * map.cols + hx.col] && e < 0.58)) {
        const f = forestValue(wx, wy);
        base = mix(base, COL.forest, clamp01((f - 0.42) * 6) * 0.9);
      }
      if (t === 'sea') base = mix(base, COL.beach, 0.5);
      // altitudine: colline, roccia, neve
      const hillT = clamp01((e - 0.2) / 0.2), rockT = clamp01((e - 0.46) / 0.14);
      col = mix(base, COL.hill, hillT * 0.45);
      col = mix(col, mix(COL.rock, COL.rockDark, tex), rockT);
      const snowLine = 0.68 + (tex - 0.5) * 0.12;
      if (e > snowLine) col = mix(col, COL.snow, clamp01((e - snowLine) / 0.05));
      const v = (tex - 0.5) * 26;
      col = [col[0] + v, col[1] + v, col[2] + v * 0.7];
    }
    // ombreggiatura del rilievo (luce da nord-ovest)
    const xl = Math.max(0, x - 1), xr = Math.min(w - 1, x + 1), yu = Math.max(0, y - 1) - e0, yd = Math.min(h - 1, y + 1) - e0, yy = y - e0;
    const ex = (E[yy * w + xr] - E[yy * w + xl]) * R * 6.5, ey = (E[yd * w + x] - E[yu * w + x]) * R * 6.5;
    let shade = Wt[i] ? 1 : clamp01(0.82 + (-ex * 0.7 - ey * 0.7) / Math.sqrt(1 + ex * ex + ey * ey) * 0.9 + (E[i] - 0.1) * 0.15);
    if (!Wt[i]) shade = 0.55 + shade * 0.6;
    const o = (i - (y0 - e0) * w) * 4;
    px[o] = col[0] * shade; px[o + 1] = col[1] * shade; px[o + 2] = col[2] * shade; px[o + 3] = 255;
  }
  return { px, wt: Wt.slice((y0 - e0) * w, (y1 - e0) * w) };
}
