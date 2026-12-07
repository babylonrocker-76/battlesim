// Regole delle mura, dell'assalto e dell'assedio (condivise tra server e interfaccia).
//
// Assalto: sulle mura combattono solo fanti e arcieri, da entrambe le parti (cavalieri e
// comandanti restano indietro) e c'è un solo schieramento: Assalta / Difendi.
// Chi difende ha +2 alla CA ("dietro le mura", al posto del bonus del terreno); gli
// arcieri sulle mura tirano dall'alto con +2 al colpire. Chi assalta senza macchine
// scala le mura con le scale: −2 al colpire nel primo scontro; i suoi arcieri −1.
// Se sugli spalti non resta nessun fante o arciere, le mura sono espugnate.
// La cavalleria dei difensori può uscire in sortita.
//
// Assedio: si conta in giorni (un turno = 15 giorni). I viveri dipendono dalla forza della
// città (o del castello) e della guarnigione: può durare mesi. Finiti i viveri la fame
// uccide un uomo per plotone a ogni turno e i difensori affamati combattono peggio (−1);
// dopo 3 turni di fame si arrendono. Anche il campo degli assedianti soffre: ogni turno
// c'è una probabilità di dissenteria che costa un uomo. Le macchine d'assedio costano
// molto oro: nella campagna lo paga l'esercito, altrimenti c'è una cassa di guerra.

export const WALLS = {
  defenseAC: 2,        // CA di chi difende dietro le mura
  breachAC: 2,         // quanto toglie la breccia del trabucco
  archersHit: 2,       // arcieri dei difensori sulle mura
  climb: -2,           // assalto con le sole scale, primo scontro
  archersUp: -1,       // arcieri dell'assediante che tirano verso i merli
};

export const SIEGE_RULES = {
  daysPerTurn: 15,     // un turno d'assedio
  warChest: 250,       // fiorini per le macchine fuori dalla campagna
  surrenderAfter: 3,   // turni di fame dopo i quali i difensori si arrendono
  hungerHit: -1,       // difensori affamati
  disease: 1 / 3,      // probabilità a ogni turno che la dissenteria colpisca il campo
};

// le macchine si costruiscono una alla volta, una per tipo
export const ENGINES = {
  ariete: {
    name: 'Ariete', turns: 1, cost: 40, icon: '🐏', short: 'si entra dalla porta, mura −1 CA',
    text: 'Sfonda la porta: si entra dalla porta invece di scalare le mura (niente −2 nel primo scontro) e le mura danno 1 punto di CA in meno.',
  },
  torre: {
    name: 'Torre d\'assedio', turns: 2, cost: 100, icon: '🗼', short: 'niente scalata, niente tiro dall\'alto',
    text: 'Porta i soldati e gli arcieri all\'altezza delle mura: niente scalata, gli arcieri nemici perdono il tiro dall\'alto e i tuoi non tirano più verso i merli.',
  },
  catapulta: {
    name: 'Catapulta', turns: 2, cost: 80, icon: '🪨', short: '+1 al colpire',
    text: 'Bombarda le mura: uccide 1 difensore a ogni turno d\'assedio e dà +1 al colpire nell\'assalto.',
  },
  trabucco: {
    name: 'Trabucco', turns: 3, cost: 150, icon: '🏗️', short: 'breccia nelle mura',
    text: 'Il pezzo più potente: uccide 2 difensori a ogni turno e dopo 2 turni di tiro apre una breccia (le mura non danno più CA).',
  },
};
export const ENGINE_IDS = Object.keys(ENGINES);

// giorni di viveri: forza della piazzaforte (castello, o città per grandezza 1–3) + guarnigione
export const STORES = { castello: 75, citta: { 1: 45, 2: 75, 3: 120 }, citta_default: 60 };
export function provisionDays(scenario, citySize, defenderMen) {
  const base = scenario === 'castello' ? STORES.castello : STORES.citta[citySize] ?? STORES.citta_default;
  return base + Math.round(defenderMen / 2);
}
export const daysText = d => d >= 60 ? `${d} giorni (circa ${Math.round(d / 30)} mesi)` : `${d} giorni`;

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
