// ============================================================================
//  MODALITÀ DI SCHIERAMENTO — estendibile: aggiungi una voce a DEPLOYMENTS.
//  Ogni modalità riceve la mappa e la lista dei tipi di truppa dell'esercito
//  e restituisce, per ciascuno schieramento, le posizioni {type, col, row}.
// ============================================================================
import { distance } from './hex.js';

const BLOCKED = ['river', 'wall', 'gate', 'city', 'castle'];
const ENGAGE_GAP = 5; // esagoni tra le due linee: a distanza di scontro

// ordine sulla linea: comandante al centro, fanteria accanto, tiratori alle ali
function lineOrder(army) {
  const rank = t => (t === 'comandante' ? 0 : t === 'arciere' ? 2 : 1);
  const sorted = [...army].sort((a, b) => rank(a) - rank(b));
  const out = [];
  sorted.forEach((t, i) => (i % 2 ? out.push(t) : out.unshift(t)));
  return out;
}

// army: lista di tipi (uguale per i due schieramenti) oppure { red: [...], blue: [...] }
function lineDeployment(map, army) {
  const T = (c, r) => map.terrain[r * map.cols + c];
  const armies = Array.isArray(army) ? { red: army, blue: army } : army;
  const mid = Math.floor(map.rows / 2);
  const center = Math.floor(map.cols / 2);
  const base = { red: center - Math.ceil(ENGAGE_GAP / 2), blue: center + Math.floor(ENGAGE_GAP / 2) };
  const dir = { red: -1, blue: 1 };
  const result = {};
  for (const side of ['red', 'blue']) {
    const order = lineOrder(armies[side]);
    const rows = order.map((_, i) => mid - Math.floor(order.length / 2) + i);
    const free = c => rows.filter(r => r >= 0 && r < map.rows && !BLOCKED.includes(T(c, r))).length;
    // colonna più vicina alla posizione ideale con la linea libera (arretra se serve)
    let col = base[side];
    for (let k = 0; k < map.cols / 2 - 1; k++) {
      const c = base[side] + dir[side] * k;
      if (c < 0 || c >= map.cols) break;
      if (free(c) === rows.length) { col = c; break; }
    }
    const used = new Set();
    result[side] = order.map((type, i) => {
      const want = { col, row: rows[i] };
      let best = null, bd = Infinity;
      for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
        if (BLOCKED.includes(T(c, r)) || used.has(`${c},${r}`)) continue;
        const d = distance(want, { col: c, row: r });
        if (d < bd) { bd = d; best = { col: c, row: r }; }
      }
      used.add(`${best.col},${best.row}`);
      return { type, ...best };
    });
  }
  return result;
}

export const DEPLOYMENTS = {
  linea: {
    id: 'linea', name: 'Schieramento in linea', icon: '▬',
    description: 'Tutte le truppe su un\'unica linea: comandante al centro, fanteria ai lati, arcieri alle ali. I due eserciti si fronteggiano a distanza di scontro.',
    place: lineDeployment,
  },
};
