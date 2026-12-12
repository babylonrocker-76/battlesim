// Regole delle mura, dell'assalto e dell'assedio (condivise tra server e interfaccia).
//
// Assalto: sulle mura combattono solo fanti e arcieri, da entrambe le parti (cavalieri e
// comandanti restano indietro) e c'è un solo schieramento: Assalta / Difendi.
// Le scale e le porte sono poche: a ogni assalto salgono solo alcuni plotoni (FRONTAGE),
// gli altri aspettano il loro turno; ariete, torre e breccia aprono più varchi.
// Chi difende ha +2 alla CA in città e +3 nel castello ("dietro le mura", al posto del
// bonus del terreno); gli arcieri sulle mura tirano dall'alto con +2 al colpire. Chi
// assalta senza macchine scala le mura con le scale: −2 al colpire nel primo scontro e −1
// nei successivi; i suoi arcieri −1.
// Se sugli spalti non resta nessun fante o arciere, le mura sono espugnate.
// La cavalleria dei difensori può uscire in sortita.
//
// Assedio: si conta in giorni (un turno = 15 giorni). I viveri dipendono dalla forza della
// città (o del castello) e della guarnigione: può durare mesi. Finiti i viveri la fame
// uccide un uomo per plotone a ogni turno e i difensori affamati combattono peggio (−1);
// dopo 3 turni di fame si arrendono. Anche il campo degli assedianti soffre: ogni turno
// c'è una probabilità di dissenteria che costa un uomo. Le macchine d'assedio costano
// molto oro: nella campagna lo paga l'esercito, altrimenti c'è una cassa di guerra.
// Anche tenere il campo costa: a ogni turno vettovaglie per gli assedianti (campCost per
// uomo); se la cassa non basta, un uomo per plotone diserta.

export const WALLS = {
  defenseAC: 2,        // CA di chi difende dietro le mura della città
  castleAC: 3,         // CA di chi difende un castello (mura più alte, su un poggio)
  breachAC: 2,         // quanto toglie la breccia del trabucco
  archersHit: 2,       // arcieri dei difensori sulle mura
  climb: -2,           // assalto con le sole scale, primo scontro
  climbLater: -1,      // con le sole scale, negli scontri successivi
  archersUp: -1,       // arcieri dell'assediante che tirano verso i merli
};
// CA delle mura per scenario (le partite salvate senza il dato valgono come città)
export const wallsAC = scenario => scenario === 'castello' ? WALLS.castleAC : WALLS.defenseAC;

// quanti plotoni di fanti salgono alle mura in un assalto (gli arcieri tirano dal basso, al massimo `archers`)
export const FRONTAGE = {
  castello: 3, citta: { 1: 3, 2: 4, 3: 5 }, citta_default: 4,
  ariete: 1, torre: 2, breccia: 2,     // varchi in più con le macchine e la breccia
  archers: 2,
};
export function assaultFrontage(scenario, citySize, S) {
  const built = S?.built ?? [];
  const base = scenario === 'castello' ? FRONTAGE.castello : FRONTAGE.citta[citySize] ?? FRONTAGE.citta_default;
  return base + (built.includes('ariete') ? FRONTAGE.ariete : 0) + (built.includes('torre') ? FRONTAGE.torre : 0) + (S?.breach ? FRONTAGE.breccia : 0);
}
// ordine con cui i plotoni salgono: prima la fanteria pesante, poi i plotoni più pieni
const CLIMB_ORDER = ['spadaccino', 'picchiere', 'fanteria_leggera', 'milizia'];
export function pickAssaultParty(units, frontage, aliveOf) {
  const rank = u => { const i = CLIMB_ORDER.indexOf(u.type); return i < 0 ? CLIMB_ORDER.length : i; };
  const byStrength = (a, b) => rank(a) - rank(b) || aliveOf(b) - aliveOf(a);
  const foot = units.filter(u => u.type !== 'arciere').sort(byStrength).slice(0, frontage);
  const bows = units.filter(u => u.type === 'arciere').sort((a, b) => aliveOf(b) - aliveOf(a)).slice(0, FRONTAGE.archers);
  return [...foot, ...bows];
}

export const SIEGE_RULES = {
  daysPerTurn: 15,     // un turno d'assedio
  warChest: 250,       // fiorini per le macchine fuori dalla campagna
  surrenderAfter: 3,   // turni di fame dopo i quali i difensori si arrendono
  hungerHit: -1,       // difensori affamati
  disease: 1 / 3,      // probabilità a ogni turno che la dissenteria colpisca il campo
  campCost: 1 / 6,     // fiorini di vettovaglie per ogni assediante a ogni turno
};
export const campCostOf = men => Math.ceil(men * SIEGE_RULES.campCost);

// le macchine si costruiscono una alla volta, una per tipo
export const ENGINES = {
  ariete: {
    name: 'Ariete', turns: 1, cost: 40, icon: '🐏', short: 'sfonda la porta: mura −1 CA, +1 plotone all\'assalto',
    text: 'Sfonda la porta: le mura danno 1 punto di CA in meno e dalla porta sale all\'assalto un plotone in più. Sulle mura si sale ancora con le scale.',
  },
  torre: {
    name: 'Torre d\'assedio', turns: 2, cost: 100, icon: '🗼', short: 'niente scalata, niente tiro dall\'alto, +2 plotoni',
    text: 'Porta i soldati e gli arcieri all\'altezza delle mura: niente scalata, gli arcieri nemici perdono il tiro dall\'alto, i tuoi non tirano più verso i merli e salgono 2 plotoni in più.',
  },
  catapulta: {
    name: 'Catapulta', turns: 2, cost: 80, icon: '🪨', short: '+1 al colpire',
    text: 'Bombarda le mura: uccide 1 difensore a ogni turno d\'assedio e dà +1 al colpire nell\'assalto.',
  },
  trabucco: {
    name: 'Trabucco', turns: 3, cost: 150, icon: '🏗️', short: 'breccia nelle mura',
    text: 'Il pezzo più potente: uccide 2 difensori a ogni turno e dopo 2 turni di tiro apre una breccia (le mura non danno più CA e dalla breccia salgono 2 plotoni in più).',
  },
};
export const ENGINE_IDS = Object.keys(ENGINES);

// giorni di viveri: forza della piazzaforte (castello, o città per grandezza 1–3) + guarnigione
export const STORES = { castello: 90, citta: { 1: 45, 2: 75, 3: 120 }, citta_default: 60 };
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
    if (unit.type !== 'arciere' && !built.includes('torre')) mods.push({ label: 'scalata delle mura', value: ctx.clash === 1 ? WALLS.climb : WALLS.climbLater });
    if (built.includes('catapulta')) mods.push({ label: 'bombardamento della catapulta', value: 1 });
    if (unit.type === 'arciere' && !built.includes('torre')) mods.push({ label: 'tiro verso i merli', value: WALLS.archersUp });
  }
  return mods;
}

export function siegeDefenseMods(unit, ctx, fx) {
  if (!fx.walls) return [];
  const S = fx.walls;
  const v = Math.max(0, (S.ac ?? WALLS.defenseAC) - (S.breach ? WALLS.breachAC : 0) - (S.built?.includes('ariete') ? 1 : 0));
  const why = [S.breach && 'breccia', S.built?.includes('ariete') && 'porta sfondata'].filter(Boolean);
  return v ? [{ label: `dietro le mura${why.length ? ` (${why.join(', ')})` : ''}`, value: v }] : [];
}
