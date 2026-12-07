// ============================================================================
//  MODALITÀ ALLENAMENTO — battaglia di prova contro il computer, con eserciti
//  scelti dal giocatore. Valori PROVVISORI: si bilanciano qui.
// ============================================================================
import { TROOP_TYPES, DEFAULT_ARMY } from './troops.js';

export const TRAINING = {
  maxPlatoons: 12, // plotoni per esercito, comandante escluso (sempre presente)
  maxPerType: 8,
};

// Difficoltà del computer: modificatori ai suoi tiri e modo di combattere.
//  hit  : al tiro per colpire di tutte le sue truppe
//  ac   : alla classe armatura di tutte le sue truppe
//  init : all'iniziativa
//  piecemeal: attacca con una parte dell'esercito alla volta (errore da novellino)
export const DIFFICULTIES = {
  recluta:     { id: 'recluta',     name: 'Recluta',     icon: '🌱', hit: -1, ac: 0, init: 0, piecemeal: true,
                 description: 'Il nemico è inesperto: −1 al colpire e attacca alla spicciolata, metà esercito per volta.' },
  soldato:     { id: 'soldato',     name: 'Soldato',     icon: '⚔', hit: 0, ac: 0, init: 0,
                 description: 'Regole normali, nessun vantaggio per nessuno.' },
  veterano:    { id: 'veterano',    name: 'Veterano',    icon: '🛡', hit: 1, ac: 0, init: 0,
                 description: 'Truppe esperte: +1 al colpire per tutto l\'esercito nemico.' },
  condottiero: { id: 'condottiero', name: 'Condottiero', icon: '👑', hit: 1, ac: 1, init: 1,
                 description: 'Un maestro di guerra: +1 al colpire, +1 alla CA e +1 all\'iniziativa.' },
};
export const DEFAULT_DIFFICULTY = 'soldato';

export const TRAINING_TYPES = Object.keys(TROOP_TYPES);
export const BASE_ARMY = DEFAULT_ARMY.filter(t => t !== 'comandante');

// ripulisce una lista di tipi inviata dal browser: tipi validi, limiti rispettati, mai vuota
export function sanitizeArmy(list) {
  const out = [], count = {};
  for (const t of Array.isArray(list) ? list : []) {
    if (!TRAINING_TYPES.includes(t) || out.length >= TRAINING.maxPlatoons) continue;
    if ((count[t] = (count[t] ?? 0) + 1) > TRAINING.maxPerType) continue;
    out.push(t);
  }
  return out.length ? out : [...BASE_ARMY];
}

// esercito casuale di n plotoni
export function randomArmy(n = 6, rand = Math.random) {
  return Array.from({ length: n }, () => TRAINING_TYPES[Math.floor(rand() * TRAINING_TYPES.length)]);
}
