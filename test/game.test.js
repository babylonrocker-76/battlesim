import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { SCENARIOS } from '../shared/scenarios.js';
import { reachable, attackTargets } from '../shared/rules.js';
import { aliveMen } from '../shared/combat.js';
import { TROOP_TYPES } from '../shared/troops.js';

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
  while (g.phase === 'playing' && guard++ < 400) {
    const side = g.active;
    for (const u of g.units.filter(x => x.side === side && aliveMen(x) > 0)) {
      if (g.phase !== 'playing') break;
      let t = attackTargets(g.units, u);
      if (!t.length) {
        const enemies = g.units.filter(e => e.side !== side && aliveMen(e) > 0);
        const r = reachable(g.map, g.units, u);
        const dist = h => Math.min(...enemies.map(e => Math.abs(e.col - h.col) + Math.abs(e.row - h.row)));
        r.sort((a, b) => dist(a) - dist(b));
        if (r[0]) g.action(side, { type: 'move', unitId: u.id, col: r[0].col, row: r[0].row });
        t = attackTargets(g.units, u);
      }
      if (t.length) g.action(side, { type: 'attack', unitId: u.id, targetId: t[0].id });
    }
    if (g.phase === 'playing') g.action(side, { type: 'endTurn' });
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
  g.action('red', { type: 'hero' });
  assert.equal(movePoints(lc, g.opts()), 10);
  assert.throws(() => g.action('red', { type: 'hero' }), /già usata/);
  g.action('red', { type: 'endTurn' });
  assert.equal(movePoints(lc, g.opts()), 8);
  for (const id of HERO_IDS) {
    const h = new Game('T', 'ponte', 5); h.join('A', 'a', id); h.join('B', 'b');
    h.action('red', { type: 'hero' });
    assert.ok(h.log.some(l => l.text.includes(HEROES[id].active.name)));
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
  assert.ok(g.log.some(l => l.kind === 'combat'), 'attacca produce combattimenti');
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

test('battaglia campale nel gioco: una volta per turno, cronaca e rapporto', () => {
  const g = new Game('T', 'radura', 3);
  g.join('A', 'a', 'bande_nere'); g.join('B', 'b', 'colleoni');
  const r = g.action('red', { type: 'battle' });
  assert.equal(r.kind, 'battle');
  assert.ok(r.initiative.red.parts.some(p => p.label === 'Il Gran Diavolo'));
  assert.ok(g.units.filter(u => u.side === 'red').every(u => u.attacked));
  assert.throws(() => g.action('red', { type: 'battle' }), /già combattuto/);
  assert.ok(g.log.some(l => /Scontro 1:/.test(l.text)));
  const st = g.publicState();
  assert.ok(st.lastBattle && !st.lastBattle.clashes[0].phases[0].rolls, 'nello stato il rapporto è senza tiri');
  if (g.phase === 'playing') { g.action('red', { type: 'endTurn' }); g.action('blue', { type: 'order', tactic: 'battaglia' }); }
});

test('attacco di un gruppo selezionato e avversario computer', () => {
  const g = new Game('T', 'radura', 4);
  g.join('A', 'a', 'sforza');
  g.addBot();
  assert.equal(g.phase, 'playing'); assert.equal(g.bot, 'blue');
  const grp = g.units.filter(u => u.side === 'red' && u.type === 'fanteria_leggera').slice(0, 2).map(u => u.id);
  const r = g.action('red', { type: 'order', tactic: 'attacca', unitIds: grp });
  assert.deepEqual(r.attackerIds, grp);
  const redAtt = r.clashes.flatMap(c => c.phases.filter(p => p.side === 'red').flatMap(p => p.rolls));
  assert.ok(redAtt.every(x => grp.includes(x.a)), 'attaccano solo i plotoni del gruppo');
  const blueAtt = r.clashes.flatMap(c => c.phases.filter(p => p.side === 'blue').flatMap(p => p.rolls));
  assert.ok(blueAtt.every(x => grp.includes(x.t)), 'il nemico risponde al gruppo impegnato');
  assert.ok(r.defenderIds.length >= 1 && r.defenderIds.length <= 2, 'rispondono solo i plotoni di fronte');
  assert.ok(blueAtt.every(x => r.defenderIds.includes(x.a)) && redAtt.every(x => r.defenderIds.includes(x.t)));
  assert.ok(g.units.filter(u => u.side === 'red' && !grp.includes(u.id)).every(u => !u.attacked), 'gli altri possono ancora attaccare');
  g.action('red', { type: 'order', tactic: 'attacca' }); // il resto dell'esercito
  if (g.phase === 'playing') {
    g.action('red', { type: 'endTurn' });
    const res = g.playBot();
    assert.ok(g.phase === 'ended' || g.active === 'red', 'il computer gioca e passa il turno');
    assert.ok(!res || res.kind === 'battle');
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
  const r = g.battle('red');
  assert.ok(r.initiative.blue.parts.some(p => p.label.includes('Condottiero')));
  // input ripulito: tipi sconosciuti ignorati, limite di plotoni, mai vuoto
  assert.equal(sanitizeArmy(Array(30).fill('arciere')).length, TRAINING.maxPerType);
  assert.ok(sanitizeArmy(['comandante', 'drago']).length > 0);
  // la partita di allenamento non compare tra le partite aperte e il computer la gioca fino in fondo
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 100) { if (g.active === 'red') { try { g.battle('red'); } catch {} if (g.phase === 'playing') g.endTurn('red'); } else g.playBot(); }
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
