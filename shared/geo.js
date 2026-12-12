// Strumenti geometrici condivisi dalle mappe delle campagne (coordinate [lon, lat]).
import { SQRT3 } from './hex.js';

export const lerpTable = (t, x) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return t.at(-1)[1];
};
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// distanza in "gradi di latitudine" da una spezzata [lon,lat]; kx = coseno della latitudine media
export function polyDistK(lon, lat, pts, kx) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(lon * kx, lat, pts[i - 1][0] * kx, pts[i - 1][1], pts[i][0] * kx, pts[i][1]));
  return d;
}
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function insidePoly(lon, lat, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// cornice di una mappa: esagoni di raggio 1, da coordinate del mondo a [lon, lat] e ritorno
export function makeFrame({ cols, rows, lon0, lon1, lat0, lat1 }) {
  const worldW = SQRT3 * (cols + 0.5), worldH = 1.5 * (rows - 1) + 2;
  return {
    worldW, worldH,
    toGeo: (x, y) => ({ lon: lon0 + (lon1 - lon0) * x / worldW, lat: lat0 + (lat1 - lat0) * y / worldH }),
    fromGeo: (lon, lat) => ({ x: (lon - lon0) / (lon1 - lon0) * worldW, y: (lat - lat0) / (lat1 - lat0) * worldH }),
  };
}
