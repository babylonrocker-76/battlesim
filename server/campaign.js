// Stato autoritativo della campagna: gli eserciti dei condottieri si muovono sulla
// mappa dell'Italia settentrionale; quando due eserciti nemici entrano in contatto
// si apre la battaglia tattica (Game) con gli eserciti già schierati.
import { HEROES, HERO_IDS } from '../shared/heroes.js';
import {
  generateCampaignMap, campaignReach, pathTo, movePointsFor, battleScenarioFor,
  campaignDate, campaignTerrainInfo,
} from '../shared/campaignMap.js';
import { distance, neighbors } from '../shared/hex.js';
import { ECONOMY, RECRUITABLE, wageOf, daysToPay, maxHp, fullMen, refillCost, newPlatoonCost, cityIncome, cityPlunder, startingUnits } from '../shared/economy.js';
import { typeName } from '../shared/troops.js';

// città di partenza di ogni condottiero (estendibile)
export const HERO_HOME = {
  sforza: 'milano', colleoni: 'bergamo', gattamelata: 'padova', bande_nere: 'firenze', acuto: 'pisa',
};
export const ROUT_DAYS = 2;
export const AI_GUARD_RADIUS = 5; // il computer attacca chi si avvicina così tanto alla sua città // giorni di riordino per l'esercito sconfitto

export class Campaign {
  constructor(code, { rand = Math.random } = {}) {
    this.code = code;
    this.map = generateCampaignMap();
    this.rand = rand;
    this.day = 1;
    this.log = [];
    this.battles = {};          // codice partita -> { attacker, defender, col, row, scenario, place }
    this.owners = {};           // id città -> id eroe
    this.createdAt = Date.now();
    this.cityById = Object.fromEntries(this.map.cities.map(c => [c.id, c]));
    this.armies = HERO_IDS.map(hero => {
      const home = this.cityById[HERO_HOME[hero]] ?? this.map.cities[0];
      this.owners[home.id] = hero;
      return {
        hero, home: home.id, col: home.col, row: home.row,
        player: null, token: null, connected: false,
        mp: movePointsFor(hero), status: 'ready', battle: null, routedDays: 0, done: false,
        wins: 0, losses: 0, lastPath: null,
        gold: ECONOMY.startGold, units: startingUnits(hero), nextUnit: 100,
      };
    });
    this.addLog(`${campaignDate(1)}: i condottieri radunano le loro compagnie.`);
  }

  addLog(text, kind = 'info') {
    this.log.push({ t: Date.now(), day: this.day, text, kind });
    if (this.log.length > 200) this.log.shift();
  }

  army(hero) { return this.armies.find(a => a.hero === hero); }
  armyOf(token) { return this.armies.find(a => a.token && a.token === token); }
  humans() { return this.armies.filter(a => a.token); }

  join(name, token, wanted) {
    const mine = this.armyOf(token);
    if (mine) { mine.connected = true; return mine.hero; }
    const free = this.armies.filter(a => !a.token);
    const a = free.find(x => x.hero === wanted) ?? free[0];
    if (!a) return 'spectator';
    a.token = token; a.player = String(name || 'Condottiero').slice(0, 24); a.connected = true; a.done = false;
    this.addLog(`${a.player} prende il comando delle genti di ${HEROES[a.hero].name}.`);
    return a.hero;
  }
  disconnect(token) { const a = this.armyOf(token); if (a) a.connected = false; }

  // eserciti che bloccano/possono essere attaccati da `a`
  enemiesOf(a) { return this.armies.filter(o => o !== a && o.status !== 'routed'); }

  reachFor(a) { return campaignReach(this.map, a, a.mp, this.enemiesOf(a)); }

  placeName(col, row) {
    let best = null;
    for (const c of this.map.cities) { const d = distance(c, { col, row }); if (d <= 3 && (!best || d < best.d)) best = { c, d }; }
    const t = campaignTerrainInfo(this.map.terrain[row * this.map.cols + col]).name;
    return best ? (best.d === 0 ? `a ${best.c.name}` : `presso ${best.c.name}`) : `in ${t.toLowerCase()}`;
  }

  // ---------------------------------------------------------------- ordini
  move(token, col, row) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    return this.moveArmy(a, col, row);
  }

  moveArmy(a, col, row) {
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    if (a.status === 'routed') throw new Error(`L'esercito si sta riordinando (ancora ${a.routedDays} ${a.routedDays === 1 ? 'giorno' : 'giorni'})`);
    const reach = this.reachFor(a);
    const foe = this.enemiesOf(a).find(o => o.col === col && o.row === row);
    if (foe) {
      if (foe.status === 'battle') throw new Error(`${HEROES[foe.hero].name} è già impegnato in battaglia`);
      // avvicinamento: l'esagono raggiungibile più economico adiacente al nemico
      const adj = new Set(neighbors(col, row, this.map.cols, this.map.rows).map(n => `${n.col},${n.row}`));
      let best = null;
      for (const [k, n] of reach) if (adj.has(k) && (!best || n.cost < best.cost)) best = n;
      if (!best) throw new Error('Nemico fuori portata per oggi');
      a.lastPath = pathTo(reach, best.col, best.row);
      a.col = best.col; a.row = best.row; a.mp = 0;
      return { battle: this.startBattle(a, foe) };
    }
    const n = reach.get(`${col},${row}`);
    if (!n || (n.col === a.col && n.row === a.row)) throw new Error('Esagono non raggiungibile oggi');
    a.lastPath = pathTo(reach, col, row);
    a.col = col; a.row = row; a.mp = Math.max(0, a.mp - n.cost);
    this.claim(a);
    return { moved: true };
  }

  claim(a) {
    const c = this.map.cities.find(c => c.col === a.col && c.row === a.row);
    if (!c || this.owners[c.id] === a.hero) return;
    const prev = this.owners[c.id];
    this.owners[c.id] = a.hero;
    const loot = cityPlunder(c);
    a.gold += loot;
    this.addLog(`${HEROES[a.hero].name} entra in ${c.name}${prev ? `, strappandola a ${HEROES[prev].name}` : ''} (bottino: ${loot} fiorini).`, 'city');
  }

  // ---------------------------------------------------------------- battaglie
  // onBattle(info) è fornito dal server: crea la partita tattica e ne restituisce il codice
  startBattle(att, def) {
    const scenario = battleScenarioFor(this.map, def.col, def.row);
    const place = this.placeName(def.col, def.row);
    const info = { attacker: att.hero, defender: def.hero, col: def.col, row: def.row, scenario, place, day: this.day };
    const code = this.onBattle ? this.onBattle(info, att, def) : `T${Object.keys(this.battles).length + 1}`;
    info.code = code;
    this.battles[code] = info;
    for (const x of [att, def]) { x.status = 'battle'; x.battle = code; }
    this.addLog(`Battaglia ${place}: ${HEROES[att.hero].name} attacca ${HEROES[def.hero].name}!`, 'battle');
    return info;
  }

  // units: i plotoni della partita tattica a fine battaglia (con cid = id del plotone di campagna)
  finishBattle(code, winnerHero, units = null) {
    const b = this.battles[code];
    if (!b || b.over) return null;
    b.over = true; b.winner = winnerHero ?? null;
    const att = this.army(b.attacker), def = this.army(b.defender);
    for (const x of [att, def]) { x.status = 'ready'; x.battle = null; }
    if (units) for (const x of [att, def]) this.applyLosses(x, units);
    if (!winnerHero) { this.addLog(`La battaglia ${b.place} si chiude senza vincitori.`); return b; }
    const win = this.army(winnerHero), lose = win === att ? def : att;
    win.wins++; lose.losses++;
    const loot = Math.floor(lose.gold * ECONOMY.plunderShare);
    lose.gold -= loot; win.gold += loot;
    // l'attaccante vittorioso occupa il campo (e la città, se c'è)
    if (win === att) { win.col = b.col; win.row = b.row; this.claim(win); }
    // lo sconfitto ripiega in una sua città libera, altrimenti si ritira lontano dal vincitore
    const retreat = this.retreatHex(lose, win);
    lose.status = 'routed'; lose.routedDays = ROUT_DAYS; lose.col = retreat.col; lose.row = retreat.row; lose.mp = 0; lose.lastPath = null;
    const where = retreat.name ? `su ${retreat.name}` : this.placeName(retreat.col, retreat.row);
    this.addLog(`${HEROES[win.hero].name} vince la battaglia ${b.place}${loot ? ` e cattura ${loot} fiorini` : ''}; ${HEROES[lose.hero].name} ripiega ${where}.`, 'victory');
    return b;
  }

  // riporta sull'esercito di campagna morti e feriti della battaglia tattica
  applyLosses(a, units) {
    const before = this.menOf(a);
    a.units = a.units.map(u => {
      const g = units.find(x => x.cid === u.id);
      if (!g) return u;
      const men = g.men.filter(h => h > 0);
      if (u.type === 'comandante' && !men.length) men.push(1); // l'eroe si salva a stento
      return { ...u, men };
    }).filter(u => u.men.length);
    const dead = before - this.menOf(a), hurt = a.units.reduce((n, u) => n + u.men.filter(h => h < maxHp(u.type, a.hero)).length, 0);
    if (dead || hurt) this.addLog(`${HEROES[a.hero].name}: ${dead} caduti e ${hurt} feriti.`, 'battle');
  }
  menOf(a) { return a.units.reduce((n, u) => n + u.men.length, 0); }

  // ---------------------------------------------------------------- oro e reclutamento
  incomeOf(hero) {
    return this.map.cities.filter(c => this.owners[c.id] === hero).reduce((n, c) => n + cityIncome(c), 0);
  }
  wageOf(a) { return wageOf(a.units); }
  inOwnCity(a) {
    const c = this.map.cities.find(c => c.col === a.col && c.row === a.row);
    return c && this.owners[c.id] === a.hero ? c : null;
  }
  canRecruit(a) {
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    const c = this.inOwnCity(a);
    if (!c) throw new Error('Si arruola solo dentro una tua città o un tuo castello');
    return c;
  }
  // reintegra un plotone fino a pieno organico
  recruit(token, unitId) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    return this.refill(a, unitId);
  }
  refill(a, unitId) {
    const c = this.canRecruit(a), u = a.units.find(x => x.id === unitId);
    if (!u) throw new Error('Plotone sconosciuto');
    const cost = refillCost(u), n = fullMen(u.type) - u.men.length;
    if (!n) throw new Error('Il plotone è già al completo');
    if (cost > a.gold) throw new Error(`Servono ${cost} fiorini, ne hai ${a.gold}`);
    a.gold -= cost;
    for (let i = 0; i < n; i++) u.men.push(maxHp(u.type, a.hero));
    this.addLog(`${HEROES[a.hero].name} arruola ${n} uomini a ${c.name} per ${typeName(u.type)} (${cost} fiorini).`, 'gold');
    return { cost };
  }
  // arruola un nuovo plotone
  raise(token, type) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    return this.raisePlatoon(a, type);
  }
  raisePlatoon(a, type) {
    const c = this.canRecruit(a);
    if (!RECRUITABLE.includes(type)) throw new Error('Truppa sconosciuta');
    if (a.units.length >= ECONOMY.maxPlatoons) throw new Error(`Al massimo ${ECONOMY.maxPlatoons} plotoni`);
    const cost = newPlatoonCost(type);
    if (cost > a.gold) throw new Error(`Servono ${cost} fiorini, ne hai ${a.gold}`);
    a.gold -= cost;
    a.units.push({ id: `${a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
    this.addLog(`${HEROES[a.hero].name} assolda un plotone di ${typeName(type)} a ${c.name} (${cost} fiorini).`, 'gold');
    return { cost };
  }

  // a fine giornata: entrate delle città; nel giorno di paga i soldati pretendono il soldo
  dailyUpkeep(a) {
    a.gold += this.incomeOf(a.hero);
    if (daysToPay(this.day) === 0) this.payday(a);
    if (a.status === 'battle') return;
    const rate = this.inOwnCity(a) ? ECONOMY.healRateCity : ECONOMY.healRate;
    for (const u of a.units) {
      const m = maxHp(u.type, a.hero), step = Math.ceil(m * rate);
      u.men = u.men.map(h => Math.min(m, h + step));
    }
  }

  // giorno di paga: si pagano i plotoni uno a uno (prima la scorta); chi resta senza soldo se ne va
  payday(a) {
    const due = this.wageOf(a);
    if (a.gold >= due) { a.gold -= due; if (due) this.addLog(`Giorno di paga: ${HEROES[a.hero].name} versa ${due} fiorini alle truppe.`, 'gold'); return { paid: due, gone: 0 }; }
    let budget = a.gold, gone = 0;
    for (const u of a.units) {
      const w = ECONOMY.wage[u.type] ?? 1;
      const paid = w ? Math.min(u.men.length, Math.floor(budget / w)) : u.men.length;
      budget -= paid * w;
      gone += u.men.length - paid;
      u.men = u.men.slice(0, paid);
    }
    a.units = a.units.filter(u => u.men.length);
    const paid = a.gold - budget;
    a.gold = budget;
    this.addLog(`Giorno di paga: ${HEROES[a.hero].name} ha solo ${paid} fiorini dei ${due} dovuti. ${gone} soldati senza paga se ne vanno!`, 'battle');
    return { paid, gone };
  }

  // il computer rimpolpa l'esercito quando è in una sua città
  aiRecruit(a) {
    if (a.status !== 'ready' || !this.inOwnCity(a)) return;
    for (const u of [...a.units].sort((x, y) => (x.type === 'comandante') - (y.type === 'comandante'))) {
      if (refillCost(u) && refillCost(u) <= a.gold - this.wageOf(a) - 20) this.refill(a, u.id);
    }
    const plan = ['picchiere', 'arciere', 'cavalleria_leggera', 'spadaccino', 'fanteria_leggera'];
    const type = plan[a.units.length % plan.length];
    if (a.units.length < 8 && newPlatoonCost(type) <= a.gold - this.wageOf(a) - 40) this.raisePlatoon(a, type);
  }

  retreatHex(lose, win) {
    const free = h => !this.armies.some(o => o !== lose && o.col === h.col && o.row === h.row);
    const own = this.map.cities.filter(c => this.owners[c.id] === lose.hero && free(c) && distance(c, win) >= 2)
      .sort((x, y) => distance(x, lose) - distance(y, lose))[0];
    if (own) return own;
    const home = this.cityById[lose.home];
    let best = null;
    for (let r = 0; r < this.map.rows; r++) for (let c = 0; c < this.map.cols; c++) {
      const h = { col: c, row: r }, d = distance(h, win);
      if (d < 3 || d > 6 || !free(h) || !isFinite(campaignTerrainInfo(this.map.terrain[r * this.map.cols + c]).cost)) continue;
      const k = distance(h, home);
      if (!best || k < best.k) best = { ...h, k };
    }
    return best ?? home;
  }

  cancelBattle(code) {
    const b = this.battles[code];
    if (!b || b.over) return;
    this.finishBattle(code, null);
  }

  // ---------------------------------------------------------------- giorni
  endDay(token) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    a.done = true;
    if (this.humans().every(h => h.done || h.status === 'battle' || !h.connected)) return this.nextDay();
    return null;
  }

  nextDay() {
    const events = [];
    for (const a of this.armies.filter(a => !a.token)) {
      const r = this.aiTurn(a);
      if (r?.battle) events.push(r.battle);
      this.aiRecruit(a);
    }
    for (const a of this.armies) this.dailyUpkeep(a);
    this.day++;
    for (const a of this.armies) {
      a.done = false;
      if (a.status === 'routed' && --a.routedDays <= 0) { a.status = 'ready'; a.routedDays = 0; this.addLog(`Le genti di ${HEROES[a.hero].name} sono di nuovo pronte a marciare.`); }
      if (a.status === 'ready') a.mp = movePointsFor(a.hero);
    }
    this.addLog(`${campaignDate(this.day)}.`, 'day');
    return { day: this.day, battles: events };
  }

  // Condottieri del computer: difendono la loro terra. Attaccano un esercito di un
  // giocatore che si avvicina, altrimenti occupano città libere vicine o pattugliano.
  aiTurn(a) {
    if (a.status !== 'ready') return null;
    a.mp = movePointsFor(a.hero);
    const home = this.cityById[a.home];
    const reach = this.reachFor(a);
    const prey = this.armies.filter(h => h.token && h.status === 'ready' && distance(h, home) <= AI_GUARD_RADIUS)
      .filter(h => neighbors(h.col, h.row, this.map.cols, this.map.rows).some(n => reach.has(`${n.col},${n.row}`)))
      .sort((x, y) => distance(x, a) - distance(y, a))[0];
    if (prey) return this.moveArmy(a, prey.col, prey.row);
    const spots = [...reach.values()].filter(n => n.cost > 0);
    // esercito decimato o senza più città: torna (o va) a una città dove arruolare
    const men = this.menOf(a), owned = this.map.cities.filter(c => this.owners[c.id] === a.hero);
    if ((men < 30 || !owned.length) && !this.inOwnCity(a)) {
      const free = c => !this.armies.some(o => o !== a && o.col === c.col && o.row === c.row);
      const goal = (owned.length ? owned : this.map.cities).filter(free).sort((x, y) => distance(x, a) - distance(y, a))[0];
      if (goal) {
        const best = spots.sort((x, y) => distance(x, goal) - distance(y, goal))[0];
        if (best && distance(best, goal) < distance(a, goal)) return this.moveArmy(a, best.col, best.row);
      }
      return null;
    }
    const freeCity = this.map.cities.filter(c => !this.owners[c.id] && distance(c, home) <= 6 && reach.has(`${c.col},${c.row}`))[0];
    let target = freeCity ? reach.get(`${freeCity.col},${freeCity.row}`) : null;
    if (!target && this.rand() < 0.5) {
      const near = spots.filter(n => distance(n, home) <= 3);
      target = near[Math.floor(this.rand() * near.length)];
    }
    if (!target && distance(a, home) > 3) target = spots.sort((x, y) => distance(x, home) - distance(y, home))[0];
    if (target && !this.armies.some(o => o !== a && o.col === target.col && o.row === target.row)) return this.moveArmy(a, target.col, target.row);
    return null;
  }

  // salvataggio: solo i dati, la mappa si rigenera
  toJSON() {
    const { code, day, log, battles, owners, createdAt, armies } = this;
    return { code, day, log, battles, owners, createdAt, armies };
  }
  static fromJSON(d) {
    const c = new Campaign(d.code);
    Object.assign(c, { day: d.day, log: d.log, battles: d.battles, owners: d.owners, createdAt: d.createdAt, armies: d.armies });
    for (const a of c.armies) a.connected = false;
    return c;
  }

  publicState() {
    return {
      code: this.code, day: this.day, date: campaignDate(this.day),
      armies: this.armies.map(({ token, ...a }) => ({ ...a, human: !!token, income: this.incomeOf(a.hero), wage: this.wageOf(a) })),
      payIn: daysToPay(this.day),
      owners: this.owners, battles: this.battles, log: this.log.slice(-60),
    };
  }
}
