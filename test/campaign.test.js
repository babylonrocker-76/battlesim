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
  assert.equal(c.cityRealm.padova, 'lega', 'la città resta del suo potere: la difende la guarnigione');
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
  assert.ok(me.gold > ECONOMY.startGold, 'bottino');
  // guarigione: in 3 giorni di marcia tutti guariti
  for (let d = 0; d < 3; d++) c.dailyUpkeep(me);
  assert.ok(u.men.every(h => h === 8), 'feriti guariti');
  // reintegro: solo in una città amica (all'inizio anche nell'accampamento di partenza), pagando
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

test('regni e condotte: servire un potere per oro e gloria, assalto a una guarnigione', async () => {
  const { SERVICE, cityStance, reachOf, targetsOf } = await import('../shared/campaignRules.js');
  const c = new Campaign('C3', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  assert.equal(me.service, null, 'il giocatore comincia libero');
  assert.ok(c.armies.filter(a => !a.token).every(a => a.service), 'i condottieri del computer servono già qualcuno');
  const offers = c.offersFor(me);
  assert.ok(offers.some(o => o.realm === 'lega') && offers.some(o => o.realm === 'impero'));
  const city = id => c.cityById[id];
  // da libero ogni città di un potere è da assaltare
  assert.equal(cityStance(c, me, city('lodi')), 'assault');
  const g0 = me.gold;
  c.sign('tok', 'lega');
  assert.equal(me.service.realm, 'lega');
  assert.ok(me.gold > g0, 'caparra');
  assert.throws(() => c.sign('tok', 'impero'), /già/);
  assert.equal(cityStance(c, me, city('lodi')), 'friendly');
  assert.equal(cityStance(c, me, city('venezia')), 'friendly', 'alleato');
  assert.equal(cityStance(c, me, city('pavia')), 'assault', 'nemico');
  assert.equal(cityStance(c, me, city('genova')), 'forbidden', 'in pace');
  // in una città della Lega si arruola
  Object.assign(me, { col: city('lodi').col, row: city('lodi').row });
  c.day = 10;
  assert.doesNotThrow(() => c.raise('tok', 'arciere'));
  // paga e gloria giornaliere
  const before = { gold: me.gold, glory: me.glory };
  c.day = 2; c.dailyUpkeep(me);
  assert.equal(me.gold, before.gold + me.service.pay);
  assert.equal(me.glory, before.glory + SERVICE.gloryPerDay);
  // assalto a Pavia (imperiale): battaglia contro la guarnigione
  const pavia = city('pavia');
  const n = neighbors(pavia.col, pavia.row, c.map.cols, c.map.rows).find(h => ['plain', 'farmland', 'forest', 'hill'].includes(c.map.terrain[h.row * c.map.cols + h.col]) && !c.armyAt(h.col, h.row));
  for (const a of c.armies) if (a !== me && a.col === pavia.col && a.row === pavia.row) a.col = 0;
  Object.assign(me, { col: n.col, row: n.row, mp: 6 });
  const t = targetsOf(c.map, c, me, reachOf(c.map, c, me));
  assert.ok(t.cities.has('pavia'));
  let info = null;
  c.onBattle = (i, att, def) => { info = { i, def }; return 'A1'; };
  const r = c.move('tok', pavia.col, pavia.row);
  assert.equal(r.battle.garrison, 'pavia');
  assert.equal(info.def.hero, 'capitano');
  assert.match(info.def.npcName, /Pavia/);
  assert.throws(() => c.move('tok', pavia.col, pavia.row));
  const glory = me.glory;
  c.finishBattle('A1', 'sforza');
  assert.equal(c.cityRealm.pavia, 'lega', 'conquistata per il signore');
  assert.equal(me.col, pavia.col);
  assert.ok(me.glory >= glory + SERVICE.cityGlory);
  // rompere la condotta: niente offerte per un mese, meno gloria
  const gl = me.glory;
  c.quit('tok');
  assert.equal(me.service, null);
  assert.ok(me.glory < gl);
  assert.ok(!c.offersFor(me).some(o => o.realm === 'lega'));
  // salvataggio e ripristino
  const back = Campaign.fromJSON(JSON.parse(JSON.stringify(c)));
  assert.equal(back.cityRealm.pavia, 'lega');
  assert.ok(back.garrisons.pavia.units.length);
});

test('eventi del XII secolo: Legnano e eventi casuali', async () => {
  const { rollEvents, RANDOM_EVENTS } = await import('../server/events.js');
  const c = new Campaign('C4', { rand: () => 0.5 });
  const pavia = () => c.garrisons.pavia.units.reduce((n, u) => n + u.men.length, 0);
  const men = pavia();
  c.day = 59; c.flags.rinforzi_tedeschi = true;
  const ev = rollEvents(c);
  assert.equal(ev[0].id, 'legnano');
  assert.ok(pavia() < men, 'le guarnigioni imperiali perdono uomini');
  assert.ok(c.effects.some(e => e.type === 'pay' && e.realm === 'lega'));
  assert.deepEqual(rollEvents(c).filter(e => e.id === 'legnano'), [], 'una volta sola');
  // ogni evento casuale si applica senza errori
  for (const e of RANDOM_EVENTS) { const ctx = e.when(c); if (ctx) assert.equal(typeof e.run(c, ctx), 'string', e.id); }
  // gli effetti scadono
  c.day = 1000; c.expireEffects();
  assert.equal(c.effects.length, 0);
});

test('conquista con premio, scelte del condottiero e conseguenze', async () => {
  const { CHOICES, REPUTATION, rollEvents } = await import('../server/events.js');
  const { conquestPrize } = await import('../shared/campaignRules.js');
  const c = new Campaign('C5', { rand: () => 0.1 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  const lodi = c.cityById.lodi;
  const g0 = me.gold, gl0 = me.glory;
  c.takeCity(me, lodi);
  const p = conquestPrize(lodi);
  assert.ok(me.gold >= g0 + p.gold && me.glory >= gl0 + p.glory, 'premio in oro e onore');
  assert.equal(me.lastConquest.city, 'lodi');
  assert.equal(me.pending.length, 1, 'saccheggiare o risparmiare?');
  const d = me.pending[0];
  const gold = me.gold;
  c.choose('tok', d.id, 'sacco');
  assert.ok(me.gold > gold && me.deeds.sacks === 1);
  assert.throws(() => c.choose('tok', d.id, 'sacco'), /già/);
  // i saccheggi si pagano: la città può ribellarsi
  const v = REPUTATION.find(r => r.id === 'vendetta');
  const ctx = v.when(c, me);
  v.run(c, me, ctx);
  assert.equal(c.owners.lodi, undefined);
  // ogni scelta si risolve con ogni opzione
  for (const [k, def] of Object.entries(CHOICES)) {
    const params = def.when ? def.when(c, me) : { city: 'lodi' };
    if (!params) continue;
    const dd = { kind: k, params, ...def.describe(c, me, params) };
    for (const o of dd.options) assert.equal(typeof def.resolve(c, me, params, o.id, {}), 'string', `${k}/${o.id}`);
  }
  // decisioni non prese: a fine giornata valgono come rifiuto
  c.addDecision(me, 'vescovo', {});
  c.nextDay();
  assert.ok(!me.pending.some(x => x.kind === 'vescovo' && x.day < c.day));
  // fedeltà premiata: feudo dopo 28 giorni al servizio
  me.service = { realm: 'lega', pay: 10, since: 1, until: 99 }; me.deeds.served.lega = 30;
  const f = REPUTATION.find(r => r.id === 'feudo');
  const fx = f.when(c, me); assert.ok(fx);
  f.run(c, me, fx);
  assert.equal(c.owners[fx.city.id], 'sforza');
  assert.ok(Array.isArray(rollEvents(c)));
});

test('partite salvate: file importato controllato e ripulito', async () => {
  const { validateImport } = await import('../server/saves.js');
  assert.throws(() => validateImport({ hello: 1 }), /non è una partita/);
  const c = new Campaign('C9');
  const file = JSON.parse(JSON.stringify({ format: 'battlesim-salvataggio', kind: 'campaign', name: 'x', owner: 'PROPRIETARIO', data: { campaign: c, games: [] } }));
  file.data.campaign.__proto__ = { evil: true };
  const s = validateImport(JSON.parse(JSON.stringify(file).replace('"code":"C9"', '"code":"C9","__proto__":{"evil":true}')));
  assert.equal(s.from, 'PROPRIETARIO');
  assert.equal(Object.getPrototypeOf(s.data.campaign), Object.prototype);
  const back = Campaign.fromJSON(s.data.campaign);
  assert.equal(back.day, 1);
});

test('eserciti fino a 250 uomini, luogotenenti, paga a carico del capitano, battaglie congiunte', async () => {
  const { ECONOMY } = await import('../shared/economy.js');
  const c = new Campaign('C10', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  c.sign('tok', 'lega');
  me.gold = 5000;
  // oltre i 10 plotoni, fino a 250 uomini
  for (let i = 0; i < 14; i++) c.raise('tok', 'fanteria_leggera');
  assert.ok(me.units.length > 10);
  assert.throws(() => { for (let i = 0; i < 30; i++) c.raise('tok', 'fanteria_leggera'); }, /250/);
  assert.ok(c.menOf(me) <= ECONOMY.maxMen);
  // secondo esercito con un luogotenente, solo in città amica
  const ids = me.units.filter(u => u.type !== 'comandante').slice(0, 6).map(u => u.id);
  const gold = me.gold;
  const { army } = c.split('tok', ids);
  const sub = c.armyById(army);
  assert.ok(sub.sub && sub.leader && sub.hero === 'sforza');
  assert.equal(sub.units.length, 7, 'luogotenente e sei plotoni');
  assert.equal(me.gold, gold - ECONOMY.lieutenantFee);
  assert.ok(sub.col !== me.col || sub.row !== me.row);
  // la paga di tutti gli eserciti è a carico del capitano
  const due = c.wageOf(me) + c.wageOf(sub);
  me.gold = 2000;
  c.payday(sub);
  assert.equal(me.gold, 2000 - due);
  // oro e gloria guadagnati dal luogotenente vanno al capitano
  const g0 = me.glory;
  c.takeCity(sub, c.cityById.pavia);
  assert.ok(me.glory > g0 && !sub.glory);
  assert.equal(c.cityRealm.pavia, 'lega');
  // il luogotenente si muove da solo
  sub.mp = 6;
  const reach = c.reachFor(sub);
  const far = [...reach.values()].filter(n => n.cost > 0 && !c.cityAt(n.col, n.row))[0];
  c.move('tok', far.col, far.row, sub.id);
  assert.equal(sub.col, far.col);
  // battaglia congiunta: il luogotenente accanto si unisce all'attacco del capitano
  const foe = c.army('acuto');
  foe.service = { realm: 'impero', pay: 1, since: 1, until: 99 };
  const free = h => ['plain', 'farmland', 'forest', 'hill'].includes(c.map.terrain[h.row * c.map.cols + h.col]) && !c.armyAt(h.col, h.row) && !c.cityAt(h.col, h.row);
  const { neighbors } = await import('../shared/hex.js');
  const ns = neighbors(foe.col, foe.row, c.map.cols, c.map.rows).filter(free);
  Object.assign(me, { col: ns[0].col, row: ns[0].row, mp: 6 });
  Object.assign(sub, { col: ns[1].col, row: ns[1].row, status: 'ready' });
  let sides = null;
  c.onBattle = (info, att, def) => { sides = { att, def, info }; return 'J1'; };
  c.move('tok', foe.col, foe.row);
  assert.deepEqual(sides.info.allies.attacker, [sub.id]);
  assert.ok(sides.att.units.some(u => u.id === ids[0]), 'i plotoni del luogotenente combattono');
  assert.equal(sides.att.units.filter(u => u.type === 'comandante').length, 1, 'un solo comandante per lato');
  assert.ok(sides.att.units.length <= ECONOMY.battlePlatoons);
  assert.equal(sub.status, 'battle');
  c.finishBattle('J1', 'attacker');
  assert.equal(sub.status, 'ready'); assert.equal(foe.status, 'routed');
  // riunire i due eserciti
  Object.assign(sub, { col: neighbors(me.col, me.row, c.map.cols, c.map.rows).find(free).col, row: neighbors(me.col, me.row, c.map.cols, c.map.rows).find(free).row });
  const before = c.menOf(me) + c.menOf(sub) - sub.units.find(u => u.type === 'comandante').men.length;
  if (before <= 250) { c.merge('tok', sub.id, me.id); assert.equal(c.armiesOf('sforza').length, 1); }
  const back = Campaign.fromJSON(JSON.parse(JSON.stringify(c)));
  assert.equal(back.armies.length, c.armies.length);
});

test('nessun limite al numero di eserciti né al totale degli uomini: 250 per esercito', async () => {
  const { ECONOMY } = await import('../shared/economy.js');
  const c = new Campaign('C10b', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  c.sign('tok', 'lega');
  me.gold = 100000;
  // cinque volte: esercito pieno, poi quasi tutti i plotoni affidati a un nuovo luogotenente
  for (let k = 0; k < 5; k++) {
    try { for (let i = 0; i < 40; i++) c.raise('tok', 'fanteria_leggera'); } catch { /* pieno */ }
    assert.ok(c.menOf(me) <= ECONOMY.maxMen);
    const ids = me.units.filter(u => u.type !== 'comandante').slice(1).map(u => u.id);
    c.split('tok', ids);
  }
  try { for (let i = 0; i < 40; i++) c.raise('tok', 'fanteria_leggera'); } catch { /* pieno */ }
  const mine = c.armiesOf('sforza');
  assert.equal(mine.length, 6, 'il capitano e cinque luogotenenti');
  assert.ok(mine.every(a => c.menOf(a) <= ECONOMY.maxMen), 'ogni esercito resta entro i 250 uomini');
  const total = mine.reduce((n, a) => n + c.menOf(a), 0);
  assert.ok(total > 3 * ECONOMY.maxMen, `il totale (${total}) supera il vecchio tetto di tre eserciti`);
  const back = Campaign.fromJSON(JSON.parse(JSON.stringify(c)));
  assert.equal(back.armiesOf('sforza').length, 6);
});

test('macchine d\'assedio: restano al vincitore tra una battaglia e l\'altra', () => {
  const c = new Campaign('C11', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza'), foe = c.army('acuto');
  foe.engines = ['catapulta'];
  c.battles.S1 = { attacker: 'sforza', defender: 'acuto', attackerId: 'sforza', defenderId: 'acuto', col: foe.col, row: foe.row, place: 'qui' };
  me.status = foe.status = 'battle';
  c.finishBattle('S1', 'attacker', null, null, { side: 'attacker', spent: 0, days: 3, engines: ['ariete', 'torre'], burned: [] });
  assert.deepEqual([...me.engines].sort(), ['ariete', 'catapulta', 'torre']);
  assert.deepEqual(foe.engines, []);
  const back = Campaign.fromJSON(JSON.parse(JSON.stringify(c)));
  assert.equal(back.army('sforza').engines.length, 3);
});

test('macchine d\'assedio: appartengono al singolo esercito, il luogotenente parte senza', () => {
  const c = new Campaign('C12', { rand: () => 0.99 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  c.sign('tok', 'lega');
  me.engines = ['ariete']; me.gold = 500;
  const ids = me.units.filter(u => u.type !== 'comandante').slice(0, 2).map(u => u.id);
  const sub = c.armyById(c.split('tok', ids).army);
  assert.deepEqual(sub.engines, []);
  assert.deepEqual(me.engines, ['ariete']);
  let sides = null;
  c.onBattle = (info, att, def) => { sides = { att, def }; return 'E1'; };
  const foe = c.army('acuto');
  c.startBattle(sub, foe);
  assert.deepEqual(sides.att.engines, [], 'il luogotenente non porta le macchine del capitano');
});

test('difficoltà crescente: eserciti dei regni, guarnigioni più folte, incarichi ed eventi nuovi', async () => {
  const { CHOICES, resolveChoice } = await import('../server/events.js');
  const c = new Campaign('D1', { rand: () => 0.5 });
  c.join('Fabio', 'tok', 'sforza');
  const me = c.army('sforza');
  // il primo giorno sono in campo l'Impero (Barbarossa) e la Lega
  const fb = c.generalOf('impero');
  assert.ok(fb && c.generalOf('lega') && !c.generalOf('pisa'));
  assert.equal(fb.npcName, 'Federico Barbarossa');
  assert.ok(c.menOf(fb) > 60);
  // guarnigioni: più plotoni e più uomini quando la guerra si inasprisce
  const pavia = c.cityById.pavia;
  const before = c.newGarrison(pavia).units.length;
  c.day = 90;
  assert.ok(c.threat() === 3);
  assert.ok(c.newGarrison(pavia).units.length > before + 3);
  assert.ok(c.generalTarget('impero') > 200);
  c.reinforceGeneral(fb, 300);
  assert.ok(c.menOf(fb) <= 250 && c.menOf(fb) > 200);
  // un esercito di regno distrutto si sbanda e torna dopo qualche settimana
  fb.status = 'routed'; fb.units = fb.units.slice(0, 1);
  c.generalsUpkeep();
  assert.ok(!c.generalOf('impero') && c.generalBack.impero === c.day + 15);
  c.day += 15; c.generalsUpkeep();
  assert.ok(c.generalOf('impero'));
  // incarichi: prendere una città
  c.signService(me, 'lega', { silent: true });
  const cremona = c.cityById.cremona;
  const m = { kind: 'city', realm: 'lega', target: 'cremona', name: 'prendere Cremona', days: 12, gold: 100, glory: 30, penalty: 20 };
  const d = c.addDecision(me, 'incarico', m);
  assert.equal(d.icon, '📜');
  me.pending = []; resolveChoice(c, me, d, 'accetta');
  assert.equal(me.missions.length, 1);
  const g0 = me.gold, gl0 = me.glory;
  c.takeCity(me, cremona);
  assert.equal(me.missions.length, 0);
  assert.ok(me.gold >= g0 + 100 && me.glory >= gl0 + 30);
  // incarico scaduto: gloria e paga calano
  c.addMission(me, { kind: 'army', realm: 'lega', target: fb.id, name: 'sconfiggere Barbarossa', until: c.day, gold: 100, glory: 30, penalty: 15 });
  const pay = me.service.pay, gl1 = me.glory;
  c.checkMissions(me);
  assert.equal(me.missions.length, 0);
  assert.equal(me.glory, gl1 - 15);
  assert.ok(me.service.pay < pay);
  // nuove scelte: traditore, ostaggi, ammutinamento, protezione, spia
  for (const k of ['traditore', 'ostaggi', 'ammutinamento', 'protezione', 'spia', 'incarico']) assert.ok(CHOICES[k], k);
  const g = c.garrisons.pavia, men = g.units.reduce((n, u) => n + u.men.length, 0);
  me.gold = 500;
  const t = c.addDecision(me, 'traditore', { city: 'pavia', price: 50 });
  resolveChoice(c, me, t, 'paga');
  assert.ok(g.units.reduce((n, u) => n + u.men.length, 0) < men);
  const o = c.addDecision(me, 'ostaggi', { foe: 'colleoni', foeHero: 'colleoni', gold: 80 });
  const gold1 = me.gold; resolveChoice(c, me, o, 'riscatto');
  assert.equal(me.gold, gold1 + 80);
  // gli eventi non si ripetono a pochi giorni di distanza
  c.seen.taglia = c.day;
  const { RANDOM_EVENTS } = await import('../server/events.js');
  assert.ok(RANDOM_EVENTS.some(e => e.id === 'taglia'));
});

test('Italia fino alla Sicilia: nuovi regni, città e condottieri; partite salvate di prima ancora valide', () => {
  const m = generateCampaignMap();
  const at = id => m.cities.find(c => c.id === id);
  for (const id of ['roma', 'napoli', 'bari', 'palermo', 'messina', 'siracusa', 'ancona', 'perugia']) assert.ok(at(id), id);
  // il Nord è rimasto dov'era (le partite salvate usano gli stessi esagoni)
  assert.deepEqual([at('milano').col, at('milano').row], [23, 21]);
  // da Milano si arriva in Sicilia (lo stretto di Messina si traghetta)
  const r = campaignReach(m, { ...at('milano'), hero: 'sforza' }, 1000);
  for (const c of m.cities) assert.ok(r.has(`${c.col},${c.row}`), `${c.name} raggiungibile`);
  assert.ok(HERO_IDS.length >= 9 && HERO_IDS.includes('braccio') && HERO_IDS.includes('federico'));
  const c = new Campaign('S1', { rand: () => 0.5 });
  assert.equal(c.cityRealm.palermo, 'sicilia');
  assert.equal(c.cityRealm.roma, 'roma');
  assert.ok(c.army('alberico') && c.army('piccinino'));
  // una partita salvata con la mappa del solo Nord: senza città del Sud, senza i nuovi condottieri e regni
  const d = JSON.parse(JSON.stringify(c.toJSON()));
  d.armies = d.armies.filter(a => !['braccio', 'alberico', 'federico', 'piccinino'].includes(a.hero) && !['gen_sicilia', 'gen_roma'].includes(a.id));
  for (const id of ['palermo', 'napoli', 'roma', 'bari']) delete d.cityRealm[id];
  for (const r of ['sicilia', 'roma']) for (const id of Object.keys(d.cityRealm)) if (d.cityRealm[id] === r) delete d.cityRealm[id];
  for (const k of Object.keys(d.relations)) if (/sicilia|roma/.test(k)) delete d.relations[k];
  const c2 = Campaign.fromJSON(d);
  assert.equal(c2.cityRealm.palermo, 'sicilia');
  assert.equal(c2.relations['impero|sicilia'], 'war');
  assert.ok(c2.army('braccio'));
  c2.day = 10; c2.spawnGenerals();
  assert.ok(c2.generalOf('sicilia') && c2.generalOf('roma'));
  c2.nextDay();
});

// ---------------------------------------------------------------- prima crociata
import { heroesOf, kitOf, auraFor } from '../shared/heroes.js';
import { REALMS, realmsOf } from '../shared/realms.js';
import { theatreOf, movePointsFor } from '../shared/campaignMap.js';
import { HISTORIC, RANDOM_EVENTS } from '../server/events.js';

test('prima crociata: mappa dal Bosforo al Nilo, città raggiungibili da Costantinopoli', () => {
  const m = generateCampaignMap('crociata'), T = theatreOf('crociata');
  assert.equal(m.theatre, 'crociata');
  assert.equal(m.terrain.length, T.campaign.cols * T.campaign.rows);
  const count = t => m.terrain.filter(x => x === t).length;
  assert.ok(count('sea') > 3000 && count('desert') > 1000 && count('mountain') > 200 && count('lake') > 20, 'mari, deserti, Tauro e laghi');
  assert.equal(m.roads.length, T.roads.length, 'tutte le strade tracciate');
  const at = id => m.cities.find(c => c.id === id);
  for (const id of ['costantinopoli', 'nicea', 'dorileo', 'iconio', 'tarso', 'antiochia', 'edessa', 'aleppo', 'damasco', 'tripoli', 'acri', 'gerusalemme', 'ascalona', 'il_cairo'])
    assert.ok(at(id), id);
  assert.ok(at('costantinopoli').col < at('antiochia').col && at('antiochia').row < at('gerusalemme').row, 'città nella posizione geografica');
  assert.equal(m.terrain[at('costantinopoli').row * m.cols + at('costantinopoli').col], 'city');
  // il Bosforo si traghetta: da Costantinopoli si arriva a Gerusalemme, in Egitto e oltre l'Eufrate
  const r = campaignReach(m, { ...at('costantinopoli'), hero: 'goffredo' }, 3000);
  for (const c of m.cities) assert.ok(r.has(`${c.col},${c.row}`), `${c.name} raggiungibile`);
  for (const c of m.cities) assert.ok(SCENARIOS[battleScenarioFor(m, c.col, c.row)]);
  // la mappa d'Italia non è cambiata
  assert.equal(generateCampaignMap('italia'), generateCampaignMap());
  assert.equal(generateCampaignMap().theatre, 'italia');
});

test('prima crociata: principi, potenze, generali ed eventi propri; salvataggio e ripresa', () => {
  const crusaders = heroesOf('crociata');
  assert.equal(crusaders.length, 9);
  assert.ok(crusaders.includes('goffredo') && crusaders.includes('boemondo') && crusaders.includes('tancredi'));
  assert.ok(!heroesOf('italia').some(h => crusaders.includes(h)));
  // i principi usano le regole di un condottiero: Goffredo ha l'aura di Sforza, Tancredi la marcia delle Bande Nere
  assert.equal(kitOf('goffredo'), 'sforza');
  assert.equal(movePointsFor('tancredi'), movePointsFor('bande_nere'));
  const units = [{ side: 'red', type: 'comandante', col: 5, row: 5, men: [10] }, { side: 'red', type: 'milizia', col: 7, row: 5, men: [6] }];
  assert.equal(auraFor(units[1], units, { red: 'goffredo' }), 2);
  assert.equal(auraFor(units[1], units, { red: 'colleoni' }), null);

  const c = new Campaign('K1', { rand: () => 0.4, theatre: 'crociata' });
  assert.equal(c.theatre, 'crociata');
  assert.deepEqual(c.armies.filter(a => !a.general).map(a => a.hero).sort(), [...crusaders].sort());
  assert.ok(c.armies.every(a => isFinite(c.map.terrain[a.row * c.map.cols + a.col] === 'sea' ? Infinity : 1)));
  assert.equal(new Set(c.armies.map(a => `${a.col},${a.row}`)).size, c.armies.length, 'ogni esercito nel suo esagono');
  assert.equal(c.cityRealm.nicea, 'rum');
  assert.equal(c.cityRealm.costantinopoli, 'bisanzio');
  assert.ok(Object.keys(c.cityRealm).every(id => c.cityById[id]), 'solo città di questa mappa');
  assert.ok(Object.keys(c.relations).every(k => k.split('|').every(r => REALMS[r].theatre === 'crociata')), 'solo potenze d\'Oltremare');
  assert.equal(c.relations['crociata|rum'], 'war');
  assert.ok(c.generalOf('rum') && c.generalOf('crociata'), 'Kilij Arslan e Pietro l\'Eremita in campo da subito');
  assert.equal(c.army('boemondo').service.realm, 'crociata');
  assert.match(c.log[0].text, /Bosforo/);
  assert.equal(c.join('Fabio', 'tok', 'sforza'), 'goffredo', 'un condottiero italiano non è nella crociata: si riceve un principe');
  // la moneta è il bisante
  c.addLog('Paga di 10 fiorini');
  assert.equal(c.log.at(-1).text, 'Paga di 10 bisanti');
  assert.ok(c.publicState().theatre === 'crociata' && /1097/.test(c.publicState().date));
  for (let i = 0; i < 12; i++) c.nextDay();
  assert.ok(realmsOf('crociata').some(r => c.generalOf(r) && r !== 'rum' && r !== 'crociata'), 'dopo qualche giorno scendono in campo le altre potenze');
  assert.ok(c.flags.barche_ascanio && !c.flags.legnano && !c.flags.rinforzi_tedeschi, 'solo eventi storici della crociata');
  assert.ok(HISTORIC.some(e => e.theatre === 'crociata') && RANDOM_EVENTS.some(e => e.theatre === 'crociata'));
  // salvataggio e ripresa: resta una crociata
  const c2 = Campaign.fromJSON(JSON.parse(JSON.stringify(c.toJSON())));
  assert.equal(c2.theatre, 'crociata');
  assert.equal(c2.map, generateCampaignMap('crociata'));
  assert.equal(c2.armies.filter(a => !a.general).length, 9);
  c2.nextDay();
  // le partite salvate prima della crociata (senza teatro) restano campagne d'Italia
  const old = JSON.parse(JSON.stringify(new Campaign('I1', { rand: () => 0.4 }).toJSON()));
  delete old.theatre;
  const c3 = Campaign.fromJSON(old);
  assert.equal(c3.theatre, 'italia');
  assert.ok(c3.army('sforza') && !c3.army('goffredo'));
});

test('prima crociata: battaglia della campagna con un principe crociato', () => {
  const c = new Campaign('K2', { rand: () => 0.9, theatre: 'crociata' });
  c.join('Fabio', 'tok', 'tancredi');
  const me = c.army('tancredi');
  const foe = c.generalOf('rum');
  // il sultano si accampa accanto a Tancredi
  const spot = neighbors(me.col, me.row, c.map.cols, c.map.rows).find(n => isFinite({ sea: Infinity, lake: Infinity, peak: Infinity }[c.map.terrain[n.row * c.map.cols + n.col]] ?? 1) && !c.armyAt(n.col, n.row));
  Object.assign(foe, spot);
  let made = null;
  c.onBattle = (info, att, def) => {
    const g = new Game('GK', info.scenario);
    const side = a => ({ name: a.npcName ?? a.player ?? 'x', bot: true, hero: a.hero, units: a.units, cards: [] });
    g.setupCampaign({ red: side(att), blue: side(def) }, { code: c.code, theatre: c.theatre, place: info.place, attacker: att.hero, defender: def.hero });
    made = g; return g.code;
  };
  c.move('tok', foe.col, foe.row);
  assert.ok(made, 'battaglia aperta');
  assert.equal(made.heroes.red, 'tancredi');
  made.bots = ['red', 'blue'];
  for (let i = 0; i < 200 && made.phase === 'playing'; i++) made.playBot();
  assert.equal(made.phase, 'ended');
  made.addLog('costa 5 fiorini');
  assert.match(made.log.at(-1).text, /bisanti/);
  c.finishBattle('GK', made.winner === 'red' ? 'attacker' : 'defender', made.units);
  assert.ok(c.log.some(l => /vince la battaglia/.test(l.text)));
});
