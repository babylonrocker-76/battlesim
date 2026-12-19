// ============================================================================
//  ORO — la risorsa principale della campagna (fiorini d'oro).
//  Tutti i valori sono PROVVISORI: si bilanciano qui.
// ============================================================================
import { TROOP_TYPES, DEFAULT_ARMY, typeInfo } from './troops.js';
import { HEROES } from './heroes.js';

export const ECONOMY = {
  startGold: 150,
  // entrate giornaliere per città posseduta (per grandezza) e per castello
  cityIncome: { 3: 20, 2: 12, 1: 6, castle: 4, fortress: 6 },
  // bottino una tantum quando si conquista una città
  cityPlunder: { 3: 40, 2: 25, 1: 12, castle: 8, fortress: 15 },
  // PAGA: una volta al mese (ogni payEvery giorni) i soldati pretendono il soldo; chi non viene pagato se ne va
  payEvery: 30,
  wage: { milizia: 1, fanteria_leggera: 1, arciere: 1, picchiere: 1, spadaccino: 2, cavalleria_leggera: 3, cavalleria_pesante: 4, comandante: 0 }, // per uomo
  // costo di un uomo per tipo di truppa (reintegro e nuovi plotoni)
  manCost: { milizia: 2, fanteria_leggera: 3, arciere: 4, picchiere: 4, spadaccino: 5, cavalleria_leggera: 8, cavalleria_pesante: 12, comandante: 10 },
  newPlatoonFee: 10,       // in più per arruolare un plotone nuovo
  maxMen: 250,             // uomini al massimo per esercito (comandante e scorta compresi)
  maxArmies: 3,            // eserciti per eroe: il suo più due luogotenenti
  lieutenantFee: 30,       // fiorini per affidare una compagnia a un luogotenente
  battlePlatoons: 28,      // plotoni per lato in una battaglia (gli altri restano di riserva)
  plunderShare: 0.25,      // quota dell'oro dello sconfitto che va al vincitore
  // guarigione dei feriti: quota dei PV massimi recuperata ogni giorno
  healRate: 1 / 3,         // in marcia: guariti del tutto in 3 giorni
  healRateCity: 2 / 3,     // fermi in una propria città: in 2 giorni
};

// tipi di truppa arruolabili (il comandante si reintegra soltanto)
export const RECRUITABLE = Object.keys(TROOP_TYPES);

// PV massimi di un uomo del plotone (il comandante ha quelli dell'eroe)
export function maxHp(type, heroId) {
  return type === 'comandante' && HEROES[heroId] ? HEROES[heroId].stats.hp : typeInfo(type).hp;
}
export const fullMen = type => typeInfo(type).men;

export function refillCost(unit) {
  return Math.max(0, fullMen(unit.type) - unit.men.length) * ECONOMY.manCost[unit.type];
}
export function newPlatoonCost(type) {
  return fullMen(type) * ECONOMY.manCost[type] + ECONOMY.newPlatoonFee;
}
export function wageOf(units) { return units.reduce((n, u) => n + u.men.length * (ECONOMY.wage[u.type] ?? 1), 0); }
// giorni che mancano alla paga (0 = stasera, a fine giornata)
export function daysToPay(day) { return ECONOMY.payEvery - 1 - ((day - 1) % ECONOMY.payEvery); }

export function cityIncome(city) {
  return ECONOMY.cityIncome[city.kind === 'city' || !city.kind ? city.size : city.kind] ?? 0;
}
export function cityPlunder(city) {
  return ECONOMY.cityPlunder[city.kind === 'city' || !city.kind ? city.size : city.kind] ?? 0;
}

// esercito iniziale della campagna: stesso esercito della battaglia libera
export function startingUnits(heroId) {
  return DEFAULT_ARMY.map((type, i) => ({ id: `${heroId}-${i + 1}`, type, men: Array(fullMen(type)).fill(maxHp(type, heroId)) }));
}
