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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5000;

const app = express();
app.use(express.static(path.join(__dirname, '../public')));
app.use('/shared', express.static(path.join(__dirname, '../shared')));
app.get('/health', (_req, res) => res.json({ ok: true, games: games.size }));

const server = http.createServer(app);
const io = new Server(server);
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
      const hands = Object.fromEntries(['red', 'blue'].filter(s => g.heroes[s]).map(s => [g.heroes[s], (g.hands[s] ?? []).map(x => x.card)]));
      c.finishBattle(g.code, g.heroes[g.winner], g.units, hands); broadcastCampaign(c);
    }
  }
};
const broadcastCampaign = c => { save(); io.to(`camp:${c.code}`).emit('campaign', c.publicState()); };

// crea la partita tattica per uno scontro della campagna (attaccante = Rosso)
function campaignBattle(c) {
  return (info, att, def) => {
    const g = new Game(newCode(), info.scenario);
    const side = a => ({ ...(a.token ? { name: a.player, token: a.token } : { name: a.npcName ?? 'Computer', bot: true }), hero: a.hero, units: a.units, cards: a.cards ?? [] });
    g.setupCampaign({ red: side(att), blue: side(def) }, { code: c.code, place: info.place, attacker: att.hero, defender: def.hero });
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
    ack?.({ ok: true, code: c.code, hero: h });
    broadcastCampaign(c);
  };
  socket.on('campaign:create', ({ name, token, hero } = {}, ack) => {
    const c = new Campaign(newCode());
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
    catch (e) { ack?.({ ok: false, error: e.message }); }
  };
  socket.on('campaign:move', campAction((c, { col, row }) => c.move(camp.token, Number(col), Number(row))));
  socket.on('campaign:recruit', campAction((c, { unitId }) => c.recruit(camp.token, String(unitId))));
  socket.on('campaign:raise', campAction((c, { type }) => c.raise(camp.token, String(type))));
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
