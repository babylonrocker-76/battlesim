// Regole delle mura, dell'assalto e dell'assedio (condivise tra server e interfaccia).
//
// Mura: chi difende ha +2 alla CA ("dietro le mura", al posto del bonus del terreno);
// gli arcieri sulle mura tirano dall'alto con +2 al colpire. Chi assalta senza macchine
// scala le mura con le scale: −2 al colpire nel primo scontro; la cavalleria (non il
// comandante) ha −2 per tutta la battaglia, gli arcieri che tirano verso i merli −1.
// La cavalleria dei difensori non combatte sulle mura: può però uscire in sortita.
//
// Assedio: ogni turno l'assediante può far costruire una macchina d'assedio. I viveri
// dei difensori durano un certo numero di turni; poi la fame uccide un uomo per plotone
// a ogni turno, e i difensori affamati combattono peggio (−1). Se resistono troppo a
// lungo senza viveri, si arrendono. Anche il campo degli assedianti soffre: ogni turno
// c'è una probabilità di dissenteria che costa un uomo.

export const WALLS = {
  defenseAC: 2,        // CA di chi difende dietro le mura
  breachAC: 2,         // quanto toglie la breccia del trabucco
  archersHit: 2,       // arcieri dei difensori sulle mura
  climb: -2,           // assalto con le sole scale, primo scontro
  cavalry: -2,         // cavalleria contro le mura
  archersUp: -1,       // arcieri dell'assediante che tirano verso i merli
};

export const SIEGE_RULES = {
  provisions: { castello: 4, citta_murata: 3 },   // turni di viveri
  surrenderAfter: 3,   // turni di fame dopo i quali i difensori si arrendono
  hungerHit: -1,       // difensori affamati
  disease: 1 / 3,      // probabilità a ogni turno che la dissenteria colpisca il campo
};

// le macchine si costruiscono una alla volta, una per tipo
export const ENGINES = {
  ariete: {
    name: 'Ariete', turns: 1, icon: '🐏',
    text: 'Sfonda la porta: si entra dalla porta invece di scalare le mura (niente −2 nel primo scontro) e le mura danno 1 punto di CA in meno.',
  },
  torre: {
    name: 'Torre d\'assedio', turns: 2, icon: '🗼',
    text: 'Porta i soldati e gli arcieri all\'altezza delle mura: niente scalata, gli arcieri nemici perdono il tiro dall\'alto e i tuoi non tirano più verso i merli.',
  },
  catapulta: {
    name: 'Catapulta', turns: 2, icon: '🪨',
    text: 'Bombarda le mura: uccide 1 difensore a ogni turno d\'assedio e dà +1 al colpire nell\'assalto.',
  },
  trabucco: {
    name: 'Trabucco', turns: 3, icon: '🏗️',
    text: 'Il pezzo più potente: uccide 2 difensori a ogni turno e dopo 2 turni di tiro apre una breccia (le mura non danno più CA).',
  },
};
export const ENGINE_IDS = Object.keys(ENGINES);

export const provisionsFor = scenario => SIEGE_RULES.provisions[scenario] ?? 3;

// modificatori dell'assalto: chi attacca (fx.assault = siege) e chi difende (fx.walls = siege)
export function siegeAttackMods(unit, ctx, fx, cavalryTypes) {
  const mods = [];
  if (fx.walls) {
    const S = fx.walls;
    if (unit.type === 'arciere' && !S.built?.includes('torre')) mods.push({ label: 'tiro dall\'alto delle mura', value: WALLS.archersHit });
    if (S.turns > S.provisions) mods.push({ label: 'difensori affamati', value: SIEGE_RULES.hungerHit });
  }
  if (fx.assault) {
    const S = fx.assault, built = S.built ?? [];
    if (ctx.clash === 1 && !built.includes('torre') && !built.includes('ariete')) mods.push({ label: 'scalata delle mura', value: WALLS.climb });
    if (built.includes('catapulta')) mods.push({ label: 'bombardamento della catapulta', value: 1 });
    if (cavalryTypes.includes(unit.type) && unit.type !== 'comandante') mods.push({ label: 'cavalleria contro le mura', value: WALLS.cavalry });
    if (unit.type === 'arciere' && !built.includes('torre')) mods.push({ label: 'tiro verso i merli', value: WALLS.archersUp });
  }
  return mods;
}

export function siegeDefenseMods(unit, ctx, fx) {
  if (!fx.walls) return [];
  const S = fx.walls;
  const v = Math.max(0, WALLS.defenseAC - (S.breach ? WALLS.breachAC : 0) - (S.built?.includes('ariete') ? 1 : 0));
  const why = [S.breach && 'breccia', S.built?.includes('ariete') && 'porta sfondata'].filter(Boolean);
  return v ? [{ label: `dietro le mura${why.length ? ` (${why.join(', ')})` : ''}`, value: v }] : [];
}
