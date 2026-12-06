// ============================================================================
//  CARTE TRUPPA — statistiche definite dal game design (XII secolo)
// ----------------------------------------------------------------------------
//  armorClass : classe armatura (CA)
//  damage     : dado di danno (es. "1d8+2")
//  bonusVs    : tipi contro cui la truppa ha un BONUS in attacco
//  malusVs    : tipi contro cui la truppa è VULNERABILE ("malus contro")
//  hp         : punti vita (di OGNI uomo del plotone)
//  men        : uomini per plotone (fanteria 10, cavalleria 5). Un plotone =
//               una carta truppa = un segnalino sulla mappa.
//
//  I campi marcati "PROVVISORIO" (movimento, gittata, comandante) non sono
//  stati ancora definiti dal design e servono solo a rendere giocabile lo
//  scheletro: vanno rivisti insieme alle meccaniche di combattimento.
// ============================================================================

export const TROOP_TYPES = {
  milizia: {
    id: 'milizia', men: 10, mounted: false, name: 'Milizia', icon: '🔱',
    armorClass: 8, damage: '1d6', hp: 6,
    bonusVs: [],
    malusVs: ['arciere', 'cavalleria_leggera', 'cavalleria_pesante'],
    move: 3, range: 1, // PROVVISORIO
    description: 'Contadini e borghesi armati alla bell\'e meglio: numerosi ma poco addestrati.',
  },
  fanteria_leggera: {
    id: 'fanteria_leggera', men: 10, mounted: false, name: 'Fanteria leggera', icon: '🪓',
    armorClass: 10, damage: '1d8', hp: 8,
    bonusVs: [],
    malusVs: ['arciere', 'cavalleria_leggera', 'cavalleria_pesante'],
    move: 4, range: 1, // PROVVISORIO
    description: 'Fanti con giaco imbottito, scudo e lancia corta o ascia.',
  },
  picchiere: {
    id: 'picchiere', men: 10, mounted: false, name: 'Fanteria pesante — Picchieri', icon: '🗡️',
    armorClass: 12, damage: '1d10', hp: 8,
    bonusVs: ['cavalleria_leggera', 'cavalleria_pesante', 'arciere_a_cavallo'],
    malusVs: [],
    move: 3, range: 1, // PROVVISORIO
    description: 'Muro di picche: il terrore della cavalleria.',
  },
  spadaccino: {
    id: 'spadaccino', men: 10, mounted: false, name: 'Fanteria pesante — Spadaccini', icon: '⚔️',
    armorClass: 14, damage: '1d8', hp: 10,
    bonusVs: ['arciere'],
    malusVs: [],
    move: 3, range: 1, // PROVVISORIO
    description: 'Uomini d\'arme in cotta di maglia con spada e scudo.',
  },
  arciere: {
    id: 'arciere', men: 10, mounted: false, name: 'Arcieri', icon: '🏹',
    armorClass: 10, damage: '1d6', hp: 8,
    bonusVs: ['milizia', 'fanteria_leggera', 'cavalleria_leggera', 'cavalleria_pesante'],
    malusVs: ['cavalleria_leggera', 'cavalleria_pesante'],
    move: 3, range: 4, // PROVVISORIO: tiro da 2 a 4 esagoni, mischia se adiacenti
    description: 'Arcieri e balestrieri: colpiscono da lontano, soffrono la carica.',
  },
  cavalleria_leggera: {
    id: 'cavalleria_leggera', men: 5, mounted: true, name: 'Cavalleria leggera', icon: '🐎',
    armorClass: 12, damage: '1d8', hp: 8,
    bonusVs: ['milizia', 'arciere'],
    malusVs: ['arciere', 'picchiere'],
    move: 7, range: 1, // PROVVISORIO
    description: 'Sergenti a cavallo, rapidi negli aggiramenti e nell\'inseguimento.',
  },
  cavalleria_pesante: {
    id: 'cavalleria_pesante', men: 5, mounted: true, name: 'Cavalleria pesante', icon: '🛡️',
    armorClass: 14, damage: '1d8+2', hp: 10,
    bonusVs: ['milizia', 'fanteria_leggera', 'arciere'],
    malusVs: ['arciere', 'picchiere'],
    move: 5, range: 1, // PROVVISORIO
    description: 'Cavalieri in cotta di maglia e lancia in resta: la carica decide la battaglia.',
  },
};

// Tipo citato fra i bonus dei picchieri ma non ancora definito come truppa.
export const UNDEFINED_REFERENCED_TYPES = { arciere_a_cavallo: 'Arcieri a cavallo' };

// COMANDANTE — PROVVISORIO: statistiche da definire nel design.
export const COMMANDER = {
  id: 'comandante', men: 5, mounted: true, name: 'Comandante e scorta', icon: '👑',
  armorClass: 15, damage: '1d8+1', hp: 12, // PROVVISORIO: comandante + 4 cavalieri di scorta
  bonusVs: [], malusVs: [],
  move: 5, range: 1,
  aura: 1, // +1 all'attacco delle truppe adiacenti (PROVVISORIO)
  description: 'Il signore che guida l\'esercito. Se cade, la battaglia è perduta.',
};

import { HEROES } from './heroes.js';

// Statistiche effettive di un plotone (il comandante prende quelle dell'eroe).
export function unitInfo(u) {
  const base = typeInfo(u.type);
  const h = u.heroId && HEROES[u.heroId];
  return h ? { ...base, ...h.stats, name: h.name, heroId: h.id } : base;
}

export function typeInfo(typeId) {
  return typeId === 'comandante' ? COMMANDER : TROOP_TYPES[typeId];
}

export function typeName(typeId) {
  return typeInfo(typeId)?.name ?? UNDEFINED_REFERENCED_TYPES[typeId] ?? typeId;
}

// Composizione standard dell'esercito (PROVVISORIA, in futuro: draft/punti).
export const DEFAULT_ARMY = [
  'comandante',
  'milizia', 'milizia',
  'fanteria_leggera', 'fanteria_leggera',
  'picchiere', 'picchiere',
  'spadaccino', 'spadaccino',
  'arciere', 'arciere',
  'cavalleria_leggera',
  'cavalleria_pesante',
];
