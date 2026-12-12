import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Game } from './game.js';
import { SCENARIOS } from '../shared/scenarios.js';
import { Campaign } from './campaign.js';
import { loadState, scheduleSave } from './store.js';
import { listSaves, getSave, writeSave, deleteSave, validateImport } from './saves.js';
import { HEROES } from '../shared/heroes.js';
import { gloryTitle } from '../shared/campaignRules.js';
import { REALMS } from '../shared/realms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5000;

const app = express();
app.use(express.static(path.join(__dirname, '../public')));
app.use('/shared', express.static(path.join(__dirname, '../shared')));
app.get('/health', (_req, res) => res.json({ ok: true, games: games.size }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 8e6 }); // i salvataggi caricati da file possono essere grandi
const games = new Map();
const campaigns = new Map();

function newCode() {
  let c;
  do c = crypto.randomBytes(3).toString('hex').toUpperCase(); while (games.has(c) || campaigns.has(c));
  return c;
}

const lobby = () => [...games.values()].filter(g => g.phase !== 'ended' && !g.training).map(g => ({
  code: g.code, scenario: g.scenario, scenarioName: SCENARIOS[g.scenario].name, phase: g.phase,
  players: { red: g.players.red?.name ?? null, blue: g.players.blue?.name ?? null },
  heroes: g.heroes,
}));

const save = () => scheduleSave(() => ({ campaigns: [...campaigns.values()], games: [...games.values()] }));
const broadcast = g => {
  save();
  io.to(g.code).emit('state', g.publicState());
  scheduleBot(g);
  // fine di una battaglia della campagna: l'esito torna sulla mappa principale
  if (g.phase === 'ended' && g.campaign && !g.campaignDone) {
    g.campaignDone = true;
    const c = campaigns.get(g.campaign.code);
    if (c) {
      // rosso = attaccante, blu = difensore
      const hands = { attacker: (g.hands.red ?? []).map(x => x.card), defender: (g.hands.blue ?? []).map(x => x.card) };
      const sr = g.siegeReport?.();
      const siege = sr ? { ...sr, side: sr.attacker === g.heroes.red ? 'attacker' : 'defender' } : null;
      c.finishBattle(g.code, g.winner === 'red' ? 'attacker' : g.winner === 'blue' ? 'defender' : null, g.units, hands, siege); broadcastCampaign(c);
    }
  }
};
const broadcastCampaign = c => { save(); io.to(`camp:${c.code}`).emit('campaign', c.publicState()); };

// crea la partita tattica per uno scontro della campagna (attaccante = Rosso)
function campaignBattle(c) {
  return (info, att, def) => {
    const g = new Game(newCode(), info.scenario);
    const side = a => ({ ...(a.token ? { name: a.player, token: a.token } : { name: a.npcName ?? 'Computer', bot: true }), hero: a.hero, units: a.units, cards: a.cards ?? [] });
    const city = c.cityAt?.(def.col, def.row);
    g.setupCampaign({ red: side(att), blue: side(def) }, { code: c.code, theatre: c.theatre, place: info.place, attacker: att.hero, defender: def.hero, citySize: city?.size ?? null, gold: { red: att.gold ?? 0, blue: def.gold ?? 0 }, engines: { red: att.engines ?? [], blue: def.engines ?? [] } });
    games.set(g.code, g);
    if (!att.token && !def.token) { // due eserciti del computer: battaglia simulata subito
      let guard = 0;
      g.bots = ['red', 'blue'];
      while (g.phase === 'playing' && guard++ < 200) g.playBot();
    }
    setTimeout(() => broadcast(g), 0);
    return g.code;
  };
}

// ---------------------------------------------------------------- partite salvate
const clone = x => JSON.parse(JSON.stringify(x));
function campaignSnapshot(c, token) {
  const data = { campaign: clone(c), games: Object.keys(c.battles).filter(k => !c.battles[k].over && games.has(k)).map(k => clone(games.get(k))) };
  const a = c.armyOf(token);
  const summary = a ? {
    hero: a.hero, heroName: HEROES[a.hero].name, player: a.player, day: c.day, date: c.publicState().date, theatre: c.theatre,
    gold: a.gold, glory: a.glory, title: gloryTitle(a.glory), men: c.menOf(a), cities: Object.values(c.owners).filter(h => h === a.hero).length,
    service: a.service ? REALMS[a.service.realm].name : null, battle: a.status === 'battle',
  } : { day: c.day, theatre: c.theatre };
  return { kind: 'campaign', summary, data };
}
function gameSnapshot(g, token) {
  const side = ['red', 'blue'].find(s => g.players[s]?.token === token);
  return { kind: 'game', summary: { hero: side ? g.heroes[side] : null, heroName: side ? HEROES[g.heroes[side]]?.name : null, turn: g.turn, scenario: g.scenario, scenarioName: SCENARIOS[g.scenario]?.name, phase: g.phase }, data: { game: clone(g) } };
}
// riprende un salvataggio come nuova partita (nuovi codici); il proprietario del salvataggio diventa chi lo carica
function restoreSave(save, token) {
  const oldToken = save.from ?? save.owner;
  const retoken = t => (t && t === oldToken ? token : t);
  if (save.kind === 'game') {
    const d = clone(save.data.game);
    d.code = newCode(); d.createdAt = Date.now(); d.campaign = null; d.campaignDone = false;
    for (const s of ['red', 'blue']) if (d.players?.[s]) d.players[s].token = retoken(d.players[s].token);
    const g = Game.fromJSON(d);
    games.set(g.code, g);
    broadcast(g);
    return { kind: 'game', code: g.code };
  }
  const d = clone(save.data.campaign);
  const code = newCode();
  d.code = code; d.createdAt = Date.now();
  const remap = {};
  for (const gd of save.data.games ?? []) remap[gd.code] = newCode();
  d.battles = Object.fromEntries(Object.entries(d.battles ?? {}).map(([k, b]) => [remap[k] ?? k, { ...b, code: remap[k] ?? b.code }]));
  for (const a of d.armies) { a.token = retoken(a.token); if (a.battle) a.battle = remap[a.battle] ?? a.battle; }
  for (const g of Object.values(d.garrisons ?? {})) if (g.battle) g.battle = remap[g.battle] ?? g.battle;
  const c = Campaign.fromJSON(d);
  c.onBattle = campaignBattle(c);
  campaigns.set(c.code, c);
  for (const gd0 of save.data.games ?? []) {
    const gd = clone(gd0);
    gd.code = remap[gd0.code]; gd.createdAt = Date.now(); gd.campaignDone = false;
    gd.campaign = { ...gd.campaign, code };
    for (const s of ['red', 'blue']) if (gd.players?.[s]) gd.players[s].token = retoken(gd.players[s].token);
    const g = Game.fromJSON(gd);
    games.set(g.code, g);
    scheduleBot(g);
  }
  for (const k of Object.keys(c.battles)) if (!c.battles[k].over && !games.has(k)) c.cancelBattle(k);
  c.addLog(`Partita ripresa dal salvataggio «${save.name}».`);
  broadcastCampaign(c);
  return { kind: 'campaign', code };
}

// turno dell'avversario computer, con una breve pausa per leggibilità
function scheduleBot(g) {
  if (!g.bot || g.phase !== 'playing' || g.active !== g.bot || g.botPending || (g.stage ?? 'facing') !== 'facing') return;
  g.botPending = true;
  setTimeout(() => {
    g.botPending = false;
    const r = g.playBot();
    if (r) io.to(g.code).emit('combat', r);
    broadcast(g);
    if (g.phase === 'ended') io.emit('lobby', lobby());
  }, 3000);
}

io.on('connection', socket => {
  let current = null; // { game, side, token }

  const enter = (g, name, token, hero, ack) => {
    if (current) socket.leave(current.game.code);
    const side = g.join(name, token, hero);
    current = { game: g, side, token };
    socket.join(g.code);
    ack?.({ ok: true, code: g.code, side, hero: g.heroes[side] ?? null, map: g.map });
    broadcast(g);
    io.emit('lobby', lobby());
  };

  socket.on('lobby:list', ack => ack?.(lobby()));

  // ---------------------------------------------------------------- salvataggi
  const safe = fn => (data = {}, ack) => { try { ack?.({ ok: true, ...fn(data) }); } catch (e) { ack?.({ ok: false, error: e.message }); } };
  const who = data => camp?.token ?? current?.token ?? String(data.token || '');
  // salva la partita in corso: la campagna (anche da una sua battaglia) oppure la battaglia libera
  const snapshotNow = token => {
    const g = current?.game, c = camp?.c ?? (g?.campaign ? campaigns.get(g.campaign.code) : null);
    if (c) return campaignSnapshot(c, token);
    if (g) return gameSnapshot(g, token);
    throw new Error('Non sei in una partita');
  };
  socket.on('save:create', safe(({ name, token }) => {
    const t = who({ token });
    if (!t) throw new Error('Giocatore sconosciuto');
    const snap = snapshotNow(t);
    return { save: writeSave(t, { ...snap, name }) };
  }));
  socket.on('save:export', safe(({ id, token }) => {
    const t = who({ token });
    // nel file il codice personale del giocatore è sostituito da un segnaposto
    const anon = f => JSON.parse(JSON.stringify(f).split(t).join('PROPRIETARIO'));
    if (id) { const s = getSave(id, t); if (!s) throw new Error('Salvataggio non trovato'); const { id: _, from, ...rest } = s; return { file: anon({ ...rest, owner: t }) }; }
    const snap = snapshotNow(t);
    return { file: anon({ format: 'battlesim-salvataggio', version: 1, owner: t, savedAt: Date.now(), name: snap.summary.heroName ?? 'Partita', ...snap }) };
  }));
  socket.on('save:list', safe(({ token }) => ({ saves: listSaves(String(token || '')) })));
  socket.on('save:delete', safe(({ id, token }) => { deleteSave(String(id), String(token || '')); return {}; }));
  socket.on('save:import', safe(({ file, token }) => {
    const t = String(token || '');
    if (!t) throw new Error('Giocatore sconosciuto');
    return { save: writeSave(t, validateImport(file)) };
  }));
  socket.on('save:load', safe(({ id, token }) => {
    const t = String(token || ''), s = getSave(String(id), t);
    if (!s) throw new Error('Salvataggio non trovato');
    const r = restoreSave(s, t);
    io.emit('lobby', lobby());
    return r;
  }));
  socket.on('scenarios', ack => ack?.(SCENARIOS));

  socket.on('game:create', ({ name, scenario, token, hero } = {}, ack) => {
    try {
      const g = new Game(newCode(), scenario);
      games.set(g.code, g);
      enter(g, name, token || crypto.randomUUID(), hero, ack);
    } catch (e) { ack?.({ ok: false, error: e.message }); }
  });

  // modalità allenamento: eserciti scelti dal giocatore, avversario computer
  socket.on('game:training', ({ name, scenario, token, hero, army, enemy = {} } = {}, ack) => {
    try {
      const g = new Game(newCode(), scenario);
      g.setupTraining({ name, token: token || crypto.randomUUID(), hero, army }, { hero: enemy.hero, difficulty: enemy.difficulty, army: enemy.army });
      games.set(g.code, g);
      enter(g, name, g.players.red.token, hero, ack);
    } catch (e) { ack?.({ ok: false, error: e.message }); }
  });

  socket.on('game:join', ({ code, name, token, hero } = {}, ack) => {
    const g = games.get(String(code || '').toUpperCase());
    if (!g) return ack?.({ ok: false, error: 'Partita non trovata' });
    enter(g, name, token || crypto.randomUUID(), hero, ack);
  });

  socket.on('game:addBot', ack => {
    if (!current) return ack?.({ ok: false, error: 'Non sei in una partita' });
    try {
      current.game.addBot();
      broadcast(current.game);
      io.emit('lobby', lobby());
      ack?.({ ok: true });
    } catch (e) { ack?.({ ok: false, error: e.message }); }
  });

  socket.on('action', (a = {}, ack) => {
    if (!current) return ack?.({ ok: false, error: 'Non sei in una partita' });
    const g = current.game;
    try {
      const result = g.action(current.side, a);
      if (result) io.to(g.code).emit('combat', result);
      broadcast(g);
      if (g.phase === 'ended') io.emit('lobby', lobby());
      ack?.({ ok: true });
    } catch (e) { ack?.({ ok: false, error: e.message }); }
  });

  // ---------------------------------------------------------------- campagna
  let camp = null; // { c, token }
  const enterCampaign = (c, name, token, hero, ack) => {
    if (camp) socket.leave(`camp:${camp.c.code}`);
    const h = c.join(name, token, hero);
    camp = { c, token };
    socket.join(`camp:${c.code}`);
    ack?.({ ok: true, code: c.code, hero: h, theatre: c.theatre });
    broadcastCampaign(c);
  };
  socket.on('campaign:create', ({ name, token, hero, theatre } = {}, ack) => {
    const c = new Campaign(newCode(), { theatre: String(theatre || 'italia') });
    c.onBattle = campaignBattle(c);
    campaigns.set(c.code, c);
    enterCampaign(c, name, token || crypto.randomUUID(), hero, ack);
  });
  socket.on('campaign:join', ({ code, name, token, hero } = {}, ack) => {
    const c = campaigns.get(String(code || '').toUpperCase());
    if (!c) return ack?.({ ok: false, error: 'Campagna non trovata' });
    enterCampaign(c, name, token || crypto.randomUUID(), hero, ack);
  });
  const campAction = fn => (data = {}, ack) => {
    if (!camp) return ack?.({ ok: false, error: 'Non sei in una campagna' });
    try { const r = fn(camp.c, data); broadcastCampaign(camp.c); ack?.({ ok: true, ...r }); }
    catch (e) { ack?.({ ok: false, error: camp.c.money(e.message) }); }
  };
  socket.on('campaign:move', campAction((c, { col, row, army }) => c.move(camp.token, Number(col), Number(row), army ? String(army) : null)));
  socket.on('campaign:recruit', campAction((c, { unitId, army }) => c.recruit(camp.token, String(unitId), army ? String(army) : null)));
  socket.on('campaign:raise', campAction((c, { type, army }) => c.raise(camp.token, String(type), army ? String(army) : null)));
  socket.on('campaign:split', campAction((c, { unitIds, army }) => c.split(camp.token, Array.isArray(unitIds) ? unitIds.map(String) : [], army ? String(army) : null)));
  socket.on('campaign:merge', campAction((c, { from, into }) => c.merge(camp.token, String(from), String(into))));
  socket.on('campaign:sign', campAction((c, { realm }) => c.sign(camp.token, String(realm))));
  socket.on('campaign:choose', campAction((c, { id, option }) => c.choose(camp.token, String(id), String(option))));
  socket.on('campaign:quit', campAction(c => c.quit(camp.token)));
  socket.on('campaign:endDay', campAction(c => ({ next: c.endDay(camp.token) })));

  socket.on('disconnect', () => {
    if (camp) { camp.c.disconnect(camp.token); broadcastCampaign(camp.c); }
    if (!current) return;
    current.game.disconnect(current.token);
    broadcast(current.game);
  });
});

// pulizia partite vecchie (6 ore)
setInterval(() => {
  const limit = Date.now() - 6 * 3600e3;
  for (const [c, g] of games) if (g.createdAt < limit && !(g.campaign && g.phase === 'playing' && g.createdAt > limit - 18 * 3600e3)) {
    games.delete(c);
    if (g.campaign) { const k = campaigns.get(g.campaign.code); if (k) { k.cancelBattle(c); broadcastCampaign(k); } }
  }
  for (const [c, k] of campaigns) if (k.createdAt < Date.now() - 7 * 86400e3 && !io.sockets.adapter.rooms.get(`camp:${c}`)?.size) campaigns.delete(c);
}, 600e3).unref();

// ripristino dello stato salvato (campagne, eserciti, battaglie in corso)
{
  const st = loadState();
  for (const d of st?.games ?? []) games.set(d.code, Game.fromJSON(d));
  for (const d of st?.campaigns ?? []) {
    const c = Campaign.fromJSON(d);
    c.onBattle = campaignBattle(c);
    campaigns.set(c.code, c);
    for (const code of Object.keys(c.battles)) if (!c.battles[code].over && !games.has(code)) c.cancelBattle(code);
  }
  for (const g of games.values()) scheduleBot(g);
  if (st) console.log(`Ripristinate ${campaigns.size} campagne e ${games.size} partite`);
}

server.listen(PORT, () => console.log(`BattleSim in ascolto su http://localhost:${PORT}`));
