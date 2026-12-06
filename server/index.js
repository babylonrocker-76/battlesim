import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Game } from './game.js';
import { SCENARIOS } from '../shared/scenarios.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5000;

const app = express();
app.use(express.static(path.join(__dirname, '../public')));
app.use('/shared', express.static(path.join(__dirname, '../shared')));
app.get('/health', (_req, res) => res.json({ ok: true, games: games.size }));

const server = http.createServer(app);
const io = new Server(server);
const games = new Map();

function newCode() {
  let c;
  do c = crypto.randomBytes(3).toString('hex').toUpperCase(); while (games.has(c));
  return c;
}

const lobby = () => [...games.values()].filter(g => g.phase !== 'ended').map(g => ({
  code: g.code, scenario: g.scenario, scenarioName: SCENARIOS[g.scenario].name, phase: g.phase,
  players: { red: g.players.red?.name ?? null, blue: g.players.blue?.name ?? null },
  heroes: g.heroes,
}));

const broadcast = g => { io.to(g.code).emit('state', g.publicState()); scheduleBot(g); };

// turno dell'avversario computer, con una breve pausa per leggibilità
function scheduleBot(g) {
  if (!g.bot || g.phase !== 'playing' || g.active !== g.bot || g.botPending) return;
  g.botPending = true;
  setTimeout(() => {
    g.botPending = false;
    const r = g.playBot();
    if (r) io.to(g.code).emit('combat', r);
    broadcast(g);
    if (g.phase === 'ended') io.emit('lobby', lobby());
  }, 1800);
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

  socket.on('disconnect', () => {
    if (!current) return;
    current.game.disconnect(current.token);
    broadcast(current.game);
  });
});

// pulizia partite vecchie (6 ore)
setInterval(() => {
  const limit = Date.now() - 6 * 3600e3;
  for (const [c, g] of games) if (g.createdAt < limit) games.delete(c);
}, 600e3).unref();

server.listen(PORT, () => console.log(`BattleSim in ascolto su http://localhost:${PORT}`));
