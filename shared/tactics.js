// ============================================================================
//  TATTICHE DI BATTAGLIA — ordini eseguiti automaticamente da un plotone o
//  da tutto l'esercito. Estendibile: aggiungi una voce a TACTICS e il suo
//  caso in Game.order(). Ogni funzione "plan" sceglie la mossa del plotone.
// ============================================================================
import { distance } from './hex.js';
import { reachable, attackTargets } from './rules.js';
import { aliveMen } from './combat.js';

const enemiesOf = (units, u) => units.filter(e => e.side !== u.side && aliveMen(e) > 0);
const nearestEnemyDist = (units, u, h) => Math.min(...enemiesOf(units, u).map(e => distance(e, h)));

// bersaglio preferito: il più indebolito
export function pickTarget(units, u, opts) {
  const t = attackTargets(units, u, opts);
  return t.sort((a, b) => aliveMen(units.find(x => x.id === a.id)) - aliveMen(units.find(x => x.id === b.id)))[0] ?? null;
}

// esagono raggiungibile che avvicina di più al nemico
export function advanceHex(map, units, u, opts) {
  const r = reachable(map, units, u, opts);
  if (!r.length || !enemiesOf(units, u).length) return null;
  const cur = nearestEnemyDist(units, u, u);
  const best = r.sort((a, b) => nearestEnemyDist(units, u, a) - nearestEnemyDist(units, u, b) || a.cost - b.cost)[0];
  return nearestEnemyDist(units, u, best) < cur ? best : null;
}

// esagono raggiungibile che allontana di più dal nemico
export function retreatHex(map, units, u, opts) {
  const r = reachable(map, units, u, opts);
  if (!r.length || !enemiesOf(units, u).length) return null;
  const cur = nearestEnemyDist(units, u, u);
  const best = r.sort((a, b) => nearestEnemyDist(units, u, b) - nearestEnemyDist(units, u, a) || a.cost - b.cost)[0];
  return nearestEnemyDist(units, u, best) > cur ? best : null;
}

export const TACTICS = {
  battaglia: { id: 'battaglia', name: 'Battaglia campale', icon: '⚔', army: true, text: 'Le due linee si scontrano: iniziativa 1d10, poi 3 scontri in cui ogni soldato colpisce e l\'avversario risponde. Una volta per turno, coinvolge tutto l\'esercito.' },
  attacca:  { id: 'attacca',  name: 'Attacca',  icon: '➶', text: 'Il plotone avanza verso il nemico più vicino e lo attacca appena è a portata.' },
  muovi:    { id: 'muovi',    name: 'Muovi',    icon: '➜', text: 'Il plotone avanza verso il nemico senza attaccare, mantenendo la formazione.' },
  ritirati: { id: 'ritirati', name: 'Ritirati', icon: '↩', text: 'Il plotone si allontana il più possibile dal nemico. Non potrà attaccare in questo turno.' },
};
