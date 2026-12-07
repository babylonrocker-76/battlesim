// Stato autoritativo della campagna: Italia settentrionale, primavera 1176.
// I poteri del tempo (Impero, Lega Lombarda, Venezia, Chiesa...) si contendono le
// città; i condottieri possono servirli a condotta (fiorini e gloria) oppure
// restare indipendenti e conquistare per sé. Ogni città e castello ha una
// guarnigione: chi la assalta combatte una battaglia tattica.
import { HEROES, HERO_IDS } from '../shared/heroes.js';
import {
  generateCampaignMap, pathTo, movePointsFor, battleScenarioFor,
  campaignDate, campaignTerrainInfo,
} from '../shared/campaignMap.js';
import { distance, neighbors } from '../shared/hex.js';
import { ECONOMY, RECRUITABLE, wageOf, daysToPay, maxHp, fullMen, refillCost, newPlatoonCost, cityIncome, cityPlunder, startingUnits } from '../shared/economy.js';
import { typeName } from '../shared/troops.js';
import { REALMS, REALM_IDS, CITY_REALM, INITIAL_RELATIONS, relation } from '../shared/realms.js';
import { SPECIAL_CARDS, HAND_SIZE, randomCard } from '../shared/specialCards.js';
import { armyRealm, isBanned, heroesHostile, cityMaster, masterName, cityStance, moveMods, reachOf, garrisonMen, SERVICE, GLORY, gloryTitle, conquestPrize } from '../shared/campaignRules.js';
import { rollEvents, CHOICES, resolveChoice, aiChoice } from './events.js';

// città dove ogni condottiero raduna la compagnia
export const HERO_HOME = {
  sforza: 'milano', colleoni: 'bergamo', gattamelata: 'padova', bande_nere: 'firenze', acuto: 'pisa',
};
// prima condotta dei condottieri del computer
export const AI_FIRST_SERVICE = { sforza: 'lega', colleoni: 'venezia', gattamelata: 'lega', bande_nere: 'firenze', acuto: 'pisa' };
export const ROUT_DAYS = 2;          // giorni di riordino per l'esercito sconfitto
export const AI_HUNT_RADIUS = 6;     // il computer attacca i nemici del suo signore entro questa distanza

// guarnigioni: plotoni per tipo di luogo (il capitano comanda sempre)
const GARRISON = {
  3: ['milizia', 'milizia', 'picchiere', 'arciere', 'fanteria_leggera'],
  2: ['milizia', 'milizia', 'arciere', 'picchiere'],
  1: ['milizia', 'arciere', 'fanteria_leggera'],
  castle: ['picchiere', 'arciere', 'fanteria_leggera'],
  fortress: ['picchiere', 'picchiere', 'arciere', 'arciere', 'spadaccino'],
};
export const newDeeds = () => ({ sacks: 0, spared: 0, betrayals: 0, harsh: 0, pious: 0, conquests: 0, served: {}, fiefs: {} });
const garrisonPlan = c => GARRISON[c.kind === 'city' ? c.size : c.kind] ?? GARRISON[1];

export class Campaign {
  constructor(code, { rand = Math.random } = {}) {
    this.code = code;
    this.map = generateCampaignMap();
    this.rand = rand;
    this.day = 1;
    this.log = [];
    this.battles = {};          // codice partita -> { attacker, defender, col, row, scenario, place, garrison? }
    this.owners = {};           // id città -> id eroe (signorie dei condottieri)
    this.cityRealm = { ...CITY_REALM };       // id città -> potere (null = comune libero)
    this.relations = { ...INITIAL_RELATIONS }; // "a|b" -> war | ally
    this.effects = [];          // eventi in corso
    this.flags = {};            // eventi storici già avvenuti
    this.createdAt = Date.now();
    this.cityById = Object.fromEntries(this.map.cities.map(c => [c.id, c]));
    this.garrisons = {};
    for (const c of this.map.cities) this.garrisons[c.id] = this.newGarrison(c, 1);
    this.armies = HERO_IDS.map(hero => {
      const home = this.cityById[HERO_HOME[hero]] ?? this.map.cities[0];
      return {
        hero, home: home.id, col: home.col, row: home.row,
        player: null, token: null, connected: false,
        mp: movePointsFor(hero), status: 'ready', battle: null, routedDays: 0, done: false,
        wins: 0, losses: 0, lastPath: null,
        gold: ECONOMY.startGold, units: startingUnits(hero), nextUnit: 100,
        glory: 0, service: null, banned: {}, feud: {}, pending: [], lastConquest: null, cards: [],
        deeds: newDeeds(),
      };
    });
    for (const a of this.armies) this.signService(a, AI_FIRST_SERVICE[a.hero] ?? 'lega', { silent: true });
    this.addLog(`${campaignDate(1)}: l'imperatore Federico Barbarossa è in Italia contro la Lega Lombarda. I condottieri radunano le loro compagnie.`);
  }

  addLog(text, kind = 'info') {
    this.log.push({ t: Date.now(), day: this.day, text, kind });
    if (this.log.length > 250) this.log.shift();
  }

  army(hero) { return this.armies.find(a => a.hero === hero); }
  armyOf(token) { return this.armies.find(a => a.token && a.token === token); }
  humans() { return this.armies.filter(a => a.token); }
  heroName(h) { return HEROES[h]?.name ?? h; }
  cityAt(col, row) { return this.map.cities.find(c => c.col === col && c.row === row) ?? null; }
  armyAt(col, row, but = null) { return this.armies.find(o => o !== but && o.col === col && o.row === row) ?? null; }

  join(name, token, wanted) {
    const mine = this.armyOf(token);
    if (mine) { mine.connected = true; return mine.hero; }
    const free = this.armies.filter(a => !a.token);
    const a = free.find(x => x.hero === wanted) ?? free[0];
    if (!a) return 'spectator';
    a.token = token; a.player = String(name || 'Condottiero').slice(0, 24); a.connected = true; a.done = false;
    // il giocatore comincia libero: sceglie lui se e chi servire
    a.service = null;
    this.addLog(`${a.player} prende il comando delle genti di ${HEROES[a.hero].name}, cavaliere di ventura in cerca di gloria.`);
    return a.hero;
  }
  disconnect(token) { const a = this.armyOf(token); if (a) a.connected = false; }

  reachFor(a) { return reachOf(this.map, this, a); }

  placeName(col, row) {
    let best = null;
    for (const c of this.map.cities) { const d = distance(c, { col, row }); if (d <= 3 && (!best || d < best.d)) best = { c, d }; }
    const t = campaignTerrainInfo(this.map.terrain[row * this.map.cols + col]).name;
    return best ? (best.d === 0 ? `a ${best.c.name}` : `presso ${best.c.name}`) : `in ${t.toLowerCase()}`;
  }

  // ---------------------------------------------------------------- guarnigioni
  newGarrison(c, scale = 1) {
    const types = ['comandante', ...garrisonPlan(c)];
    const units = types.map((type, i) => ({
      id: `g-${c.id}-${i}-${this.day}`, type,
      men: Array(Math.max(1, Math.ceil(fullMen(type) * (type === 'comandante' ? 1 : scale)))).fill(maxHp(type, 'capitano')),
    }));
    return { units, battle: null };
  }
  garrisonOf(cityId) { return this.garrisons[cityId] ?? null; }
  // ogni giorno le guarnigioni curano i feriti e arruolano qualche uomo
  regenGarrisons() {
    for (const c of this.map.cities) {
      const g = this.garrisons[c.id];
      if (!g || g.battle) continue;
      if (this.effectOn('norecruit', x => x.city === c.id)) continue;
      for (const u of g.units) u.men = u.men.map(() => maxHp(u.type, 'capitano'));
      let add = c.kind === 'fortress' || c.size === 3 ? 2 : 1;
      if (this.owners[c.id]) add = 1;
      for (const type of garrisonPlan(c)) {
        if (!add) break;
        let u = g.units.find(x => x.type === type && x.men.length < fullMen(type));
        if (!u && !g.units.some(x => x.type === type)) { u = { id: `g-${c.id}-${type}-${this.day}`, type, men: [] }; g.units.push(u); }
        if (u && u.men.length < fullMen(type)) { u.men.push(maxHp(type, 'capitano')); add--; }
      }
      if (!g.units.some(u => u.type === 'comandante')) g.units.unshift({ id: `g-${c.id}-cap-${this.day}`, type: 'comandante', men: [maxHp('comandante', 'capitano')] });
    }
  }
  // l'esercito della guarnigione come avversario di battaglia
  garrisonArmy(city) {
    const m = cityMaster(this, city.id);
    return {
      hero: 'capitano', garrison: city.id, col: city.col, row: city.row,
      units: this.garrisons[city.id].units, npcName: `Guarnigione di ${city.name}`, master: m,
    };
  }

  // ---------------------------------------------------------------- condotte
  realmCities(realm) { return this.map.cities.filter(c => !this.owners[c.id] && this.cityRealm[c.id] === realm); }
  realmWealth(realm) {
    const w = this.realmCities(realm).reduce((n, c) => n + (c.kind === 'city' ? c.size : 1), 0);
    return Math.min(1.3, Math.max(0.7, w / 8));
  }
  payMult(realm) {
    let m = 1;
    for (const e of this.effects) if (e.type === 'pay' && e.realm === realm) m *= e.mult;
    return m;
  }
  servicePay(a, realm) {
    // fama: chi ha rotto condotte viene pagato meno, chi ha molta gloria di più
    const fame = Math.max(0.6, 1 - 0.12 * (a.deeds?.betrayals ?? 0)) * (1 + Math.min(0.3, (a.glory ?? 0) / 1000));
    return Math.max(2, Math.round((SERVICE.basePay + this.menOf(a) * SERVICE.payPerMan) * this.realmWealth(realm) * this.payMult(realm) * fame));
  }
  // le offerte di condotta dei poteri in guerra (chi non è in guerra non assolda)
  offersFor(a) {
    if (a.service) return [];
    return REALM_IDS.filter(r => this.realmCities(r).length && !isBanned(this, a, r)
      && REALM_IDS.some(x => relation(r, x, this.relations) === 'war') && !(a.feud?.[r] >= this.day))
      .map(r => {
        const near = this.realmCities(r).reduce((d, c) => Math.min(d, distance(c, a)), 99);
        return { realm: r, pay: this.servicePay(a, r), days: SERVICE.days, advance: this.servicePay(a, r) * SERVICE.advanceDays, glory: SERVICE.gloryPerDay, endGlory: SERVICE.endGlory, near };
      }).sort((x, y) => x.near - y.near);
  }
  sign(token, realm) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    if (a.service) throw new Error(`Sei già al servizio di ${REALMS[a.service.realm].name}`);
    const offer = this.offersFor(a).find(o => o.realm === realm);
    if (!offer) throw new Error(isBanned(this, a, realm) ? `${REALMS[realm]?.name ?? 'Quel potere'} non si fida più di te` : 'Nessuna offerta da questo potere');
    return this.signService(a, realm);
  }
  signService(a, realm, { silent = false } = {}) {
    const pay = this.servicePay(a, realm);
    a.service = { realm, pay, since: this.day, until: this.day + SERVICE.days - 1 };
    const advance = silent ? 0 : pay * SERVICE.advanceDays;
    a.gold += advance;
    // chi serve un potere non può restare sulla città di un nemico di quel potere
    if (!silent) this.addLog(`${this.heroName(a.hero)} firma una condotta con ${REALMS[realm].name}: ${pay} fiorini al giorno per ${SERVICE.days} giorni (caparra ${advance}).`, 'service');
    return { service: a.service, advance };
  }
  // rompere la condotta prima del tempo: niente più offerte da quel potere per un mese e perdita di gloria
  quit(token) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    if (!a.service) throw new Error('Non sei al servizio di nessuno');
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    const r = a.service.realm;
    a.service = null;
    a.banned[r] = this.day + SERVICE.banDays;
    a.deeds.betrayals++;
    a.glory = Math.max(0, a.glory + SERVICE.betrayalGlory);
    this.addLog(`${this.heroName(a.hero)} rompe la condotta con ${REALMS[r].name}: fama di voltagabbana (${SERVICE.betrayalGlory} gloria).`, 'service');
    return { realm: r };
  }

  // ---------------------------------------------------------------- ordini
  move(token, col, row) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    return this.moveArmy(a, col, row);
  }

  // l'esagono raggiungibile più economico adiacente al bersaglio
  approach(a, reach, col, row) {
    const adj = new Set(neighbors(col, row, this.map.cols, this.map.rows).map(n => `${n.col},${n.row}`));
    let best = null;
    for (const [k, n] of reach) if (adj.has(k) && (!best || n.cost < best.cost)) best = n;
    return best;
  }

  moveArmy(a, col, row) {
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    if (a.status === 'routed') throw new Error(`L'esercito si sta riordinando (ancora ${a.routedDays} ${a.routedDays === 1 ? 'giorno' : 'giorni'})`);
    const reach = this.reachFor(a);
    const other = this.armyAt(col, row, a);
    if (other && other.status !== 'routed') {
      if (!heroesHostile(this, a, other)) throw new Error(`${this.heroName(other.hero)} serve un potere amico`);
      if (other.status === 'battle') throw new Error(`${this.heroName(other.hero)} è già impegnato in battaglia`);
      const best = this.approach(a, reach, col, row);
      if (!best) throw new Error('Nemico fuori portata per oggi');
      a.lastPath = pathTo(reach, best.col, best.row);
      a.col = best.col; a.row = best.row; a.mp = 0;
      const r = armyRealm(other);
      if (r && !armyRealm(a)) a.feud[r] = this.day + SERVICE.banDays;
      return { battle: this.startBattle(a, other) };
    }
    const city = this.cityAt(col, row);
    if (city && !(a.col === col && a.row === row)) {
      const s = cityStance(this, a, city);
      if (s === 'forbidden') {
        const m = cityMaster(this, city.id);
        throw new Error(m.hero ? `${city.name} è di ${this.heroName(m.hero)}, che serve un potere amico`
          : `${REALMS[armyRealm(a)].name} non è in guerra con ${REALMS[m.realm].name}: non puoi attaccare ${city.name}`);
      }
      if (s === 'assault') {
        const g = this.garrisons[city.id];
        if (g?.battle) throw new Error(`${city.name} è già sotto assedio`);
        const best = (a.col === col && a.row === row) ? null : this.approach(a, reach, col, row);
        if (!best) throw new Error(`${city.name} è fuori portata per oggi`);
        a.lastPath = pathTo(reach, best.col, best.row);
        a.col = best.col; a.row = best.row; a.mp = 0;
        const m = cityMaster(this, city.id);
        if (m.realm) { a.feud[m.realm] = this.day + SERVICE.banDays; if (!armyRealm(a)) a.banned[m.realm] = this.day + SERVICE.banDays; }
        if (!garrisonMen(g)) { a.lastPath = [...a.lastPath, { col: city.col, row: city.row }]; a.col = city.col; a.row = city.row; this.takeCity(a, city); return { moved: true, city: city.id }; }
        return { battle: this.startBattle(a, this.garrisonArmy(city)) };
      }
    }
    const n = reach.get(`${col},${row}`);
    if (!n || (n.col === a.col && n.row === a.row)) throw new Error('Esagono non raggiungibile oggi');
    a.lastPath = pathTo(reach, col, row);
    a.col = col; a.row = row; a.mp = Math.max(0, a.mp - n.cost);
    if (city && cityStance(this, a, city) === 'capture') this.takeCity(a, city);
    return { moved: true };
  }

  // la città cade nelle mani di `a`: per il suo signore (se ne è nemico) oppure per sé
  takeCity(a, city) {
    const prev = cityMaster(this, city.id), lord = armyRealm(a);
    const prize = conquestPrize(city);
    a.gold += prize.gold; a.glory += prize.glory;
    a.deeds.conquests++;
    this.giveCard(a, `espugnando ${city.name}`);
    const was = masterName(prev);
    const conquest = { city: city.id, name: city.name, kind: city.kind, gold: prize.gold, glory: prize.glory, lordGold: 0, lordGlory: 0, lord: null, day: this.day, t: Date.now() };
    if (lord && (prev.free || prev.hero || (prev.realm && relation(lord, prev.realm, this.relations) === 'war'))) {
      delete this.owners[city.id];
      this.cityRealm[city.id] = lord;
      this.garrisons[city.id] = this.newGarrison(city, 0.4);
      const pay = Math.round(SERVICE.cityGold * this.payMult(lord));
      a.gold += pay; a.glory += SERVICE.cityGlory;
      Object.assign(conquest, { lord, lordGold: pay, lordGlory: SERVICE.cityGlory });
      this.addLog(`${this.heroName(a.hero)} conquista ${city.name} (${was}) per ${REALMS[lord].name}: bottino ${prize.gold} fiorini e +${prize.glory} onore; dal signore ${pay} fiorini e +${SERVICE.cityGlory} gloria.`, 'city');
    } else {
      this.owners[city.id] = a.hero;
      this.garrisons[city.id] = this.newGarrison(city, 0.3);
      a.glory += GLORY.ownCity;
      conquest.glory += GLORY.ownCity;
      this.addLog(`${this.heroName(a.hero)} si fa signore di ${city.name}, tolta a ${was}: bottino ${prize.gold} fiorini e +${prize.glory + GLORY.ownCity} gloria.`, 'city');
    }
    a.lastConquest = conquest;
    // la città è presa: saccheggiarla o risparmiarla?
    this.addDecision(a, 'sacco', { city: city.id });
  }

  // ---------------------------------------------------------------- scelte del condottiero
  // decisioni da prendere (saccheggio, ambascerie, sfide...): i giocatori scelgono dal pannello,
  // il computer subito. Quelle non prese entro fine giornata valgono come rifiuto (ultima opzione).
  addDecision(a, kind, params = {}) {
    const def = CHOICES[kind];
    if (!def) return null;
    const d = { id: `d${this.day}-${kind}-${Math.floor(this.rand() * 1e6)}`, kind, params, day: this.day, ...def.describe(this, a, params) };
    if (!a.token) { resolveChoice(this, a, d, aiChoice(this, a, d)); return null; }
    a.pending.push(d);
    return d;
  }
  choose(token, id, option) {
    const a = this.armyOf(token);
    if (!a) throw new Error('Non comandi nessun esercito');
    const d = a.pending.find(x => x.id === id);
    if (!d) throw new Error('Decisione già presa');
    if (!d.options.some(o => o.id === option)) throw new Error('Scelta sconosciuta');
    a.pending = a.pending.filter(x => x !== d);
    return { text: resolveChoice(this, a, d, option) };
  }
  expireDecisions(a) {
    for (const d of a.pending) resolveChoice(this, a, d, d.options.at(-1).id, { late: true });
    a.pending = [];
  }

  // ---------------------------------------------------------------- battaglie
  // onBattle(info, att, def) è fornito dal server: crea la partita tattica e ne restituisce il codice
  startBattle(att, def) {
    const scenario = battleScenarioFor(this.map, def.col, def.row);
    const place = this.placeName(def.col, def.row);
    const info = { attacker: att.hero, defender: def.hero, col: def.col, row: def.row, scenario, place, day: this.day };
    if (def.garrison) info.garrison = def.garrison;
    const code = this.onBattle ? this.onBattle(info, att, def) : `T${Object.keys(this.battles).length + 1}`;
    info.code = code;
    this.battles[code] = info;
    att.status = 'battle'; att.battle = code;
    if (def.garrison) {
      this.garrisons[def.garrison].battle = code;
      this.addLog(`${this.heroName(att.hero)} dà l'assalto a ${this.cityById[def.garrison].name}!`, 'battle');
    } else {
      def.status = 'battle'; def.battle = code;
      this.addLog(`Battaglia ${place}: ${this.heroName(att.hero)} attacca ${this.heroName(def.hero)}!`, 'battle');
    }
    return info;
  }

  // units: i plotoni della partita tattica a fine battaglia (con cid = id del plotone di campagna)
  // una carta bonus (al massimo HAND_SIZE): si guadagna vincendo battaglie ed espugnando città e castelli
  giveCard(a, why) {
    a.cards ??= [];
    if (a.cards.length >= HAND_SIZE) return null;
    const card = randomCard(this.rand);
    a.cards.push(card);
    this.addLog(`${this.heroName(a.hero)} ottiene la carta «${SPECIAL_CARDS[card].name}» ${why}.`, 'city');
    return card;
  }

  finishBattle(code, winnerHero, units = null, hands = null, siege = null) {
    const b = this.battles[code];
    if (!b || b.over) return null;
    b.over = true; b.winner = winnerHero ?? null;
    // assedio: l'oro speso nelle macchine e la durata
    if (siege?.attacker && this.army(siege.attacker)) {
      const a = this.army(siege.attacker);
      a.gold = Math.max(0, a.gold - (siege.spent ?? 0));
      if (siege.days) this.addLog(`L'assedio ${b.place} è durato ${siege.days} giorni${siege.spent ? `: ${this.heroName(a.hero)} ha speso ${siege.spent} fiorini in macchine d'assedio` : ''}.`);
    }
    // le carte rimaste in mano (quelle giocate sono consumate, quelle trovate sul campo si tengono)
    if (hands) for (const h of [b.attacker, b.defender]) { const x = this.army(h); if (x && hands[h]) x.cards = hands[h].slice(0, HAND_SIZE); }
    if (winnerHero && this.army(winnerHero)) this.giveCard(this.army(winnerHero), 'per la vittoria');
    if (b.garrison) return this.finishAssault(b, winnerHero, units);
    const att = this.army(b.attacker), def = this.army(b.defender);
    for (const x of [att, def]) { x.status = 'ready'; x.battle = null; }
    if (units) for (const x of [att, def]) this.applyLosses(x, units);
    if (!winnerHero) { this.addLog(`La battaglia ${b.place} si chiude senza vincitori.`); return b; }
    const win = this.army(winnerHero), lose = win === att ? def : att;
    win.wins++; lose.losses++;
    const loot = Math.floor(lose.gold * ECONOMY.plunderShare);
    lose.gold -= loot; win.gold += loot;
    win.glory += GLORY.win;
    const prize = this.victoryPrize(win, lose);
    // l'attaccante vittorioso occupa il campo (e la città, se c'è e la può prendere)
    if (win === att) {
      win.col = b.col; win.row = b.row;
      const city = this.cityAt(b.col, b.row);
      if (city && ['capture'].includes(cityStance(this, win, city))) this.takeCity(win, city);
    }
    const retreat = this.retreatHex(lose, win);
    this.rout(lose, retreat);
    const where = retreat.name ? `su ${retreat.name}` : this.placeName(retreat.col, retreat.row);
    this.addLog(`${this.heroName(win.hero)} vince la battaglia ${b.place}${loot ? ` e cattura ${loot} fiorini` : ''} (+${GLORY.win + prize.glory} gloria${prize.gold ? `, premio di ${prize.gold} fiorini` : ''}); ${this.heroName(lose.hero)} ripiega ${where}.`, 'victory');
    return b;
  }
  // il signore premia chi sconfigge un suo nemico
  victoryPrize(win, lose) {
    const lord = armyRealm(win), foe = armyRealm(lose);
    if (!lord || (foe && relation(lord, foe, this.relations) !== 'war')) return { gold: 0, glory: 0 };
    const gold = Math.round(SERVICE.victoryGold * this.payMult(lord));
    win.gold += gold; win.glory += SERVICE.victoryGlory;
    return { gold, glory: SERVICE.victoryGlory };
  }
  finishAssault(b, winnerHero, units) {
    const att = this.army(b.attacker), city = this.cityById[b.garrison], g = this.garrisons[b.garrison];
    att.status = 'ready'; att.battle = null;
    if (g) g.battle = null;
    if (units) {
      this.applyLosses(att, units);
      if (g) {
        g.units = g.units.map(u => {
          const x = units.find(v => v.cid === u.id);
          return x ? { ...u, men: x.men.filter(h => h > 0) } : u;
        }).filter(u => u.men.length);
      }
    }
    if (!winnerHero) { this.addLog(`L'assalto a ${city.name} si interrompe.`); return b; }
    if (winnerHero === att.hero) {
      att.wins++;
      att.glory += GLORY.garrisonWin;
      att.col = city.col; att.row = city.row;
      const other = this.armyAt(city.col, city.row, att);
      if (other) { const r = this.retreatHex(other, att); this.rout(other, r); }
      this.addLog(`${this.heroName(att.hero)} espugna ${city.name}! (+${GLORY.garrisonWin} gloria)`, 'victory');
      this.takeCity(att, city);
    } else {
      att.losses++;
      const r = this.retreatHex(att, city);
      this.rout(att, r);
      this.addLog(`La guarnigione di ${city.name} respinge l'assalto di ${this.heroName(att.hero)}.`, 'victory');
    }
    return b;
  }
  rout(a, h) {
    a.status = 'routed'; a.routedDays = ROUT_DAYS; a.col = h.col; a.row = h.row; a.mp = 0; a.lastPath = null;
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
    if (dead || hurt) this.addLog(`${this.heroName(a.hero)}: ${dead} caduti e ${hurt} feriti.`, 'battle');
  }
  menOf(a) { return a.units.reduce((n, u) => n + u.men.length, 0); }

  // ---------------------------------------------------------------- effetti degli eventi
  addEffect(e) { this.effects.push({ id: `e${this.day}-${this.effects.length}-${Math.floor(this.rand() * 1e6)}`, from: this.day, ...e }); }
  effectOn(type, pred = () => true) { return this.effects.find(e => e.type === type && pred(e)) ?? null; }
  expireEffects() {
    const keep = [];
    for (const e of this.effects) {
      if (e.until >= this.day) { keep.push(e); continue; }
      if (e.type === 'relation') {
        if (e.prev) this.relations[e.key] = e.prev; else delete this.relations[e.key];
        this.addLog(`Finisce ${e.name.toLowerCase()}: ${e.endText ?? 'si torna alle armi'}.`, 'event');
      }
    }
    this.effects = keep;
  }

  // ---------------------------------------------------------------- oro e reclutamento
  cityIncomeNow(c) {
    let k = cityIncome(c);
    for (const e of this.effects) if (e.type === 'income' && (e.all || e.city === c.id)) k *= e.mult;
    return Math.round(k);
  }
  incomeOf(hero) {
    const a = this.army(hero);
    const cities = this.map.cities.filter(c => this.owners[c.id] === hero).reduce((n, c) => n + this.cityIncomeNow(c), 0);
    return cities + (a?.service ? Math.round(a.service.pay * this.payMult(a.service.realm)) : 0);
  }
  wageOf(a) { return wageOf(a.units); }
  inOwnCity(a) {
    const c = this.cityAt(a.col, a.row);
    return c && this.owners[c.id] === a.hero ? c : null;
  }
  // città dove l'esercito è al sicuro e può arruolare: sua, del suo signore o di un alleato
  friendlyCityAt(a) {
    const c = this.cityAt(a.col, a.row);
    if (!c) return null;
    const s = cityStance(this, a, c);
    return s === 'own' || s === 'friendly' ? c : null;
  }
  canRecruit(a) {
    if (a.status === 'battle') throw new Error('Il tuo esercito è impegnato in battaglia');
    const c = this.cityAt(a.col, a.row);
    const s = c ? cityStance(this, a, c) : null;
    // all'inizio la compagnia è accampata nella sua città: lì si arruola anche senza condotta
    const camp = c && c.id === a.home && !a.service && !this.owners[c.id] && this.day <= 7;
    if (!c || (s !== 'own' && s !== 'friendly' && !camp)) throw new Error('Si arruola solo in una tua città o in una città del tuo signore (o di un suo alleato)');
    if (this.effectOn('norecruit', e => e.city === c.id)) throw new Error(`A ${c.name} non si arruola nessuno: c'è la pestilenza`);
    return c;
  }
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
    this.addLog(`${this.heroName(a.hero)} arruola ${n} uomini a ${c.name} per ${typeName(u.type)} (${cost} fiorini).`, 'gold');
    return { cost };
  }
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
    this.addLog(`${this.heroName(a.hero)} assolda un plotone di ${typeName(type)} a ${c.name} (${cost} fiorini).`, 'gold');
    return { cost };
  }

  // a fine giornata: entrate, soldo della condotta, gloria; nel giorno di paga i soldati pretendono il soldo
  dailyUpkeep(a) {
    a.gold += this.incomeOf(a.hero);
    const own = this.map.cities.filter(c => this.owners[c.id] === a.hero).length;
    a.glory += own * GLORY.perCityDay;
    if (a.service) {
      a.glory += SERVICE.gloryPerDay;
      a.deeds.served[a.service.realm] = (a.deeds.served[a.service.realm] ?? 0) + 1;
      if (this.day >= a.service.until) {
        a.glory += SERVICE.endGlory;
        this.addLog(`${this.heroName(a.hero)} conclude con onore la condotta con ${REALMS[a.service.realm].name} (+${SERVICE.endGlory} gloria).`, 'service');
        a.lastRealm = a.service.realm;
        a.service = null;
      }
    }
    if (daysToPay(this.day) === 0) this.payday(a);
    if (a.status === 'battle') return;
    const rate = this.friendlyCityAt(a) ? ECONOMY.healRateCity : ECONOMY.healRate;
    for (const u of a.units) {
      const m = maxHp(u.type, a.hero), step = Math.ceil(m * rate);
      u.men = u.men.map(h => Math.min(m, h + step));
    }
  }

  // giorno di paga: si pagano i plotoni uno a uno (prima la scorta); chi resta senza soldo se ne va
  payday(a) {
    const due = this.wageOf(a);
    if (a.gold >= due) { a.gold -= due; if (due) this.addLog(`Giorno di paga: ${this.heroName(a.hero)} versa ${due} fiorini alle truppe.`, 'gold'); return { paid: due, gone: 0 }; }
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
    this.addLog(`Giorno di paga: ${this.heroName(a.hero)} ha solo ${paid} fiorini dei ${due} dovuti. ${gone} soldati senza paga se ne vanno!`, 'battle');
    return { paid, gone };
  }

  // il computer rimpolpa l'esercito quando è in una città amica
  aiRecruit(a) {
    if (a.status !== 'ready' || !this.friendlyCityAt(a)) return;
    try {
      for (const u of [...a.units].sort((x, y) => (x.type === 'comandante') - (y.type === 'comandante'))) {
        if (refillCost(u) && refillCost(u) <= a.gold - this.wageOf(a) - 20) this.refill(a, u.id);
      }
      const plan = ['picchiere', 'arciere', 'cavalleria_leggera', 'spadaccino', 'fanteria_leggera'];
      const type = plan[a.units.length % plan.length];
      if (a.units.length < 8 && newPlatoonCost(type) <= a.gold - this.wageOf(a) - 40) this.raisePlatoon(a, type);
    } catch { /* niente arruolamenti oggi (pestilenza...) */ }
  }

  // dove ripiega lo sconfitto: una città amica libera, altrimenti lontano dal vincitore
  retreatHex(lose, win) {
    const free = h => !this.armies.some(o => o !== lose && o.col === h.col && o.row === h.row);
    const safe = this.map.cities.filter(c => { const s = cityStance(this, lose, c); return (s === 'own' || s === 'friendly') && free(c) && distance(c, win) >= 2 && distance(c, lose) <= 10; })
      .sort((x, y) => distance(x, lose) - distance(y, lose))[0];
    if (safe) return safe;
    const home = this.cityById[lose.home];
    const cities = new Set(this.map.cities.map(c => `${c.col},${c.row}`));
    let best = null;
    for (let r = 0; r < this.map.rows; r++) for (let c = 0; c < this.map.cols; c++) {
      const h = { col: c, row: r }, d = distance(h, win);
      if (d < 3 || d > 6 || !free(h) || cities.has(`${c},${r}`) || !isFinite(campaignTerrainInfo(this.map.terrain[r * this.map.cols + c]).cost)) continue;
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
    const battles = [];
    for (const a of this.humans()) this.expireDecisions(a);
    for (const a of this.armies.filter(a => !a.token)) {
      if (!a.service && a.status !== 'battle') {
        // fedeltà: rinnova col signore di prima, altrimenti l'offerta più vicina e ricca
        const offers = this.offersFor(a);
        const o = offers.find(x => x.realm === a.lastRealm && this.rand() < 0.8)
          ?? offers.sort((x, y) => (x.near - y.near) * 3 - (x.pay - y.pay) + (this.rand() - 0.5) * 10)[0];
        if (o) this.signService(a, o.realm);
      }
      let r = null;
      try { r = this.aiTurn(a); } catch { /* mossa impossibile: resta fermo */ }
      if (r?.battle) battles.push(r.battle);
      this.aiRecruit(a);
    }
    for (const a of this.armies) this.dailyUpkeep(a);
    this.regenGarrisons();
    this.day++;
    this.expireEffects();
    const events = rollEvents(this);
    for (const a of this.armies) {
      a.done = false;
      if (a.status === 'routed' && --a.routedDays <= 0) { a.status = 'ready'; a.routedDays = 0; this.addLog(`Le genti di ${this.heroName(a.hero)} sono di nuovo pronte a marciare.`); }
      if (a.status === 'ready') a.mp = Math.max(1, movePointsFor(a.hero) + moveMods(this, a).mp);
    }
    this.addLog(`${campaignDate(this.day)}.`, 'day');
    return { day: this.day, battles, events };
  }

  // Condottieri del computer: servono il loro signore. Attaccano i suoi nemici
  // vicini, assaltano qualche città nemica debole, si riforniscono, pattugliano.
  aiTurn(a) {
    if (a.status !== 'ready') return null;
    a.mp = Math.max(1, movePointsFor(a.hero) + moveMods(this, a).mp);
    const lord = armyRealm(a), men = this.menOf(a);
    const reach = this.reachFor(a);
    const canReach = h => neighbors(h.col, h.row, this.map.cols, this.map.rows).some(n => reach.has(`${n.col},${n.row}`));
    const occupied = h => this.armies.some(o => o !== a && o.col === h.col && o.row === h.row);
    const spots = [...reach.values()].filter(n => n.cost > 0 && (!this.cityAt(n.col, n.row) || this.friendlyCityAt({ ...a, col: n.col, row: n.row })));
    // nemici del signore (o chi ha offeso il signore) a portata
    const wants = o => {
      if (o.status !== 'ready' || !heroesHostile(this, a, o) || distance(o, a) > AI_HUNT_RADIUS) return false;
      const r = armyRealm(o);
      return (lord && r && relation(lord, r, this.relations) === 'war') || (lord && o.feud?.[lord] >= this.day);
    };
    const prey = this.armies.filter(o => o !== a && wants(o) && canReach(o) && this.menOf(o) <= men * 1.4)
      .sort((x, y) => distance(x, a) - distance(y, a))[0];
    if (prey) return this.moveArmy(a, prey.col, prey.row);
    const goTo = goal => {
      const best = spots.filter(n => !occupied(n)).sort((x, y) => distance(x, goal) - distance(y, goal))[0];
      if (best && distance(best, goal) < distance(a, goal)) return this.moveArmy(a, best.col, best.row);
      return null;
    };
    // esercito decimato: in una città amica ad arruolare
    if (men < 35 && !this.friendlyCityAt(a)) {
      const home = this.map.cities.filter(c => { const s = cityStance(this, a, c); return (s === 'own' || s === 'friendly') && !occupied(c); })
        .sort((x, y) => distance(x, a) - distance(y, a))[0];
      if (home) return goTo(home);
      return null;
    }
    if (men < 35) return null;
    // assalto a una città nemica debole a portata
    if (lord && this.rand() < 0.3) {
      const target = this.map.cities.filter(c => cityStance(this, a, c) === 'assault' && cityMaster(this, c.id).realm
        && !this.garrisons[c.id]?.battle && canReach(c) && !occupied(c) && garrisonMen(this.garrisons[c.id]) < men * 0.8)
        .sort((x, y) => garrisonMen(this.garrisons[x.id]) - garrisonMen(this.garrisons[y.id]))[0];
      if (target) return this.moveArmy(a, target.col, target.row);
    }
    // pattuglia: verso la città nemica più vicina, oppure attorno alle città del signore
    if (lord && this.rand() < 0.5) {
      const front = this.map.cities.filter(c => cityStance(this, a, c) === 'assault' && cityMaster(this, c.id).realm)
        .sort((x, y) => distance(x, a) - distance(y, a))[0];
      if (front && distance(front, a) > 2) return goTo(front);
    }
    if (this.rand() < 0.5) {
      const mine = this.map.cities.filter(c => { const s = cityStance(this, a, c); return s === 'own' || s === 'friendly'; });
      const near = spots.filter(n => !occupied(n) && mine.some(c => distance(c, n) <= 3));
      const t = near[Math.floor(this.rand() * near.length)];
      if (t) return this.moveArmy(a, t.col, t.row);
    }
    return null;
  }

  // salvataggio: solo i dati, la mappa si rigenera
  toJSON() {
    const { code, day, log, battles, owners, createdAt, armies, cityRealm, relations, effects, garrisons, flags } = this;
    return { v: 2, code, day, log, battles, owners, createdAt, armies, cityRealm, relations, effects, garrisons, flags };
  }
  static fromJSON(d) {
    const c = new Campaign(d.code);
    Object.assign(c, { day: d.day, log: d.log, battles: d.battles, createdAt: d.createdAt, armies: d.armies });
    if (d.v >= 2) Object.assign(c, { owners: d.owners, cityRealm: d.cityRealm, relations: d.relations, effects: d.effects ?? [], garrisons: d.garrisons, flags: d.flags ?? {} });
    for (const city of c.map.cities) if (!c.garrisons[city.id]) c.garrisons[city.id] = c.newGarrison(city, 1);
    for (const a of c.armies) {
      a.connected = false;
      a.cards ??= []; a.glory ??= 0; a.banned ??= {}; a.feud ??= {}; a.pending ??= []; a.lastConquest ??= null; a.deeds = { ...newDeeds(), ...(a.deeds ?? {}) };
      a.service ??= null;
      if (d.v < 2 && !a.token) c.signService(a, AI_FIRST_SERVICE[a.hero] ?? 'lega', { silent: true });
    }
    return c;
  }

  publicState() {
    const garrisons = Object.fromEntries(Object.entries(this.garrisons).map(([id, g]) => [id, { men: garrisonMen(g), platoons: g.units.length, battle: g.battle }]));
    return {
      code: this.code, day: this.day, date: campaignDate(this.day),
      armies: this.armies.map(({ token, ...a }) => ({
        ...a, human: !!token, men: this.menOf(a), income: this.incomeOf(a.hero), wage: this.wageOf(a),
        title: gloryTitle(a.glory), offers: token ? this.offersFor(a) : [],
      })),
      payIn: daysToPay(this.day),
      owners: this.owners, cityRealm: this.cityRealm, relations: this.relations,
      effects: this.effects, garrisons,
      battles: this.battles, log: this.log.slice(-80),
    };
  }
}
