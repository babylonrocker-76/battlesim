// Regole di movimento e bersagli (PROVVISORIE ma funzionanti).
import { neighbors, distance, key } from './hex.js';
import { terrainInfo } from './terrain.js';
import { unitInfo } from './troops.js';
import { heroMoveBonus, heroRangeBonus, heroTerrainCost } from './heroes.js';
import { aliveMen, commanderProtected } from './combat.js';

export const unitAt = (units, col, row) => units.find(u => aliveMen(u) > 0 && u.col === col && u.row === row);

// opts: { heroes: {red, blue}, sideEffects: {red: {...}, blue: {...}} }
export function movePoints(u, opts = {}) {
  return unitInfo(u).move + (u.effects?.moveBonus ?? 0) + heroMoveBonus(u, opts.heroes, opts.sideEffects?.[u.side]);
}
export function attackRange(u, opts = {}) {
  return unitInfo(u).range + (u.effects?.rangeBonus ?? 0) + heroRangeBonus(u, opts.heroes);
}

// Esagoni raggiungibili (Dijkstra). Le unità nemiche bloccano; entrare in un
// esagono adiacente a un nemico ferma il movimento (zona di controllo).
export function reachable(map, units, unit, opts = {}) {
  const mp = movePoints(unit, opts);
  const enemies = units.filter(u => u.side !== unit.side && aliveMen(u) > 0);
  const zoc = new Set();
  for (const e of enemies) for (const n of neighbors(e.col, e.row, map.cols, map.rows)) zoc.add(key(n.col, n.row));
  const best = new Map([[key(unit.col, unit.row), 0]]);
  const frontier = [{ col: unit.col, row: unit.row, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > (best.get(key(cur.col, cur.row)) ?? Infinity)) continue;
    if (cur.cost > 0 && zoc.has(key(cur.col, cur.row))) continue;
    for (const n of neighbors(cur.col, cur.row, map.cols, map.rows)) {
      const t = map.terrain[n.row * map.cols + n.col];
      let c = heroTerrainCost(unit.side, opts.heroes, t, terrainInfo(t).cost);
      if (unitInfo(unit).mounted && t === 'forest') c += 1; // cavalli nel bosco: PROVVISORIO
      const nc = cur.cost + c;
      if (!isFinite(nc) || nc > mp) continue;
      const occ = unitAt(units, n.col, n.row);
      if (occ && occ.side !== unit.side) continue;
      const k = key(n.col, n.row);
      if (nc < (best.get(k) ?? Infinity)) { best.set(k, nc); frontier.push({ ...n, cost: nc }); }
    }
  }
  const out = [];
  for (const [k, cost] of best) {
    const [col, row] = k.split(',').map(Number);
    if (cost === 0) continue;
    if (unitAt(units, col, row)) continue; // non si termina su un alleato
    out.push({ col, row, cost });
  }
  return out;
}

export function attackTargets(units, unit, opts = {}) {
  const range = attackRange(unit, opts);
  return units.filter(u => u.side !== unit.side && aliveMen(u) > 0 && !commanderProtected(u, units))
    .map(u => ({ unit: u, dist: distance(u, unit) }))
    .filter(t => t.dist <= range)
    .map(t => ({ id: t.unit.id, ranged: t.dist > 1, dist: t.dist }));
}
