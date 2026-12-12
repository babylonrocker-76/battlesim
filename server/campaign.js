// Stato autoritativo della campagna: Italia settentrionale, primavera 1176.
// I poteri del tempo (Impero, Lega Lombarda, Venezia, Chiesa...) si contendono le
// città; i condottieri possono servirli a condotta (fiorini e gloria) oppure
// restare indipendenti e conquistare per sé. Ogni città e castello ha una
// guarnigione: chi la assalta combatte una battaglia tattica.
import { HEROES, HERO_IDS, GENERALS, generalId, heroesOf } from '../shared/heroes.js';
import {
  generateCampaignMap, pathTo, movePointsFor, battleScenarioFor,
  campaignDate, campaignTerrainInfo, theatreOf,
} from '../shared/campaignMap.js';
import { distance, neighbors } from '../shared/hex.js';
import { ECONOMY, RECRUITABLE, wageOf, daysToPay, maxHp, fullMen, refillCost, newPlatoonCost, cityIncome, cityPlunder, startingUnits } from '../shared/economy.js';
import { typeName } from '../shared/troops.js';
import { REALMS, REALM_IDS, CITY_REALM, INITIAL_RELATIONS, relation, realmsOf } from '../shared/realms.js';
import { SPECIAL_CARDS, HAND_SIZE, randomCard } from '../shared/specialCards.js';
import { armyRealm, isBanned, heroesHostile, cityMaster, masterName, cityStance, moveMods, reachOf, garrisonMen, SERVICE, GLORY, gloryTitle, conquestPrize } from '../shared/campaignRules.js';
import { rollEvents, CHOICES, resolveChoice, aiChoice } from './events.js';

// città dove ogni condottiero raduna la compagnia
export const HERO_HOME = {
  sforza: 'milano', colleoni: 'bergamo', gattamelata: 'padova', bande_nere: 'firenze', acuto: 'pisa',
  braccio: 'perugia', alberico: 'napoli', federico: 'ancona', piccinino: 'siena',
};
// prima condotta dei condottieri del computer
export const AI_FIRST_SERVICE = { sforza: 'lega', colleoni: 'venezia', gattamelata: 'lega', bande_nere: 'firenze', acuto: 'pisa',
  braccio: 'roma', alberico: 'sicilia', federico: 'chiesa', piccinino: 'impero' };
export const ROUT_DAYS = 2;          // giorni di riordino per l'esercito sconfitto
export const AI_HUNT_RADIUS = 6;     // il computer attacca i nemici del suo signore entro questa distanza

// guarnigioni: plotoni per tipo di luogo (il capitano comanda sempre)
// difficoltà che cresce col tempo: 1 il primo giorno, 2 dopo 40 giorni, 3 dopo 80
export const threatOf = day => 1 + Math.min(2, Math.max(0, day - 1) / 40);
// plotoni che si aggiungono alle guarnigioni man mano che la guerra si fa dura
const GARRISON_EXTRA = [
  [1.3, ['picchiere', 'arciere']],
  [1.7, ['spadaccino', 'cavalleria_leggera']],
  [2.2, ['spadaccino', 'picchiere', 'cavalleria_pesante']],
  [2.6, ['arciere', 'spadaccino', 'picchiere']],
];
// eserciti dei regni: dove si radunano e quanti uomini mettono in campo
export const GENERAL_HOME = { impero: 'pavia', lega: 'milano', venezia: 'venezia', chiesa: 'ravenna', monferrato: 'asti', savoia: 'torino', genova: 'genova', pisa: 'pisa', firenze: 'firenze', lucca: 'lucca', sicilia: 'napoli', roma: 'roma' };
const GENERAL_PLAN = ['picchiere', 'arciere', 'spadaccino', 'cavalleria_leggera', 'picchiere', 'arciere', 'cavalleria_pesante', 'fanteria_leggera', 'spadaccino', 'milizia'];
export const GENERAL_RESPAWN = 15;   // giorni prima che un regno rimetta in campo un esercito distrutto
const GARRISON = {
  3: ['milizia', 'milizia', 'picchiere', 'arciere', 'fanteria_leggera'],
  2: ['milizia', 'milizia', 'arciere', 'picchiere'],
  1: ['milizia', 'arciere', 'fanteria_leggera'],
  castle: ['picchiere', 'arciere', 'fanteria_leggera', 'arciere'],
  fortress: ['picchiere', 'picchiere', 'arciere', 'arciere', 'spadaccino'],
};
// poteri aggiunti con la mappa estesa al Sud (le partite salvate prima li ricevono al caricamento)
const REALMS_OF_THE_SOUTH = ['sicilia', 'roma'];
export const newDeeds = () => ({ sacks: 0, spared: 0, betrayals: 0, harsh: 0, pious: 0, conquests: 0, served: {}, fiefs: {} });
const LIEUTENANTS = ['Alberto da Giussano', 'Ottone da Mandello', 'Pagano della Torre', 'Rinaldo da Vimercate',
  'Lanfranco da Vercelli', 'Ugolino da Sesso', 'Gherardo da Cremona', 'Azzo d\'Este', 'Ezzelino da Romano', 'Uberto da Carcano', 'Manfredo di Saluzzo', 'Arnaldo da Brescia'];
// ---------------------------------------------------------------- regole di ogni campagna
// La campagna d'Italia (1176) e la prima crociata (1097) usano lo stesso motore:
// cambiano mappa, poteri, eroi, generali ed eventi.
const LIEUTENANTS_CRUSADE = ['Baldovino di Le Bourg', 'Gastone di Béarn', 'Rinaldo di Toul', 'Eustachio di Boulogne', 'Raimondo Pilet',
  'Riccardo del Principato', 'Ugo di Saint-Pol', 'Guglielmo Embriaco', 'Folcherio di Chartres', 'Raimbaldo Creton', 'Guglielmo di Montpellier', 'Lethold di Tournai'];
export const CAMPAIGN_RULES = {
  italia: {
    heroHome: HERO_HOME, aiFirstService: AI_FIRST_SERVICE, generalHome: GENERAL_HOME, lieutenants: LIEUTENANTS,
    earlyRealms: ['impero', 'lega'], generalBoost: { impero: 1.7 }, defaultService: 'lega', currency: ['fiorino', 'fiorini'],
    opening: date => `${date}: l'imperatore Federico Barbarossa è in Italia contro la Lega Lombarda. I condottieri radunano le loro compagnie.`,
  },
  crociata: {
    heroHome: { goffredo: 'pelecano', baldovino: 'nicomedia', boemondo: 'cizico', tancredi: 'abido', raimondo: 'rodosto',
      roberto_normandia: 'adrianopoli', roberto_fiandra: 'costantinopoli', ugo: 'selimbria', stefano: 'heraclea_pontica' },
    aiFirstService: {}, generalHome: { crociata: 'civetot', bisanzio: 'costantinopoli', rum: 'nicea', danishmend: 'neocesarea', armeni: 'vahka',
      antiochia: 'antiochia', aleppo: 'aleppo', damasco: 'damasco', mosul: 'harran', tripoli: 'tripoli', fatimidi: 'ascalona' },
    lieutenants: LIEUTENANTS_CRUSADE,
    // Kilij Arslan e la crociata dei poveri in campo da subito; il visir d'Egitto e Kerbogha hanno gli eserciti più grandi
    loyalTo: 'crociata', earlyRealms: ['rum', 'crociata'], generalBoost: { fatimidi: 1.5, mosul: 1.6, bisanzio: 1.2, crociata: 0.8 }, defaultService: 'crociata',
    currency: ['bisante', 'bisanti'],
    opening: date => `${date}: i principi della crociata hanno passato il Bosforo e si radunano a Pelecano, sotto lo sguardo dell'imperatore Alessio. Davanti a loro, Nicea del sultano Kilij Arslan; in fondo alla strada, Gerusalemme.`,
  },
};
const garrisonBase = c => GARRISON[c.kind === 'city' ? c.size : c.kind] ?? GARRISON[1];
// i plotoni della guarnigione: quelli di base più i rinforzi che arrivano col crescere della minaccia
const garrisonPlan = (c, threat = 1) => {
  const out = [...garrisonBase(c)], big = c.kind === 'fortress' || c.size === 3;
  for (const [t, extra] of GARRISON_EXTRA) if (threat >= t) out.push(...extra.slice(0, big ? extra.length : c.size === 1 || c.kind === 'castle' ? 1 : 2));
  return out;
};

export class Campaign {
  constructor(code, { rand = Math.random, theatre = 'italia' } = {}) {
    this.code = code;
    this.theatre = CAMPAIGN_RULES[theatre] ? theatre : 'italia';
    this.rules = CAMPAIGN_RULES[this.theatre];
    this.map = generateCampaignMap(this.theatre);
    this.rand = rand;
    this.day = 1;
    this.log = [];
    this.battles = {};          // codice partita -> { attacker, defender, col, row, scenario, place, garrison? }
    this.owners = {};           // id città -> id eroe (signorie dei condottieri)
    const realms = new Set(realmsOf(this.theatre));
    this.cityRealm = Object.fromEntries(this.map.cities.map(c => [c.id, CITY_REALM[c.id] ?? null])); // id città -> potere (null = comune libero)
    this.relations = Object.fromEntries(Object.entries(INITIAL_RELATIONS).filter(([k]) => k.split('|').every(r => realms.has(r)))); // "a|b" -> war | ally
    this.effects = [];          // eventi in corso
    this.flags = {};            // eventi storici già avvenuti
    this.createdAt = Date.now();
    this.seen = {};             // eventi già capitati: id -> giorno (per non ripeterli troppo spesso)
    this.generalBack = {};      // regno -> giorno in cui rimette in campo l'esercito distrutto
    this.cityById = Object.fromEntries(this.map.cities.map(c => [c.id, c]));
    this.garrisons = {};
    for (const c of this.map.cities) this.garrisons[c.id] = this.newGarrison(c, 1);
    this.armies = [];
    for (const hero of heroesOf(this.theatre)) this.armies.push(this.newHeroArmy(hero));
    for (const a of this.armies) this.signService(a, this.firstService(a.hero), { silent: true });
    this.spawnGenerals();
    this.addLog(this.rules.opening(campaignDate(1, this.theatre)));
  }

  // la compagnia di un condottiero, accampata nella sua città
  firstService(hero) { return this.rules.aiFirstService[hero] ?? this.rules.defaultService; }
  newHeroArmy(hero) {
    const home = this.cityById[this.rules.heroHome[hero]] ?? this.map.cities[0];
    // due principi con la stessa città: il secondo si accampa lì vicino
    const spot = this.armies?.some(o => o.col === home.col && o.row === home.row) ? (this.freeSpotNear(home, home) ?? home) : home;
    return {
        id: hero, hero, sub: false, home: home.id, col: spot.col, row: spot.row,
        player: null, token: null, connected: false,
        mp: movePointsFor(hero), status: 'ready', battle: null, routedDays: 0, done: false,
        wins: 0, losses: 0, lastPath: null,
        gold: ECONOMY.startGold, units: startingUnits(hero), nextUnit: 100,
        glory: 0, service: null, banned: {}, feud: {}, pending: [], lastConquest: null, engines: [], cards: [], missions: [],
        deeds: newDeeds(),
    };
  }

  // la moneta della campagna: fiorini in Italia, bisanti in Oltremare
  money(text) {
    if (this.theatre === 'italia' || typeof text !== 'string') return text;
    const [one, many] = this.rules.currency;
    return text.replace(/fiorini/g, many).replace(/fiorino/g, one);
  }
  addLog(text, kind = 'info') {
    text = this.money(text);
    this.log.push({ t: Date.now(), day: this.day, text, kind });
    if (this.log.length > 250) this.log.shift();
  }

  // l'esercito principale di un eroe: tiene oro, gloria, condotta, carte e scelte di tutte le sue genti
  army(hero) { return this.armies.find(a => a.hero === hero && !a.sub); }
  armyById(id) { return this.armies.find(a => (a.id ?? a.hero) === id) ?? null; }
  armyOf(token) { return this.armies.find(a => !a.sub && a.token && a.token === token); }
  armiesOf(hero) { return this.armies.filter(a => a.hero === hero); }
  lord(a) { return a.sub ? this.army(a.hero) : a; }
  humans() { return this.armies.filter(a => !a.sub && a.token); }
  hpOf(a, type) { return maxHp(type, a.sub ? 'luogotenente' : a.hero); }
  // esercito comandato da un giocatore: il principale o, se indicato, uno dei suoi luogotenenti
  commandOf(token, armyId) {
    const main = this.armyOf(token);
    if (!main) throw new Error('Non comandi nessun esercito');
    if (!armyId || armyId === main.id) return main;
    const a = this.armyById(armyId);
    if (!a || a.hero !== main.hero) throw new Error('Non è un tuo esercito');
    return a;
  }
  // i luogotenenti condividono la condotta, le inimicizie e il giocatore del loro capitano;
  // oro e gloria guadagnati (o persi) dai luogotenenti vanno al capitano
  syncSubs() {
    for (const a of this.armies) {
      if (!a.sub) continue;
      const L = this.army(a.hero);
      if (!L) continue;
      if (a.gold) { L.gold = Math.max(0, L.gold + a.gold); a.gold = 0; }
      if (a.glory) { L.glory = Math.max(0, L.glory + a.glory); a.glory = 0; }
      Object.assign(a, { service: L.service, feud: L.feud, banned: L.banned, token: L.token, player: L.player, connected: L.connected });
    }
  }
  heroName(h) { return HEROES[h]?.name ?? h; }
  cityAt(col, row) { return this.map.cities.find(c => c.col === col && c.row === row) ?? null; }
  armyAt(col, row, but = null) { return this.armies.find(o => o !== but && o.col === col && o.row === row) ?? null; }

  join(name, token, wanted) {
    const mine = this.armyOf(token);
    if (mine) { mine.connected = true; return mine.hero; }
    const free = this.armies.filter(a => !a.token && !a.sub && !a.general);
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
    const types = ['comandante', ...garrisonPlan(c, this.threat())];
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
      // le città dei regni arruolano di più man mano che la guerra si inasprisce
      const T = this.threat();
      let add = (c.kind === 'fortress' || c.size === 3 ? 2 : 1) + Math.floor(T);
      if (this.owners[c.id]) add = 1;
      const plan = garrisonPlan(c, this.owners[c.id] ? 1 : T);
      const want = {};
      for (const t of plan) want[t] = (want[t] ?? 0) + 1;
      for (let guard = 0; add > 0 && guard < 40; guard++) {
        let placed = false;
        for (const type of Object.keys(want)) {
          if (!add) break;
          const have = g.units.filter(x => x.type === type);
          let u = have.find(x => x.men.length < fullMen(type));
          if (!u && have.length < want[type]) { u = { id: `g-${c.id}-${type}-${this.day}-${have.length}`, type, men: [] }; g.units.push(u); }
          if (u) { u.men.push(maxHp(type, 'capitano')); add--; placed = true; }
        }
        if (!placed) break;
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

  // ---------------------------------------------------------------- eserciti dei regni
  threat() { return threatOf(this.day); }
  // uomini che un regno mette in campo: secondo le sue terre e la durezza della guerra
  generalTarget(realm) {
    const w = this.realmCities(realm).reduce((n, c) => n + (c.kind === 'city' ? c.size : 1), 0);
    if (!w) return 0;
    // l'imperatore ha con sé la cavalleria tedesca: il suo esercito vale più delle sue sole terre italiane
    const boost = this.rules.generalBoost[realm] ?? 1;
    return Math.min(ECONOMY.maxMen, Math.round((30 + w * 6) * boost * this.threat()));
  }
  generalOf(realm) { return this.armies.find(a => a.general === realm) ?? null; }
  // ogni regno in guerra mette in campo il suo esercito (l'Impero e la Lega da subito, gli altri dopo qualche giorno)
  spawnGenerals() {
    for (const realm of realmsOf(this.theatre)) {
      if (!GENERALS[realm] || this.generalOf(realm) || (this.generalBack[realm] ?? 0) > this.day) continue;
      if (this.day < (this.rules.earlyRealms.includes(realm) ? 1 : 6)) continue;
      const cities = this.realmCities(realm);
      if (!cities.length || !REALM_IDS.some(x => relation(realm, x, this.relations) === 'war')) continue;
      const home = cities.find(c => c.id === this.rules.generalHome[realm]) ?? [...cities].sort((x, y) => (y.size ?? 1) - (x.size ?? 1))[0];
      const spot = !this.armyAt(home.col, home.row) ? home : this.freeSpotNear(home, home);
      if (!spot) continue;
      const hero = generalId(realm);
      const a = {
        id: hero, hero, general: realm, sub: false, home: home.id, col: spot.col, row: spot.row,
        player: null, token: null, connected: false, npcName: GENERALS[realm].name,
        mp: movePointsFor(hero), status: 'ready', battle: null, routedDays: 0, done: false,
        wins: 0, losses: 0, lastPath: null, gold: 0, nextUnit: 1, glory: 0,
        service: { realm, pay: 0, since: this.day, until: 1e9 }, banned: {}, feud: {}, pending: [], lastConquest: null, engines: [], cards: [],
        deeds: newDeeds(),
        units: [{ id: `${hero}-cmd`, type: 'comandante', men: Array(fullMen('comandante')).fill(maxHp('comandante', hero)) }],
      };
      this.armies.push(a);
      this.reinforceGeneral(a, Math.round(this.generalTarget(realm) * (this.day === 1 ? 0.55 : 0.7)));
      if (this.day > 1) this.addLog(`${REALMS[realm].emblem} ${REALMS[realm].name} mette in campo un esercito di ${this.menOf(a)} uomini agli ordini di ${GENERALS[realm].name}, a ${home.name}.`, 'battle');
    }
  }
  // rinforzi gratuiti dal regno: completa i plotoni e ne aggiunge di nuovi secondo il piano
  reinforceGeneral(a, n) {
    const cap = Math.min(ECONOMY.maxMen, this.generalTarget(a.general));
    let added = 0;
    for (let guard = 0; added < n && this.menOf(a) < cap && guard < 400; guard++) {
      let u = a.units.find(x => x.type !== 'comandante' && x.men.length < fullMen(x.type));
      if (!u) {
        const type = GENERAL_PLAN[(a.units.length - 1) % GENERAL_PLAN.length];
        if (this.menOf(a) + fullMen(type) > ECONOMY.maxMen) break;
        u = { id: `${a.id}-${a.nextUnit++}`, type, men: [] };
        a.units.push(u);
      }
      u.men.push(maxHp(u.type, a.hero)); added++;
    }
    return added;
  }
  // ogni giorno: i regni rinforzano i loro eserciti; quelli distrutti si sbandano e tornano più tardi
  generalsUpkeep() {
    for (const a of this.armies.filter(x => x.general)) {
      if (a.status === 'battle') continue;
      const cmd = a.units.find(u => u.type === 'comandante');
      if (cmd) cmd.men = cmd.men.map(() => maxHp('comandante', a.hero));
      if (!this.realmCities(a.general).length || (a.status === 'routed' && this.menOf(a) < 25)) {
        this.armies = this.armies.filter(x => x !== a);
        this.generalBack[a.general] = this.day + GENERAL_RESPAWN;
        this.addLog(`L'esercito di ${GENERALS[a.general].name} si sbanda: ${REALMS[a.general].name} non avrà un esercito in campo per qualche settimana.`, 'battle');
        continue;
      }
      if (a.status === 'ready') this.reinforceGeneral(a, Math.ceil((this.friendlyCityAt(a) ? 5 : 3) * this.threat()));
    }
    this.spawnGenerals();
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
  move(token, col, row, armyId = null) {
    const a = this.commandOf(token, armyId);
    this.syncSubs();
    const r = this.moveArmy(a, col, row);
    this.syncSubs();
    return r;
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
  takeCity(x, city) {
    // premi, onore e infamia vanno al capitano anche quando la città la prende un suo luogotenente
    const a = this.lord(x);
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
      this.addLog(`${x.sub ? `Il luogotenente ${x.leader} (${this.heroName(a.hero)})` : this.heroName(a.hero)} conquista ${city.name} (${was}) per ${REALMS[lord].name}: bottino ${prize.gold} fiorini e +${prize.glory} onore; dal signore ${pay} fiorini e +${SERVICE.cityGlory} gloria.`, 'city');
    } else {
      this.owners[city.id] = a.hero;
      this.garrisons[city.id] = this.newGarrison(city, 0.3);
      a.glory += GLORY.ownCity;
      conquest.glory += GLORY.ownCity;
      this.addLog(`${this.heroName(a.hero)} si fa signore di ${city.name}, tolta a ${was}: bottino ${prize.gold} fiorini e +${prize.glory + GLORY.ownCity} gloria.`, 'city');
    }
    a.lastConquest = conquest;
    this.completeMissions(a, m => m.kind === 'city' && m.target === city.id && this.cityRealm[city.id] === m.realm && !this.owners[city.id]);
    // la città è presa: saccheggiarla o risparmiarla?
    this.addDecision(a, 'sacco', { city: city.id });
  }

  // ---------------------------------------------------------------- incarichi del signore
  // m: { id, kind: 'city' | 'army' | 'defend', realm, target, name, until, gold, glory, penalty }
  addMission(a, m) {
    a.missions ??= [];
    a.missions.push({ id: `m${this.day}-${Math.floor(this.rand() * 1e6)}`, since: this.day, ...m });
  }
  completeMissions(a, pred) {
    a.missions ??= [];
    for (const m of a.missions.filter(pred)) {
      a.missions = a.missions.filter(x => x !== m);
      a.gold += m.gold; a.glory += m.glory;
      const card = this.giveCard(a, 'come dono del signore');
      this.addLog(`${REALMS[m.realm].emblem} Incarico compiuto: ${m.name}. ${REALMS[m.realm].name} ricompensa ${this.heroName(a.hero)} con ${m.gold} fiorini e +${m.glory} gloria${card ? '' : ''}.`, 'service');
    }
  }
  failMission(a, m, why) {
    a.missions = a.missions.filter(x => x !== m);
    a.glory = Math.max(0, a.glory - m.penalty);
    if (a.service?.realm === m.realm) a.service.pay = Math.max(2, Math.round(a.service.pay * 0.85));
    this.addLog(`${REALMS[m.realm].emblem} Incarico fallito: ${m.name} (${why}). ${REALMS[m.realm].short} è scontento di ${this.heroName(a.hero)}: −${m.penalty} gloria${a.service?.realm === m.realm ? ' e paga ridotta' : ''}.`, 'service');
  }
  // a fine giornata: incarichi scaduti, città da difendere perdute o difese con successo
  checkMissions(a) {
    for (const m of [...(a.missions ?? [])]) {
      if (a.service?.realm !== m.realm) { a.missions = a.missions.filter(x => x !== m); continue; }
      if (m.kind === 'defend') {
        if (this.cityRealm[m.target] !== m.realm || this.owners[m.target]) { this.failMission(a, m, `${this.cityById[m.target].name} è caduta`); continue; }
        if (this.day >= m.until) { this.completeMissions(a, x => x === m); continue; }
      } else if (m.kind === 'army' && !this.armyById(m.target)) {
        // l'esercito da battere si è sciolto: l'incarico decade senza colpa
        a.missions = a.missions.filter(x => x !== m); continue;
      } else if (m.kind === 'city' && this.cityRealm[m.target] === m.realm && !this.owners[m.target]) {
        // presa da altri per lo stesso signore: niente premio, niente colpa
        a.missions = a.missions.filter(x => x !== m); continue;
      }
      if (this.day >= m.until && m.kind !== 'defend') this.failMission(a, m, 'tempo scaduto');
    }
  }

  // ---------------------------------------------------------------- scelte del condottiero
  // decisioni da prendere (saccheggio, ambascerie, sfide...): i giocatori scelgono dal pannello,
  // il computer subito. Quelle non prese entro fine giornata valgono come rifiuto (ultima opzione).
  addDecision(x, kind, params = {}) {
    const a = this.lord(x);
    const def = CHOICES[kind];
    if (!def) return null;
    const d = { id: `d${this.day}-${kind}-${Math.floor(this.rand() * 1e6)}`, kind, params, day: this.day, ...def.describe(this, a, params) };
    if (this.theatre !== 'italia') {
      d.title = this.money(d.title); d.text = this.money(d.text);
      d.options = d.options.map(o => ({ ...o, label: this.money(o.label), hint: this.money(o.hint) }));
    }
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
    return { text: this.money(resolveChoice(this, a, d, option)) };
  }
  expireDecisions(a) {
    for (const d of a.pending) resolveChoice(this, a, d, d.options.at(-1).id, { late: true });
    a.pending = [];
  }

  // ---------------------------------------------------------------- battaglie
  // onBattle(info, att, def) è fornito dal server: crea la partita tattica e ne restituisce il codice
  // eserciti che si uniscono allo scontro: accanto all'attaccante o al difensore, amici di un lato e nemici dell'altro
  helpersFor(lead, foe, near) {
    return this.armies.filter(x => x !== lead && x !== foe && x.status === 'ready'
      && (x.hero === lead.hero || (!x.token && !lead.garrison && !heroesHostile(this, lead, x)))
      && near.some(h => distance(x, h) <= 1)
      && (foe.garrison ? cityStance(this, x, this.cityById[foe.garrison]) === 'assault' : heroesHostile(this, x, foe)));
  }
  // plotoni di un lato: tutto l'esercito che guida (con il suo comandante) e i plotoni degli alleati, fino al limite
  sideUnits(lead, helpers) {
    const out = [...lead.units].slice(0, ECONOMY.battlePlatoons);
    const used = [];
    for (const h of helpers) {
      const add = h.units.filter(u => u.type !== 'comandante');
      if (!add.length || out.length >= ECONOMY.battlePlatoons) continue;
      out.push(...add.slice(0, ECONOMY.battlePlatoons - out.length));
      used.push(h);
    }
    return { units: out, used };
  }
  startBattle(att, def) {
    const scenario = battleScenarioFor(this.map, def.col, def.row);
    const place = this.placeName(def.col, def.row);
    const info = { attacker: att.hero, defender: def.hero, attackerId: att.id ?? att.hero, defenderId: def.garrison ? null : (def.id ?? def.hero),
      col: def.col, row: def.row, scenario, place, day: this.day };
    if (def.garrison) info.garrison = def.garrison;
    const near = [{ col: att.col, row: att.row }, { col: def.col, row: def.row }];
    const A = this.sideUnits(att, this.helpersFor(att, def, near));
    const D = def.garrison
      ? this.sideUnits(def, this.armies.filter(x => x.status === 'ready' && !x.token && distance(x, def) <= 1 && ['friendly', 'own'].includes(cityStance(this, x, this.cityById[def.garrison])) && heroesHostile(this, x, att)))
      : this.sideUnits(def, this.helpersFor(def, att, near));
    info.allies = { attacker: A.used.map(x => x.id), defender: D.used.map(x => x.id) };
    // al campo vanno il luogotenente (per i secondi eserciti) e le carte del capitano
    const asSide = (x, units) => ({ ...x, hero: x.sub ? 'luogotenente' : x.hero, units, cards: x.garrison ? [] : (this.lord(x)?.cards ?? []), engines: x.garrison ? [] : (x.engines ?? []), gold: x.garrison ? 0 : (this.lord(x)?.gold ?? 0) });
    const code = this.onBattle ? this.onBattle(info, asSide(att, A.units), asSide(def, D.units)) : `T${Object.keys(this.battles).length + 1}`;
    info.code = code;
    this.battles[code] = info;
    for (const x of [att, ...A.used, ...(def.garrison ? D.used : [def, ...D.used])]) { x.status = 'battle'; x.battle = code; }
    const who = x => x.sub ? `il luogotenente ${x.leader}` : this.heroName(x.hero);
    const join = [...A.used, ...D.used].map(who);
    if (def.garrison) {
      this.garrisons[def.garrison].battle = code;
      this.addLog(`${who(att)} dà l'assalto a ${this.cityById[def.garrison].name}!${join.length ? ` Si uniscono allo scontro: ${join.join(', ')}.` : ''}`, 'battle');
    } else {
      this.addLog(`Battaglia ${place}: ${who(att)} attacca ${who(def)}!${join.length ? ` Si uniscono allo scontro: ${join.join(', ')}.` : ''}`, 'battle');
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

  // winner: 'attacker' | 'defender' | null (accetta anche l'id dell'eroe vincitore)
  // hands: carte rimaste in mano per lato { attacker: [...], defender: [...] } (o per id dell'eroe)
  finishBattle(code, winner, units = null, hands = null, siege = null) {
    const b = this.battles[code];
    if (!b || b.over) return null;
    b.over = true;
    const side = winner === 'attacker' || winner === 'defender' ? winner
      : winner && winner === b.attacker ? 'attacker' : winner && (winner === b.defender || winner === 'capitano') ? 'defender' : null;
    b.winner = side === 'attacker' ? b.attacker : side === 'defender' ? b.defender : null;
    b.winnerSide = side;
    const att = this.armyById(b.attackerId ?? b.attacker), def = b.garrison ? null : this.armyById(b.defenderId ?? b.defender);
    const allies = k => (b.allies?.[k] ?? []).map(id => this.armyById(id)).filter(Boolean);
    const attSide = [att, ...allies('attacker')].filter(Boolean), defSide = b.garrison ? allies('defender') : [def, ...allies('defender')].filter(Boolean);
    // assedio: l'oro speso nelle macchine lo paga il capitano dell'esercito che guida l'assedio, e la durata
    if (siege) {
      const lead = siege.side === 'defender' ? def : siege.side === 'attacker' ? att : this.army(siege.attacker);
      const L = lead && this.lord(lead);
      if (L) {
        L.gold = Math.max(0, L.gold - (siege.spent ?? 0));
        if (siege.days) this.addLog(`L'assedio ${b.place} è durato ${siege.days} giorni${siege.spent ? `: ${this.heroName(L.hero)} ha speso ${siege.spent} fiorini in macchine d'assedio e vettovaglie` : ''}.`);
      }
    }
    // macchine d'assedio: quelle non distrutte passano al vincitore, con quelle del perdente
    if (siege) {
      // le macchine sono dell'esercito che le ha costruite o conquistate, non del capitano
      const LA = att, LD = def;
      const built = (siege.engines ?? []), burned = new Set(siege.burned ?? []);
      const besieger = siege.side === 'defender' ? LD : LA;
      const winL = side === 'attacker' ? LA : side === 'defender' ? LD : null, loseL = winL === LA ? LD : LA;
      if (winL) {
        winL.engines = [...new Set([...(winL.engines ?? []), ...(loseL?.engines ?? []), ...built])].filter(e => !burned.has(e) || built.includes(e));
        if (loseL) loseL.engines = [];
        if (built.length || winL.engines.length) this.addLog(`${winL.sub ? `Il luogotenente ${winL.leader}` : this.heroName(winL.hero)} tiene le macchine d'assedio: ${winL.engines.join(', ') || 'nessuna'}.`);
      } else if (besieger) besieger.engines = [...new Set([...(besieger.engines ?? []), ...built])];
      if (b.garrison && side === 'defender' && LA?.engines?.length) { this.addLog(`Le macchine d'assedio di ${this.heroName(LA.hero)} restano alla guarnigione.`); LA.engines = []; }
    }
    // carte: quelle rimaste in mano tornano al capitano (quelle giocate sono consumate)
    if (hands) for (const [k, x] of [['attacker', att], ['defender', def]]) {
      const L = x && this.lord(x), h = hands[k] ?? hands[x?.hero];
      if (L && h) L.cards = h.slice(0, HAND_SIZE);
    }
    for (const x of [...attSide, ...defSide]) { x.status = 'ready'; x.battle = null; if (units) this.applyLosses(x, units); }
    const winLead = side === 'attacker' ? att : side === 'defender' ? def : null;
    if (winLead && !winLead.garrison) this.giveCard(this.lord(winLead), 'per la vittoria');
    if (b.garrison) return this.finishAssault(b, side, units, attSide, defSide);
    if (!side) { this.addLog(`La battaglia ${b.place} si chiude senza vincitori.`); return b; }
    const [wins, loses] = side === 'attacker' ? [attSide, defSide] : [defSide, attSide];
    const win = wins[0], lose = loses[0], W = this.lord(win), Lz = this.lord(lose);
    W.wins++; Lz.losses++;
    const loot = Math.floor(Lz.gold * ECONOMY.plunderShare);
    Lz.gold -= loot; W.gold += loot;
    // onore a ogni condottiero del lato vincitore (una volta sola)
    for (const h of new Set(wins.map(x => x.hero))) this.lord(wins.find(x => x.hero === h)).glory += GLORY.win;
    const prize = this.victoryPrize(win, lose);
    // incarichi: chi doveva sconfiggere uno degli eserciti battuti
    for (const h of new Set(wins.map(x => x.hero))) {
      const L = this.lord(wins.find(x => x.hero === h));
      if (L.missions?.length) this.completeMissions(L, m => m.kind === 'army' && loses.some(x => x.id === m.target));
    }
    // battere l'esercito di un regno è un'impresa che corre per tutta l'Italia
    if (lose.general) {
      const bonus = { gold: Math.round(50 * this.threat()), glory: 25 };
      W.gold += bonus.gold; W.glory += bonus.glory;
      this.addLog(`${this.heroName(W.hero)} sbaraglia l'esercito di ${this.heroName(lose.hero)}! Bottino dei carriaggi: ${bonus.gold} fiorini e +${bonus.glory} gloria.`, 'victory');
    }
    // prigionieri illustri: riscatto o liberazione
    if (W.token && !lose.general && this.rand() < 0.6) this.addDecision(W, 'ostaggi', { foe: lose.id, foeHero: lose.hero, gold: Math.round((30 + this.menOf(lose) * 0.4) * (1 + (this.threat() - 1) / 2)) });
    if (win === att) {
      win.col = b.col; win.row = b.row;
      const city = this.cityAt(b.col, b.row);
      if (city && ['capture'].includes(cityStance(this, win, city))) this.takeCity(win, city);
    }
    for (const x of loses) { const r = this.retreatHex(x, win); this.rout(x, r); }
    const r0 = { col: lose.col, row: lose.row, name: this.cityAt(lose.col, lose.row)?.name };
    const where = r0.name ? `su ${r0.name}` : this.placeName(r0.col, r0.row);
    const who = x => x.sub ? `il luogotenente ${x.leader} (${this.heroName(x.hero)})` : this.heroName(x.hero);
    this.addLog(`${who(win)} vince la battaglia ${b.place}${loot ? ` e cattura ${loot} fiorini` : ''} (+${GLORY.win + prize.glory} gloria${prize.gold ? `, premio di ${prize.gold} fiorini` : ''}); ${who(lose)} ripiega ${where}.`, 'victory');
    return b;
  }
  // il signore premia chi sconfigge un suo nemico (il premio va al capitano)
  victoryPrize(win, lose) {
    const lord = armyRealm(this.lord(win)), foe = armyRealm(this.lord(lose));
    if (!lord || (foe && relation(lord, foe, this.relations) !== 'war')) return { gold: 0, glory: 0 };
    const gold = Math.round(SERVICE.victoryGold * this.payMult(lord));
    const W = this.lord(win);
    W.gold += gold; W.glory += SERVICE.victoryGlory;
    return { gold, glory: SERVICE.victoryGlory };
  }
  finishAssault(b, side, units, attSide, helpers) {
    const att = attSide[0], city = this.cityById[b.garrison], g = this.garrisons[b.garrison];
    if (g) {
      g.battle = null;
      if (units) g.units = g.units.map(u => { const x = units.find(v => v.cid === u.id); return x ? { ...u, men: x.men.filter(h => h > 0) } : u; }).filter(u => u.men.length);
    }
    if (!side) { this.addLog(`L'assalto a ${city.name} si interrompe.`); return b; }
    const L = this.lord(att);
    const who = x => x.sub ? `il luogotenente ${x.leader} (${this.heroName(x.hero)})` : this.heroName(x.hero);
    if (side === 'attacker') {
      L.wins++;
      L.glory += GLORY.garrisonWin;
      for (const o of [this.armyAt(city.col, city.row, att), ...helpers].filter(Boolean)) if (o !== att && o.status !== 'routed') { const r = this.retreatHex(o, att); this.rout(o, r); }
      att.col = city.col; att.row = city.row;
      this.addLog(`${who(att)} espugna ${city.name}! (+${GLORY.garrisonWin} gloria)`, 'victory');
      this.takeCity(att, city);
    } else {
      L.losses++;
      for (const x of attSide) { const r = this.retreatHex(x, city); this.rout(x, r); }
      this.addLog(`La guarnigione di ${city.name} respinge l'assalto di ${who(att)}.`, 'victory');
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
  recruit(token, unitId, armyId = null) {
    return this.refill(this.commandOf(token, armyId), unitId);
  }
  refill(a, unitId) {
    const c = this.canRecruit(a), u = a.units.find(x => x.id === unitId);
    if (!u) throw new Error('Plotone sconosciuto');
    const L = this.lord(a);
    const room = ECONOMY.maxMen - this.menOf(a);
    const n = Math.min(fullMen(u.type) - u.men.length, room), cost = n * ECONOMY.manCost[u.type];
    if (fullMen(u.type) === u.men.length) throw new Error('Il plotone è già al completo');
    if (n <= 0) throw new Error(`L'esercito ha già ${ECONOMY.maxMen} uomini`);
    if (cost > L.gold) throw new Error(`Servono ${cost} fiorini, ne hai ${L.gold}`);
    L.gold -= cost;
    for (let i = 0; i < n; i++) u.men.push(this.hpOf(a, u.type));
    this.addLog(`${this.heroName(a.hero)} arruola ${n} uomini a ${c.name} per ${typeName(u.type)} (${cost} fiorini).`, 'gold');
    return { cost };
  }
  raise(token, type, armyId = null) {
    return this.raisePlatoon(this.commandOf(token, armyId), type);
  }

  // ---------------------------------------------------------------- luogotenenti
  // affida alcuni plotoni a un luogotenente: nasce un secondo esercito indipendente (in una città amica)
  split(token, unitIds = [], armyId = null) {
    const a = this.commandOf(token, armyId), L = this.lord(a);
    if (a.status !== 'ready') throw new Error('L\'esercito non è pronto');
    const c = this.cityAt(a.col, a.row), s = c ? cityStance(this, a, c) : null;
    if (!c || (s !== 'own' && s !== 'friendly')) throw new Error('Un nuovo esercito si forma solo in una tua città o in una città o castello amico');
    if (this.armiesOf(a.hero).length >= ECONOMY.maxArmies) throw new Error(`Al massimo ${ECONOMY.maxArmies} eserciti per condottiero`);
    const moving = a.units.filter(u => unitIds.includes(u.id) && u.type !== 'comandante');
    if (!moving.length) throw new Error('Scegli almeno un plotone da affidare al luogotenente');
    if (moving.length === a.units.filter(u => u.type !== 'comandante').length) throw new Error('Lascia almeno un plotone al tuo esercito');
    if (L.gold < ECONOMY.lieutenantFee) throw new Error(`Servono ${ECONOMY.lieutenantFee} fiorini per il luogotenente`);
    const spot = this.freeSpotNear(c, a);
    if (!spot) throw new Error('Non c\'è spazio libero attorno alla città');
    L.gold -= ECONOMY.lieutenantFee;
    const n = (L.nextArmy = (L.nextArmy ?? 1) + 1);
    const used = new Set(this.armies.map(x => x.leader));
    const leader = this.rules.lieutenants.find(x => !used.has(x)) ?? `Luogotenente ${n}`;
    const id = `${a.hero}-L${n}`;
    a.units = a.units.filter(u => !moving.includes(u));
    const sub = {
      id, hero: a.hero, sub: true, leader, home: c.id, col: spot.col, row: spot.row,
      player: L.player, token: L.token, connected: L.connected,
      mp: 0, status: 'ready', battle: null, routedDays: 0, done: false, wins: 0, losses: 0, lastPath: null,
      gold: 0, glory: 0, nextUnit: 1, engines: [],
      units: [{ id: `${id}-cmd`, type: 'comandante', men: Array(fullMen('comandante')).fill(maxHp('comandante', 'luogotenente')) }, ...moving],
      service: L.service, banned: L.banned, feud: L.feud,
    };
    this.armies.push(sub);
    this.addLog(`${this.heroName(a.hero)} affida ${this.menOf(sub) - fullMen('comandante')} uomini al luogotenente ${leader}, che si accampa presso ${c.name} (${ECONOMY.lieutenantFee} fiorini).`, 'gold');
    return { army: id };
  }
  // riunisce un esercito con un altro esercito dello stesso eroe accanto (entro un esagono)
  merge(token, fromId, intoId) {
    const from = this.commandOf(token, fromId), into = this.commandOf(token, intoId);
    if (from === into) throw new Error('Scegli due eserciti diversi');
    if (from.status !== 'ready' || into.status !== 'ready') throw new Error('Gli eserciti devono essere pronti');
    if (distance(from, into) > 1) throw new Error('Gli eserciti devono essere uno accanto all\'altro');
    const keep = from.sub ? into : from, gone = from.sub ? from : into; // il principale non scompare mai
    if (!gone.sub) throw new Error('Il tuo esercito principale non può sciogliersi');
    const moving = gone.units.filter(u => u.type !== 'comandante');
    if (this.menOf(keep) + moving.reduce((n, u) => n + u.men.length, 0) > ECONOMY.maxMen) throw new Error(`Insieme supererebbero i ${ECONOMY.maxMen} uomini`);
    keep.units.push(...moving);
    keep.engines = [...new Set([...(keep.engines ?? []), ...(gone.engines ?? [])])];
    this.armies = this.armies.filter(x => x !== gone);
    this.addLog(`Le genti del luogotenente ${gone.leader} si riuniscono all'esercito di ${keep.sub ? keep.leader : this.heroName(keep.hero)}.`);
    return { army: keep.id };
  }
  freeSpotNear(c, but) {
    const ok = h => isFinite(campaignTerrainInfo(this.map.terrain[h.row * this.map.cols + h.col]).cost) && !this.armyAt(h.col, h.row) && !this.cityAt(h.col, h.row);
    for (let r = 1; r <= 3; r++) {
      const ring = [];
      for (let y = Math.max(0, c.row - r); y <= Math.min(this.map.rows - 1, c.row + r); y++)
        for (let x = Math.max(0, c.col - r - 1); x <= Math.min(this.map.cols - 1, c.col + r + 1); x++)
          if (distance({ col: x, row: y }, c) === r && ok({ col: x, row: y })) ring.push({ col: x, row: y });
      if (ring.length) return ring.sort((p, q) => distance(p, but) - distance(q, but))[0];
    }
    return null;
  }
  raisePlatoon(a, type) {
    const c = this.canRecruit(a), L = this.lord(a);
    if (!RECRUITABLE.includes(type)) throw new Error('Truppa sconosciuta');
    if (this.menOf(a) + fullMen(type) > ECONOMY.maxMen) throw new Error(`Al massimo ${ECONOMY.maxMen} uomini per esercito: forma un secondo esercito con un luogotenente`);
    const cost = newPlatoonCost(type);
    if (cost > L.gold) throw new Error(`Servono ${cost} fiorini, ne hai ${L.gold}`);
    L.gold -= cost;
    a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(this.hpOf(a, type)) });
    this.addLog(`${a.sub ? `Il luogotenente ${a.leader}` : this.heroName(a.hero)} assolda un plotone di ${typeName(type)} a ${c.name} (${cost} fiorini).`, 'gold');
    return { cost };
  }


  // a fine giornata: entrate, soldo della condotta, gloria; nel giorno di paga i soldati pretendono il soldo
  dailyUpkeep(a) {
    if (!a.sub && !a.general) {
      this.checkMissions(a);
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
      // la paga di tutti i suoi eserciti è a carico del capitano
      if (daysToPay(this.day) === 0) this.payday(a);
    }
    if (a.status === 'battle') return;
    const rate = this.friendlyCityAt(a) ? ECONOMY.healRateCity : ECONOMY.healRate;
    for (const u of a.units) {
      const m = this.hpOf(a, u.type), step = Math.ceil(m * rate);
      u.men = u.men.map(h => Math.min(m, h + step));
    }
  }

  // giorno di paga: si pagano i plotoni uno a uno (prima la scorta); chi resta senza soldo se ne va
  payday(a) {
    const L = this.lord(a), all = this.armiesOf(a.hero);
    const due = all.reduce((n, x) => n + this.wageOf(x), 0);
    if (L.gold >= due) { L.gold -= due; if (due) this.addLog(`Giorno di paga: ${this.heroName(a.hero)} versa ${due} fiorini alle truppe${all.length > 1 ? ` dei suoi ${all.length} eserciti` : ''}.`, 'gold'); return { paid: due, gone: 0 }; }
    let budget = L.gold, gone = 0;
    for (const x of all) {
      for (const u of x.units) {
        const w = ECONOMY.wage[u.type] ?? 1;
        const paid = w ? Math.min(u.men.length, Math.floor(budget / w)) : u.men.length;
        budget -= paid * w;
        gone += u.men.length - paid;
        u.men = u.men.slice(0, paid);
      }
      x.units = x.units.filter(u => u.men.length);
    }
    const paid = L.gold - budget;
    L.gold = budget;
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
      // col passare dei giorni i condottieri del computer mettono insieme compagnie sempre più grandi
      const plan = ['picchiere', 'arciere', 'cavalleria_leggera', 'spadaccino', 'fanteria_leggera', 'cavalleria_pesante'];
      const cap = Math.min(ECONOMY.maxMen, 110 + this.day * 2);
      for (let i = 0; i < 2; i++) {
        const type = plan[a.units.length % plan.length];
        if (this.menOf(a) + fullMen(type) <= cap && newPlatoonCost(type) <= a.gold - this.wageOf(a) - 40) this.raisePlatoon(a, type);
      }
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
    this.syncSubs();
    for (const a of this.humans()) this.expireDecisions(a);
    for (const a of this.armies.filter(a => !a.token)) {
      if (!a.service && a.status !== 'battle') {
        // fedeltà: rinnova col signore di prima, altrimenti l'offerta più vicina e ricca
        const offers = this.offersFor(a);
        // i principi crociati tornano quasi sempre sotto la Croce
        const o = offers.find(x => x.realm === this.rules.loyalTo && this.rand() < 0.9)
          ?? offers.find(x => x.realm === a.lastRealm && this.rand() < 0.8)
          ?? offers.sort((x, y) => (x.near - y.near) * 3 - (x.pay - y.pay) + (this.rand() - 0.5) * 10)[0];
        if (o) this.signService(a, o.realm);
      }
      let r = null;
      try { r = this.aiTurn(a); } catch { /* mossa impossibile: resta fermo */ }
      if (r?.battle) battles.push(r.battle);
      if (a.general) continue;
      // i signori finanziano i loro condottieri tanto più quanto più la guerra è dura
      if (!a.sub) a.gold += Math.round(10 * (this.threat() - 0.5));
      this.aiRecruit(a);
    }
    for (const a of this.armies) this.dailyUpkeep(a);
    this.generalsUpkeep();
    this.regenGarrisons();
    this.day++;
    this.expireEffects();
    const events = rollEvents(this);
    for (const a of this.armies) {
      a.done = false;
      if (a.status === 'routed' && --a.routedDays <= 0) { a.status = 'ready'; a.routedDays = 0; this.addLog(`Le genti di ${a.sub ? `${a.leader} (${this.heroName(a.hero)})` : this.heroName(a.hero)} sono di nuovo pronte a marciare.`); }
      if (a.status === 'ready') a.mp = Math.max(1, movePointsFor(a.hero) + moveMods(this, a).mp);
    }
    this.syncSubs();
    this.addLog(`${campaignDate(this.day, this.theatre)}.`, 'day');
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
    const goTo = goal => {
      const best = spots.filter(n => !occupied(n)).sort((x, y) => distance(x, goal) - distance(y, goal))[0];
      if (best && distance(best, goal) < distance(a, goal)) return this.moveArmy(a, best.col, best.row);
      return null;
    };
    // caccia: una taglia o un ordine del signore mettono l'esercito sulle tracce di un nemico
    if (a.hunt && (a.hunt.until < this.day || !this.armyById(a.hunt.id))) a.hunt = null;
    const quarry = a.hunt && this.armyById(a.hunt.id);
    if (quarry && quarry.status === 'ready' && men >= 35 && heroesHostile(this, a, quarry)) {
      if (canReach(quarry)) return this.moveArmy(a, quarry.col, quarry.row);
      return goTo(quarry);
    }
    // gli eserciti dei regni attaccano anche nemici un po' più forti; i condottieri sono più prudenti
    // nei primi giorni gli eserciti dei regni si radunano e restano sulla difensiva
    const nerve = a.general ? (this.day < 8 ? 0 : 1 + 0.3 * (this.threat() - 1)) : 1.4 + 0.2 * (this.threat() - 1);
    const prey = this.armies.filter(o => o !== a && wants(o) && canReach(o) && this.menOf(o) <= men * nerve)
      .sort((x, y) => distance(x, a) - distance(y, a))[0];
    if (prey) return this.moveArmy(a, prey.col, prey.row);
    // esercito decimato: in una città amica ad arruolare
    if (men < 35 && !this.friendlyCityAt(a)) {
      const home = this.map.cities.filter(c => { const s = cityStance(this, a, c); return (s === 'own' || s === 'friendly') && !occupied(c); })
        .sort((x, y) => distance(x, a) - distance(y, a))[0];
      if (home) return goTo(home);
      return null;
    }
    if (men < 35) return null;
    // assalto a una città nemica debole a portata
    // (anche le signorie dei condottieri nemici: nessuna città è al sicuro)
    if (lord && !(a.general && this.day < 8) && this.rand() < (a.general ? 0.45 : 0.3) + 0.1 * (this.threat() - 1)) {
      const target = this.map.cities.filter(c => cityStance(this, a, c) === 'assault' && !cityMaster(this, c.id).free
        && !this.garrisons[c.id]?.battle && canReach(c) && !occupied(c) && garrisonMen(this.garrisons[c.id]) < men * 0.5)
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
    this.syncSubs();
    const { code, day, log, battles, owners, createdAt, armies, cityRealm, relations, effects, garrisons, flags, seen, generalBack } = this;
    return { v: 2, theatre: this.theatre, code, day, log, battles, owners, createdAt, armies, cityRealm, relations, effects, garrisons, flags, seen, generalBack };
  }
  static fromJSON(d) {
    // le partite salvate prima della crociata non hanno il teatro: sono tutte d'Italia
    const c = new Campaign(d.code, { theatre: d.theatre ?? 'italia' });
    Object.assign(c, { day: d.day, log: d.log, battles: d.battles, createdAt: d.createdAt, armies: d.armies });
    if (d.v >= 2) Object.assign(c, { owners: d.owners, cityRealm: d.cityRealm, relations: d.relations, effects: d.effects ?? [], garrisons: d.garrisons, flags: d.flags ?? {} });
    c.seen = d.seen ?? {}; c.generalBack = d.generalBack ?? {};
    for (const city of c.map.cities) if (!c.garrisons[city.id]) c.garrisons[city.id] = c.newGarrison(city, 1);
    // partite salvate prima della mappa del Sud: nuove città, nuovi regni e nuovi condottieri
    // (solo i poteri nati con la mappa del Sud: le paci firmate nella partita restano)
    const newRealms = c.theatre === 'italia' ? REALMS_OF_THE_SOUTH.filter(r => !Object.values(c.cityRealm).includes(r)) : [];
    for (const city of c.map.cities) if (!(city.id in c.cityRealm)) c.cityRealm[city.id] = CITY_REALM[city.id] ?? null;
    for (const [k, v] of Object.entries(INITIAL_RELATIONS)) if (!(k in c.relations) && k.split('|').some(r => newRealms.includes(r))) c.relations[k] = v;
    for (const hero of heroesOf(c.theatre)) if (!c.armies.some(a => a.hero === hero)) {
      const a = c.newHeroArmy(hero);
      if (c.armyAt(a.col, a.row)) { const p = c.freeSpotNear(a, a); if (p) Object.assign(a, p); }
      c.armies.push(a);
      c.signService(a, c.firstService(hero), { silent: true });
    }
    // nessun esercito su un esagono invalicabile (la costa può essere cambiata di poco)
    for (const a of c.armies) {
      if (isFinite(campaignTerrainInfo(c.map.terrain[a.row * c.map.cols + a.col]).cost)) continue;
      const p = c.freeSpotNear(a, a); if (p) { a.col = p.col; a.row = p.row; }
    }
    // le partite salvate prima degli eserciti dei regni li ricevono adesso
    c.spawnGenerals();
    for (const a of c.armies) {
      a.connected = false;
      a.id ??= a.hero; a.sub ??= false;
      a.cards ??= []; a.engines ??= []; a.glory ??= 0; a.banned ??= {}; a.feud ??= {}; a.pending ??= []; a.lastConquest ??= null; a.deeds = { ...newDeeds(), ...(a.deeds ?? {}) };
      a.service ??= null; a.missions ??= [];
      if (d.v < 2 && !a.token && !a.sub) c.signService(a, c.firstService(a.hero), { silent: true });
    }
    return c;
  }

  publicState() {
    this.syncSubs();
    const garrisons = Object.fromEntries(Object.entries(this.garrisons).map(([id, g]) => [id, { men: garrisonMen(g), platoons: g.units.length, battle: g.battle }]));
    return {
      code: this.code, theatre: this.theatre, day: this.day, date: campaignDate(this.day, this.theatre),
      armies: this.armies.map(({ token, ...a }) => a.sub ? {
        ...a, human: !!token, men: this.menOf(a), wage: this.wageOf(a), gold: undefined, glory: undefined,
      } : {
        ...a, human: !!token, men: this.menOf(a), income: this.incomeOf(a.hero), wage: this.wageOf(a),
        totalWage: this.armiesOf(a.hero).reduce((n, x) => n + this.wageOf(x), 0), armies: this.armiesOf(a.hero).length,
        title: gloryTitle(a.glory), offers: token ? this.offersFor(a) : [],
      }),
      payIn: daysToPay(this.day), threat: +this.threat().toFixed(2),
      owners: this.owners, cityRealm: this.cityRealm, relations: this.relations,
      effects: this.effects, garrisons,
      battles: this.battles, log: this.log.slice(-80),
    };
  }
}
