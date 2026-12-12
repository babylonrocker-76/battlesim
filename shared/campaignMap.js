// ============================================================================
//  MAPPA DELLA CAMPAGNA — l'Italia del 1176, dalle Alpi alla Sicilia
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
import { lerpTable, segDist, polyDistK, smooth, insidePoly } from './geo.js';
import { kitOf } from './heroes.js';
import { CROCIATA } from './crusadeMap.js';

// La scala è quella della prima mappa (Italia settentrionale, 72×62 esagoni da 7,4° a 12,9° E
// e da 46,45° a 43,55° N): la mappa si è allungata verso est e verso sud mantenendo gli stessi
// esagoni al nord, così le partite salvate restano valide.
const OLD = { cols: 72, rows: 62, dLon: 5.5, dLat: 2.9 };
const OLD_W = SQRT3 * (OLD.cols + 0.5), OLD_H = 1.5 * (OLD.rows - 1) + 2;
const COLS_N = 147, ROWS_N = 211;
export const CAMPAIGN = {
  cols: COLS_N, rows: ROWS_N,
  lon0: 7.4, lon1: 7.4 + OLD.dLon * (SQRT3 * (COLS_N + 0.5)) / OLD_W,
  lat0: 46.45, lat1: 46.45 - OLD.dLat * (1.5 * (ROWS_N - 1) + 2) / OLD_H,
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
  desert:   { name: 'Deserto',          cost: 2, rough: true },
};
export const ROAD_COST = 0.5;
export const RIVER_CROSS_COST = 1; // in più per entrare in un esagono di fiume senza strada

// ---------------------------------------------------------------- geografia
const polyDist = (lon, lat, pts) => polyDistK(lon, lat, pts, KX);

// piede delle Alpi: latitudine per longitudine, e longitudine per latitudine (Alpi occidentali)
const ALPS_FOOT = [[7.0, 45.5], [7.9, 45.55], [8.5, 45.74], [9.3, 45.8], [9.7, 45.72], [10.2, 45.6], [10.6, 45.55], [10.9, 45.52], [11.3, 45.66], [11.8, 45.79], [12.4, 45.95], [13, 46.05]];
const WEST_FOOT = [[43.5, 7.8], [44.2, 7.55], [44.6, 7.45], [45.0, 7.5], [45.3, 7.62], [45.6, 7.95], [46.5, 8.3]];
const APENNINE = [[7.4, 44.14], [7.9, 44.22], [8.4, 44.44], [8.9, 44.56], [9.4, 44.48], [9.9, 44.36], [10.35, 44.25], [10.8, 44.17], [11.3, 44.08], [11.7, 43.97], [12.1, 43.82], [12.5, 43.7], [13, 43.55]];
const LIGURIAN = [[7.0, 43.75], [7.5, 43.78], [8.0, 43.95], [8.3, 44.15], [8.6, 44.33], [8.93, 44.40], [9.3, 44.32], [9.6, 44.15], [9.85, 44.06], [10.1, 43.95], [10.22, 43.84], [10.27, 43.6], [10.3, 43.4]];
const TUSCAN = [[43.3, 10.45], [43.6, 10.29], [43.85, 10.22], [44.0, 10.05]]; // lat -> lon
const ADRIATIC = [[43.5, 13.5], [43.9, 12.93], [44.06, 12.6], [44.26, 12.37], [44.42, 12.29], [44.7, 12.25], [44.82, 12.33], [44.95, 12.55], [45.05, 12.42], [45.22, 12.31], [45.42, 12.40], [45.5, 12.62], [45.62, 12.9], [45.8, 13.2], [46.5, 13.5]];
// Italia centrale e meridionale, isole e sponda dalmata: poligoni [lon, lat] delle terre emerse
// (a sud di SEAM_LAT e a est della vecchia mappa il mare è ciò che resta fuori dalle terre)
const SEAM_LAT = 43.75, SEAM_LON = 12.95;
const PENINSULA = [[10.2, 44.6], [10.25, 43.9], [10.27, 43.62], [10.32, 43.45], [10.5, 43.2], [10.53, 42.95], [10.75, 42.8], [11.1, 42.55],
  [11.2, 42.4], [11.6, 42.3], [11.8, 42.1], [12.1, 41.95], [12.25, 41.73], [12.6, 41.45], [12.9, 41.3], [13.05, 41.22], [13.25, 41.28],
  [13.58, 41.21], [13.85, 41.1], [14.05, 40.83], [14.25, 40.83], [14.45, 40.72], [14.33, 40.58], [14.6, 40.63], [14.77, 40.67],
  [14.95, 40.45], [14.98, 40.3], [15.1, 40.15], [15.28, 40.03], [15.63, 40.07], [15.78, 39.9], [15.85, 39.6], [16.04, 39.36],
  [16.15, 39.0], [16.2, 38.9], [16.0, 38.75], [15.85, 38.65], [15.9, 38.45], [15.8, 38.3], [15.66, 38.22], [15.63, 38.0],
  [15.68, 37.93], [16.06, 37.92], [16.2, 38.1], [16.35, 38.35], [16.55, 38.6], [16.6, 38.85], [16.95, 38.95], [17.18, 39.03],
  [17.1, 39.25], [17.05, 39.5], [16.8, 39.65], [16.55, 39.72], [16.6, 40.05], [16.85, 40.35], [17.2, 40.45], [17.5, 40.3],
  [17.9, 40.1], [17.98, 40.05], [18.2, 39.85], [18.36, 39.8], [18.5, 40.1], [18.52, 40.15], [18.2, 40.45], [17.97, 40.65],
  [17.6, 40.8], [17.3, 40.95], [16.88, 41.14], [16.5, 41.26], [16.28, 41.33], [16.0, 41.45], [15.92, 41.62], [16.1, 41.7],
  [16.18, 41.88], [15.9, 41.95], [15.55, 41.92], [15.35, 41.9], [15.0, 42.0], [14.71, 42.11], [14.4, 42.35], [14.21, 42.46],
  [14.05, 42.65], [13.88, 42.95], [13.73, 43.3], [13.62, 43.55], [13.5, 43.63], [13.22, 43.72], [13.02, 43.84], [12.93, 43.92], [12.93, 44.6]];
const SICILY = [[15.66, 38.27], [15.24, 38.22], [14.6, 38.07], [14.02, 38.04], [13.75, 38.0], [13.36, 38.16], [13.1, 38.2], [12.73, 38.18],
  [12.5, 38.02], [12.43, 37.8], [12.59, 37.65], [13.08, 37.5], [13.58, 37.27], [13.94, 37.1], [14.25, 37.06], [14.85, 36.73],
  [15.13, 36.69], [15.29, 37.07], [15.22, 37.23], [15.09, 37.5], [15.29, 37.85], [15.45, 38.05], [15.55, 38.2]];
const SARDINIA = [[9.19, 41.24], [9.5, 40.92], [9.83, 40.53], [9.73, 40.38], [9.7, 39.93], [9.62, 39.3], [9.52, 39.13], [9.11, 39.2],
  [9.0, 38.98], [8.65, 38.87], [8.4, 39.05], [8.5, 39.9], [8.38, 40.05], [8.47, 40.3], [8.3, 40.56], [8.16, 40.6], [8.2, 40.95],
  [8.4, 40.84], [8.72, 40.92], [8.87, 41.0]];
const CORSICA = [[9.4, 43.0], [9.45, 42.7], [9.53, 42.3], [9.4, 41.85], [9.28, 41.6], [9.16, 41.39], [8.9, 41.67], [8.73, 41.92],
  [8.6, 42.13], [8.75, 42.57], [9.3, 42.68], [9.33, 42.96]];
// Friuli, Istria e Dalmazia (la sponda orientale dell'Adriatico)
const BALKAN = [[12.9, 46.7], [12.9, 45.64], [13.1, 45.7], [13.38, 45.68], [13.55, 45.78], [13.75, 45.65], [13.6, 45.5], [13.6, 45.2],
  [13.85, 44.85], [13.95, 44.75], [14.45, 44.5], [15.15, 44.15], [15.85, 43.75], [16.4, 43.5], [17.0, 43.3], [17.5, 43.0],
  [18.1, 42.65], [18.6, 42.4], [19.6, 42.0], [19.6, 46.7]];
const LANDS = [PENINSULA, SICILY, SARDINIA, CORSICA, BALKAN];
// lo stretto di Messina: acque basse da traghettare (passabili come la laguna)
const STRAIT = [[15.56, 38.17], [15.7, 38.3]];
// rilievi del Centro-Sud: l'Appennino fino all'Aspromonte, le catene delle isole e le Dinariche
const APENNINE_S = [[13, 43.55], [13.2, 43.2], [13.3, 42.9], [13.55, 42.45], [14.05, 42.05], [14.1, 41.75], [14.4, 41.45], [14.8, 41.05],
  [15.2, 40.85], [15.6, 40.5], [15.8, 40.2], [16.15, 39.9], [16.2, 39.5], [16.45, 39.25], [16.3, 38.8], [16.05, 38.4], [15.9, 38.15]];
const RIDGES = [
  [[13.5, 37.85], [14.0, 37.9], [14.5, 37.95], [15.2, 38.0], [15.5, 38.15]],       // Madonie, Nebrodi, Peloritani
  [[9.35, 42.85], [9.1, 42.4], [9.15, 41.9], [9.2, 41.6]],                         // Corsica
  [[13.9, 46.2], [14.6, 45.5], [15.3, 44.8], [16.0, 44.1], [16.8, 43.6], [17.6, 43.1], [18.4, 42.7]], // Alpi Giulie e Dinariche
];
// punto dentro un poligono e distanza dal suo contorno (in gradi di latitudine)
// distanza con segno dalla costa più vicina: positiva sulla terra, negativa in mare
function landDist(lon, lat) {
  let best = -Infinity;
  for (const P of LANDS) {
    const d = polyDist(lon, lat, [...P, P[0]]);
    best = Math.max(best, insidePoly(lon, lat, P) ? d : -d);
  }
  return best;
}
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
  // Centro-Sud e isole
  [11.62, 42.88, 0.12, 0.35], // Monte Amiata
  [12.7, 41.75, 0.1, 0.25],   // Colli Albani
  [14.43, 40.82, 0.04, 0.4],  // Vesuvio
  [15.95, 41.8, 0.18, 0.3],   // Gargano
  [16.6, 40.9, 0.35, 0.12],   // Murge
  [15.0, 37.75, 0.15, 0.75],  // Etna
  [14.3, 37.55, 0.3, 0.22],   // altopiano siciliano
  [9.3, 40.0, 0.35, 0.35],    // Gennargentu
  [9.2, 40.85, 0.2, 0.25],    // Limbara
  [11.3, 43.15, 0.3, 0.2],    // colline senesi
  [12.4, 42.95, 0.35, 0.18],  // colline umbre
];
// laghi: spezzata [lon,lat] + larghezza (gradi) all'inizio e alla fine
export const LAKES = [
  { name: 'Lago Maggiore', pts: [[8.55, 45.74], [8.6, 45.9], [8.7, 46.0], [8.8, 46.15], [8.85, 46.3]], w: [0.035, 0.03] },
  { name: 'Lago di Como', pts: [[9.08, 45.82], [9.2, 45.95], [9.27, 46.05], [9.3, 46.2]], w: [0.02, 0.025] },
  { name: 'Lago di Lecco', pts: [[9.4, 45.84], [9.33, 45.97], [9.27, 46.02]], w: [0.018, 0.02] },
  { name: 'Lago d\'Iseo', pts: [[10.04, 45.66], [10.07, 45.75], [10.1, 45.84]], w: [0.025, 0.02] },
  { name: 'Lago di Garda', pts: [[10.62, 45.49], [10.64, 45.6], [10.75, 45.72], [10.85, 45.87]], w: [0.075, 0.02] },
  { name: 'Lago di Lugano', pts: [[8.9, 45.92], [8.98, 45.97], [9.1, 46.0]], w: [0.015, 0.015] },
  { name: 'Lago Trasimeno', pts: [[12.04, 43.16], [12.16, 43.12]], w: [0.06, 0.06] },
  { name: 'Lago di Bolsena', pts: [[11.92, 42.64], [11.95, 42.56]], w: [0.06, 0.06] },
  { name: 'Lago di Bracciano', pts: [[12.2, 42.13], [12.25, 42.1]], w: [0.04, 0.04] },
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
  { name: 'Tevere', w: 0.6, pts: [[12.1, 43.5], [12.3, 43.25], [12.38, 43.0], [12.4, 42.7], [12.55, 42.35], [12.5, 41.95], [12.26, 41.74]] },
  { name: 'Ombrone', w: 0.35, pts: [[11.45, 43.25], [11.3, 42.95], [11.05, 42.68]] },
  { name: 'Liri', w: 0.4, pts: [[13.4, 41.75], [13.7, 41.5], [13.77, 41.24]] },
  { name: 'Volturno', w: 0.5, pts: [[14.2, 41.75], [14.3, 41.35], [14.2, 41.1], [13.96, 41.02]] },
  { name: 'Pescara', w: 0.35, pts: [[13.85, 42.1], [14.0, 42.3], [14.21, 42.46]] },
  { name: 'Ofanto', w: 0.4, pts: [[15.15, 40.85], [15.6, 41.0], [15.9, 41.15], [16.15, 41.33]] },
  { name: 'Crati', w: 0.35, pts: [[16.28, 39.15], [16.25, 39.4], [16.4, 39.6], [16.52, 39.71]] },
  { name: 'Simeto', w: 0.35, pts: [[14.75, 37.85], [14.85, 37.6], [15.08, 37.4]] },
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
  // --- Italia centrale
  { id: 'siena', name: 'Siena', lon: 11.33, lat: 43.32, size: 2 },
  { id: 'arezzo', name: 'Arezzo', lon: 11.88, lat: 43.46, size: 1 },
  { id: 'perugia', name: 'Perugia', lon: 12.39, lat: 43.11, size: 2 },
  { id: 'foligno', name: 'Foligno', lon: 12.7, lat: 42.95, size: 1 },
  { id: 'spoleto', name: 'Spoleto', lon: 12.74, lat: 42.73, size: 1 },
  { id: 'orvieto', name: 'Orvieto', lon: 12.11, lat: 42.72, size: 1 },
  { id: 'viterbo', name: 'Viterbo', lon: 12.1, lat: 42.42, size: 1 },
  { id: 'grosseto', name: 'Grosseto', lon: 11.11, lat: 42.77, size: 1 },
  { id: 'sovana', name: 'Sovana', lon: 11.65, lat: 42.65, size: 1, kind: 'castle' },
  { id: 'roma', name: 'Roma', lon: 12.5, lat: 41.9, size: 3 },
  { id: 'tivoli', name: 'Tivoli', lon: 12.8, lat: 41.96, size: 1 },
  { id: 'tuscolo', name: 'Tuscolo', lon: 12.7, lat: 41.79, size: 1, kind: 'castle' },
  { id: 'anagni', name: 'Anagni', lon: 13.15, lat: 41.74, size: 1 },
  { id: 'terracina', name: 'Terracina', lon: 13.25, lat: 41.3, size: 1 },
  { id: 'ancona', name: 'Ancona', lon: 13.5, lat: 43.6, size: 2 },
  { id: 'fermo', name: 'Fermo', lon: 13.72, lat: 43.16, size: 1 },
  { id: 'ascoli', name: 'Ascoli', lon: 13.58, lat: 42.85, size: 1 },
  { id: 'civitella', name: 'Fortezza di Civitella', lon: 13.67, lat: 42.65, size: 2, kind: 'fortress' },
  // --- Regno di Sicilia: Abruzzo, Campania, Puglia, Calabria
  { id: 'chieti', name: 'Chieti', lon: 14.17, lat: 42.35, size: 1 },
  { id: 'sulmona', name: 'Sulmona', lon: 13.93, lat: 42.05, size: 1 },
  { id: 'montecassino', name: 'Montecassino', lon: 13.81, lat: 41.49, size: 1, kind: 'castle' },
  { id: 'gaeta', name: 'Gaeta', lon: 13.6, lat: 41.25, size: 1 },
  { id: 'capua', name: 'Capua', lon: 14.25, lat: 41.1, size: 2 },
  { id: 'benevento', name: 'Benevento', lon: 14.78, lat: 41.13, size: 2 },
  { id: 'napoli', name: 'Napoli', lon: 14.27, lat: 40.86, size: 3 },
  { id: 'amalfi', name: 'Amalfi', lon: 14.58, lat: 40.66, size: 1 },
  { id: 'salerno', name: 'Salerno', lon: 14.79, lat: 40.7, size: 2 },
  { id: 'melfi', name: 'Melfi', lon: 15.65, lat: 40.99, size: 1, kind: 'castle' },
  { id: 'foggia', name: 'Foggia', lon: 15.55, lat: 41.46, size: 1 },
  { id: 'trani', name: 'Trani', lon: 16.4, lat: 41.24, size: 1 },
  { id: 'bari', name: 'Bari', lon: 16.85, lat: 41.1, size: 2 },
  { id: 'matera', name: 'Matera', lon: 16.6, lat: 40.67, size: 1 },
  { id: 'taranto', name: 'Taranto', lon: 17.27, lat: 40.49, size: 2 },
  { id: 'brindisi', name: 'Brindisi', lon: 17.9, lat: 40.61, size: 1 },
  { id: 'lecce', name: 'Lecce', lon: 18.17, lat: 40.35, size: 1 },
  { id: 'otranto', name: 'Otranto', lon: 18.44, lat: 40.14, size: 1 },
  { id: 'rossano', name: 'Rossano', lon: 16.63, lat: 39.58, size: 1, kind: 'castle' },
  { id: 'cosenza', name: 'Cosenza', lon: 16.25, lat: 39.3, size: 1 },
  { id: 'catanzaro', name: 'Catanzaro', lon: 16.59, lat: 38.9, size: 1 },
  { id: 'reggio_calabria', name: 'Reggio di Calabria', lon: 15.69, lat: 38.1, size: 1 },
  // --- Sicilia
  { id: 'messina', name: 'Messina', lon: 15.53, lat: 38.18, size: 2 },
  { id: 'catania', name: 'Catania', lon: 15.07, lat: 37.51, size: 2 },
  { id: 'siracusa', name: 'Siracusa', lon: 15.25, lat: 37.08, size: 2 },
  { id: 'castrogiovanni', name: 'Castrogiovanni', lon: 14.28, lat: 37.57, size: 2, kind: 'fortress' },
  { id: 'agrigento', name: 'Agrigento', lon: 13.58, lat: 37.33, size: 1 },
  { id: 'palermo', name: 'Palermo', lon: 13.36, lat: 38.1, size: 3 },
  { id: 'cefalu', name: 'Cefalù', lon: 14.02, lat: 38.0, size: 1 },
  { id: 'trapani', name: 'Trapani', lon: 12.56, lat: 38.0, size: 1 },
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
  // Italia centrale (via Cassia, Flaminia, Salaria, Aurelia)
  ['firenze', 'siena'], ['firenze', 'arezzo'], ['arezzo', 'perugia'], ['perugia', 'foligno'], ['foligno', 'spoleto'],
  ['siena', 'grosseto'], ['siena', 'orvieto'], ['orvieto', 'viterbo'], ['viterbo', 'roma'], ['sovana', 'orvieto'], ['grosseto', 'sovana'],
  ['pisa', 'grosseto'], ['spoleto', 'roma'], ['roma', 'tivoli'], ['roma', 'tuscolo'], ['tuscolo', 'anagni'], ['roma', 'terracina'],
  ['rimini', 'ancona'], ['foligno', 'ancona'], ['ancona', 'fermo'], ['fermo', 'ascoli'], ['spoleto', 'ascoli'], ['ascoli', 'civitella'],
  // Regno di Sicilia (via Appia, Latina, Traiana, Popilia)
  ['civitella', 'chieti'], ['chieti', 'sulmona'], ['sulmona', 'tivoli'], ['anagni', 'montecassino'], ['montecassino', 'capua'],
  ['terracina', 'gaeta'], ['gaeta', 'capua'], ['capua', 'napoli'], ['napoli', 'salerno'], ['salerno', 'amalfi'], ['capua', 'benevento'],
  ['benevento', 'foggia'], ['benevento', 'melfi'], ['melfi', 'foggia'], ['chieti', 'foggia'], ['foggia', 'trani'], ['trani', 'bari'],
  ['bari', 'brindisi'], ['brindisi', 'lecce'], ['lecce', 'otranto'], ['bari', 'matera'], ['matera', 'taranto'], ['taranto', 'brindisi'],
  ['melfi', 'matera'], ['salerno', 'cosenza'], ['cosenza', 'rossano'], ['rossano', 'taranto'], ['cosenza', 'catanzaro'],
  ['catanzaro', 'reggio_calabria'], ['reggio_calabria', 'messina'],
  // Sicilia
  ['messina', 'catania'], ['catania', 'siracusa'], ['messina', 'cefalu'], ['cefalu', 'palermo'], ['palermo', 'trapani'],
  ['palermo', 'agrigento'], ['agrigento', 'castrogiovanni'], ['castrogiovanni', 'catania'], ['trapani', 'agrigento'],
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
  let water = null, depth = 0;
  if (lat >= SEAM_LAT && lon <= SEAM_LON) {
    // l'Italia settentrionale della prima mappa, invariata
    const lig = lerpTable(LIGURIAN, lon) + jit * 0.06;
    const adr = lerpTable(ADRIATIC, lat) + jit * 0.08;
    if (lat < lig && lon < 10.4) { water = 'sea'; depth = lig - lat; }
    if (!water && lat < 44.05 && lon < lerpTable(TUSCAN, lat) + jit * 0.05) { water = 'sea'; depth = (lerpTable(TUSCAN, lat) - lon) * KX; }
    if (lon > adr) { water = 'sea'; depth = Math.max(depth, (lon - adr) * KX); }
    else if (lat > 45.18 && lat < 45.58 && lon > adr - 0.2 + jit * 0.05) water = 'lagoon';
  } else if (lat >= SEAM_LAT) {
    // a est della prima mappa: alto Adriatico (stessa costa e stessi fondali di prima), Friuli e Dalmazia
    const adr = lerpTable(ADRIATIC, lat) + jit * 0.08;
    const dB = polyDist(lon, lat, [...BALKAN, BALKAN[0]]), inB = insidePoly(lon, lat, BALKAN);
    if (lon > adr && !(inB || dB < jit * 0.05)) { water = 'sea'; depth = Math.min((lon - adr) * KX, dB); }
  } else {
    const d = landDist(lon, lat) + jit * 0.05;
    if (d < 0) {
      water = 'sea'; depth = -d;
      // vicino alla prima mappa i fondali seguono le vecchie coste, senza scalini
      if (lon < 10.4 && lat > 43.3) depth = Math.min(depth, Math.max(0, lerpTable(LIGURIAN, lon) - lat), Math.max(0, (lerpTable(TUSCAN, lat) - lon) * KX));
      if (lat > 43.3 && lon > 12.5) depth = Math.min(depth, Math.max(0, (lon - lerpTable(ADRIATIC, lat)) * KX));
    }
    if (polyDist(lon, lat, STRAIT) < 0.045) { water = 'lagoon'; depth = 0; }
  }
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
  let e = 0.06 + 0.06 * fbm(x * 0.05, y * 0.05) + 0.035 * Math.max(0, 1 - x / OLD_W);
  // Alpi (nord e ovest)
  const a = Math.max((lat - lerpTable(ALPS_FOOT, lon)) / 0.38, (lerpTable(WEST_FOOT, lat) - lon) * KX / 0.28) + jit * 0.5;
  const r = 0.7 * ridged(x * 0.11, y * 0.11) + 0.3 * ridged(x * 0.33 + 9, y * 0.33, 3);
  e += smooth(-0.2, 1, a) * (0.3 + 0.55 * r) + Math.max(0, a - 1) * 0.12;
  // Appennino
  const dA = Math.min(polyDist(lon, lat, APENNINE), lat < 43.6 || lon > 12.9 ? polyDist(lon, lat, APENNINE_S) : Infinity) * (1 + jit * 0.6);
  e += (0.3 * Math.exp(-((dA / 0.16) ** 2)) + 0.2 * Math.exp(-((dA / 0.42) ** 2))) * (0.45 + 0.75 * r);
  if (lat < SEAM_LAT || lon > SEAM_LON) for (const R of RIDGES) {
    const dR = polyDist(lon, lat, R) * (1 + jit * 0.6);
    e += (0.32 * Math.exp(-((dR / 0.14) ** 2)) + 0.15 * Math.exp(-((dR / 0.35) ** 2))) * (0.45 + 0.75 * r);
  }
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

// ---------------------------------------------------------------- teatri
// Ogni campagna ha la sua mappa: la stessa logica (esagoni, terreni, strade, città),
// geografie diverse. Un teatro raccoglie tutto ciò che serve per generarla e disegnarla.
export const ITALIA = {
  id: 'italia', name: 'Campagna d\'Italia', campaign: CAMPAIGN, worldW: WORLD_W, worldH: WORLD_H, kx: KX,
  toGeo, fromGeo, sampleGeo, forestValue, wetValue, detailNoise,
  rivers: RIVERS, lakes: LAKES, cities: CITIES, roads: ROADS,
  // paludi: delta del Po, valli di Comacchio, Mincio, Paludi Pontine, Maremma [lon, lat, raggio]
  marshes: [[12.3, 44.95, 0.13], [12.1, 44.66, 0.1], [10.83, 45.15, 0.035], [13.0, 41.42, 0.12], [11.0, 42.72, 0.06]],
  realmsTitle: 'Regni d\'Italia, 1176',
  mapPx: 0.62, mapVersion: 4, cacheKey: 'campagna',
  loading: ['Si disegna la mappa d\'Italia…', 'Alpi, Appennino, il Po e le sue città'],
  seas: [['MARE ADRIATICO', 12.75, 44.6, 30], ['MAR LIGURE', 8.6, 43.95, 34], ['MARE ADRIATICO', 15.6, 42.9, 44],
    ['MAR TIRRENO', 12.3, 39.9, 56], ['MAR IONIO', 17.6, 38.2, 48], ['CANALE DI SICILIA', 12.6, 36.95, 26], ['STRETTO DI MESSINA', 16.15, 38.35, 14]],
  regions: [['A L P I', 9.7, 46.15, 40], ['A P P E N N I N O', 10.6, 44.3, 30], ['LOMBARDIA', 9.4, 45.3, 26], ['MARCA VERONESE', 11.5, 45.32, 22],
    ['ROMAGNA', 11.95, 44.2, 22], ['EMILIA', 10.6, 44.88, 24], ['TUSCIA', 10.9, 43.62, 28], ['PIEMONTE', 7.95, 44.95, 22], ['LIGURIA', 8.3, 44.32, 20],
    ['MARCA ANCONITANA', 13.25, 43.35, 22], ['DUCATO DI SPOLETO', 12.85, 42.85, 20], ['PATRIMONIO DI SAN PIETRO', 12.15, 42.2, 20], ['ABRUZZO', 13.95, 42.25, 24],
    ['TERRA DI LAVORO', 14.15, 41.3, 22], ['PRINCIPATO', 15.15, 40.55, 22], ['APULIA', 16.25, 41.05, 30], ['TERRA D\'OTRANTO', 17.8, 40.4, 20], ['BASILICATA', 16.1, 40.35, 22],
    ['CALABRIA', 16.4, 39.15, 30], ['SICILIA', 14.0, 37.45, 40], ['SARDEGNA', 9.05, 40.1, 34], ['CORSICA', 9.1, 42.2, 26], ['FRIULI', 13.2, 46.1, 22],
    ['ISTRIA', 13.95, 45.25, 20], ['DALMAZIA', 16.2, 44.0, 30], ['BOSNIA', 17.6, 44.5, 26], ['UNGHERIA', 17.2, 46.15, 28]],
  hideLakeLabels: ['Lugano'],
};
export const THEATRES = { italia: ITALIA, crociata: CROCIATA };
export const theatreOf = id => THEATRES[id] ?? ITALIA;

// fiume come spezzata in coordinate mondo, con meandri
export function riverPath(R, T = ITALIA) {
  const out = [];
  const n = makeNoise(T.campaign.seed + R.name.length * 13 + R.name.charCodeAt(0));
  const pts = R.pts.map(([lon, lat]) => T.fromGeo(lon, lat));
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
const cache = {};
function export_check_dupes(cities) {
  const seen = new Map();
  for (const c of cities) { const k = `${c.col},${c.row}`; if (seen.has(k)) throw new Error(`${c.name} e ${seen.get(k)} nello stesso esagono`); seen.set(k, c.name); }
}
export function generateCampaignMap(theatre = 'italia') {
  const T = typeof theatre === 'string' ? (THEATRES[theatre] ?? ITALIA) : theatre;
  if (cache[T.id]) return cache[T.id];
  const { cols, rows } = T.campaign, N = cols * rows;
  const detail = T.detailNoise;
  const idx = (c, r) => r * cols + c;
  const terrain = new Array(N), elev = new Array(N), river = new Array(N).fill(0), road = new Array(N).fill(0);
  const wooded = new Array(N).fill(false);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = center(c, r, 1), g = T.sampleGeo(p.x, p.y), i = idx(c, r);
    elev[i] = g.e;
    let t;
    if (g.water) t = g.water;
    else if (g.e > 0.7) t = 'peak';
    else if (g.e > 0.44) t = 'mountain';
    else if (g.e > 0.25) t = 'hill';
    else t = 'plain';
    const f = T.forestValue(p.x, p.y), dry = g.arid > 0.3;
    if (!dry && ((t === 'hill' && f > 0.5) || (t === 'mountain' && g.e < 0.56 && f > 0.45))) wooded[i] = true;
    if (!dry && ((t === 'plain' && f > 0.55) || (t === 'hill' && f > 0.62))) t = 'forest';
    if (t === 'plain' && g.arid > 0.6) t = 'desert';
    terrain[i] = t;
  }
  // fiumi
  const rivers = T.rivers.map(R => ({ name: R.name, w: R.w, path: riverPath(R, T) }));
  for (const R of rivers) for (const p of R.path) {
    const h = pixelToHex(p.x, p.y, 1);
    if (h.col < 0 || h.row < 0 || h.col >= cols || h.row >= rows) continue;
    const i = idx(h.col, h.row);
    if (['sea', 'lake', 'lagoon'].includes(terrain[i])) continue;
    river[i] = Math.max(river[i], R.w);
    if (terrain[i] === 'desert') terrain[i] = 'plain'; // le rive dei fiumi sono verdi anche nel deserto
  }
  // paludi: delta del Po, valli di Comacchio, rive basse e umide
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r);
    if (terrain[i] !== 'plain' && terrain[i] !== 'forest') continue;
    const p = center(c, r, 1), { lon, lat } = T.toGeo(p.x, p.y);
    const delta = T.marshes.some(([mlon, mlat, rad]) => Math.hypot((lon - mlon) * T.kx, lat - mlat) < rad);
    const nearRiver = neighbors(c, r, cols, rows).some(n => river[idx(n.col, n.row)]) || river[i];
    if (delta || (elev[i] < 0.085 && nearRiver && T.wetValue(p.x, p.y) > 0.64)) terrain[i] = 'marsh';
  }
  // città
  const cities = T.cities.map(C => { const q = T.fromGeo(C.lon, C.lat); return { ...C, kind: C.kind ?? 'city', ...pixelToHex(q.x, q.y, 1) }; });
  export_check_dupes(cities);
  for (const C of cities) { const i = idx(C.col, C.row); terrain[i] = C.kind; wooded[i] = false; }
  // campi coltivati attorno alle città
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = idx(c, r);
    if (terrain[i] !== 'plain' && terrain[i] !== 'forest' && !(terrain[i] === 'hill' && !wooded[i])) continue;
    const d = Math.min(...cities.map(C => distance(C, { col: c, row: r }) - (C.kind !== 'city' ? 2 : C.size)));
    const p = center(c, r, 1);
    if (d <= 0.6 + detail.noise(p.x * 0.4, p.y * 0.4) * 1.8 + (road[i] ? 0.5 : 0) && terrain[i] !== 'hill') terrain[i] = 'farmland';
    else if (terrain[i] === 'forest' && d <= 0) terrain[i] = 'plain';
  }
  // strade: percorso minimo tra coppie di città (riusa le strade già tracciate)
  const roadCost = i => {
    const t = terrain[i];
    if (t === 'sea' || t === 'lake') return Infinity;
    let k = { plain: 1, farmland: 1, city: 1, castle: 1.2, fortress: 1.2, forest: 2, marsh: 4, hill: 2.4, mountain: 5, peak: 40, lagoon: 6, desert: 1.6 }[t] ?? 1;
    if (river[i]) k += 2.5;
    return road[i] ? Math.min(k, 0.6) : k;
  };
  const byId = Object.fromEntries(cities.map(C => [C.id, C]));
  const roads = [];
  for (const [a, b] of T.roads) {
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
    if (detail.noise(c * 7.7, r * 3.3) > (road[i] ? 0.8 : 0.9)) villages.push({ col: c, row: r, name: null });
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
    if (detail.noise(c * 5.1 + 3, r * 4.3) > 0.62) towers.push({ col: c, row: r, coast });
  }
  for (const T of towers) villages.splice(0, villages.length, ...villages.filter(v => v.col !== T.col || v.row !== T.row));
  cache[T.id] = { theatre: T.id, cols, rows, terrain, elev, river, road, wooded, rivers, roads, cities, villages, towers };
  return cache[T.id];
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
  if (!roadBoth && kitOf(heroId) === 'gattamelata' && info.rough) k = Math.max(1, k - 1);
  // guado (il ponte della strada evita il costo, ma non le piene)
  if (map.river[ib] && !map.river[ia]) k += roadBoth ? (mods?.river ?? 0) / 2 : RIVER_CROSS_COST + (mods?.river ?? 0);
  if (mods) { const extra = t === 'mountain' ? mods.mountain : t === 'hill' ? mods.hill : 0; k += roadBoth ? extra / 2 : extra; }
  return k;
}
export function movePointsFor(heroId) { return CAMPAIGN.mpPerDay + (kitOf(heroId) === 'bande_nere' ? 1 : 0); }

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

export function campaignDate(day, theatre = 'italia') {
  const [y, m, d] = (THEATRES[theatre] ?? ITALIA).campaign.startDate;
  const dt = new Date(Date.UTC(y, m, d + day - 1));
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  return `${dt.getUTCDate()} ${MESI[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}
