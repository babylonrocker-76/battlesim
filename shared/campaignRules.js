// Regole della campagna condivise fra server e browser: chi è nemico di chi,
// cosa succede entrando in una città, dove può marciare un esercito.
// `st` è lo stato della campagna (sul server la Campaign, nel browser lo stato pubblico):
// { armies, owners, cityRealm, relations, effects, day }
import { relation, REALMS } from './realms.js';
import { campaignReach } from './campaignMap.js';
import { HEROES } from './heroes.js';

// ============================================================================
//  CONDOTTE E GLORIA — valori PROVVISORI, si bilanciano qui
// ============================================================================
export const SERVICE = {
  days: 14,            // durata di una condotta
  basePay: 8,          // fiorini al giorno...
  payPerMan: 0.15,      // ...più tanto per ogni uomo dell'esercito (scalato sulla ricchezza del potere)
  advanceDays: 3,      // caparra alla firma: tre giorni di paga
  gloryPerDay: 1,      // gloria per ogni giorno di servizio
  endGlory: 15,        // gloria a condotta conclusa con onore
  victoryGold: 40, victoryGlory: 20, // premio per ogni nemico del signore sconfitto
  cityGold: 60, cityGlory: 30,       // premio per ogni città conquistata per il signore
  betrayalGlory: -30,  // rompere la condotta
  banDays: 30,         // ...e per un mese quel potere non ti assolda più
};
export const GLORY = { win: 15, garrisonWin: 10, ownCity: 20, perCityDay: 1 };
// premio di conquista (oro del bottino e onore) per ogni luogo preso, a chiunque lo prenda;
// chi serve un potere riceve in più il premio del signore (SERVICE.cityGold / cityGlory)
export const CONQUEST = {
  gold: { 3: 90, 2: 60, 1: 35, castle: 45, fortress: 80 },
  glory: { 3: 30, 2: 20, 1: 12, castle: 15, fortress: 25 },
};
export const conquestKey = c => (c.kind === 'city' || !c.kind ? c.size : c.kind);
export function conquestPrize(c) { const k = conquestKey(c); return { gold: CONQUEST.gold[k] ?? 30, glory: CONQUEST.glory[k] ?? 10 }; }
export const GLORY_TITLES = [
  [0, 'Venturiero'], [40, 'Capo di compagnia'], [120, 'Capitano di ventura'], [250, 'Condottiero'], [450, 'Gran condottiero'], [700, 'Signore della guerra'],
];
export function gloryTitle(g = 0) { let t = GLORY_TITLES[0][1]; for (const [k, n] of GLORY_TITLES) if (g >= k) t = n; return t; }
// uomini di una guarnigione (sul server ha i plotoni, nel browser solo il numero)
export function garrisonMen(g) { return !g ? 0 : g.men ?? g.units.reduce((n, u) => n + u.men.length, 0); }

export const armyRealm = a => a?.service?.realm ?? null;
export const isBanned = (st, a, realm) => (a?.banned?.[realm] ?? 0) >= st.day;

// due eserciti sono nemici se non servono lo stesso potere o due poteri alleati
export function heroesHostile(st, a, b) {
  if (!a || !b || a === b || a.hero === b.hero) return false;
  const ra = armyRealm(a), rb = armyRealm(b);
  if (ra && rb && (ra === rb || relation(ra, rb, st.relations) === 'ally')) return false;
  return true;
}

// chi comanda una città: un condottiero, un potere, oppure è un comune libero
export function cityMaster(st, cityId) {
  if (st.owners?.[cityId]) return { hero: st.owners[cityId] };
  if (st.cityRealm?.[cityId]) return { realm: st.cityRealm[cityId] };
  return { free: true };
}
export function masterName(m) {
  return m.hero ? HEROES[m.hero]?.name : m.realm ? REALMS[m.realm].name : 'Comune libero';
}

// cosa significa per l'esercito `a` entrare nella città c:
//  own       sua signoria
//  friendly  del suo signore o di un alleato (si entra, si arruola)
//  capture   di un altro condottiero ostile, senza guarnigione: si prende
//  assault   ostile e difesa da una guarnigione: battaglia
//  forbidden il suo signore non è in guerra con quel potere (o è di un condottiero amico)
export function cityStance(st, a, city) {
  const m = cityMaster(st, city.id), mine = armyRealm(a);
  if (m.hero) {
    if (m.hero === a.hero) return 'own';
    const other = st.armies.find(x => x.hero === m.hero);
    if (!heroesHostile(st, a, other)) return 'forbidden';
    return garrisonMen(st.garrisons?.[city.id]) > 0 ? 'assault' : 'capture';
  }
  if (m.realm) {
    if (mine && (m.realm === mine || relation(mine, m.realm, st.relations) === 'ally')) return 'friendly';
    if (mine && relation(mine, m.realm, st.relations) !== 'war') return 'forbidden';
    return 'assault';
  }
  return 'assault'; // comune libero
}

// modificatori del movimento dovuti agli eventi in corso (piene, neve, presagi)
export function moveMods(st, a) {
  const mods = { river: 0, mountain: 0, hill: 0, mp: 0 };
  for (const e of st.effects ?? []) {
    if (e.type === 'move') { mods.river += e.river ?? 0; mods.mountain += e.mountain ?? 0; mods.hill += e.hill ?? 0; }
    if (e.type === 'mp' && (!e.hero || e.hero === a.hero)) mods.mp += e.delta;
  }
  return mods;
}

// esagoni raggiungibili oggi
export function reachOf(map, st, a) {
  const me = a.id ?? a.hero;
  const live = st.armies.filter(o => (o.id ?? o.hero) !== me && o.status !== 'routed');
  const hostile = live.filter(o => heroesHostile(st, a, o));
  const block = live.filter(o => !hostile.includes(o)).map(o => ({ col: o.col, row: o.row }));
  for (const c of map.cities) {
    if (c.col === a.col && c.row === a.row) continue;
    const s = cityStance(st, a, c);
    if (s === 'assault' || s === 'forbidden') block.push({ col: c.col, row: c.row });
  }
  return campaignReach(map, a, a.mp, hostile, { block, mods: moveMods(st, a) });
}

// bersagli di oggi: eserciti nemici e città da assaltare adiacenti a un esagono raggiungibile
export function targetsOf(map, st, a, reach) {
  const near = (x) => [...reach.values()].some(n => Math.max(Math.abs(n.col - x.col), Math.abs(n.row - x.row)) <= 1 && hexDist(n, x) === 1);
  const armies = new Set(st.armies.filter(o => o.hero !== a.hero && o.status === 'ready' && heroesHostile(st, a, o) && near(o)).map(o => o.hero));
  const cities = new Set(map.cities.filter(c => cityStance(st, a, c) === 'assault' && near(c)).map(c => c.id));
  return { armies, cities };
}
function hexDist(a, b) {
  const q = p => p.col - (p.row - (p.row & 1)) / 2;
  const dq = q(a) - q(b), dr = a.row - b.row;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(-dq - dr));
}
