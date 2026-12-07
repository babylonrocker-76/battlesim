// Generatore deterministico delle mappe per scenario.
// Restituisce { cols, rows, terrain: string[] (indice = row*cols+col), deploy }
import { rng, center, distance, neighbors } from './hex.js';

export const COLS = 32;
export const ROWS = 22;

export const SCENARIOS = {
  citta_murata: { name: 'Città murata',  description: 'Una città cinta da mura con due porte, circondata da campi.' },
  castello:     { name: 'Castello',      description: 'Un castello su un colle domina la piana.' },
  radura:       { name: 'Radura',        description: 'Una radura aperta tra due fasce di bosco.' },
  foresta:      { name: 'Foresta',       description: 'Il margine di una grande foresta: imboscate e terreno difficile.' },
  fiume:        { name: 'Fiume',         description: 'Un fiume divide gli eserciti: due guadi lontani tra loro.' },
  guado:        { name: 'Guado',         description: 'Un unico, ampio guado al centro del fiume.' },
  ponte:        { name: 'Ponte',         description: 'Una strada attraversa il fiume su un ponte di pietra.' },
};

// value noise semplice e deterministico
function makeNoise(rand) {
  const N = 64, g = Array.from({ length: N * N }, () => rand());
  const at = (x, y) => g[((y % N + N) % N) * N + ((x % N + N) % N)];
  const sm = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export function generateMap(scenarioId, seed = 1) {
  const cols = COLS, rows = ROWS;
  const rand = rng(seed * 7919 + scenarioId.length * 31);
  const noise = makeNoise(rand);
  const T = new Array(cols * rows).fill('grass');
  const idx = (c, r) => r * cols + c;
  const get = (c, r) => T[idx(c, r)];
  const set = (c, r, v) => { if (c >= 0 && r >= 0 && c < cols && r < rows) T[idx(c, r)] = v; };
  const each = fn => { for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) fn(c, r); };
  const n2 = (c, r, s = 0.18, o = 0) => noise(c * s + o, r * s + o);

  // sfondo: prato con qualche campo e collinetta sparsa
  each((c, r) => {
    const v = n2(c, r, 0.2, 3);
    if (v > 0.78) set(c, r, 'field');
    else if (n2(c, r, 0.15, 40) > 0.83) set(c, r, 'hill');
  });

  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);

  const river = (opts = {}) => {
    const phase = rand() * 6, amp = opts.amp ?? 1.6;
    const riverX = y => cols / 2 + Math.sin(y * 0.28 + phase) * amp;
    each((c, r) => {
      const p = center(c, r, 1);
      const rx = riverX(p.y) * Math.sqrt(3);
      if (Math.abs(p.x - rx) < Math.sqrt(3) * 0.95) set(c, r, 'river');
      else if (Math.abs(p.x - rx) < Math.sqrt(3) * 1.9 && n2(c, r, 0.4, 9) > 0.62) set(c, r, 'marsh');
    });
  };
  const crossRow = (r, kind) => { for (let c = 0; c < cols; c++) if (get(c, r) === 'river') set(c, r, kind); };
  const road = (r, from = 0, to = cols - 1) => {
    for (let c = from; c <= to; c++) {
      const t = get(c, r);
      if (t === 'river') set(c, r, 'bridge');
      else if (!['wall', 'gate', 'city', 'castle', 'bridge', 'ford'].includes(t)) set(c, r, 'road');
    }
  };
  const forestWhere = (pred) => each((c, r) => { if (pred(c, r) && get(c, r) !== 'river') set(c, r, 'forest'); });

  switch (scenarioId) {
    case 'citta_murata': {
      road(cy);
      // pianta irregolare: raggio che varia con l'angolo
      const c0 = center(cx, cy, 1), ph = rand() * 6;
      const inside = (c, r) => {
        const p = center(c, r, 1), dx = p.x - c0.x, dy = p.y - c0.y;
        const R = 5.6 + Math.sin(Math.atan2(dy, dx) * 3 + ph) * 0.7;
        return Math.hypot(dx, dy) / Math.sqrt(3) < R;
      };
      each((c, r) => { if (inside(c, r)) set(c, r, 'city'); });
      each((c, r) => {
        if (inside(c, r)) return;
        if (neighbors(c, r, cols, rows).some(n => inside(n.col, n.row))) set(c, r, r === cy ? 'gate' : 'wall');
      });
      // piazza centrale
      set(cx, cy, 'road');
      forestWhere((c, r) => n2(c, r, 0.22, 77) > 0.74 && distance({ col: c, row: r }, { col: cx, row: cy }) > 8);
      break;
    }
    case 'castello': {
      // il castello in alto, sul suo colle; le porte guardano a valle, sul campo
      // dove i due eserciti si schierano uno di fronte all'altro
      const kx = cx, ky = 3;
      each((c, r) => {
        const d = distance({ col: c, row: r }, { col: kx, row: ky });
        if (d <= 1) set(c, r, 'castle');
        else if (d === 2) set(c, r, (r === ky + 2 && c === kx) || (r === ky + 2 && c === kx - 1) ? 'gate' : 'wall');
        else if (d <= 4) set(c, r, 'hill');
      });
      // strada che scende dalle porte attraverso il campo
      for (let r = ky + 3; r < rows; r++) set(kx, r, 'road');
      // borgo a fianco del colle, fuori dal campo di battaglia
      each((c, r) => { if (r >= 1 && r <= 4 && c >= kx - 10 && c <= kx - 7 && rand() > 0.3) set(c, r, 'city'); });
      // boschi solo ai margini: davanti alle porte il campo resta aperto
      const field = (c, r) => r >= ky + 3 && Math.abs(c - kx) <= 10;
      forestWhere((c, r) => n2(c, r, 0.2, 13) > 0.7 && distance({ col: c, row: r }, { col: kx, row: ky }) > 5 && !field(c, r) && get(c, r) !== 'city');
      each((c, r) => { if (field(c, r) && get(c, r) === 'hill' && distance({ col: c, row: r }, { col: kx, row: ky }) > 4) set(c, r, 'grass'); });
      break;
    }
    case 'radura': {
      forestWhere((c, r) => {
        const edge = Math.min(r, rows - 1 - r);
        return edge < 2 + n2(c, r, 0.3, 5) * 3.5;
      });
      break;
    }
    case 'foresta': {
      forestWhere((c, r) => (r < rows * 0.55 + (n2(c, r, 0.25, 21) - 0.5) * 8) && n2(c, r, 0.35, 2) > 0.28 && c > 4 && c < cols - 5);
      break;
    }
    case 'fiume': {
      river({ amp: 2.2 });
      crossRow(3, 'ford'); crossRow(rows - 4, 'ford');
      forestWhere((c, r) => n2(c, r, 0.2, 55) > 0.76);
      break;
    }
    case 'guado': {
      river({ amp: 1.2 });
      for (let r = cy - 2; r <= cy + 1; r++) crossRow(r, 'ford');
      forestWhere((c, r) => n2(c, r, 0.2, 66) > 0.78);
      break;
    }
    case 'ponte': {
      river({ amp: 1.5 });
      road(cy);
      forestWhere((c, r) => n2(c, r, 0.2, 88) > 0.77 && get(c, r) !== 'road' && get(c, r) !== 'bridge');
      break;
    }
    default: break;
  }

  // zone di schieramento: 3 colonne per lato, solo esagoni percorribili
  const passable = t => !['river', 'wall'].includes(t);
  const deploy = { red: [], blue: [] };
  each((c, r) => {
    if (!passable(get(c, r))) return;
    if (c < 3) deploy.red.push({ col: c, row: r });
    if (c >= cols - 3) deploy.blue.push({ col: c, row: r });
  });
  // le zone di schieramento non devono essere chiuse dal bosco fitto ai bordi
  return { scenario: scenarioId, seed, cols, rows, terrain: T, deploy };
}

export function terrainAt(map, col, row) { return map.terrain[row * map.cols + col]; }
export { neighbors };
