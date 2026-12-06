import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Campaign, HERO_HOME } from '../server/campaign.js';
import { Game } from '../server/game.js';
import { generateCampaignMap, campaignReach, CAMPAIGN, battleScenarioFor } from '../shared/campaignMap.js';
import { HERO_IDS } from '../shared/heroes.js';
import { SCENARIOS } from '../shared/scenarios.js';
import { neighbors } from '../shared/hex.js';

test('mappa della campagna: geografia e città raggiungibili', () => {
  const m = generateCampaignMap();
  assert.equal(m.terrain.length, CAMPAIGN.cols * CAMPAIGN.rows);
  const count = t => m.terrain.filter(x => x === t).length;
  assert.ok(count('sea') > 300 && count('peak') > 100 && count('lake') > 20, 'mari, Alpi e laghi');
  assert.ok(m.cities.length >= 30 && m.roads.length >= 40);
  const at = id => m.cities.find(c => c.id === id);
  assert.ok(at('milano').col < at('venezia').col && at('bologna').row > at('verona').row, 'città nella posizione geografica');
  // da Milano si raggiunge ogni città in pochi giorni di marcia
  const r = campaignReach(m, { ...at('milano'), hero: 'sforza' }, 200);
  for (const c of m.cities) assert.ok(r.has(`${c.col},${c.row}`), `${c.name} raggiungibile`);
  for (const c of m.cities) assert.ok(SCENARIOS[battleScenarioFor(m, c.col, c.row)]);
});

test('campagna: movimento, conquista e battaglia tattica con esito', () => {
  const c = new Campaign('C1', { rand: () => 0.9 });
  assert.equal(c.join('Fabio', 'tok', 'sforza'), 'sforza');
  assert.notEqual(c.join('Altro', 'tok2', 'sforza'), 'sforza', 'eroe già preso: ne riceve un altro');
  const me = c.army('sforza');
  const reach = c.reachFor(me);
  assert.ok(reach.size > 10);
  const far = [...reach.values()].filter(n => n.cost > 0).sort((a, b) => b.cost - a.cost)[0];
  c.move('tok', far.col, far.row);
  assert.equal(me.col, far.col);
  assert.ok(me.mp < 7);
  assert.throws(() => c.move('tok', 0, 0));
  // battaglia: porto l'esercito accanto a Gattamelata e attacco
  const foe = c.army('gattamelata');
  const n = neighbors(foe.col, foe.row, c.map.cols, c.map.rows).find(h => !['sea', 'lake', 'lagoon', 'peak'].includes(c.map.terrain[h.row * c.map.cols + h.col]));
  Object.assign(me, { col: n.col, row: n.row, mp: 6 });
  let made = null;
  c.onBattle = (info, att, def) => {
    const g = new Game('G1', info.scenario);
    g.setupCampaign({ red: { name: 'Fabio', token: 'tok', hero: att.hero }, blue: { name: 'PC', hero: def.hero, bot: true } }, { code: c.code, place: info.place });
    made = g; return g.code;
  };
  const r = c.move('tok', foe.col, foe.row);
  assert.equal(r.battle.code, 'G1');
  assert.equal(made.phase, 'playing');
  assert.equal(made.heroes.red, 'sforza'); assert.equal(made.heroes.blue, 'gattamelata');
  assert.equal(made.bot, 'blue');
  assert.equal(made.join('Fabio', 'tok'), 'red', 'il giocatore rientra nella battaglia col suo token');
  assert.equal(me.status, 'battle');
  assert.throws(() => c.move('tok', me.col, me.row));
  c.finishBattle('G1', 'sforza');
  assert.equal(foe.status, 'routed');
  assert.ok(foe.col !== me.col || foe.row !== me.row, 'lo sconfitto non resta sul vincitore');
  assert.equal(c.armies.filter(a => a.col === me.col && a.row === me.row).length, 1);
  assert.equal(c.owners.padova, 'sforza', "chi vince in città la conquista");
  assert.equal(me.wins, 1);
  // fine giornata (l'altro giocatore non ha finito) poi giorno successivo
  assert.equal(c.endDay('tok'), null);
  const next = c.endDay('tok2');
  assert.equal(next.day, 2);
  assert.equal(me.mp, CAMPAIGN.mpPerDay);
});

test('campagna: perdite tra battaglie, feriti che guariscono, oro e reclutamento', async () => {
  const { ECONOMY, refillCost } = await import('../shared/economy.js');
  const c = new Campaign('C2', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza'), foe = c.army('colleoni');
  assert.equal(me.gold, ECONOMY.startGold);
  let game = null;
  c.onBattle = (info, att, def) => {
    game = new Game('G2', info.scenario);
    game.setupCampaign({ red: { name: 'F', token: 'tok', hero: att.hero, units: att.units }, blue: { name: 'PC', hero: def.hero, bot: true, units: def.units } }, { code: c.code, place: info.place });
    return game.code;
  };
  // l'esercito ha già perso 4 uomini: la battaglia tattica parte con i superstiti
  me.units[1].men = me.units[1].men.slice(0, 6);
  const n = neighbors(foe.col, foe.row, c.map.cols, c.map.rows).find(h => ['plain', 'farmland', 'forest', 'hill'].includes(c.map.terrain[h.row * c.map.cols + h.col]));
  Object.assign(me, { col: n.col, row: n.row, mp: 6 });
  c.move('tok', foe.col, foe.row);
  const gu = game.units.find(u => u.cid === me.units[1].id);
  assert.equal(gu.men.length, 6, 'perdite precedenti riportate in battaglia');
  // esito simulato: 3 morti e 2 feriti nel plotone
  gu.men = [0, 0, 0, 2, 3, 8, 8, 8 - 0].slice(0, 6);
  const gold0 = foe.gold;
  c.finishBattle('G2', 'sforza', game.units);
  const u = me.units[1];
  assert.equal(u.men.length, 3, 'i morti restano morti');
  assert.ok(u.men.some(h => h < 8), 'i feriti restano feriti');
  assert.ok(c.owners.bergamo === 'sforza');
  assert.ok(me.gold > ECONOMY.startGold, 'bottino');
  // guarigione: in 3 giorni di marcia tutti guariti
  for (let d = 0; d < 3; d++) c.dailyUpkeep(me);
  assert.ok(u.men.every(h => h === 8), 'feriti guariti');
  // reintegro: solo in una propria città, pagando
  Object.assign(me, { col: n.col, row: n.row });
  assert.throws(() => c.recruit('tok', u.id), /città/);
  const milano = c.map.cities.find(x => x.id === 'milano');
  Object.assign(me, { col: milano.col, row: milano.row });
  const cost = refillCost(u), g = me.gold;
  c.recruit('tok', u.id);
  assert.equal(u.men.length, 10); assert.equal(me.gold, g - cost);
  me.gold = 5;
  assert.throws(() => c.raise('tok', 'cavalleria_pesante'), /fiorini/);
  me.gold = 500;
  c.raise('tok', 'cavalleria_pesante');
  assert.equal(me.units.at(-1).type, 'cavalleria_pesante');
  // entrate e paga giornaliera
  c.day = 2;
  const before = me.gold, inc = c.incomeOf('sforza');
  c.dailyUpkeep(me);
  assert.equal(me.gold, before + inc, 'nei giorni normali solo entrate');
  // giorno di paga con le casse vuote: chi non è pagato se ne va (mai l'eroe)
  c.day = ECONOMY.payEvery; me.gold = 10;
  const men0 = c.menOf(me), cmdMen = me.units.find(x => x.type === 'comandante').men.length;
  const r = c.payday(me);
  assert.equal(r.paid, 10); assert.ok(r.gone > 0);
  assert.equal(c.menOf(me), men0 - r.gone);
  assert.equal(me.units.find(x => x.type === 'comandante').men.length, cmdMen);
  me.gold = 1000; const w = c.wageOf(me);
  c.payday(me); assert.equal(me.gold, 1000 - w);
});
