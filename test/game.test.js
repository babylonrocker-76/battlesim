import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { SCENARIOS } from '../shared/scenarios.js';
import { reachable, attackTargets } from '../shared/rules.js';
import { aliveMen } from '../shared/combat.js';
import { TROOP_TYPES, typeInfo } from '../shared/troops.js';

// Battaglia in 5 fasi: chi è di turno dà battaglia (se challenge), poi i giocatori umani
// scelgono schieramento e potere/carta. opts[side] = { formation, prepare }
function fight(g, opts = {}, challenge = true) {
  if (challenge) g.action(g.active, { type: 'challenge' });
  for (const x of ['red', 'blue']) if (!g.isBot(x) && g.stage === 'deploy' && !g.pending.deploy[x]) g.action(x, { type: 'deploy', formation: opts[x]?.formation ?? 'keep' });
  let r = null;
  for (const x of ['red', 'blue']) if (!g.isBot(x) && g.stage === 'prepare' && !g.pending.prepare[x]) r = g.action(x, { type: 'prepare', ...(opts[x]?.prepare ?? { use: 'none' }) }) ?? r;
  return r;
}

test('statistiche delle truppe come da design', () => {
  const t = TROOP_TYPES;
  assert.deepEqual([t.milizia.armorClass, t.milizia.damage, t.milizia.hp, t.milizia.men], [8, '1d6', 6, 10]);
  assert.deepEqual([t.cavalleria_pesante.armorClass, t.cavalleria_pesante.damage, t.cavalleria_pesante.hp, t.cavalleria_pesante.men], [14, '1d8+2', 10, 5]);
  assert.equal(t.cavalleria_leggera.men, 5);
});

test('ogni scenario genera una mappa giocabile', () => {
  for (const s of Object.keys(SCENARIOS)) {
    const g = new Game('T', s, 123);
    assert.equal(g.units.length, 14);
    assert.ok(g.units.every(u => !['river', 'wall'].includes(g.map.terrain[u.row * g.map.cols + u.col])));
    const pos = new Set(g.units.map(u => `${u.col},${u.row}`));
    assert.equal(pos.size, 14, 'nessuna unità sovrapposta');
  }
});

test('partita simulata fino alla vittoria', () => {
  const g = new Game('T', 'radura', 7);
  g.join('A', 'a'); g.join('B', 'b');
  assert.equal(g.phase, 'playing');
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 100) {
    const r = fight(g, { red: { formation: 'classico' }, blue: { formation: 'linea' } });
    assert.equal(r.kind, 'battle');
  }
  assert.equal(g.phase, 'ended', `finita dopo ${g.turn} turni`);
  console.log(`vince ${g.winner} al turno ${g.turn}`);
});

test('azioni non valide sono rifiutate', () => {
  const g = new Game('T', 'ponte', 1);
  g.join('A', 'a'); g.join('B', 'b');
  const blue = g.units.find(u => u.side === 'blue');
  assert.throws(() => g.action('blue', { type: 'move', unitId: blue.id, col: 0, row: 0 }), /turno/);
  const red = g.units.find(u => u.side === 'red' && u.type === 'fanteria_leggera');
  assert.throws(() => g.action('red', { type: 'move', unitId: red.id, col: 31, row: 0 }), /raggiungibile/);
});

import { HEROES, HERO_IDS } from '../shared/heroes.js';
import { movePoints, attackRange } from '../shared/rules.js';

test('eroi: assegnazione, niente doppioni, statistiche del comandante', () => {
  const g = new Game('T', 'radura', 3);
  g.join('A', 'a', 'colleoni'); g.join('B', 'b', 'colleoni');
  assert.equal(g.heroes.red, 'colleoni');
  assert.notEqual(g.heroes.blue, 'colleoni');
  const cmd = g.units.find(u => u.side === 'red' && u.type === 'comandante');
  assert.equal(cmd.heroId, 'colleoni');
  assert.equal(cmd.men.length, 5);
});

test('eroi: passivi e abilità attive', () => {
  const g = new Game('T', 'radura', 3);
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'acuto');
  const cmdR = g.units.find(u => u.side === 'red' && u.type === 'comandante');
  const lc = { ...cmdR, type: 'cavalleria_leggera', heroId: undefined };
  assert.equal(movePoints(lc, g.opts()), 8);
  const arc = g.units.find(u => u.side === 'blue' && u.type === 'arciere');
  assert.equal(attackRange(arc, g.opts()), 5);
  // il potere si usa solo nella fase «Potere o carta», una volta per partita
  assert.throws(() => g.action('red', { type: 'hero' }), /Potere o carta/);
  const r = fight(g, { red: { prepare: { use: 'hero' } } });
  assert.equal(r.reveal.red.use, 'hero');
  assert.ok(g.heroUsed.red && !g.sideEffects.red.cavalryCharge, 'effetto solo per quella battaglia');
  if (g.phase === 'playing') {
    g.action('blue', { type: 'challenge' });
    g.action('red', { type: 'deploy', formation: 'keep' }); g.action('blue', { type: 'deploy', formation: 'keep' });
    assert.throws(() => g.action('red', { type: 'prepare', use: 'hero' }), /già stato usato/);
  }
  for (const id of HERO_IDS) {
    const h = new Game('T', 'ponte', 5); h.join('A', 'a', id); h.join('B', 'b');
    fight(h, { red: { prepare: { use: 'hero' } } });
    assert.ok(h.log.some(l => l.text.includes(HEROES[id].active.name)), id);
  }
});

import { distance as hexDist } from '../shared/hex.js';

test('schieramento in linea: un\'unica linea, eserciti a distanza di scontro', () => {
  const g = new Game('T', 'radura', 11);
  for (const side of ['red', 'blue']) {
    const cols = new Set(g.units.filter(u => u.side === side).map(u => u.col));
    assert.ok(cols.size <= 2, `${side}: linea su una colonna (${[...cols]})`);
  }
  const gap = Math.min(...g.units.filter(u => u.side === 'red').flatMap(r => g.units.filter(b => b.side === 'blue').map(b => hexDist(r, b))));
  assert.ok(gap >= 4 && gap <= 7, `distanza tra le linee: ${gap}`);
  for (const s of Object.keys(SCENARIOS)) {
    const h = new Game('T', s, 5);
    assert.ok(h.units.every(u => !['river', 'wall', 'gate', 'city', 'castle'].includes(h.map.terrain[u.row * h.map.cols + u.col])), s);
  }
});

test('tattiche: attacca, muovi, ritirati', () => {
  const g = new Game('T', 'radura', 11);
  g.join('A', 'a'); g.join('B', 'b');
  const red = () => g.units.filter(u => u.side === 'red');
  const minGap = () => Math.min(...red().flatMap(r => g.units.filter(b => b.side === 'blue').map(b => hexDist(r, b))));
  const before = minGap();
  g.action('red', { type: 'order', tactic: 'muovi' });
  assert.ok(minGap() < before, 'muovi avvicina');
  assert.ok(red().every(u => !u.attacked || u.type === 'arciere'), 'muovi non attacca');
  g.action('red', { type: 'endTurn' });
  const f = g.units.find(u => u.side === 'blue' && u.type === 'fanteria_leggera');
  const d0 = Math.min(...red().map(r => hexDist(r, f)));
  g.action('blue', { type: 'order', tactic: 'ritirati', unitId: f.id });
  assert.ok(Math.min(...red().map(r => hexDist(r, f))) >= d0 && f.attacked, 'ritirata');
  g.action('blue', { type: 'order', tactic: 'attacca' });
  assert.equal(g.stage, 'deploy', '«Attacca» dà battaglia: si passa agli schieramenti');
  assert.throws(() => g.action('blue', { type: 'order', tactic: 'muovi' }), /fase in corso/);
});

test('battaglia campale: iniziativa, 3 scontri, colpi soldato per soldato', async () => {
  const { resolveLineBattle, rollInitiative } = await import('../shared/battle.js');
  const { strike } = await import('../shared/combat.js');
  // il bersaglio preferito è una truppa contro cui si ha bonus
  const arc = { id: 'a', side: 'red', type: 'arciere', men: Array(10).fill(8), effects: {} };
  const units = [arc,
    { id: 'b1', side: 'blue', type: 'spadaccino', men: Array(10).fill(10), effects: {} },
    { id: 'b2', side: 'blue', type: 'fanteria_leggera', men: Array(10).fill(8), effects: {} }];
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const r = resolveLineBattle(units, { attackerSide: 'red', heroes: {}, ctxFor: () => ({}), rand });
  assert.ok(r.clashes.length >= 1 && r.clashes.length <= 3);
  const redRolls = r.clashes.flatMap(c => c.phases.filter(p => p.side === 'red').flatMap(p => p.rolls));
  assert.ok(redRolls.every(x => x.t === 'b2'), 'gli arcieri tirano sulla fanteria leggera (bonus)');
  const blueRolls = r.clashes.flatMap(c => c.phases.filter(p => p.side === 'blue').flatMap(p => p.rolls));
  assert.ok(blueRolls.every(x => x.t === 'a'));
  // chi ha l'iniziativa attacca per primo in ogni scontro
  assert.ok(r.clashes.every(c => c.phases[0].side === r.initiative.first));
  assert.ok(r.initiative[r.initiative.first].total > r.initiative[r.initiative.first === 'red' ? 'blue' : 'red'].total);
  // i danni sono sui singoli soldati e i conti tornano
  for (const s of ['red', 'blue']) assert.equal(r.end[s].alive + r.end[s].dead, r.end[s].men);
  const dealtToB2 = redRolls.reduce((a, x) => a + x.dmg, 0);
  assert.ok(80 - units[2].men.reduce((a, h) => a + h, 0) <= dealtToB2);
  // bonus: +2 colpire, +1 danno; malus: −2 / −1
  const h = strike({ id: 'x', type: 'arciere', men: [8], effects: {} }, { id: 'y', type: 'milizia', men: [6], effects: {} }, 0, {}, () => 0.5);
  assert.equal(h.mod, 2); assert.equal(h.dmgMod, 1);
  const m = strike({ id: 'x', type: 'fanteria_leggera', men: [8], effects: {} }, { id: 'y', type: 'arciere', men: [8], effects: {} }, 0, {}, () => 0.5);
  assert.equal(m.mod, -2); assert.equal(m.dmgMod, -1);
  assert.ok(['red', 'blue'].includes(rollInitiative(units, {}).first));
});

test('battaglia campale nel gioco: le 5 fasi, cronaca e rapporto', () => {
  const g = new Game('T', 'radura', 3);
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'colleoni');
  assert.equal(g.stage, 'facing');
  assert.throws(() => g.action('blue', { type: 'challenge' }), /turno/, 'dà battaglia solo chi è di turno');
  assert.throws(() => g.action('red', { type: 'battle' }));
  g.action('red', { type: 'challenge' });
  assert.equal(g.stage, 'deploy');
  g.action('blue', { type: 'deploy', formation: 'quadrato' });
  assert.deepEqual(g.publicState().pending.deploy, { red: false, blue: true }, 'si vede solo chi ha scelto, non cosa');
  assert.ok(g.units.filter(u => u.side === 'blue').every(u => u.formation !== 'quadrato'), 'scelta segreta finché non scelgono tutti');
  assert.throws(() => g.action('blue', { type: 'deploy', formation: 'linea' }), /già scelto/);
  g.action('red', { type: 'deploy', formation: 'cuneo' });
  assert.equal(g.stage, 'prepare');
  assert.ok(g.units.filter(u => u.side === 'blue' && aliveMen(u) > 0).every(u => u.formation === 'quadrato'));
  assert.deepEqual([g.hands.red.length, g.hands.blue.length], [0, 0], 'si parte senza carte');
  assert.equal(g.action('red', { type: 'prepare', use: 'none' }), null);
  const r = g.action('blue', { type: 'prepare', use: 'none' });
  assert.equal(r.kind, 'battle');
  assert.ok(r.initiative.red.parts.some(p => p.label === 'Il Gran Diavolo'));
  assert.equal(r.formations.red.id, 'cuneo'); assert.equal(r.formations.blue.id, 'quadrato');
  assert.equal(r.reveal.blue.formation, 'quadrato');
  assert.ok(g.log.some(l => /Scontro 1:/.test(l.text)));
  if (r.winner) { assert.equal(g.hands[r.winner].length, 1, 'chi vince lo scontro trova una carta'); assert.equal(r.cardWon.side, r.winner); }
  else assert.equal(g.hands.red.length + g.hands.blue.length, 0);
  const st = g.publicState();
  assert.ok(st.lastBattle && !st.lastBattle.clashes[0].phases[0].rolls, 'nello stato il rapporto è senza tiri');
  if (g.phase === 'playing') { assert.equal(g.active, 'blue'); assert.equal(g.stage, 'facing'); }
});

test('carte in battaglia e avversario computer', () => {
  const g = new Game('T', 'radura', 4);
  g.join('A', 'a', 'sforza');
  g.addBot();
  assert.equal(g.phase, 'playing'); assert.equal(g.bot, 'blue');
  g.hands.red = [{ uid: 'c1', card: 'carica' }, { uid: 'c2', card: 'muro_scudi' }, { uid: 'c3', card: 'marcia_forzata' }];
  g.action('red', { type: 'challenge' });
  assert.ok(g.pending.deploy.blue, 'il computer sceglie subito lo schieramento');
  g.action('red', { type: 'deploy', formation: 'classico' });
  assert.ok(g.pending.prepare.blue, 'il computer sceglie subito potere o carta');
  const inf = g.units.find(u => u.side === 'red' && u.type === 'fanteria_leggera');
  assert.throws(() => g.action('red', { type: 'prepare', use: 'card', cardUid: 'c1', unitId: inf.id }), /cavalleria/);
  const r = g.action('red', { type: 'prepare', use: 'card', cardUid: 'c3' });
  assert.equal(r.kind, 'battle');
  assert.equal(r.reveal.red.card, 'marcia_forzata');
  assert.ok(r.initiative.red.parts.some(p => p.label === 'Marcia forzata'));
  assert.ok(!g.hands.red.some(c => c.uid === 'c3'), 'la carta giocata esce dalla mano');
  assert.ok(!g.sideEffects.red.forcedMarch, 'effetto solo per quella battaglia');
  if (g.phase === 'playing') {
    assert.equal(g.active, 'blue');
    assert.equal(g.playBot(), null);
    assert.equal(g.stage, 'deploy'); assert.equal(g.pending.challenger, 'blue');
    const r2 = fight(g, { red: { formation: 'quadrato' } }, false);
    assert.equal(r2.attackerSide, 'blue');
    assert.ok(g.phase === 'ended' || (g.active === 'red' && g.stage === 'facing'));
  }
});

test('regole 1, 3, 4: scontri simultanei, comandante in seconda linea, cavalleria contro arcieri', async () => {
  const { resolveLineBattle } = await import('../shared/battle.js');
  const { activeEdge, commanderProtected } = await import('../shared/combat.js');
  const mk = (id, side, type, n, hp) => ({ id, side, type, men: Array(n).fill(hp), effects: {} });
  // 1) simultanei: nel 1° scontro entrambi attaccano con tutti gli uomini di inizio scontro
  const units = [mk('a', 'red', 'fanteria_leggera', 10, 8), mk('b', 'blue', 'fanteria_leggera', 10, 8)];
  const r = resolveLineBattle(units, { attackerSide: 'red', heroes: {}, ctxFor: () => ({}) });
  assert.equal(r.clashes[0].phases[0].attacks, 10); assert.equal(r.clashes[0].phases[1].attacks, 10);
  const first = r.clashes[0].phases[0].rolls, second = r.clashes[1]?.phases[0].rolls ?? [];
  assert.ok(first.every(x => x.mod === 1), 'iniziativa +1 nel primo scontro');
  assert.ok(second.every(x => x.mod === 0), 'nessun bonus di iniziativa dopo il primo scontro');
  // 3) comandante protetto finché non cade metà dei plotoni
  const cmd = mk('c', 'blue', 'comandante', 5, 12);
  const inf = [1, 2, 3, 4].map(i => mk('f' + i, 'blue', 'fanteria_leggera', 10, 8));
  assert.ok(commanderProtected(cmd, [cmd, ...inf]));
  inf[0].men.fill(0); assert.ok(commanderProtected(cmd, [cmd, ...inf]));
  inf[1].men.fill(0); assert.ok(!commanderProtected(cmd, [cmd, ...inf]), 'esposto dopo la caduta di metà dei plotoni');
  const r2 = resolveLineBattle([mk('x', 'red', 'spadaccino', 10, 10), cmd, ...inf.map(u => ({ ...u, men: Array(10).fill(8) }))], { attackerSide: 'red', heroes: {}, ctxFor: () => ({}) });
  assert.ok(r2.clashes.flatMap(c => c.phases[0].side === 'red' ? c.phases[0].rolls : c.phases[1].rolls).every(x => x.t !== 'c'), 'comandante mai colpito mentre è protetto');
  // 4) cavalleria contro arcieri
  const cav = { type: 'cavalleria_leggera' }, arc = { type: 'arciere' };
  assert.deepEqual([activeEdge(arc, cav, { clash: 1 }).bonus, activeEdge(arc, cav, { clash: 1 }).malus, activeEdge(arc, cav, { clash: 2 }).malus], [false, true, true], 'arcieri: nessun bonus contro la cavalleria');
  assert.deepEqual([activeEdge(cav, arc, { clash: 1 }).malus, activeEdge(cav, arc, { clash: 3 }).bonus], [true, true]);
  assert.ok(!activeEdge(arc, cav, { ranged: true }).bonus && activeEdge(cav, arc, {}).bonus);
});

test('allenamento: eserciti scelti, avversario computer e difficoltà', async () => {
  const { Game } = await import('../server/game.js');
  const { DIFFICULTIES, sanitizeArmy, TRAINING } = await import('../shared/training.js');
  const g = new Game('TR1', 'radura');
  g.setupTraining({ name: 'Io', token: 't1', hero: 'sforza', army: ['cavalleria_pesante', 'picchiere', 'arciere'] },
    { hero: 'acuto', difficulty: 'condottiero', army: ['milizia', 'milizia', 'spadaccino'] });
  assert.equal(g.phase, 'playing'); assert.equal(g.bot, 'blue');
  assert.deepEqual(g.heroes, { red: 'sforza', blue: 'acuto' });
  const types = s => g.units.filter(u => u.side === s).map(u => u.type).sort();
  assert.deepEqual(types('red'), ['arciere', 'cavalleria_pesante', 'comandante', 'picchiere']);
  assert.deepEqual(types('blue'), ['comandante', 'milizia', 'milizia', 'spadaccino']);
  assert.equal(g.publicState().training.difficulty, 'condottiero');
  assert.equal(g.sideEffects.blue.training.hit, DIFFICULTIES.condottiero.hit);
  // la difficoltà entra nei tiri del computer (colpire e iniziativa)
  const r = fight(g);
  assert.ok(r.initiative.blue.parts.some(p => p.label.includes('Condottiero')));
  // input ripulito: tipi sconosciuti ignorati, limite di plotoni, mai vuoto
  assert.equal(sanitizeArmy(Array(30).fill('arciere')).length, TRAINING.maxPerType);
  assert.ok(sanitizeArmy(['comandante', 'drago']).length > 0);
  // la partita di allenamento non compare tra le partite aperte e il computer la gioca fino in fondo
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 100) { if (g.active === 'red') fight(g); else { g.playBot(); fight(g, {}, false); } }
  assert.equal(g.phase, 'ended');
});

test('schieramenti: disposizione sul campo, ruoli e effetti in battaglia', async () => {
  const { Game } = await import('../server/game.js');
  const { FORMATIONS, FORMATION_IDS } = await import('../shared/formations.js');
  const { resolveLineBattle } = await import('../shared/battle.js');
  const army = ['fanteria_leggera', 'fanteria_leggera', 'picchiere', 'spadaccino', 'arciere', 'arciere', 'cavalleria_leggera', 'cavalleria_pesante'];
  for (const id of FORMATION_IDS) {
    const g = new Game('F' + id, 'radura');
    g.setupTraining({ name: 'Io', token: 't', hero: 'sforza', army }, { difficulty: 'soldato', army });
    g.formation('red', id);
    const red = g.units.filter(u => u.side === 'red');
    assert.equal(new Set(red.map(u => `${u.col},${u.row}`)).size, red.length, `${id}: un plotone per esagono`);
    assert.ok(red.every(u => u.formation === id && u.role && u.moved), `${id}: ruoli assegnati`);
    assert.ok(new Set(g.units.map(u => `${u.col},${u.row}`)).size === g.units.length, `${id}: nessuna sovrapposizione col nemico`);
  }
  const g = new Game('F2', 'radura');
  g.setupTraining({ name: 'Io', token: 't', hero: 'sforza', army }, { difficulty: 'soldato', army });
  g.formation('red', 'classico');
  assert.deepEqual(g.units.filter(u => u.side === 'red' && u.type === 'arciere').map(u => u.role), ['rear', 'rear']);
  assert.ok(g.units.filter(u => u.side === 'red' && u.type.startsWith('cavalleria')).every(u => u.role === 'flank'));
  assert.throws(() => g.formation('red', 'boh'));

  const mk = (id, side, type, role, formation) => ({ id, side, type, role, formation, men: Array(type.startsWith('cav') ? 5 : 10).fill(10), effects: {} });
  // retrovie: la fanteria nemica non colpisce gli arcieri finché la prima linea regge
  const u1 = [mk('a', 'red', 'fanteria_leggera', 'front', 'classico'), mk('b', 'red', 'arciere', 'rear', 'classico'),
    mk('c', 'blue', 'fanteria_leggera', 'front', 'linea'), mk('d', 'blue', 'fanteria_leggera', 'front', 'linea')];
  const r1 = resolveLineBattle(u1, { attackerSide: 'blue', heroes: {}, ctxFor: () => ({}) });
  const blueRolls = r1.clashes[0].phases.find(p => p.side === 'blue').rolls;
  assert.ok(blueRolls.every(x => x.t === 'a'), 'arcieri al riparo nel 1° scontro');
  assert.equal(r1.formations.red.id, 'classico');
  // riserva: assente nel 1° scontro, poi entra fresca
  const u2 = [mk('a', 'red', 'fanteria_leggera', 'front', 'doppia'), mk('r', 'red', 'spadaccino', 'reserve', 'doppia'), mk('c', 'blue', 'milizia', 'front', 'linea')];
  u2[2].men = Array(10).fill(30);
  const r2 = resolveLineBattle(u2, { attackerSide: 'red', heroes: {}, ctxFor: () => ({}) });
  const redPh = n => r2.clashes[n].phases.find(p => p.side === 'red');
  assert.ok(!redPh(0).byUnit.some(b => b.unitId === 'r'), 'la riserva non combatte nel 1° scontro');
  assert.ok(redPh(1).byUnit.some(b => b.unitId === 'r'), 'la riserva entra nel 2° scontro');
  assert.ok(r2.clashes[0].phases.find(p => p.side === 'blue').rolls.every(x => x.t === 'a'), 'la riserva non si colpisce nel 1° scontro');
  // aggiramento e quadrato
  const u3 = [mk('k', 'red', 'cavalleria_leggera', 'flank', 'classico'), mk('f', 'red', 'fanteria_leggera', 'front', 'classico'),
    mk('x', 'blue', 'fanteria_leggera', 'front', 'cuneo'), mk('y', 'blue', 'arciere', 'rear', 'cuneo')];
  const r3 = resolveLineBattle(u3, { attackerSide: 'red', heroes: {}, ctxFor: () => ({}) });
  assert.ok(r3.formations.red.notes.some(n => n.includes('aggirano')), 'il cuneo ha i fianchi scoperti');
  assert.ok(r3.clashes[0].phases.find(p => p.side === 'red').rolls.some(x => x.t === 'y'), 'chi aggira colpisce le retrovie');
  assert.equal(FORMATIONS.quadrato.coversFlanks, true);
});

test('mura: ritirata, assedio con macchine, sortita della cavalleria, fame e resa', () => {
  const g = new Game('T', 'castello', 5);
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'colleoni');
  g.units.find(u => u.side === 'blue' && u.type === 'fanteria_leggera').type = 'cavalleria_leggera';
  g.action('red', { type: 'challenge' });
  assert.equal(g.stage, 'refuge');
  assert.throws(() => g.action('red', { type: 'refuge', choice: 'walls' }), /difende/);
  g.action('blue', { type: 'refuge', choice: 'walls' });
  assert.equal(g.stage, 'siegeChoice');
  assert.ok(g.units.filter(u => u.side === 'blue').every(u => u.walls));
  const T = (u) => g.map.terrain[u.row * g.map.cols + u.col];
  assert.ok(g.units.filter(u => u.side === 'blue' && u.type === 'arciere').every(u => ['wall', 'gate'].includes(T(u))), 'arcieri sulle mura');
  g.action('red', { type: 'siege', choice: 'siege' });
  assert.equal(g.active, 'blue');
  const men0 = g.units.filter(u => u.side === 'blue').reduce((a, u) => a + aliveMen(u), 0);
  assert.equal(g.siege.days, 90 + Math.round(men0 / 2), 'castello 90 giorni + metà degli uomini della guarnigione');
  assert.equal(g.siege.ac, 3, 'le mura del castello danno +3 CA');
  assert.equal(g.siege.provisions, Math.ceil(g.siege.days / 15), 'turni da 15 giorni');
  assert.equal(g.siege.gold, 250);
  assert.throws(() => g.action('blue', { type: 'build', engine: 'ariete' }), /assedio/);
  const redMen = () => g.units.filter(u => u.side === 'red').reduce((a, u) => a + aliveMen(u), 0);
  g.action('blue', { type: 'endTurn' });
  // a ogni turno il campo paga le vettovaglie
  const camp1 = g.siege.camp;
  assert.ok(camp1 > 0 && g.siege.gold === 250 - camp1, 'vettovaglie del campo');
  // l'ariete richiede 1 turno
  g.action('red', { type: 'build', engine: 'ariete' });
  assert.equal(g.siege.building.engine, 'ariete');
  assert.equal(g.siege.gold, 210 - camp1, 'l\'ariete costa 40 fiorini');
  g.action('blue', { type: 'endTurn' });
  assert.deepEqual(g.siege.built, ['ariete']);
  // il trabucco 3 turni; nel frattempo la cavalleria blu esce
  g.action('red', { type: 'build', engine: 'trabucco' });
  assert.throws(() => g.action('red', { type: 'build', engine: 'torre' }));
  assert.equal(g.siege.gold, 60 - g.siege.camp);
  assert.deepEqual(g.siegeReport(), { attacker: 'bande_nere', spent: 190 + g.siege.camp, days: g.siege.turns * 15, engines: ['ariete'], burned: [] });
  assert.ok(redMen() > 0);
  const blueMen = () => g.units.filter(u => u.side === 'blue').reduce((a, u) => a + aliveMen(u), 0);
  g.action('blue', { type: 'raid' });
  assert.equal(g.stage, 'deploy');
  const r = fight(g, {}, false);
  assert.ok(r.raid);
  assert.ok(r.attackerIds.every(id => ['cavalleria_leggera', 'cavalleria_pesante'].includes(g.unit(id).type)), 'escono solo i cavalieri');
  if (g.phase !== 'playing') return;
  assert.ok(g.units.filter(u => u.side === 'blue' && aliveMen(u) > 0).every(u => u.walls), 'i cavalieri rientrano');
  // assalto: un solo schieramento, combattono solo fanti e arcieri da entrambe le parti
  g.siege.built.push('torre');
  g.units.find(u => u.side === 'red' && u.type === 'fanteria_leggera').type = 'cavalleria_pesante';
  g.action('red', { type: 'challenge' });
  assert.equal(g.stage, 'prepare', 'niente scelta di schieramento');
  const a = fight(g, {}, false);
  assert.ok(a.assault.built.includes('torre'));
  const mounted = id => ['cavalleria_leggera', 'cavalleria_pesante', 'comandante'].includes(g.unit(id).type);
  assert.ok(a.defenderIds.every(id => !mounted(id)) && a.attackerIds.every(id => !mounted(id)));
  assert.equal(a.formations.red.name, 'Assalta'); assert.equal(a.formations.blue.name, 'Difendi');
  const first = a.clashes[0].phases.find(p => p.side === 'red');
  assert.ok(first, 'il rosso combatte');
  if (g.phase !== 'playing') return;
  // fame e resa: i turni passano senza combattere
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 40) g.action(g.active, { type: 'endTurn' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'red');
  assert.ok(g.log.some(l => /fame/.test(l.text)));
  assert.ok(blueMen() === 0 || g.endReason === 'commander');
});

test('mura: modificatori di assalto e difesa', async () => {
  const { siegeAttackMods, siegeDefenseMods } = await import('../shared/siege.js');
  const CAV = ['cavalleria_leggera', 'cavalleria_pesante', 'comandante'];
  const S = { built: [], turns: 1, provisions: 4, breach: false };
  const sum = m => m.reduce((a, x) => a + x.value, 0);
  assert.equal(sum(siegeAttackMods({ type: 'arciere' }, { clash: 1 }, { walls: S }, CAV)), 2, 'arcieri sulle mura +2');
  assert.equal(sum(siegeAttackMods({ type: 'fanteria_pesante' }, { clash: 1 }, { assault: S }, CAV)), -2, 'scalata con le scale');
  assert.equal(sum(siegeAttackMods({ type: 'fanteria_pesante' }, { clash: 2 }, { assault: S }, CAV)), -1, 'con le scale anche dopo il primo scontro');
  assert.equal(sum(siegeAttackMods({ type: 'fanteria_pesante' }, { clash: 1 }, { assault: { ...S, built: ['ariete', 'catapulta'] } }, CAV)), -1, 'con l\'ariete si sale ancora con le scale');
  assert.equal(sum(siegeAttackMods({ type: 'fanteria_pesante' }, { clash: 1 }, { assault: { ...S, built: ['torre', 'catapulta'] } }, CAV)), 1);
  assert.equal(sum(siegeDefenseMods({}, {}, { walls: { ...S, ac: 3 } })), 3, 'castello');
  assert.equal(sum(siegeDefenseMods({}, {}, { walls: S })), 2);
  assert.equal(sum(siegeDefenseMods({}, {}, { walls: { ...S, built: ['ariete'] } })), 1);
  assert.equal(sum(siegeDefenseMods({}, {}, { walls: { ...S, breach: true } })), 0);
  assert.equal(sum(siegeAttackMods({ type: 'arciere' }, { clash: 2 }, { walls: { ...S, built: ['torre'], turns: 6 } }, CAV)), -1, 'torre e fame');
});

test('macchine d\'assedio portate dalla campagna e resoconto per il vincitore', () => {
  const g = new Game('T', 'castello', 9);
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'colleoni');
  g.campaign = { code: 'C', place: 'a Pavia', engines: { red: ['ariete', 'torre', 'bombarda'] } };
  g.action('red', { type: 'challenge' });
  g.action('blue', { type: 'refuge', choice: 'walls' });
  assert.deepEqual(g.siege.built, ['ariete', 'torre'], 'pronte subito (le sconosciute si scartano)');
  assert.deepEqual(g.siegeReport().engines, ['ariete', 'torre']);
});

test('assalto: pochi plotoni alla volta sulle mura, guarigione, diserzione e assedio tolto', async () => {
  const { assaultFrontage, FRONTAGE } = await import('../shared/siege.js');
  assert.equal(assaultFrontage('castello', null, { built: [] }), 3);
  assert.equal(assaultFrontage('citta_murata', 3, { built: [] }), 5);
  assert.equal(assaultFrontage('castello', null, { built: ['ariete', 'torre'], breach: true }), 3 + 1 + 2 + 2);
  const g = new Game('T', 'castello', 11);
  const big = ['comandante', ...Array(8).fill('spadaccino'), ...Array(4).fill('arciere')];
  const mkArmy = l => l.map((type, i) => ({ id: `x${i}`, type, men: Array(typeInfo(type).men).fill(typeInfo(type).hp) }));
  g.setupCampaignArmies({ red: { units: mkArmy(big) }, blue: { units: mkArmy(['comandante', 'picchiere', 'arciere', 'fanteria_leggera']) } });
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'colleoni');
  g.campaign = { code: 'C', place: 'qui', engines: { red: [] }, gold: { red: 0 } };
  g.action('red', { type: 'challenge' });
  g.action('blue', { type: 'refuge', choice: 'walls' });
  g.action('red', { type: 'siege', choice: 'assault' });
  const r = fight(g, {}, false);
  assert.equal(r.attackerIds.filter(id => g.unit(id).type === 'spadaccino').length, 3, 'sul castello salgono 3 plotoni di fanti');
  assert.equal(r.attackerIds.filter(id => g.unit(id).type === 'arciere').length, FRONTAGE.archers);
  assert.equal(r.assault.frontage, 3);
  if (g.phase !== 'playing') return;
  // i difensori feriti guariscono, la cassa vuota fa disertare gli assedianti
  const before = g.units.filter(u => u.side === 'red').reduce((a, u) => a + aliveMen(u), 0);
  g.action('blue', { type: 'endTurn' });
  assert.ok(g.units.filter(u => u.side === 'blue' && aliveMen(u) > 0).every(u => u.men.every(h => h <= 0 || h === TROOP_TYPES[u.type]?.hp || u.type === 'comandante')), 'feriti guariti');
  assert.ok(g.siege.deserted > 0, 'senza oro per le vettovaglie si diserta');
  assert.ok(g.units.filter(u => u.side === 'red').reduce((a, u) => a + aliveMen(u), 0) < before);
  assert.throws(() => g.action('blue', { type: 'lift' }));
  g.action('red', { type: 'lift' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'blue');
  assert.equal(g.endReason, 'lifted');
});
