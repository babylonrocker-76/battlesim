// ============================================================================
//  MAPPA DELLA CAMPAGNA — l'Italia settentrionale (e la Tuscia) nel 1176
// ----------------------------------------------------------------------------
//  Geografia reale approssimata (longitudine/latitudine): Alpi, Appennino,
//  Pianura Padana, laghi prealpini, Po e affluenti, mare Adriatico e Ligure,
//  città e castelli dell'epoca, strade generate tra le città.
//  Tutto è deterministico: server e browser generano la stessa mappa.
//
//  Per estendere:
//   - nuove città/castelli    -> CITIES
//   - nuove strade            -> ROADS (coppie di città)
//   - nuovi fiumi             -> RIVERS
//   - costi di movimento      -> CAMPAIGN_TERRAIN
//   - scenario di battaglia   -> battleScenarioFor()
// ============================================================================
import { SQRT3, center, neighbors, pixelToHex, distance } from './hex.js';
import { makeNoise } from './noise.js';

export const CAMPAIGN = {
  cols: 72, rows: 62,
  lon0: 7.4, lon1: 12.9, lat0: 46.45, lat1: 43.55,
  seed: 1176,
  mpPerDay: 6,            // punti movimento di un esercito al giorno
  startDate: [1176, 3, 1], // 1 aprile 1176 (mese da 0)
};

const { cols: COLS, rows: ROWS } = CAMPAIGN;
// dimensioni del mondo con esagoni di raggio 1
export const WORLD_W = SQRT3 * (COLS + 0.5);
export const WORLD_H = 1.5 * (ROWS - 1) + 2;
const KX = 0.71; // cos(45°): un grado di longitudine è più corto di uno di latitudine

export const toGeo = (x, y) => ({
  lon: CAMPAIGN.lon0 + (CAMPAIGN.lon1 - CAMPAIGN.lon0) * x / WORLD_W,
  lat: CAMPAIGN.lat0 + (CAMPAIGN.lat1 - CAMPAIGN.lat0) * y / WORLD_H,
});
export const fromGeo = (lon, lat) => ({
  x: (lon - CAMPAIGN.lon0) / (CAMPAIGN.lon1 - CAMPAIGN.lon0) * WORLD_W,
  y: (lat - CAMPAIGN.lat0) / (CAMPAIGN.lat1 - CAMPAIGN.lat0) * WORLD_H,
});
export function geoHex(lon, lat) { const p = fromGeo(lon, lat); return pixelToHex(p.x, p.y, 1); }

// ---------------------------------------------------------------- terreni
// cost = punti movimento per entrare; Infinity = invalicabile
export const CAMPAIGN_TERRAIN = {
  plain:    { name: 'Pianura',          cost: 1 },
  farmland: { name: 'Campi coltivati',  cost: 1 },
  forest:   { name: 'Selva',            cost: 2, rough: true },
  marsh:    { name: 'Palude',           cost: 3, rough: true },
  hill:     { name: 'Colline',          cost: 2, rough: true },
  mountain: { name: 'Montagna',         cost: 3, rough: true },
  peak:     { name: 'Vette innevate',   cost: Infinity },
  lagoon:   { name: 'Laguna',           cost: 3, rough: true },
  lake:     { name: 'Lago',             cost: Infinity },
  sea:      { name: 'Mare',             cost: Infinity },
  city:     { name: 'Città',            cost: 1 },
  castle:   { name: 'Castello',         cost: 1 },
  fortress: { name: 'Fortezza',         cost: 1 },
};
export const ROAD_COST = 0.5;
export const RIVER_CROSS_COST = 1; // in più per entrare in un esagono di fiume senza strada

// ---------------------------------------------------------------- geografia
const lerpTable = (t, x) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return t.at(-1)[1];
};
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// distanza in "gradi di latitudine" da una spezzata [lon,lat]
function polyDist(lon, lat, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(lon * KX, lat, pts[i - 1][0] * KX, pts[i - 1][1], pts[i][0] * KX, pts[i][1]));
  return d;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// piede delle Alpi: latitudine per longitudine, e longitudine per latitudine (Alpi occidentali)
const ALPS_FOOT = [[7.0, 45.5], [7.9, 45.55], [8.5, 45.74], [9.3, 45.8], [9.7, 45.72], [10.2, 45.6], [10.6, 45.55], [10.9, 45.52], [11.3, 45.66], [11.8, 45.79], [12.4, 45.95], [13, 46.05]];
const WEST_FOOT = [[43.5, 7.8], [44.2, 7.55], [44.6, 7.45], [45.0, 7.5], [45.3, 7.62], [45.6, 7.95], [46.5, 8.3]];
const APENNINE = [[7.4, 44.14], [7.9, 44.22], [8.4, 44.44], [8.9, 44.56], [9.4, 44.48], [9.9, 44.36], [10.35, 44.25], [10.8, 44.17], [11.3, 44.08], [11.7, 43.97], [12.1, 43.82], [12.5, 43.7], [13, 43.55]];
const LIGURIAN = [[7.0, 43.75], [7.5, 43.78], [8.0, 43.95], [8.3, 44.15], [8.6, 44.33], [8.93, 44.40], [9.3, 44.32], [9.6, 44.15], [9.85, 44.06], [10.1, 43.95], [10.22, 43.84], [10.27, 43.6], [10.3, 43.4]];
const TUSCAN = [[43.3, 10.45], [43.6, 10.29], [43.85, 10.22], [44.0, 10.05]]; // lat -> lon
const ADRIATIC = [[43.5, 13.5], [43.9, 12.93], [44.06, 12.6], [44.26, 12.37], [44.42, 12.29], [44.7, 12.25], [44.82, 12.33], [44.95, 12.55], [45.05, 12.42], [45.22, 12.31], [45.42, 12.40], [45.5, 12.62], [45.62, 12.9], [45.8, 13.2], [46.5, 13.5]];
const ARNO = [[11.75, 43.75], [11.6, 43.8], [11.4, 43.77], [11.25, 43.77], [11.0, 43.75], [10.7, 43.7], [10.4, 43.7], [10.2, 43.68]];
const VALLEYS = [
  [[11.1, 46.5], [11.05, 45.95], [10.93, 45.65], [10.99, 45.44]],
  [[11.65, 46.1], [11.73, 45.78], [11.8, 45.55]],
  [[12.2, 46.4], [12.22, 45.9], [12.4, 45.7]],
  [[8.85, 46.3], [8.9, 46.5]], [[9.3, 46.2], [9.4, 46.5]],
];
// rilievi isolati: [lon, lat, raggio, altezza]
const HILLS = [
  [8.25, 45.02, 0.3, 0.24],  // Monferrato
  [8.0, 44.62, 0.28, 0.26],  // Langhe
  [11.7, 45.3, 0.07, 0.3],   // Colli Euganei
  [11.53, 45.45, 0.07, 0.22],// Colli Berici
  [11.35, 43.5, 0.3, 0.22],  // Chianti
  [10.55, 43.79, 0.05, 0.3], // Monte Pisano
  [10.5, 45.5, 0.12, 0.12],  // colline moreniche del Garda
];
// laghi: spezzata [lon,lat] + larghezza (gradi) all'inizio e alla fine
export const LAKES = [
  { name: 'Lago Maggiore', pts: [[8.55, 45.74], [8.6, 45.9], [8.7, 46.0], [8.8, 46.15], [8.85, 46.3]], w: [0.035, 0.03] },
  { name: 'Lago di Como', pts: [[9.08, 45.82], [9.2, 45.95], [9.27, 46.05], [9.3, 46.2]], w: [0.02, 0.025] },
  { name: 'Lago di Lecco', pts: [[9.4, 45.84], [9.33, 45.97], [9.27, 46.02]], w: [0.018, 0.02] },
  { name: 'Lago d\'Iseo', pts: [[10.04, 45.66], [10.07, 45.75], [10.1, 45.84]], w: [0.025, 0.02] },
  { name: 'Lago di Garda', pts: [[10.62, 45.49], [10.64, 45.6], [10.75, 45.72], [10.85, 45.87]], w: [0.075, 0.02] },
  { name: 'Lago di Lugano', pts: [[8.9, 45.92], [8.98, 45.97], [9.1, 46.0]], w: [0.015, 0.015] },
];
// fiumi: spezzate [lon,lat], larghezza relativa
export const RIVERS = [
  { name: 'Po', w: 1, pts: [[7.42, 44.7], [7.6, 44.9], [7.68, 45.07], [7.9, 45.19], [8.2, 45.15], [8.45, 45.13], [8.7, 45.07], [9.0, 45.13], [9.2, 45.13], [9.45, 45.1], [9.69, 45.07], [10.0, 45.11], [10.3, 45.0], [10.5, 44.95], [10.75, 45.0], [11.1, 45.05], [11.4, 44.97], [11.6, 44.91], [11.9, 44.95], [12.2, 44.97], [12.55, 44.95]] },
  { name: 'Ticino', w: 0.6, pts: [[8.58, 45.72], [8.7, 45.55], [8.85, 45.4], [9.0, 45.25], [9.18, 45.14]] },
  { name: 'Adda', w: 0.6, pts: [[9.42, 45.83], [9.48, 45.6], [9.5, 45.4], [9.62, 45.2], [9.85, 45.1]] },
  { name: 'Oglio', w: 0.45, pts: [[10.06, 45.66], [9.98, 45.5], [10.05, 45.3], [10.35, 45.12], [10.5, 44.96]] },
  { name: 'Mincio', w: 0.4, pts: [[10.68, 45.45], [10.72, 45.3], [10.79, 45.17], [10.95, 45.05]] },
  { name: 'Adige', w: 0.8, pts: [[11.1, 46.5], [11.05, 45.95], [10.93, 45.65], [10.99, 45.44], [11.15, 45.3], [11.3, 45.19], [11.7, 45.12], [12.05, 45.15], [12.31, 45.15]] },
  { name: 'Brenta', w: 0.5, pts: [[11.65, 46.1], [11.73, 45.78], [11.8, 45.55], [11.92, 45.38], [12.18, 45.22]] },
  { name: 'Piave', w: 0.55, pts: [[12.2, 46.4], [12.22, 45.9], [12.4, 45.7], [12.63, 45.5]] },
  { name: 'Tanaro', w: 0.5, pts: [[7.85, 44.25], [8.0, 44.6], [8.2, 44.88], [8.6, 44.93], [8.8, 45.0], [9.0, 45.13]] },
  { name: 'Sesia', w: 0.4, pts: [[8.25, 45.85], [8.4, 45.45], [8.45, 45.22], [8.55, 45.1]] },
  { name: 'Trebbia', w: 0.35, pts: [[9.3, 44.55], [9.55, 44.85], [9.66, 45.07]] },
  { name: 'Taro', w: 0.35, pts: [[9.7, 44.5], [10.0, 44.75], [10.2, 44.99]] },
  { name: 'Secchia', w: 0.35, pts: [[10.45, 44.3], [10.8, 44.6], [10.95, 44.9], [11.05, 45.04]] },
  { name: 'Panaro', w: 0.3, pts: [[10.9, 44.3], [11.0, 44.55], [11.2, 44.8], [11.3, 44.96]] },
  { name: 'Reno', w: 0.45, pts: [[11.0, 44.1], [11.25, 44.4], [11.3, 44.6], [11.6, 44.7], [12.0, 44.65], [12.25, 44.6]] },
  { name: 'Arno', w: 0.55, pts: [[11.85, 43.75], ...ARNO.slice(1)] },
  { name: 'Serchio', w: 0.3, pts: [[10.3, 44.15], [10.45, 44.0], [10.47, 43.86], [10.33, 43.78], [10.24, 43.76]] },
];

// città e castelli del XII secolo: size 3 = grande, 2 = media, 1 = piccola
export const CITIES = [
  { id: 'milano', name: 'Milano', lon: 9.19, lat: 45.46, size: 3 },
  { id: 'pavia', name: 'Pavia', lon: 9.16, lat: 45.19, size: 2 },
  { id: 'lodi', name: 'Lodi', lon: 9.5, lat: 45.31, size: 1 },
  { id: 'cremona', name: 'Cremona', lon: 10.02, lat: 45.13, size: 2 },
  { id: 'piacenza', name: 'Piacenza', lon: 9.69, lat: 45.05, size: 2 },
  { id: 'parma', name: 'Parma', lon: 10.33, lat: 44.8, size: 2 },
  { id: 'reggio', name: 'Reggio', lon: 10.63, lat: 44.7, size: 1 },
  { id: 'modena', name: 'Modena', lon: 10.93, lat: 44.65, size: 2 },
  { id: 'bologna', name: 'Bologna', lon: 11.34, lat: 44.49, size: 3 },
  { id: 'imola', name: 'Imola', lon: 11.71, lat: 44.35, size: 1 },
  { id: 'ferrara', name: 'Ferrara', lon: 11.62, lat: 44.84, size: 2 },
  { id: 'ravenna', name: 'Ravenna', lon: 12.2, lat: 44.42, size: 2 },
  { id: 'rimini', name: 'Rimini', lon: 12.56, lat: 44.06, size: 1 },
  { id: 'mantova', name: 'Mantova', lon: 10.79, lat: 45.16, size: 2 },
  { id: 'verona', name: 'Verona', lon: 10.99, lat: 45.44, size: 3 },
  { id: 'vicenza', name: 'Vicenza', lon: 11.55, lat: 45.55, size: 1 },
  { id: 'padova', name: 'Padova', lon: 11.88, lat: 45.41, size: 2 },
  { id: 'treviso', name: 'Treviso', lon: 12.24, lat: 45.67, size: 1 },
  { id: 'venezia', name: 'Venezia', lon: 12.33, lat: 45.44, size: 3 },
  { id: 'brescia', name: 'Brescia', lon: 10.21, lat: 45.54, size: 2 },
  { id: 'bergamo', name: 'Bergamo', lon: 9.67, lat: 45.7, size: 2 },
  { id: 'como', name: 'Como', lon: 9.08, lat: 45.81, size: 1 },
  { id: 'novara', name: 'Novara', lon: 8.62, lat: 45.45, size: 1 },
  { id: 'vercelli', name: 'Vercelli', lon: 8.42, lat: 45.32, size: 1 },
  { id: 'torino', name: 'Torino', lon: 7.68, lat: 45.07, size: 2 },
  { id: 'asti', name: 'Asti', lon: 8.21, lat: 44.9, size: 1 },
  { id: 'alessandria', name: 'Alessandria', lon: 8.61, lat: 44.91, size: 1 },
  { id: 'genova', name: 'Genova', lon: 8.93, lat: 44.42, size: 3 },
  { id: 'lucca', name: 'Lucca', lon: 10.5, lat: 43.84, size: 2 },
  { id: 'pisa', name: 'Pisa', lon: 10.4, lat: 43.72, size: 2 },
  { id: 'firenze', name: 'Firenze', lon: 11.25, lat: 43.77, size: 3 },
  { id: 'canossa', name: 'Canossa', lon: 10.45, lat: 44.58, size: 1, kind: 'castle' },
  { id: 'bardi', name: 'Bardi', lon: 9.73, lat: 44.63, size: 1, kind: 'castle' },
  { id: 'monselice', name: 'Monselice', lon: 11.75, lat: 45.24, size: 1, kind: 'castle' },
  { id: 'san_leo', name: 'San Leo', lon: 12.34, lat: 43.9, size: 1, kind: 'castle' },
  { id: 'trezzo', name: 'Trezzo', lon: 9.52, lat: 45.61, size: 1, kind: 'castle' },
  { id: 'garda', name: 'Rocca di Garda', lon: 10.77, lat: 45.57, size: 1, kind: 'castle' },
  { id: 'seprio', name: 'Castelseprio', lon: 8.86, lat: 45.72, size: 1, kind: 'castle' },
  { id: 'castell_arquato', name: 'Castell\'Arquato', lon: 9.87, lat: 44.85, size: 1, kind: 'castle' },
  { id: 'vignola', name: 'Vignola', lon: 11.0, lat: 44.48, size: 1, kind: 'castle' },
  { id: 'soave', name: 'Soave', lon: 11.25, lat: 45.42, size: 1, kind: 'castle' },
  { id: 'pontremoli', name: 'Pontremoli', lon: 9.88, lat: 44.38, size: 1, kind: 'castle' },
  { id: 'ivrea', name: 'Ivrea', lon: 7.88, lat: 45.47, size: 1, kind: 'castle' },
  { id: 'gavi', name: 'Fortezza di Gavi', lon: 8.81, lat: 44.69, size: 2, kind: 'fortress' },
  { id: 'lerici', name: 'Fortezza di Lerici', lon: 9.92, lat: 44.09, size: 2, kind: 'fortress' },
  { id: 'castel_san_pietro', name: 'Castel San Pietro', lon: 11.59, lat: 44.40, size: 1, kind: 'castle' },
  { id: 'rocca_san_casciano', name: 'Rocca San Casciano', lon: 11.84, lat: 44.06, size: 1, kind: 'castle' },
  { id: 'montefeltro', name: 'Montefeltro', lon: 12.56, lat: 43.8, size: 1, kind: 'castle' },
  { id: 'bassano', name: 'Bassano', lon: 11.73, lat: 45.77, size: 1, kind: 'castle' },
];
export const ROADS = [
  ['torino', 'asti'], ['torino', 'vercelli'], ['asti', 'alessandria'], ['alessandria', 'genova'], ['alessandria', 'pavia'],
  ['vercelli', 'novara'], ['novara', 'milano'], ['milano', 'como'], ['milano', 'trezzo'], ['trezzo', 'bergamo'], ['milano', 'lodi'],
  ['milano', 'pavia'], ['pavia', 'piacenza'], ['lodi', 'piacenza'], ['lodi', 'cremona'], ['bergamo', 'brescia'], ['brescia', 'verona'],
  ['brescia', 'cremona'], ['cremona', 'mantova'], ['mantova', 'verona'], ['verona', 'garda'], ['verona', 'vicenza'], ['vicenza', 'padova'],
  ['padova', 'venezia'], ['padova', 'treviso'], ['padova', 'monselice'], ['monselice', 'ferrara'], ['piacenza', 'parma'], ['parma', 'reggio'],
  ['reggio', 'modena'], ['modena', 'bologna'], ['bologna', 'imola'], ['imola', 'rimini'], ['bologna', 'ferrara'], ['ferrara', 'ravenna'],
  ['ravenna', 'rimini'], ['rimini', 'san_leo'], ['mantova', 'modena'], ['bologna', 'firenze'], ['firenze', 'pisa'], ['lucca', 'pisa'],
  ['lucca', 'firenze'], ['parma', 'lucca'], ['genova', 'lucca'], ['reggio', 'canossa'], ['piacenza', 'bardi'],
  ['como', 'seprio'], ['piacenza', 'castell_arquato'], ['modena', 'vignola'], ['verona', 'soave'], ['parma', 'pontremoli'],
  ['torino', 'ivrea'], ['vercelli', 'ivrea'], ['alessandria', 'gavi'], ['genova', 'lerici'], ['bologna', 'castel_san_pietro'],
  ['firenze', 'rocca_san_casciano'], ['vicenza', 'bassano'], ['treviso', 'bassano'],
];

const geoNoise = makeNoise(CAMPAIGN.seed);
const detailNoise = makeNoise(CAMPAIGN.seed + 7);

// Campo continuo: elevazione (0 = mare, ~1 = vette) e acque.
// x, y in unità del mondo (esagoni di raggio 1).
export function sampleGeo(x, y) {
  const { lon, lat } = toGeo(x, y);
  const { fbm, ridged } = geoNoise;
  const jit = (fbm(x * 0.09, y * 0.09, 4) - 0.5);
  // --- acque
  const lig = lerpTable(LIGURIAN, lon) + jit * 0.06;
  const adr = lerpTable(ADRIATIC, lat) + jit * 0.08;
  let water = null, depth = 0;
  if (lat < lig && lon < 10.4) { water = 'sea'; depth = lig - lat; }
  if (!water && lat < 44.05 && lon < lerpTable(TUSCAN, lat) + jit * 0.05) { water = 'sea'; depth = (lerpTable(TUSCAN, lat) - lon) * KX; }
  if (lon > adr) { water = 'sea'; depth = Math.max(depth, (lon - adr) * KX); }
  else if (lat > 45.18 && lat < 45.58 && lon > adr - 0.2 + jit * 0.05) water = 'lagoon';
  let lakeD = Infinity;
  for (const L of LAKES) {
    for (let i = 1; i < L.pts.length; i++) {
      const [a, b] = [L.pts[i - 1], L.pts[i]];
      const d = segDist(lon * KX, lat, a[0] * KX, a[1], b[0] * KX, b[1]);
      const t = (i - 0.5) / (L.pts.length - 1);
      const w = L.w[0] + (L.w[1] - L.w[0]) * t;
      lakeD = Math.min(lakeD, d - w * (1 + jit * 0.5));
    }
  }
  if (!water && lakeD < 0) { water = 'lake'; depth = -lakeD; }

  // --- rilievo
  let e = 0.06 + 0.06 * fbm(x * 0.05, y * 0.05) + 0.035 * (1 - x / WORLD_W);
  // Alpi (nord e ovest)
  const a = Math.max((lat - lerpTable(ALPS_FOOT, lon)) / 0.38, (lerpTable(WEST_FOOT, lat) - lon) * KX / 0.28) + jit * 0.5;
  const r = 0.7 * ridged(x * 0.11, y * 0.11) + 0.3 * ridged(x * 0.33 + 9, y * 0.33, 3);
  e += smooth(-0.2, 1, a) * (0.3 + 0.55 * r) + Math.max(0, a - 1) * 0.12;
  // Appennino
  const dA = polyDist(lon, lat, APENNINE) * (1 + jit * 0.6);
  e += (0.3 * Math.exp(-((dA / 0.16) ** 2)) + 0.2 * Math.exp(-((dA / 0.42) ** 2))) * (0.45 + 0.75 * r);
  for (const [hl, ht, rad, h] of HILLS) {
    const d = Math.hypot((lon - hl) * KX, lat - ht);
    e += h * Math.exp(-((d / rad) ** 2)) * (0.6 + 0.6 * fbm(x * 0.3, y * 0.3, 3));
  }
  // valle dell'Arno e valli alpine (Adige, Brenta, Piave, Ticino)
  e *= 1 - 0.55 * Math.exp(-((polyDist(lon, lat, ARNO) / 0.09) ** 2));
  if (a > -0.3) for (const V of VALLEYS) e *= 1 - 0.5 * Math.exp(-((polyDist(lon, lat, V) / 0.05) ** 2));
  if (lakeD < 0.05 && water !== 'lake') e = Math.min(e, 0.1 + lakeD * 2);
  return { e, water, depth, lon, lat, a };
}

// densità del bosco e umidità (per la classificazione e per il disegno)
export const forestValue = (x, y) => detailNoise.fbm(x * 0.13 + 40, y * 0.13 - 20, 5);
export const wetValue = (x, y) => detailNoise.fbm(x * 0.2 - 70, y * 0.2 + 33, 3);

// fiume come spezzata in coordinate mondo, con meandri
export function riverPath(R) {
  const out = [];
  const n = makeNoise(CAMPAIGN.seed + R.name.length * 13 + R.name.charCodeAt(0));
  const pts = R.pts.map(([lon, lat]) => fromGeo(lon, lat));
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const A = pts[i - 1], B = pts[i];
    const len = Math.hypot(B.x - A.x, B.y - A.y), steps = Math.max(1, Math.ceil(len / 0.25));
    const nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
    for (let k = 0; k < steps; k++) {
      const t = k / steps; s += len / steps;
      const m = (n.fbm(s * 0.35, 0.5, 3) - 0.5) * 1.6 * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.min(t, 1 - t) * 4 + 0.25)));
      out.push({ x: A.x + (B.x - A.x) * t + nx * m, y: A.y + (B.y - A.y) * t + ny * m });
    }
  }
  out.push(pts.at(-1));
  return out;
}

// ---------------------------------------------------------------- generazione
let cached = null;
function export_check_dupes(cities) {
  const seen = new Map();
  for (const c of cities) { const k = `${c.col},${c.row}`; if (seen.has(k)) throw new Error(`${c.name} e ${seen.get(k)} nello stesso esagono`); seen.set(k, c.name); }
}
export function generateCampaignMap() {
  if (cached) return cached;
  const cols = COLS, rows = ROWS, N = cols * rows;
  const idx = (c, r) => r * cols + c;
  const terrain = new Array(N), elev = new Array(N), river = new Array(N).fill(0), road = new Array(N).fill(0);
  const wooded = new Array(N).fill(false);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = center(c, r, 1), g = sampleGeo(p.x, p.y), i = idx(c, r);
    elev[i] = g.e;
    let t;
    if (g.water) t = g.water;
    else if (g.e > 0.7) t = 'peak';
    else if (g.e > 0.44) t = 'mountain';
    else if (g.e > 0.25) t = 'hill';
    else t = 'plain';
    const f = forestValue(p.x, p.y);
    if ((t === 'hill' && f > 0.5) || (t === 'mountain' && g.e < 0.56 && f > 0.45)) wooded[i] = true;
    if ((t === 'plain' && f > 0.55) || (t === 'hill' && f > 0.62)) t = 'forest';
    terrain[i] = t;
  }
  // fiumi
  const rivers = RIVERS.map(R => ({ name: R.name, w: R.w, path: riverPath(R) }));
  for (const R of rivers) for (const p of R.path) {
    const h = pixelToHex(p.x, p.y, 1);
    if (h.col < 0 || h.row < 0 || h.col >= cols || h.row >= rows) continue;
    const i = idx(h.col, h.row);
    if (['sea', 'lake', 'lagoon'].includes(terrain[i])) continue;
    river[i] = Math.max(river[i], R.w);
  }
  // paludi: delta del Po, valli di Comacchio, rive basse e umide
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r);
    if (terrain[i] !== 'plain' && terrain[i] !== 'forest') continue;
    const p = center(c, r, 1), { lon, lat } = toGeo(p.x, p.y);
    const delta = Math.hypot((lon - 12.3) * KX, lat - 44.95) < 0.13 || Math.hypot((lon - 12.1) * KX, lat - 44.66) < 0.1
      || Math.hypot((lon - 10.83) * KX, lat - 45.15) < 0.035;
    const nearRiver = neighbors(c, r, cols, rows).some(n => river[idx(n.col, n.row)]) || river[i];
    if (delta || (elev[i] < 0.085 && nearRiver && wetValue(p.x, p.y) > 0.64)) terrain[i] = 'marsh';
  }
  // città
  const cities = CITIES.map(C => ({ ...C, kind: C.kind ?? 'city', ...geoHex(C.lon, C.lat) }));
  export_check_dupes(cities);
  for (const C of cities) { const i = idx(C.col, C.row); terrain[i] = C.kind; wooded[i] = false; }
  // campi coltivati attorno alle città
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r);
    if (terrain[i] !== 'plain' && terrain[i] !== 'forest' && !(terrain[i] === 'hill' && !wooded[i])) continue;
    const d = Math.min(...cities.map(C => distance(C, { col: c, row: r }) - (C.kind !== 'city' ? 2 : C.size)));
    const p = center(c, r, 1);
    if (d <= 0.6 + detailNoise.noise(p.x * 0.4, p.y * 0.4) * 1.8 + (road[i] ? 0.5 : 0) && terrain[i] !== 'hill') terrain[i] = 'farmland';
    else if (terrain[i] === 'forest' && d <= 0) terrain[i] = 'plain';
  }
  // strade: percorso minimo tra coppie di città (riusa le strade già tracciate)
  const roadCost = i => {
    const t = terrain[i];
    if (t === 'sea' || t === 'lake') return Infinity;
    let k = { plain: 1, farmland: 1, city: 1, castle: 1.2, fortress: 1.2, forest: 2, marsh: 4, hill: 2.4, mountain: 5, peak: 40, lagoon: 6 }[t] ?? 1;
    if (river[i]) k += 2.5;
    return road[i] ? Math.min(k, 0.6) : k;
  };
  const byId = Object.fromEntries(cities.map(C => [C.id, C]));
  const roads = [];
  for (const [a, b] of ROADS) {
    const path = astar(byId[a], byId[b], cols, rows, i => roadCost(i));
    if (!path) continue;
    for (const h of path) road[idx(h.col, h.row)] = 1;
    roads.push({ from: a, to: b, path });
  }
  // villaggi sparsi nella campagna (solo decorativi)
  const villages = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r), p = center(c, r, 1);
    if (!['plain', 'farmland', 'hill'].includes(terrain[i])) continue;
    if (detailNoise.noise(c * 7.7, r * 3.3) > (road[i] ? 0.8 : 0.9)) villages.push({ col: c, row: r, name: null });
  }
  // torri di guardia: sulle alture lungo le strade e sulle coste (decorative)
  const towers = [];
  const taken = new Set(cities.map(C => `${C.col},${C.row}`));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r), t = terrain[i];
    if (taken.has(`${c},${r}`) || !['hill', 'mountain', 'plain', 'farmland'].includes(t)) continue;
    const coast = neighbors(c, r, cols, rows).some(n => terrain[idx(n.col, n.row)] === 'sea');
    const watch = (t === 'hill' || t === 'mountain') && neighbors(c, r, cols, rows).some(n => road[idx(n.col, n.row)]);
    if (!coast && !watch) continue;
    if (cities.some(C => distance(C, { col: c, row: r }) < 3) || towers.some(T => distance(T, { col: c, row: r }) < 5)) continue;
    if (detailNoise.noise(c * 5.1 + 3, r * 4.3) > 0.62) towers.push({ col: c, row: r, coast });
  }
  for (const T of towers) villages.splice(0, villages.length, ...villages.filter(v => v.col !== T.col || v.row !== T.row));
  cached = { cols, rows, terrain, elev, river, road, wooded, rivers, roads, cities, villages, towers };
  return cached;
}

function astar(A, B, cols, rows, cost) {
  const idx = (c, r) => r * cols + c, goal = idx(B.col, B.row);
  const g = new Map([[idx(A.col, A.row), 0]]), from = new Map();
  const open = [{ i: idx(A.col, A.row), f: distance(A, B) }];
  const done = new Set();
  while (open.length) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k].f < open[bi].f) bi = k;
    const { i } = open.splice(bi, 1)[0];
    if (i === goal) break;
    if (done.has(i)) continue;
    done.add(i);
    const c = i % cols, r = (i - c) / cols;
    for (const n of neighbors(c, r, cols, rows)) {
      const j = idx(n.col, n.row), k = j === goal ? 1 : cost(j);
      if (!isFinite(k)) continue;
      const ng = g.get(i) + k;
      if (ng < (g.get(j) ?? Infinity)) { g.set(j, ng); from.set(j, i); open.push({ i: j, f: ng + distance(n, B) * 0.6 }); }
    }
  }
  if (!from.has(goal)) return null;
  const path = [];
  for (let i = goal; i !== undefined; i = from.get(i)) path.unshift({ col: i % cols, row: Math.floor(i / cols) });
  return path;
}

// ---------------------------------------------------------------- movimento
export function terrainAt(map, col, row) { return map.terrain[row * map.cols + col]; }
export function campaignTerrainInfo(t) { return CAMPAIGN_TERRAIN[t] ?? CAMPAIGN_TERRAIN.plain; }

// costo per passare da a a b (vicini); heroId per i bonus dei condottieri
// mods: { river, mountain, hill } costi extra dovuti agli eventi (piene, neve)
export function stepCost(map, a, b, heroId, mods = null) {
  const ia = a.row * map.cols + a.col, ib = b.row * map.cols + b.col;
  const t = map.terrain[ib], info = campaignTerrainInfo(t);
  if (!isFinite(info.cost)) return Infinity;
  const roadBoth = map.road[ia] && map.road[ib];
  let k = roadBoth ? ROAD_COST : info.cost;
  if (!roadBoth && heroId === 'gattamelata' && info.rough) k = Math.max(1, k - 1);
  // guado (il ponte della strada evita il costo, ma non le piene)
  if (map.river[ib] && !map.river[ia]) k += roadBoth ? (mods?.river ?? 0) / 2 : RIVER_CROSS_COST + (mods?.river ?? 0);
  if (mods) { const extra = t === 'mountain' ? mods.mountain : t === 'hill' ? mods.hill : 0; k += roadBoth ? extra / 2 : extra; }
  return k;
}
export function movePointsFor(heroId) { return CAMPAIGN.mpPerDay + (heroId === 'bande_nere' ? 1 : 0); }

// Esagoni raggiungibili con mp punti. Gli eserciti nemici bloccano il passaggio e
// fermano chi entra nella loro zona di controllo (esagoni adiacenti).
// Restituisce Map key -> { col, row, cost, prev }
export function campaignReach(map, army, mp, others = [], { block = [], mods = null } = {}) {
  const k = (c, r) => `${c},${r}`;
  const occupied = new Set([...others, ...block].map(o => k(o.col, o.row)));
  const zoc = new Set();
  for (const o of others) for (const n of neighbors(o.col, o.row, map.cols, map.rows)) zoc.add(k(n.col, n.row));
  const best = new Map([[k(army.col, army.row), { col: army.col, row: army.row, cost: 0, prev: null }]]);
  const open = [best.get(k(army.col, army.row))];
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift();
    const ck = k(cur.col, cur.row);
    if (cur.cost > (best.get(ck)?.cost ?? Infinity)) continue;
    if (cur.prev && zoc.has(ck)) continue; // fermato dal nemico vicino
    for (const n of neighbors(cur.col, cur.row, map.cols, map.rows)) {
      const nk = k(n.col, n.row);
      if (occupied.has(nk)) continue;
      const c = cur.cost + stepCost(map, cur, n, army.hero, mods);
      if (c > mp + 1e-9 || c >= (best.get(nk)?.cost ?? Infinity)) continue;
      const node = { col: n.col, row: n.row, cost: c, prev: ck };
      best.set(nk, node); open.push(node);
    }
  }
  return best;
}
export function pathTo(reach, col, row) {
  const out = [];
  for (let n = reach.get(`${col},${row}`); n; n = n.prev ? reach.get(n.prev) : null) out.unshift({ col: n.col, row: n.row });
  return out;
}

// scenario della battaglia tattica in base al luogo dello scontro
export function battleScenarioFor(map, col, row) {
  const i = row * map.cols + col, t = map.terrain[i];
  if (t === 'city') return 'citta_murata';
  if (t === 'castle' || t === 'fortress') return 'castello';
  if (map.river[i]) return map.road[i] ? 'ponte' : (map.river[i] >= 0.6 ? 'fiume' : 'guado');
  if (t === 'forest' || map.wooded[i]) return 'foresta';
  if (t === 'hill' || t === 'mountain') return 'castello';
  if (t === 'marsh' || t === 'lagoon') return 'guado';
  return 'radura';
}

export function campaignDate(day) {
  const [y, m, d] = CAMPAIGN.startDate;
  const dt = new Date(Date.UTC(y, m, d + day - 1));
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  return `${dt.getUTCDate()} ${MESI[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}
