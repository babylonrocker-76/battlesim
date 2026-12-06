// Tipi di terreno. cost = punti movimento per entrare (Infinity = invalicabile)
// defense = bonus alla CA di chi lo occupa. Valori PROVVISORI.
export const TERRAIN = {
  grass:  { name: 'Prato',          cost: 1, defense: 0 },
  field:  { name: 'Campi coltivati',cost: 1, defense: 0 },
  road:   { name: 'Strada',         cost: 1, defense: 0 },
  forest: { name: 'Bosco',          cost: 2, defense: 2, blocksCavalryCharge: true },
  hill:   { name: 'Collina',        cost: 2, defense: 1, attackBonus: 1 },
  marsh:  { name: 'Palude',         cost: 3, defense: -1 },
  river:  { name: 'Fiume',          cost: Infinity, defense: 0 },
  ford:   { name: 'Guado',          cost: 3, defense: -2 },
  bridge: { name: 'Ponte',          cost: 1, defense: 0 },
  wall:   { name: 'Mura',           cost: Infinity, defense: 0 },
  gate:   { name: 'Porta',          cost: 1, defense: 3 },
  city:   { name: 'Abitato',        cost: 1, defense: 2 },
  castle: { name: 'Mastio',         cost: 2, defense: 4 },
};

export function terrainInfo(t) { return TERRAIN[t] ?? TERRAIN.grass; }
