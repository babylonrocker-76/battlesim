// Battaglie simulate per verificare le meccaniche (node tools/simulate.mjs [N]).
import { resolveLineBattle } from '../shared/battle.js';
import { TROOP_TYPES, typeInfo } from '../shared/troops.js';
import { Game } from '../server/game.js';
import { aliveMen } from '../shared/combat.js';

const N = +(process.argv[2] || 2000);
const TYPES = Object.keys(TROOP_TYPES);
const short = { milizia: 'Mil', fanteria_leggera: 'FantL', picchiere: 'Picc', spadaccino: 'Spad', arciere: 'Arc', cavalleria_leggera: 'CavL', cavalleria_pesante: 'CavP' };
let id = 0;
const mk = (side, type) => { const t = typeInfo(type); return { id: `u${++id}`, side, type, men: Array(t.men).fill(t.hp), effects: {}, col: 0, row: 0 }; };
const ctxFor = () => ({});
const pct = x => `${Math.round(100 * x)}%`;
const out = {};

// 1) duelli plotone contro plotone (3 scontri), perdite in % degli uomini
const duel = {};
for (const a of TYPES) for (const b of TYPES) {
  let lossA = 0, lossB = 0, winsA = 0, wipeA = 0, wipeB = 0;
  for (let i = 0; i < N; i++) {
    const A = mk('red', a), B = mk('blue', b);
    resolveLineBattle([A, B], { attackerSide: 'red', heroes: {}, ctxFor });
    const la = 1 - aliveMen(A) / A.men.length, lb = 1 - aliveMen(B) / B.men.length;
    lossA += la; lossB += lb; if (lb > la) winsA++; if (!aliveMen(A)) wipeA++; if (!aliveMen(B)) wipeB++;
  }
  duel[`${a}|${b}`] = { lossA: lossA / N, lossB: lossB / N, win: winsA / N, wipeA: wipeA / N, wipeB: wipeB / N };
}
out.duel = duel;
console.log(`\n1) DUELLI 1 plotone contro 1 (${N} battaglie ciascuno): % di vittorie della riga (perde meno uomini in proporzione)`);
console.log('        ' + TYPES.map(t => short[t].padStart(6)).join(''));
for (const a of TYPES) console.log(short[a].padEnd(8) + TYPES.map(b => pct(duel[`${a}|${b}`].win).padStart(6)).join(''));

// 2) bonus/malus: verifica che il vantaggio scritto nelle regole si veda nei risultati
console.log('\n2) BONUS/MALUS DICHIARATI → risultato medio nel duello (perdite riga / perdite colonna)');
for (const a of TYPES) {
  const t = TROOP_TYPES[a];
  for (const b of t.bonusVs.filter(x => TROOP_TYPES[x])) { const d = duel[`${a}|${b}`]; console.log(`  ${short[a]} bonus vs ${short[b]}: vince ${pct(d.win)}  (perdite ${pct(d.lossA)} / ${pct(d.lossB)})`); }
  for (const b of t.malusVs.filter(x => TROOP_TYPES[x])) { const d = duel[`${a}|${b}`]; console.log(`  ${short[a]} malus vs ${short[b]}: vince ${pct(d.win)}  (perdite ${pct(d.lossA)} / ${pct(d.lossB)})`); }
}

// 3) probabilità di colpire e danno atteso per soldato
console.log('\n3) PROBABILITÀ DI COLPIRE (1d20 ≥ CA, 20 sempre, 1 mai) senza modificatori');
for (const ac of [8, 10, 12, 14, 15, 16]) { const p = Math.min(0.95, Math.max(0.05, (21 - ac) / 20)); console.log(`  CA ${ac}: ${pct(p)}  (con bonus +2: ${pct(Math.min(0.95, (23 - ac) / 20))}, con malus −2: ${pct(Math.max(0.05, (19 - ac) / 20))})`); }

// 4) partite complete con l'esercito iniziale: entrambi attaccano con tutto ogni turno
function fullGames(heroes, n = N) {
  const res = { turns: [], cmd: 0, army: 0, firstTurn: 0, attackerWins: 0, initWins: 0, redWins: 0, assaults: [] };
  for (let i = 0; i < n; i++) {
    const g = new Game('S', 'radura'); g.join('A', 'a', heroes[0]); g.join('B', 'b', heroes[1]);
    let firstInit = null, assaults = 0;
    while (g.phase === 'playing' && g.turn < 40) {
      const r = g.battle(g.active); assaults++;
      if (!firstInit) firstInit = r.initiative.first;
      if (g.phase === 'playing') g.endTurn(g.active);
    }
    res.turns.push(g.turn); res.assaults.push(assaults);
    if (g.endReason === 'commander') res.cmd++; else res.army++;
    if (g.turn === 1) res.firstTurn++;
    if (g.winner === 'red') res.attackerWins++;
    if (g.winner === firstInit) res.initWins++;
  }
  const avg = a => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
  return { ...res, avgTurns: avg(res.turns), avgAssaults: avg(res.assaults) };
}
const fg = fullGames(['sforza', 'colleoni']);
out.full = fg;
console.log(`\n4) PARTITE COMPLETE (${N}), esercito iniziale 4 fanteria leggera + 2 arcieri + comandante, entrambi attaccano con tutto ogni turno`);
console.log(`  turni medi ${fg.avgTurns}, assalti medi ${fg.avgAssaults}`);
console.log(`  finite al 1° turno: ${pct(fg.firstTurn / N)}`);
console.log(`  finite per caduta del comandante: ${pct(fg.cmd / N)}, per annientamento: ${pct(fg.army / N)}`);
console.log(`  vince chi attacca per primo (Rosso): ${pct(fg.attackerWins / N)}`);
console.log(`  vince chi vince la prima iniziativa: ${pct(fg.initWins / N)}`);

// 5) quanto spesso il comandante viene preso di mira in una battaglia campale
let cmdHits = 0, cmdDeadFirst = 0, M = 1000;
for (let i = 0; i < M; i++) {
  const g = new Game('S', 'radura'); g.join('A', 'a', 'sforza'); g.join('B', 'b', 'colleoni');
  const r = g.battle('red');
  const bc = g.units.find(u => u.side === 'blue' && u.type === 'comandante');
  cmdHits += r.clashes.flatMap(c => c.phases.flatMap(p => p.rolls)).filter(x => x.t === bc.id).length;
  if (!aliveMen(bc)) cmdDeadFirst++;
}
console.log(`\n5) COMANDANTE: colpi ricevuti in media in una battaglia campale ${(cmdHits / M).toFixed(1)}; ucciso nel primo assalto: ${pct(cmdDeadFirst / M)}`);

// 6) eroi a confronto (partite complete, 500 per coppia, a lati alterni)
const HEROES = ['bande_nere', 'colleoni', 'acuto', 'sforza', 'gattamelata'];
console.log('\n6) EROI: % di vittorie (partite complete, lati alterni)');
const hw = Object.fromEntries(HEROES.map(h => [h, 0])), hp = Object.fromEntries(HEROES.map(h => [h, 0]));
for (const a of HEROES) for (const b of HEROES) if (a !== b) {
  for (let i = 0; i < 150; i++) {
    const g = new Game('S', 'radura'); g.join('A', 'a', a); g.join('B', 'b', b);
    while (g.phase === 'playing' && g.turn < 40) { g.battle(g.active); if (g.phase === 'playing') g.endTurn(g.active); }
    hp[a]++; hp[b]++; hw[g.winner === 'red' ? a : b]++;
  }
}
for (const h of HEROES) console.log(`  ${h.padEnd(12)} ${pct(hw[h] / hp[h])}`);
