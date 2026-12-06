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
