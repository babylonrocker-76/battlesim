// ============================================================================
//  BATTAGLIA CAMPALE — due eserciti schierati in linea si scontrano
// ----------------------------------------------------------------------------
//  1. Iniziativa: ogni schieramento tira 1d10 + bonus; chi vince colpisce per
//     primo (in caso di parità si ritira). Bonus PROVVISORI: +1 se il
//     comandante è vivo, +1 ulteriore per Giovanni dalle Bande Nere.
//  2. La battaglia si risolve in 3 scontri SIMULTANEI. In ogni scontro OGNI
//     soldato vivo di entrambi gli schieramenti sceglie un bersaglio (un soldato
//     di una truppa contro cui ha bonus, altrimenti un nemico a caso), tira per
//     colpire (1d20 vs CA) e, se colpisce, per il danno; i danni si applicano
//     tutti insieme a fine scontro, poi si contano morti e feriti.
//     Chi vince l'iniziativa ha +1 al colpire nel primo scontro.
//  3. Il comandante è in seconda linea: si può colpire solo quando è caduta
//     almeno metà dei plotoni del suo schieramento.
//  La battaglia termina prima se uno schieramento non ha più uomini.
// ============================================================================
import { typeInfo, unitInfo } from './troops.js';
import { aliveMen, livingIdx, strike, commanderProtected } from './combat.js';

export const BATTLE_CONFIG = {
  clashes: 3,
  initiativeHit: 1, // +1 al colpire nel primo scontro per chi vince l'iniziativa
  initiativeDie: 10,
  // bonus PROVVISORI all'iniziativa
  initiativeBonus(side, units, heroes, sideEffects) {
    const parts = [];
    const tr = sideEffects?.[side]?.training;
    if (tr?.init) parts.push({ label: `Allenamento: ${tr.name}`, value: tr.init });
    const cmd = units.find(u => u.side === side && u.type === 'comandante' && aliveMen(u) > 0);
    if (cmd) parts.push({ label: 'comandante in campo', value: 1 });
    if (cmd && heroes?.[side] === 'bande_nere') parts.push({ label: 'Il Gran Diavolo', value: 1 });
    return parts;
  },
};

const other = s => (s === 'red' ? 'blue' : 'red');

// Fotografia degli uomini per tipo: vivi, morti, feriti
function census(units, side) {
  const byType = {};
  let alive = 0, dead = 0, wounded = 0, men = 0;
  for (const u of units.filter(x => x.side === side)) {
    const max = unitInfo(u).hp;
    const t = (byType[u.type] ??= { men: 0, alive: 0, dead: 0, wounded: 0, platoons: 0 });
    t.platoons++;
    for (const h of u.men) {
      t.men++; men++;
      if (h <= 0) { t.dead++; dead++; } else { t.alive++; alive++; if (h < max) { t.wounded++; wounded++; } }
    }
  }
  return { men, alive, dead, wounded, byType };
}

// Scelta del bersaglio: truppe contro cui ha bonus, altrimenti chiunque
function chooseTarget(att, enemies, rand) {
  const bonus = typeInfo(att.type).bonusVs;
  const pool = enemies.filter(e => bonus.includes(e.type) && aliveMen(e) > 0);
  const list = (pool.length ? pool : enemies.filter(e => aliveMen(e) > 0));
  const slots = list.flatMap(u => livingIdx(u).map(i => [u, i]));
  if (!slots.length) return null;
  const [u, i] = slots[Math.floor(rand() * slots.length)];
  return { unit: u, man: i, preferred: pool.length > 0 };
}

// Una fase: tutti i soldati vivi di `side` attaccano
// engaged: id dei plotoni impegnati dalla parte che attacca (null = tutti)
function phase(side, units, ctxFor, rand, engaged, extra = {}) {
  const isEngaged = u => !engaged || engaged.has(u.id);
  const own = units.filter(u => u.side === side && aliveMen(u) > 0 && isEngaged(u));
  const enemies = units.filter(u => u.side !== side && isEngaged(u) && !commanderProtected(u, units));
  const rolls = [];
  const byUnit = {};
  // gli attaccanti sono contati all'inizio della fase
  const attackers = own.map(u => ({ u, n: aliveMen(u) }));
  for (const { u, n } of attackers) {
    const s = (byUnit[u.id] = { unitId: u.id, type: u.type, attacks: 0, hits: 0, dmg: 0, kills: 0, preferred: 0, targets: {} });
    for (let k = 0; k < n; k++) {
      const tg = chooseTarget(u, enemies, rand);
      if (!tg) break;
      const r = strike(u, tg.unit, tg.man, { ...ctxFor(u, tg.unit), ...extra }, rand, false);
      r.pref = tg.preferred;
      r.unit = tg.unit;
      rolls.push(r);
      s.attacks++; if (tg.preferred) s.preferred++;
      s.targets[tg.unit.type] = (s.targets[tg.unit.type] ?? 0) + 1;
      if (r.hit) { s.hits++; s.dmg += r.dmg; }
    }
  }
  return { side, rolls, byUnit };
}

// applica insieme i danni di tutte le fasi dello scontro, poi conta gli uccisi
function applyClash(phases) {
  for (const p of phases) for (const r of p.rolls) {
    if (r.hit) {
      const before = r.unit.men[r.man];
      r.unit.men[r.man] = Math.max(0, before - r.dmg);
      r.kill = before > 0 && r.unit.men[r.man] === 0;
      if (r.kill) p.byUnit[r.a].kills++;
    }
    delete r.unit;
  }
  return phases.map(p => ({
    side: p.side, rolls: p.rolls, byUnit: Object.values(p.byUnit),
    attacks: p.rolls.length, hits: p.rolls.filter(r => r.hit).length,
    dmg: p.rolls.reduce((a, r) => a + r.dmg, 0), kills: p.rolls.filter(r => r.kill).length,
  }));
}

export function rollInitiative(units, heroes, rand = Math.random, sideEffects = null) {
  const rolls = [];
  let res;
  do {
    res = {};
    for (const side of ['red', 'blue']) {
      const parts = BATTLE_CONFIG.initiativeBonus(side, units, heroes, sideEffects);
      const roll = 1 + Math.floor(rand() * BATTLE_CONFIG.initiativeDie);
      res[side] = { roll, parts, bonus: parts.reduce((a, p) => a + p.value, 0) };
      res[side].total = roll + res[side].bonus;
    }
    rolls.push(res);
  } while (res.red.total === res.blue.total && rolls.length < 20);
  const first = res.red.total >= res.blue.total ? 'red' : 'blue';
  return { ...res, first, rerolls: rolls.length - 1, history: rolls };
}

// units: tutti i plotoni (vengono modificati). ctxFor(att, def) -> contesto di
// combattimento (terreno, aura, eroi). Restituisce il rapporto completo.
// attackerIds/defenderIds: plotoni impegnati (null = tutto l'esercito)
export function resolveLineBattle(units, { attackerSide, heroes, ctxFor, rand = Math.random, attackerIds = null, defenderIds = null, sideEffects = null }) {
  const engaged = attackerIds || defenderIds ? new Set([
    ...units.filter(u => u.side === attackerSide && (!attackerIds || attackerIds.includes(u.id))).map(u => u.id),
    ...units.filter(u => u.side !== attackerSide && (!defenderIds || defenderIds.includes(u.id))).map(u => u.id),
  ]) : null;
  const inFight = u => !engaged || engaged.has(u.id);
  const start = { red: census(units, 'red'), blue: census(units, 'blue') };
  const snap = new Map(units.map(u => [u.id, [...u.men]]));
  const initiative = rollInitiative(units, heroes, rand, sideEffects);
  const order = [initiative.first, other(initiative.first)];
  const clashes = [];
  for (let n = 1; n <= BATTLE_CONFIG.clashes; n++) {
    if (order.some(s => !units.some(u => u.side === s && aliveMen(u) > 0 && inFight(u)))) break;
    const before = { red: census(units, 'red'), blue: census(units, 'blue') };
    const phases = applyClash(order.map(side => phase(side, units, ctxFor, rand, engaged, { clash: n, initiative: n === 1 && side === initiative.first ? BATTLE_CONFIG.initiativeHit : 0 })));
    const after = { red: census(units, 'red'), blue: census(units, 'blue') };
    const delta = s => ({
      dead: after[s].dead - before[s].dead,
      wounded: after[s].wounded,
      newWounds: phases.find(p => p.side === other(s)).rolls.filter(r => r.hit && !r.kill).length,
    });
    clashes.push({ n, phases, before, after, losses: { red: delta('red'), blue: delta('blue') } });
  }
  const end = { red: census(units, 'red'), blue: census(units, 'blue') };
  const lost = s => end[s].dead - start[s].dead;
  const winner = lost('red') === lost('blue') ? null : (lost('red') < lost('blue') ? 'red' : 'blue');
  // riepilogo per plotone: uomini prima/dopo e azioni su tutti gli scontri
  const platoons = units.filter(inFight).map(u => {
    const acts = clashes.flatMap(c => c.phases.flatMap(p => p.byUnit.filter(b => b.unitId === u.id)));
    const targets = {};
    for (const a of acts) for (const [k, v] of Object.entries(a.targets)) targets[k] = (targets[k] ?? 0) + v;
    const recv = clashes.flatMap(c => c.phases.flatMap(p => p.rolls.filter(r => r.t === u.id)));
    return {
      id: u.id, side: u.side, type: u.type, maxHp: unitInfo(u).hp, before: snap.get(u.id), after: [...u.men],
      attacks: acts.reduce((a, b) => a + b.attacks, 0), hits: acts.reduce((a, b) => a + b.hits, 0),
      dmg: acts.reduce((a, b) => a + b.dmg, 0), kills: acts.reduce((a, b) => a + b.kills, 0),
      preferred: acts.reduce((a, b) => a + b.preferred, 0), targets,
      taken: recv.length, takenHits: recv.filter(r => r.hit).length, takenDmg: recv.reduce((a, r) => a + r.dmg, 0),
    };
  });
  return { kind: 'battle', attackerSide, attackerIds, defenderIds, initiative, clashes, start, end, winner, platoons };
}
