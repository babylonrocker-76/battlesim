// ============================================================================
//  MAPPA DELLA PRIMA CROCIATA — dal Bosforo al Nilo, 1097
// ----------------------------------------------------------------------------
//  Geografia reale approssimata (longitudine/latitudine) delle terre toccate
//  dalla prima crociata: Tracia, Anatolia, Cilicia, Siria, Libano, Palestina,
//  l'alto Eufrate e il delta del Nilo. Stessa logica della mappa d'Italia
//  (shared/campaignMap.js): esagoni, terreni, fiumi, strade e città generati in
//  modo deterministico da server e browser.
//
//  Per estendere:
//   - nuove città/castelli    -> CITIES
//   - nuove strade            -> ROADS (coppie di città)
//   - nuovi fiumi e laghi     -> RIVERS, LAKES
//   - rilievi                 -> RIDGES, HILLS
// ============================================================================
import { makeNoise } from './noise.js';
import { polyDistK, segDist, smooth, insidePoly, makeFrame } from './geo.js';

// Esagoni grandi come quelli d'Italia (circa 9 km): 150 × 165, dal Mar Nero (42,1° N) al Cairo (29,8° N)
const COLS = 150, ROWS = 165, LAT0 = 42.1, LAT1 = 29.8, LON0 = 26.0;
const KX = 0.81; // cos(36°)
const WORLD_H0 = 1.5 * (ROWS - 1) + 2, WORLD_W0 = Math.sqrt(3) * (COLS + 0.5);
export const CRUSADE = {
  cols: COLS, rows: ROWS,
  lon0: LON0, lon1: LON0 + WORLD_W0 * ((LAT0 - LAT1) / WORLD_H0) / KX,
  lat0: LAT0, lat1: LAT1,
  seed: 1097,
  mpPerDay: 6,
  startDate: [1097, 4, 1], // 1 maggio 1097: i principi sono passati in Asia, Nicea è vicina
};
const frame = makeFrame(CRUSADE);
const { toGeo, fromGeo } = frame;
const polyDist = (lon, lat, pts) => polyDistK(lon, lat, pts, KX);

// ---------------------------------------------------------------- mari (poligoni delle acque) e isole
const BLACK_SEA = [[27.6, 43], [28.0, 42.1], [28.05, 41.75], [28.3, 41.5], [28.7, 41.3], [29.08, 41.24], [29.25, 41.23], [29.9, 41.16],
  [30.65, 41.12], [31.45, 41.28], [31.8, 41.45], [32.4, 41.75], [33.0, 41.9], [33.77, 41.98], [34.6, 41.96], [35.15, 42.05], [35.2, 41.8],
  [35.95, 41.73], [36.33, 41.3], [36.95, 41.35], [37.28, 41.13], [37.88, 40.98], [38.39, 40.92], [38.8, 41.02], [39.72, 41.0], [40.52, 41.03],
  [41.4, 41.45], [41.6, 41.65], [42.5, 41.6], [42.5, 43]];
const MARMARA = [[29.0, 41.02], [28.6, 40.97], [28.25, 41.05], [27.95, 41.0], [27.5, 40.96], [27.25, 40.75], [26.95, 40.6], [26.68, 40.4],
  [27.0, 40.38], [27.5, 40.42], [27.75, 40.55], [27.95, 40.55], [27.98, 40.38], [28.4, 40.4], [28.9, 40.38], [29.1, 40.42], [28.95, 40.55],
  [29.1, 40.65], [29.5, 40.72], [29.9, 40.75], [29.5, 40.8], [29.2, 40.87], [29.05, 40.97]];
const MED = [[25.0, 40.9], [26.05, 40.72], [26.55, 40.62], [26.7, 40.57], [26.4, 40.4], [26.2, 40.1], [26.15, 40.03], [26.2, 39.95],
  [26.1, 39.5], [26.6, 39.55], [26.95, 39.55], [26.7, 39.3], [26.88, 39.07], [26.93, 38.93], [26.75, 38.67], [27.0, 38.5], [27.12, 38.42],
  [26.75, 38.45], [26.5, 38.65], [26.35, 38.35], [26.3, 38.3], [26.65, 38.2], [26.9, 38.05], [27.25, 37.86], [27.2, 37.6], [27.25, 37.4],
  [27.5, 37.2], [27.25, 37.0], [27.6, 37.05], [28.2, 37.0], [27.75, 36.75], [28.1, 36.7], [28.27, 36.82], [28.6, 36.75], [29.1, 36.62],
  [29.64, 36.2], [30.15, 36.3], [30.45, 36.45], [30.6, 36.8], [30.75, 36.88], [31.4, 36.75], [32.0, 36.55], [32.4, 36.25], [32.83, 36.02],
  [33.3, 36.1], [33.93, 36.3], [34.2, 36.5], [34.63, 36.78], [34.95, 36.85], [35.38, 36.57], [35.6, 36.65], [35.8, 36.7], [36.2, 36.8],
  [36.17, 36.58], [35.95, 36.3], [35.92, 36.05], [35.8, 35.85], [35.73, 35.55], [35.92, 35.36], [35.95, 35.18], [35.88, 34.89],
  [35.82, 34.45], [35.64, 34.12], [35.5, 33.9], [35.37, 33.56], [35.2, 33.27], [35.07, 32.93], [34.96, 32.83], [34.89, 32.5],
  [34.75, 32.05], [34.55, 31.67], [34.45, 31.5], [34.2, 31.32], [33.8, 31.13], [33.0, 31.12], [32.55, 31.08], [32.3, 31.27],
  [31.85, 31.52], [31.0, 31.6], [30.35, 31.47], [30.07, 31.32], [29.9, 31.2], [29.0, 30.85], [28.0, 31.0], [27.2, 31.35], [26.0, 31.55], [25.0, 31.6]];
const SEAS = [BLACK_SEA, MARMARA, MED];
const ISLANDS = [
  [[25.85, 39.2], [26.1, 39.38], [26.4, 39.35], [26.6, 39.05], [26.3, 38.97], [25.85, 39.0]],                      // Lesbo
  [[25.85, 38.6], [26.15, 38.55], [26.15, 38.25], [25.95, 38.17], [25.85, 38.35]],                                // Chio
  [[26.55, 37.8], [27.05, 37.78], [26.95, 37.65], [26.6, 37.66]],                                                 // Samo
  [[26.95, 36.9], [27.35, 36.92], [27.15, 36.75]],                                                                // Coo
  [[27.72, 36.43], [28.23, 36.45], [28.2, 36.3], [27.95, 35.9], [27.7, 36.12]],                                   // Rodi
  [[32.27, 35.1], [32.45, 35.05], [32.6, 35.18], [32.9, 35.18], [33.4, 35.35], [34.08, 35.47], [34.6, 35.7], [34.55, 35.6],
    [34.0, 35.3], [34.0, 35.0], [33.9, 34.95], [33.6, 34.82], [33.0, 34.63], [32.75, 34.65], [32.4, 34.75], [32.3, 34.95]], // Cipro
  [[25.0, 35.35], [25.75, 35.33], [26.3, 35.28], [26.25, 35.0], [25.5, 34.95], [25.0, 35.0]],                     // Creta
];
// il Bosforo si traghetta (acque basse, come una laguna); i Dardanelli no
const BOSPHORUS = [[29.08, 41.22], [29.04, 41.1], [29.0, 41.02]];
const DARDANELLES = [[26.15, 40.03], [26.4, 40.2], [26.68, 40.4]];
// il delta del Nilo e la valle: verdi in mezzo al deserto
const DELTA = [[31.25, 30.0], [29.95, 31.25], [30.3, 31.47], [31.0, 31.6], [31.85, 31.52], [32.25, 31.25]];
const NILE_VALLEY = [[31.25, 30.05], [31.25, 29.6]];
// costa del Levante (per l'aridità che cresce verso l'interno)
const LEVANT = [[36.2, 36.8], [35.9, 36.05], [35.73, 35.55], [35.88, 34.89], [35.5, 33.9], [35.07, 32.93], [34.75, 32.05], [34.45, 31.5], [33.8, 31.13]];

// ---------------------------------------------------------------- rilievi
// catene: spezzata [lon,lat] e altezza relativa
const RIDGES = [
  { h: 1.25, pts: [[29.3, 36.55], [29.9, 36.9], [30.4, 37.25], [31.0, 37.3], [31.6, 37.15], [32.2, 36.95], [32.8, 36.85], [33.4, 36.95], [34.0, 37.1], [34.55, 37.2]] }, // Tauro
  { h: 1.2, pts: [[34.95, 37.45], [35.3, 37.7], [35.7, 37.95], [36.2, 38.15], [36.8, 38.2], [37.5, 38.15], [38.2, 38.3], [38.9, 38.45], [39.6, 38.55], [40.4, 38.5], [41.2, 38.55], [41.96, 38.6]] }, // Antitauro e Tauro armeno
  { h: 1.0, pts: [[35.6, 38.1], [36.0, 38.6], [36.6, 39.1], [37.3, 39.5]] },
  { h: 1.0, pts: [[30.2, 40.85], [31.2, 41.0], [32.2, 41.3], [33.2, 41.5], [34.3, 41.45], [35.2, 41.2], [36.2, 40.85], [37.2, 40.65], [38.2, 40.6], [39.2, 40.55], [40.2, 40.65], [41.2, 40.9], [41.96, 41.1]] }, // monti del Ponto
  { h: 0.7, pts: [[31.0, 38.6], [31.5, 38.1], [31.8, 37.85]] },                     // Sultan Dağ
  { h: 0.9, pts: [[36.05, 36.3], [36.25, 36.6], [36.45, 36.95], [36.6, 37.3]] },    // Amano
  { h: 0.75, pts: [[36.05, 35.85], [36.15, 35.4], [36.2, 34.95]] },                 // Jebel Ansariya
  { h: 1.15, pts: [[36.25, 34.6], [36.0, 34.25], [35.8, 33.9], [35.6, 33.5], [35.45, 33.25]] }, // Libano
  { h: 1.0, pts: [[36.7, 34.35], [36.4, 33.95], [36.05, 33.6], [35.85, 33.4]] },    // Antilibano ed Ermon
];
// rilievi isolati: [lon, lat, raggio, altezza]
const HILLS = [
  [29.2, 40.07, 0.12, 0.5],   // Olimpo di Bitinia
  [28.0, 38.3, 0.4, 0.16], [28.8, 39.3, 0.5, 0.2], [30.0, 39.9, 0.4, 0.14], // alture d'Asia
  [35.45, 38.53, 0.12, 0.62], // monte Argeo (Erciyes)
  [34.17, 38.13, 0.1, 0.45],  // Hasan Dağ
  [36.85, 36.3, 0.2, 0.14],   // Jebel Sem'an
  [36.55, 35.65, 0.15, 0.17], // Jebel Zawiya
  [35.35, 32.95, 0.2, 0.25],  // colline di Galilea
  [35.25, 32.25, 0.25, 0.24], // Samaria
  [35.15, 31.62, 0.3, 0.32],  // monti di Giudea
  [35.05, 32.7, 0.08, 0.25],  // Carmelo
  [35.75, 31.6, 0.4, 0.24], [35.9, 32.4, 0.3, 0.2], // altopiano di Transgiordania
  [36.6, 32.65, 0.3, 0.25],   // Hauran
  [41.0, 37.35, 0.6, 0.2],    // Tur Abdin
  [39.8, 37.7, 0.3, 0.24],    // Karacadağ
  [33.9, 30.4, 0.6, 0.2],     // altopiano del Sinai
];
export const LAKES = [
  { name: 'Lago Ascanio', pts: [[29.35, 40.45], [29.6, 40.43]], w: [0.045, 0.045] },
  { name: 'Lago Apolloniade', pts: [[28.4, 40.18], [28.62, 40.15]], w: [0.035, 0.035] },
  { name: 'Lago Tatta', pts: [[33.22, 39.0], [33.45, 38.62]], w: [0.1, 0.09] },
  { name: 'Lago Caralis', pts: [[31.45, 37.85], [31.6, 37.6]], w: [0.06, 0.06] },
  { name: 'Lago di Egirdir', pts: [[30.82, 38.1], [30.88, 37.8]], w: [0.035, 0.03] },
  { name: 'Lago di Burdur', pts: [[30.1, 37.78], [30.25, 37.7]], w: [0.03, 0.03] },
  { name: 'Lago di Antiochia', pts: [[36.3, 36.36], [36.42, 36.31]], w: [0.045, 0.045] },
  { name: 'Mare di Galilea', pts: [[35.6, 32.88], [35.62, 32.72]], w: [0.045, 0.04] },
  { name: 'Mar Morto', pts: [[35.53, 31.75], [35.5, 31.45], [35.45, 31.1]], w: [0.07, 0.06] },
];
export const RIVERS = [
  { name: 'Sangario', w: 0.55, pts: [[30.6, 39.3], [31.5, 39.4], [32.0, 39.6], [31.6, 40.0], [30.9, 40.2], [30.4, 40.5], [30.4, 40.8], [30.65, 41.12]] },
  { name: 'Halys', w: 0.6, pts: [[38.0, 39.8], [37.0, 39.75], [36.0, 39.0], [35.0, 38.8], [34.2, 39.0], [33.6, 39.6], [33.5, 40.3], [34.0, 40.8], [35.0, 41.1], [35.95, 41.72]] },
  { name: 'Iris', w: 0.4, pts: [[37.8, 40.3], [37.0, 40.35], [36.55, 40.35], [35.85, 40.65], [36.1, 41.0], [36.95, 41.35]] },
  { name: 'Meandro', w: 0.45, pts: [[29.8, 38.1], [29.0, 37.95], [28.3, 37.9], [27.6, 37.85], [27.25, 37.55]] },
  { name: 'Ermo', w: 0.4, pts: [[29.4, 38.8], [28.6, 38.55], [27.8, 38.55], [27.2, 38.6], [26.95, 38.62]] },
  { name: 'Calicadno', w: 0.35, pts: [[32.5, 36.9], [33.5, 36.7], [33.95, 36.35]] },
  { name: 'Saro', w: 0.45, pts: [[36.0, 38.4], [35.6, 37.8], [35.33, 37.0], [35.2, 36.75]] },
  { name: 'Piramo', w: 0.45, pts: [[37.0, 37.9], [36.4, 37.5], [36.0, 37.1], [35.8, 36.75]] },
  { name: 'Oronte', w: 0.5, pts: [[36.35, 34.35], [36.5, 34.8], [36.7, 35.2], [36.65, 35.4], [36.5, 35.7], [36.4, 36.0], [36.4, 36.25], [36.16, 36.18], [35.95, 36.07]] },
  { name: 'Litani', w: 0.3, pts: [[36.1, 33.9], [35.8, 33.45], [35.25, 33.33]] },
  { name: 'Giordano', w: 0.4, pts: [[35.62, 33.2], [35.62, 32.92], [35.57, 32.7], [35.55, 32.3], [35.55, 31.78]] },
  { name: 'Eufrate', w: 1, pts: [[40.2, 39.3], [39.5, 39.0], [38.9, 38.75], [38.5, 38.4], [38.4, 38.0], [38.3, 37.6], [38.1, 37.3], [38.0, 36.9], [38.0, 36.6], [38.2, 36.2], [38.5, 36.05], [39.0, 35.95], [39.6, 35.75], [40.15, 35.35], [40.5, 34.95], [40.9, 34.6], [41.3, 34.4], [41.96, 34.3]] },
  { name: 'Balikh', w: 0.3, pts: [[39.03, 36.86], [39.05, 36.3], [39.0, 35.95]] },
  { name: 'Khabur', w: 0.35, pts: [[40.0, 36.85], [40.75, 36.4], [40.5, 35.9], [40.4, 35.2]] },
  { name: 'Tigri', w: 0.8, pts: [[39.8, 38.4], [40.3, 37.9], [40.9, 37.75], [41.5, 37.45], [41.96, 37.2]] },
  { name: 'Quwaiq', w: 0.25, pts: [[37.2, 36.6], [37.15, 36.2], [37.05, 35.9]] },
  { name: 'Barada', w: 0.25, pts: [[36.0, 33.7], [36.3, 33.52], [36.55, 33.48]] },
  { name: 'Nilo di Rosetta', w: 0.9, pts: [[31.25, 29.8], [31.22, 30.1], [31.0, 30.5], [30.6, 31.0], [30.4, 31.42]] },
  { name: 'Nilo di Damietta', w: 0.8, pts: [[31.22, 30.1], [31.3, 30.6], [31.6, 31.1], [31.82, 31.48]] },
];

// città, castelli e fortezze del 1097: size 3 = grande, 2 = media, 1 = piccola
export const CITIES = [
  // Tracia e Bitinia
  { id: 'costantinopoli', name: 'Costantinopoli', lon: 28.97, lat: 41.01, size: 3 },
  { id: 'adrianopoli', name: 'Adrianopoli', lon: 26.56, lat: 41.68, size: 2 },
  { id: 'rodosto', name: 'Rodosto', lon: 27.5, lat: 40.98, size: 1 },
  { id: 'selimbria', name: 'Selimbria', lon: 28.25, lat: 41.08, size: 1 },
  { id: 'pelecano', name: 'Pelecano', lon: 29.4, lat: 40.82, size: 1, kind: 'castle' },
  { id: 'civetot', name: 'Civetot', lon: 29.27, lat: 40.62, size: 1, kind: 'castle' },
  { id: 'nicomedia', name: 'Nicomedia', lon: 29.92, lat: 40.77, size: 2 },
  { id: 'heraclea_pontica', name: 'Eraclea Pontica', lon: 31.42, lat: 41.28, size: 1 },
  { id: 'nicea', name: 'Nicea', lon: 29.72, lat: 40.43, size: 3 },
  { id: 'prusa', name: 'Prusa', lon: 29.06, lat: 40.19, size: 1 },
  { id: 'cizico', name: 'Cizico', lon: 27.88, lat: 40.38, size: 1 },
  { id: 'abido', name: 'Abido', lon: 26.4, lat: 40.15, size: 1, kind: 'castle' },
  // Asia e Frigia
  { id: 'pergamo', name: 'Pergamo', lon: 27.18, lat: 39.12, size: 1 },
  { id: 'smirne', name: 'Smirne', lon: 27.14, lat: 38.42, size: 2 },
  { id: 'efeso', name: 'Efeso', lon: 27.34, lat: 37.94, size: 1 },
  { id: 'sardi', name: 'Sardi', lon: 28.04, lat: 38.49, size: 1 },
  { id: 'filadelfia', name: 'Filadelfia', lon: 28.52, lat: 38.35, size: 1 },
  { id: 'laodicea', name: 'Laodicea', lon: 29.1, lat: 37.83, size: 1 },
  { id: 'attalia', name: 'Attalia', lon: 30.7, lat: 36.9, size: 2 },
  { id: 'dorileo', name: 'Dorileo', lon: 30.52, lat: 39.78, size: 1, kind: 'castle' },
  { id: 'cotieo', name: 'Cotieo', lon: 29.98, lat: 39.42, size: 1 },
  { id: 'amorio', name: 'Amorio', lon: 31.3, lat: 39.02, size: 1 },
  { id: 'filomelio', name: 'Filomelio', lon: 31.41, lat: 38.36, size: 1 },
  { id: 'iconio', name: 'Iconio', lon: 32.49, lat: 37.87, size: 3 },
  { id: 'eraclea', name: 'Eraclea', lon: 34.05, lat: 37.51, size: 1 },
  { id: 'archelaide', name: 'Archelaide', lon: 34.03, lat: 38.37, size: 1 },
  { id: 'ancira', name: 'Ancira', lon: 32.86, lat: 39.93, size: 2 },
  { id: 'gangra', name: 'Gangra', lon: 33.62, lat: 40.6, size: 1, kind: 'castle' },
  { id: 'castamone', name: 'Castamone', lon: 33.78, lat: 41.38, size: 1 },
  // Ponto e Cappadocia
  { id: 'sinope', name: 'Sinope', lon: 35.1, lat: 41.98, size: 1 },
  { id: 'amiso', name: 'Amiso', lon: 36.3, lat: 41.25, size: 1 },
  { id: 'amasea', name: 'Amasea', lon: 35.83, lat: 40.65, size: 2 },
  { id: 'neocesarea', name: 'Neocesarea', lon: 36.96, lat: 40.59, size: 1, kind: 'fortress' },
  { id: 'trebisonda', name: 'Trebisonda', lon: 39.72, lat: 40.97, size: 2 },
  { id: 'sebastea', name: 'Sebastea', lon: 37.02, lat: 39.75, size: 2 },
  { id: 'cesarea', name: 'Cesarea di Cappadocia', lon: 35.48, lat: 38.73, size: 2 },
  { id: 'coxon', name: 'Coxon', lon: 36.5, lat: 38.03, size: 1 },
  { id: 'melitene', name: 'Melitene', lon: 38.31, lat: 38.35, size: 2 },
  // Cilicia
  { id: 'tarso', name: 'Tarso', lon: 34.9, lat: 36.92, size: 2 },
  { id: 'lampron', name: 'Lampron', lon: 34.6, lat: 37.33, size: 1, kind: 'castle' },
  { id: 'seleucia', name: 'Seleucia', lon: 33.93, lat: 36.4, size: 1, kind: 'castle' },
  { id: 'adana', name: 'Adana', lon: 35.32, lat: 37.0, size: 1 },
  { id: 'mamistra', name: 'Mamistra', lon: 35.63, lat: 36.96, size: 1 },
  { id: 'sis', name: 'Sis', lon: 35.81, lat: 37.45, size: 1, kind: 'castle' },
  { id: 'vahka', name: 'Vahka', lon: 35.91, lat: 37.82, size: 1, kind: 'castle' },
  // Eufrate e Mesopotamia
  { id: 'marash', name: 'Marash', lon: 36.93, lat: 37.58, size: 1 },
  { id: 'edessa', name: 'Edessa', lon: 38.79, lat: 37.16, size: 3 },
  { id: 'samosata', name: 'Samosata', lon: 38.5, lat: 37.53, size: 1, kind: 'castle' },
  { id: 'turbessel', name: 'Turbessel', lon: 37.83, lat: 36.88, size: 1, kind: 'castle' },
  { id: 'bira', name: 'Bira', lon: 37.99, lat: 37.04, size: 1, kind: 'castle' },
  { id: 'harran', name: 'Harran', lon: 39.03, lat: 36.86, size: 2 },
  { id: 'raqqa', name: 'Raqqa', lon: 39.01, lat: 35.95, size: 1 },
  { id: 'qalat_jabar', name: 'Qal\'at Ja\'bar', lon: 38.48, lat: 35.9, size: 1, kind: 'castle' },
  { id: 'amida', name: 'Amida', lon: 40.23, lat: 37.91, size: 2 },
  { id: 'mardin', name: 'Mardin', lon: 40.73, lat: 37.31, size: 1, kind: 'fortress' },
  // Siria del nord
  { id: 'antiochia', name: 'Antiochia', lon: 36.16, lat: 36.2, size: 3 },
  { id: 'san_simeone', name: 'San Simeone', lon: 35.93, lat: 36.12, size: 1 },
  { id: 'alessandretta', name: 'Alessandretta', lon: 36.17, lat: 36.59, size: 1 },
  { id: 'artah', name: 'Artah', lon: 36.55, lat: 36.17, size: 1, kind: 'castle' },
  { id: 'azaz', name: 'Azaz', lon: 37.04, lat: 36.59, size: 1, kind: 'castle' },
  { id: 'atharib', name: 'Atharib', lon: 36.83, lat: 36.13, size: 1, kind: 'castle' },
  { id: 'aleppo', name: 'Aleppo', lon: 37.16, lat: 36.2, size: 3 },
  { id: 'latakia', name: 'Laodicea di Siria', lon: 35.78, lat: 35.52, size: 2 },
  { id: 'maarat', name: 'Ma\'arrat', lon: 36.68, lat: 35.65, size: 1 },
  { id: 'apamea', name: 'Apamea', lon: 36.4, lat: 35.42, size: 1, kind: 'castle' },
  { id: 'shaizar', name: 'Shaizar', lon: 36.57, lat: 35.27, size: 1, kind: 'castle' },
  { id: 'hama', name: 'Hama', lon: 36.75, lat: 35.13, size: 2 },
  { id: 'homs', name: 'Homs', lon: 36.72, lat: 34.73, size: 2 },
  { id: 'krak', name: 'Hisn al-Akrad', lon: 36.29, lat: 34.76, size: 2, kind: 'fortress' },
  // costa del Libano
  { id: 'jableh', name: 'Gabala', lon: 35.93, lat: 35.36, size: 1 },
  { id: 'tortosa', name: 'Tortosa', lon: 35.88, lat: 34.89, size: 1 },
  { id: 'arqa', name: 'Arqa', lon: 36.05, lat: 34.53, size: 1, kind: 'castle' },
  { id: 'tripoli', name: 'Tripoli', lon: 35.84, lat: 34.43, size: 2 },
  { id: 'beirut', name: 'Beirut', lon: 35.5, lat: 33.89, size: 1 },
  { id: 'sidone', name: 'Sidone', lon: 35.37, lat: 33.56, size: 1 },
  { id: 'tiro', name: 'Tiro', lon: 35.2, lat: 33.27, size: 2, kind: 'fortress' },
  { id: 'baalbek', name: 'Baalbek', lon: 36.2, lat: 34.0, size: 1 },
  { id: 'damasco', name: 'Damasco', lon: 36.29, lat: 33.51, size: 3 },
  { id: 'banias', name: 'Banias', lon: 35.69, lat: 33.25, size: 1, kind: 'castle' },
  { id: 'bosra', name: 'Bosra', lon: 36.48, lat: 32.52, size: 1 },
  // Palestina
  { id: 'acri', name: 'Acri', lon: 35.07, lat: 32.92, size: 2 },
  { id: 'tiberiade', name: 'Tiberiade', lon: 35.53, lat: 32.79, size: 1 },
  { id: 'cesarea_marittima', name: 'Cesarea Marittima', lon: 34.89, lat: 32.5, size: 1 },
  { id: 'nablus', name: 'Nablus', lon: 35.26, lat: 32.22, size: 1 },
  { id: 'arsuf', name: 'Arsuf', lon: 34.81, lat: 32.2, size: 1, kind: 'castle' },
  { id: 'giaffa', name: 'Giaffa', lon: 34.75, lat: 32.03, size: 1 },
  { id: 'ramla', name: 'Ramla', lon: 34.9, lat: 31.92, size: 1 },
  { id: 'gerusalemme', name: 'Gerusalemme', lon: 35.23, lat: 31.78, size: 3 },
  { id: 'hebron', name: 'Hebron', lon: 35.1, lat: 31.53, size: 1 },
  { id: 'ascalona', name: 'Ascalona', lon: 34.57, lat: 31.67, size: 2, kind: 'fortress' },
  { id: 'gaza', name: 'Gaza', lon: 34.45, lat: 31.48, size: 1 },
  // Egitto
  { id: 'el_arish', name: 'al-Arish', lon: 33.8, lat: 31.08, size: 1, kind: 'castle' },
  { id: 'farama', name: 'al-Farama', lon: 32.55, lat: 31.03, size: 1 },
  { id: 'damietta', name: 'Damietta', lon: 31.81, lat: 31.4, size: 2 },
  { id: 'alessandria', name: 'Alessandria', lon: 29.92, lat: 31.17, size: 3 },
  { id: 'bilbeis', name: 'Bilbeis', lon: 31.56, lat: 30.42, size: 1 },
  { id: 'il_cairo', name: 'Il Cairo', lon: 31.24, lat: 30.05, size: 3 },
];
export const ROADS = [
  // Tracia e Bitinia (il Bosforo si traghetta)
  ['adrianopoli', 'rodosto'], ['adrianopoli', 'selimbria'], ['rodosto', 'selimbria'], ['selimbria', 'costantinopoli'],
  ['costantinopoli', 'pelecano'], ['pelecano', 'nicomedia'], ['pelecano', 'civetot'], ['civetot', 'nicea'], ['nicomedia', 'nicea'],
  ['nicomedia', 'heraclea_pontica'], ['nicea', 'prusa'], ['prusa', 'cizico'], ['cizico', 'abido'], ['abido', 'pergamo'],
  // Asia: la costa e le vie della Frigia
  ['pergamo', 'smirne'], ['smirne', 'efeso'], ['smirne', 'sardi'], ['sardi', 'filadelfia'], ['filadelfia', 'laodicea'], ['efeso', 'laodicea'],
  ['laodicea', 'attalia'], ['prusa', 'cotieo'], ['nicea', 'dorileo'], ['cotieo', 'dorileo'], ['dorileo', 'amorio'], ['dorileo', 'filomelio'],
  ['filomelio', 'iconio'], ['filomelio', 'laodicea'], ['amorio', 'ancira'], ['iconio', 'eraclea'], ['iconio', 'archelaide'],
  ['ancira', 'archelaide'], ['ancira', 'gangra'], ['gangra', 'castamone'], ['castamone', 'sinope'], ['heraclea_pontica', 'castamone'],
  // Cappadocia e Ponto
  ['archelaide', 'cesarea'], ['eraclea', 'cesarea'], ['cesarea', 'sebastea'], ['sebastea', 'amasea'], ['amasea', 'gangra'], ['amasea', 'neocesarea'],
  ['amasea', 'amiso'], ['amiso', 'sinope'], ['neocesarea', 'trebisonda'], ['sebastea', 'melitene'], ['cesarea', 'coxon'], ['coxon', 'marash'],
  // Cilicia (Porte Cilicie e Porte Siriache)
  ['eraclea', 'tarso'], ['lampron', 'tarso'], ['tarso', 'seleucia'], ['seleucia', 'attalia'], ['tarso', 'adana'], ['adana', 'mamistra'],
  ['mamistra', 'sis'], ['sis', 'vahka'], ['vahka', 'coxon'], ['mamistra', 'alessandretta'], ['alessandretta', 'antiochia'],
  // l'Eufrate
  ['marash', 'turbessel'], ['marash', 'azaz'], ['turbessel', 'bira'], ['bira', 'edessa'], ['edessa', 'samosata'], ['samosata', 'melitene'],
  ['edessa', 'harran'], ['harran', 'raqqa'], ['raqqa', 'qalat_jabar'], ['qalat_jabar', 'aleppo'], ['turbessel', 'aleppo'],
  ['edessa', 'mardin'], ['mardin', 'amida'], ['amida', 'melitene'],
  // Siria
  ['azaz', 'aleppo'], ['azaz', 'artah'], ['artah', 'antiochia'], ['antiochia', 'san_simeone'], ['aleppo', 'atharib'], ['atharib', 'antiochia'],
  ['antiochia', 'latakia'], ['aleppo', 'maarat'], ['maarat', 'apamea'], ['maarat', 'shaizar'], ['apamea', 'shaizar'], ['shaizar', 'hama'],
  ['hama', 'homs'], ['latakia', 'jableh'], ['jableh', 'tortosa'], ['tortosa', 'tripoli'], ['homs', 'krak'], ['krak', 'arqa'], ['krak', 'tortosa'],
  ['arqa', 'tripoli'], ['homs', 'baalbek'], ['baalbek', 'damasco'],
  // la via del mare fino a Gerusalemme
  ['tripoli', 'beirut'], ['beirut', 'sidone'], ['sidone', 'tiro'], ['tiro', 'acri'], ['acri', 'cesarea_marittima'], ['cesarea_marittima', 'arsuf'],
  ['arsuf', 'giaffa'], ['giaffa', 'ramla'], ['ramla', 'gerusalemme'], ['ramla', 'ascalona'], ['ascalona', 'gaza'], ['gerusalemme', 'hebron'],
  ['hebron', 'gaza'], ['beirut', 'damasco'], ['damasco', 'banias'], ['banias', 'tiberiade'], ['tiberiade', 'acri'], ['tiberiade', 'nablus'],
  ['nablus', 'gerusalemme'], ['damasco', 'bosra'], ['bosra', 'tiberiade'],
  // Egitto
  ['gaza', 'el_arish'], ['el_arish', 'farama'], ['farama', 'damietta'], ['farama', 'bilbeis'], ['bilbeis', 'il_cairo'], ['damietta', 'il_cairo'],
  ['il_cairo', 'alessandria'], ['damietta', 'alessandria'],
];

// ---------------------------------------------------------------- campo continuo
const geoNoise = makeNoise(CRUSADE.seed);
const detailNoise = makeNoise(CRUSADE.seed + 7);
const inSea = (lon, lat) => SEAS.some(P => insidePoly(lon, lat, P)) && !ISLANDS.some(P => insidePoly(lon, lat, P));
// distanza dalla costa più vicina (contorni dei mari e delle isole)
function coastDist(lon, lat) {
  let d = Infinity;
  for (const P of SEAS) d = Math.min(d, polyDist(lon, lat, [...P, P[0]]));
  for (const P of ISLANDS) d = Math.min(d, polyDist(lon, lat, [...P, P[0]]));
  return d;
}
// aridità (0 = verde, 1 = deserto): il deserto siriaco, il Negev, il Sinai e l'Egitto fuori dal Nilo
export function aridityAt(lon, lat) {
  const dL = polyDist(lon, lat, LEVANT);
  let a = smooth(0.85, 1.6, dL) * smooth(37.0, 35.9, lat) * smooth(35.0, 35.6, lon); // steppa e deserto di Siria
  a = Math.max(a, smooth(31.45, 30.95, lat) * smooth(32.2, 32.7, lon));    // Negev e Sinai
  if (lon < 32.4) {                                                        // Egitto
    const green = insidePoly(lon, lat, DELTA) || polyDist(lon, lat, NILE_VALLEY) < 0.09;
    a = Math.max(a, green ? 0 : smooth(31.6, 31.1, lat));
  }
  // Palestina: colline brulle (poco bosco), il deserto di Giuda verso il Mar Morto, la steppa oltre il Giordano
  a = Math.max(a, 0.36 * smooth(33.3, 32.9, lat) * smooth(34.85, 35.05, lon) * smooth(31.2, 31.5, lat));
  a = Math.max(a, smooth(35.28, 35.42, lon) * smooth(32.05, 31.85, lat) * smooth(35.7, 35.55, lon));
  a = Math.max(a, 0.5 * smooth(35.7, 35.9, lon) * smooth(32.8, 32.4, lat));
  a = Math.max(a, 0.42 * Math.exp(-(((lon - 33.3) * KX) ** 2 + (lat - 38.8) ** 2) / 0.9));  // steppa d'Anatolia
  return a;
}

// x, y in unità del mondo (esagoni di raggio 1)
export function sampleGeo(x, y) {
  const { lon, lat } = toGeo(x, y);
  const { fbm, ridged } = geoNoise;
  const jit = (fbm(x * 0.09, y * 0.09, 4) - 0.5);
  // --- acque
  let water = null, depth = 0;
  const land = (inSea(lon, lat) ? -1 : 1) * coastDist(lon, lat) + jit * 0.05; // positiva sulla terra
  if (land < 0) { water = 'sea'; depth = -land; }
  if (polyDist(lon, lat, DARDANELLES) < 0.05) { water = 'sea'; depth = Math.max(depth, 0.02); }
  if (polyDist(lon, lat, BOSPHORUS) < 0.05) { water = 'lagoon'; depth = 0; }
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
  let e = 0.06 + 0.06 * fbm(x * 0.05, y * 0.05);
  // altopiano anatolico e alture armene
  e += 0.07 * smooth(29.3, 30.5, lon) * smooth(40.9, 40.2, lat) * smooth(37.3, 37.9, lat) * smooth(39.5, 38.5, lon);
  e += 0.12 * smooth(38.3, 39.3, lon) * smooth(38.3, 38.9, lat);
  const r = 0.7 * ridged(x * 0.11, y * 0.11) + 0.3 * ridged(x * 0.33 + 9, y * 0.33, 3);
  for (const R of RIDGES) {
    const dR = polyDist(lon, lat, R.pts) * (1 + jit * 0.6);
    e += (0.32 * Math.exp(-((dR / 0.16) ** 2)) + 0.15 * Math.exp(-((dR / 0.4) ** 2))) * (0.45 + 0.75 * r) * R.h;
  }
  for (const [hl, ht, rad, h] of HILLS) {
    const d = Math.hypot((lon - hl) * KX, lat - ht);
    e += h * Math.exp(-((d / rad) ** 2)) * (0.6 + 0.6 * fbm(x * 0.3, y * 0.3, 3));
  }
  // la fossa del Giordano e del Mar Morto, la valle dell'Oronte e il delta del Nilo restano bassi
  e *= 1 - 0.6 * Math.exp(-((polyDist(lon, lat, [[35.62, 33.2], [35.57, 32.7], [35.5, 31.5], [35.4, 31.0]]) / 0.07) ** 2));
  if (lon < 32.4 && lat < 31.6) e = Math.min(e, 0.12);
  if (lakeD < 0.05 && water !== 'lake') e = Math.min(e, 0.1 + lakeD * 2);
  return { e, water, depth, lon, lat, arid: water ? 0 : aridityAt(lon, lat) };
}

export const forestValue = (x, y) => detailNoise.fbm(x * 0.13 + 40, y * 0.13 - 20, 5);
export const wetValue = (x, y) => detailNoise.fbm(x * 0.2 - 70, y * 0.2 + 33, 3);

export const CROCIATA = {
  id: 'crociata', name: 'La prima crociata', campaign: CRUSADE, worldW: frame.worldW, worldH: frame.worldH, kx: KX,
  toGeo, fromGeo, sampleGeo, forestValue, wetValue, detailNoise,
  rivers: RIVERS, lakes: LAKES, cities: CITIES, roads: ROADS,
  // paludi: delta del Nilo (lago Manzala), piana di Antiochia, lago Hula, foce del Saro [lon, lat, raggio]
  marshes: [[32.0, 31.25, 0.14], [31.0, 31.35, 0.1], [36.35, 36.42, 0.07], [35.62, 33.08, 0.05], [35.45, 36.72, 0.06]],
  realmsTitle: 'Potenze d\'Oltremare, 1097',
  mapPx: 0.62, mapVersion: 1, cacheKey: 'crociata',
  loading: ['Si disegna l\'Oltremare…', 'Il Bosforo, l\'Anatolia, la Siria e la via di Gerusalemme'],
  seas: [['MAR NERO', 32.5, 41.85, 44], ['PROPONTIDE', 28.2, 40.7, 18], ['MARE EGEO', 25.9, 38.0, 30], ['MARE MEDITERRANEO', 30.8, 33.5, 60],
    ['GOLFO DI ALESSANDRETTA', 35.75, 36.5, 13], ['MARE DI CIPRO', 33.8, 35.95, 20]],
  regions: [['T R A C I A', 27.2, 41.45, 26], ['BITINIA', 30.6, 40.6, 24], ['P A F L A G O N I A', 33.6, 41.15, 22], ['FRIGIA', 30.4, 38.9, 26],
    ['A S I A', 28.2, 38.9, 24], ['LICAONIA', 33.0, 38.3, 22], ['G A L A Z I A', 33.4, 39.9, 22], ['C A P P A D O C I A', 35.4, 39.25, 26],
    ['P O N T O', 37.8, 40.25, 26], ['C I L I C I A', 35.0, 37.2, 20], ['T A U R O', 32.3, 37.25, 28], ['ARMENIA', 39.8, 38.95, 26],
    ['MESOPOTAMIA', 40.2, 36.5, 30], ['S I R I A', 37.6, 35.2, 34], ['LIBANO', 35.95, 34.05, 18], ['PALESTINA', 34.95, 31.3, 26],
    ['DESERTO DI SIRIA', 39.2, 33.7, 34], ['SINAI', 33.6, 30.3, 28], ['E G I T T O', 30.4, 30.4, 34], ['CIPRO', 33.3, 35.1, 22]],
  hideLakeLabels: ['Burdur'],
};
