// ============================================================================
//  SCHIERAMENTI DI BATTAGLIA — come si dispone l'esercito (o un gruppo) prima
//  dello scontro. Ogni schieramento:
//   - layout(units): per ciascun plotone rango (0 = prima fila, verso il nemico;
//     negativo = più avanti), fila (scostamento laterale) e RUOLO;
//   - effetti sulla battaglia (letti da shared/battle.js).
//
//  RUOLI
//   front   : prima linea. È il bersaglio dei colpi in mischia.
//   flank   : ala. Copre il fianco; se il nemico ha il fianco scoperto lo
//             AGGIRA (+2 al colpire e può colpire le retrovie).
//   rear    : retrovie (arcieri). In mischia si possono colpire solo quando la
//             prima linea è rotta (o da chi aggira); i tiratori le colpiscono.
//   reserve : riserva. Non combatte nel 1° scontro (né può essere colpita),
//             entra dal 2° con +1 al colpire (truppe fresche); dopo la sua
//             prima battaglia passa in prima linea.
//   command : il comandante (regola della seconda linea in shared/combat.js).
//
//  Valori PROVVISORI: si bilanciano qui.
// ============================================================================
import { typeInfo } from './troops.js';

export const FORMATION_CONFIG = {
  flankHit: 2,      // aggiramento di un fianco scoperto
  impetoHit: 1,     // cuneo: prima linea nel 1° scontro
  backedAC: 1,      // prima linea con una riserva alle spalle
  freshHit: 1,      // riserva: dal 2° scontro, quando entra
  envelopHit: 1,    // mezzaluna: le ali dal 2° scontro, se più numerosi
  squareAC: 2,      // quadrato: CA contro attaccanti a cavallo
  squareHit: -1,    // quadrato: chi combatte in mischia da fermo
};

const isCmd = t => t === 'comandante';
const isRanged = t => !isCmd(t) && (typeInfo(t)?.range ?? 1) > 1;
const isCav = t => !isCmd(t) && typeInfo(t)?.mounted && !isRanged(t);
const isInf = t => !isCmd(t) && !isRanged(t) && !isCav(t);
// "peso" in battaglia: in testa e al centro i più pesanti
const WEIGHT = { cavalleria_pesante: 7, spadaccino: 6, picchiere: 5, cavalleria_leggera: 4, fanteria_leggera: 3, milizia: 1 };
const heavyFirst = (a, b) => (WEIGHT[b.type] ?? 2) - (WEIGHT[a.type] ?? 2);

// file centrate a partire dal centro: 0, -1, 1, -2, 2, ...
const centerOut = n => Array.from({ length: n }, (_, i) => (i % 2 ? -1 : 1) * Math.ceil(i / 2));
// n file contigue centrate sullo 0, ordinate da sinistra a destra
const row = n => Array.from({ length: n }, (_, i) => i - Math.floor(n / 2));

function split(units) {
  return {
    cmd: units.filter(u => isCmd(u.type)),
    arch: units.filter(u => isRanged(u.type)),
    cav: units.filter(u => isCav(u.type)).sort(heavyFirst),
    inf: units.filter(u => isInf(u.type)).sort(heavyFirst),
  };
}
const slot = (unit, rank, file, role) => ({ unit, rank, file, role });
// ali: alternando destra e sinistra, appena fuori dalle file occupate
function wings(list, files, rank, role) {
  const lo = files.length ? Math.min(...files) : 1, hi = files.length ? Math.max(...files) : -1;
  return list.map((u, i) => slot(u, rank, i % 2 ? lo - 1 - Math.floor(i / 2) : hi + 1 + Math.floor(i / 2), role));
}
// tiratori in una fila dietro, al centro
const archersAt = (arch, rank) => centerOut(arch.length).map((f, i) => slot(arch[i], rank, f, 'rear'));

export const FORMATIONS = {
  linea: {
    id: 'linea', name: 'In linea', icon: '▬',
    description: 'Tutti su un\'unica linea: comandante al centro, fanteria ai lati, arcieri alle ali.',
    effects: ['Tutti combattono dal 1° scontro', '+1 all\'iniziativa: è già pronta allo scontro', 'Fianchi coperti: non si può aggirare', 'Gli arcieri sono in prima linea: si possono colpire in mischia'],
    coversFlanks: true, init: 1,
    layout(units) {
      const rank = u => (isCmd(u.type) ? 0 : isRanged(u.type) ? 2 : 1);
      const sorted = [...units].sort((a, b) => rank(a) - rank(b) || heavyFirst(a, b));
      const files = centerOut(sorted.length);
      return sorted.map((u, i) => slot(u, 0, files[i], isCmd(u.type) ? 'command' : 'front'));
    },
  },
  classico: {
    id: 'classico', name: 'Ordine classico', icon: '⛉',
    description: 'Fanteria davanti (la più pesante al centro), arcieri dietro, cavalleria alle ali, comandante nelle retrovie.',
    effects: ['Arcieri al riparo: in mischia si colpiscono solo se la fanteria cede', 'La cavalleria alle ali aggira i fianchi scoperti (+2 al colpire, può colpire le retrovie)', 'Senza cavalleria i fianchi restano scoperti'],
    coversFlanks: false,
    layout(units) {
      const { cmd, arch, cav, inf } = split(units);
      const front = inf.length ? inf : [];
      const files = centerOut(front.length);
      const out = front.map((u, i) => slot(u, 0, files[i], 'front'));
      out.push(...wings(cav, files, 0, 'flank'));
      out.push(...archersAt(arch, front.length || cav.length ? 1 : 0));
      cmd.forEach(u => out.push(slot(u, arch.length ? 2 : 1, 0, 'command')));
      return out;
    },
  },
  cuneo: {
    id: 'cuneo', name: 'A cuneo', icon: '▲',
    description: 'Le truppe più pesanti in punta, le altre a ventaglio dietro: un colpo d\'ariete contro il centro nemico.',
    effects: ['+1 all\'iniziativa', 'Impeto: la prima linea ha +1 al colpire nel 1° scontro', 'Fianchi scoperti: le ali nemiche lo aggirano'],
    coversFlanks: false, init: 1, impeto: true,
    layout(units) {
      const { cmd, arch, cav, inf } = split(units);
      const melee = [...cav, ...inf].sort(heavyFirst);
      const out = [];
      let r = 0, k = 0;
      while (k < melee.length) {
        for (let f = -r; f <= r && k < melee.length; f += 2) out.push(slot(melee[k++], r, f, 'front'));
        r++;
      }
      cmd.forEach(u => out.push(slot(u, r, 0, 'command')));
      out.push(...centerOut(arch.length + 1).slice(1).map((f, i) => slot(arch[i], r, f, 'rear')));
      return out;
    },
  },
  quadrato: {
    id: 'quadrato', name: 'A quadrato', icon: '■',
    description: 'Un blocco chiuso: fanti sul bordo (picchieri davanti), arcieri e comandante protetti all\'interno.',
    effects: ['+2 CA contro la cavalleria', 'Non si può aggirare', 'Da fermo: −1 al colpire in mischia e −2 all\'iniziativa'],
    coversFlanks: true, init: -2, square: true,
    layout(units) {
      const { cmd, arch, cav, inf } = split(units);
      const pikesFirst = (a, b) => (b.type === 'picchiere') - (a.type === 'picchiere') || heavyFirst(a, b);
      const melee = [...inf, ...cav].sort(pikesFirst);
      const inner = [...cmd, ...arch];
      let w = 3;
      while (2 * w + 2 < melee.length || w - 2 < inner.length) w += 2;
      const files = row(w);
      // bordo: fila davanti, poi i lati, poi la fila dietro
      const border = [...files.map(f => [0, f]), [1, files[0]], [1, files.at(-1)], ...files.map(f => [2, f])];
      const out = melee.map((u, i) => (i < border.length ? slot(u, border[i][0], border[i][1], 'front') : slot(u, 3, centerOut(melee.length - border.length)[i - border.length], 'front')));
      const innerFiles = centerOut(w - 2);
      inner.forEach((u, i) => out.push(slot(u, 1, innerFiles[i] ?? 0, isCmd(u.type) ? 'command' : 'rear')));
      return out;
    },
  },
  doppia: {
    id: 'doppia', name: 'Doppia linea', icon: '☰',
    description: 'Una prima linea di fanti leggeri, gli arcieri in mezzo e una seconda linea pesante di riserva.',
    effects: ['La prima linea, sostenuta dalla riserva, ha +1 CA', 'La riserva non combatte nel 1° scontro e non può essere colpita', 'Entra fresca dal 2° scontro: +1 al colpire, poi resta in prima linea', 'Fianchi coperti'],
    coversFlanks: true,
    layout(units) {
      const { cmd, arch, cav, inf } = split(units);
      const melee = [...inf, ...cav].sort((a, b) => -heavyFirst(a, b)); // dai più leggeri
      const nFront = melee.length > 1 ? Math.ceil(melee.length / 2) : melee.length;
      const first = melee.slice(0, nFront), second = melee.slice(nFront).sort(heavyFirst);
      const out = centerOut(first.length).map((f, i) => slot(first[i], 0, f, 'front'));
      out.push(...archersAt(arch, 1));
      out.push(...centerOut(second.length).map((f, i) => slot(second[i], 2, f, 'reserve')));
      cmd.forEach(u => out.push(slot(u, 3, 0, 'command')));
      return out;
    },
  },
  mezzaluna: {
    id: 'mezzaluna', name: 'A mezzaluna', icon: '☾',
    description: 'Centro arretrato e ali avanzate (cavalleria alle punte): attira il nemico e lo chiude ai lati.',
    effects: ['Le ali aggirano i fianchi scoperti (+2 al colpire)', 'Accerchiamento: dal 2° scontro le ali hanno +1 al colpire se si è più numerosi', '−1 all\'iniziativa (manovra ampia)'],
    coversFlanks: true, init: -1, envelop: true,
    layout(units) {
      const { cmd, arch, cav, inf } = split(units);
      const n = inf.length, files = centerOut(n);
      const inner = Math.max(1, Math.floor(n / 3));
      const out = inf.map((u, i) => {
        const c = Math.abs(files[i]) < inner || n < 3;
        return slot(u, c ? 1 : 0, files[i], c ? 'front' : 'flank');
      });
      out.push(...wings(cav, files, -1, 'flank'));
      out.push(...archersAt(arch, 2));
      cmd.forEach(u => out.push(slot(u, 3, 0, 'command')));
      return out;
    },
  },
};
export const FORMATION_IDS = Object.keys(FORMATIONS);
export const ROLE_NAMES = { front: 'prima linea', flank: 'ala', rear: 'retrovie', reserve: 'riserva', command: 'comando' };

// Schieramento prevalente di un insieme di plotoni (pesato sugli uomini vivi)
export function formationOf(units) {
  const w = {};
  for (const u of units) if (!isCmd(u.type)) w[u.formation ?? 'linea'] = (w[u.formation ?? 'linea'] ?? 0) + u.men.filter(h => h > 0).length;
  const best = Object.entries(w).sort((a, b) => b[1] - a[1])[0];
  return FORMATIONS[best?.[0]] ?? FORMATIONS.linea;
}
export const roleOf = u => (u.type === 'comandante' ? 'command' : u.role ?? 'front');

// ---------------------------------------------------------------- sul campo
const BLOCKED = ['river', 'wall', 'gate', 'city', 'castle'];
const hexDist = (a, b) => {
  const cube = h => { const x = h.col - (h.row - (h.row & 1)) / 2; return [x, h.row, -x - h.row]; };
  const [a1, a2, a3] = cube(a), [b1, b2, b3] = cube(b);
  return Math.max(Math.abs(a1 - b1), Math.abs(a2 - b2), Math.abs(a3 - b3));
};

// Dispone `list` (plotoni dello stesso schieramento) secondo lo schieramento `id`,
// attorno alla loro posizione attuale e rivolti verso il nemico.
// Restituisce [{ id, col, row, role }] senza modificare nulla.
export function placeFormation(map, units, list, id) {
  const F = FORMATIONS[id];
  if (!F || !list.length) return [];
  const side = list[0].side, alive = u => u.men.some(h => h > 0);
  const foes = units.filter(u => u.side !== side && alive(u));
  const avg = (a, k) => a.reduce((s, u) => s + u[k], 0) / a.length;
  const cy = Math.round(avg(list, 'row'));
  const ex = foes.length ? avg(foes, 'col') : (side === 'red' ? map.cols : 0);
  const dir = ex >= avg(list, 'col') ? 1 : -1;
  const frontCol = dir > 0 ? Math.max(...list.map(u => u.col)) : Math.min(...list.map(u => u.col));
  const slots = F.layout(list);
  const minRank = Math.min(...slots.map(s => s.rank));
  const ids = new Set(list.map(u => u.id));
  const taken = new Set(units.filter(u => !ids.has(u.id) && alive(u)).map(u => `${u.col},${u.row}`));
  const T = (c, r) => map.terrain[r * map.cols + c];
  const order = [...slots].sort((a, b) => a.rank - b.rank || Math.abs(a.file) - Math.abs(b.file));
  return order.map(s => {
    const want = { col: frontCol - dir * (s.rank - minRank), row: cy + s.file };
    let best = null, bd = Infinity;
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
      if (BLOCKED.includes(T(c, r)) || taken.has(`${c},${r}`)) continue;
      const d = hexDist(want, { col: c, row: r }) * 10 + Math.abs(c - want.col);
      if (d < bd) { bd = d; best = { col: c, row: r }; }
    }
    taken.add(`${best.col},${best.row}`);
    return { id: s.unit.id, ...best, role: s.role };
  });
}

// Schieramento scelto dal computer in base al proprio esercito e a quello nemico
export function botFormation(own, foes) {
  const n = (list, f) => list.filter(u => f(u.type) && u.men.some(h => h > 0)).length;
  const cav = n(own, isCav), arch = n(own, isRanged), inf = n(own, isInf);
  const heavy = n(own, t => t === 'cavalleria_pesante' || t === 'spadaccino');
  const foeCav = n(foes, isCav);
  if (foeCav >= 2 && inf >= 3 && own.some(u => u.type === 'picchiere')) return 'quadrato';
  if (cav >= 2 && inf >= 3) return 'mezzaluna';
  if (cav >= 1 && arch >= 1 && inf >= 2) return 'classico';
  if (heavy >= 2) return 'cuneo';
  if (inf >= 4) return arch ? 'classico' : 'doppia';
  return 'linea';
}
