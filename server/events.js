// ============================================================================
//  EVENTI dell'Italia del XII secolo
// ----------------------------------------------------------------------------
//  Ogni giorno può accadere un evento (storico, a data fissa, oppure casuale)
//  che cambia la campagna nel bene o nel male: carestie, pestilenze, piene del
//  Po, tornei, scomuniche, ribellioni comunali, tregue e guerre tra i poteri.
//  Gli effetti che durano qualche giorno finiscono in campaign.effects.
//  Probabilità e valori sono PROVVISORI.
// ============================================================================
import { HEROES } from '../shared/heroes.js';
import { REALMS, REALM_IDS, relation, pairKey } from '../shared/realms.js';
import { armyRealm, cityMaster, conquestPrize } from '../shared/campaignRules.js';
import { distance, neighbors } from '../shared/hex.js';
import { CAMPAIGN } from '../shared/campaignMap.js';
import { fullMen, maxHp } from '../shared/economy.js';

export const DAILY_EVENT_CHANCE = 0.45;

const pick = (c, list) => list[Math.floor(c.rand() * list.length)];
const heroName = h => HEROES[h]?.name ?? h;
const month = day => new Date(Date.UTC(CAMPAIGN.startDate[0], CAMPAIGN.startDate[1], CAMPAIGN.startDate[2] + day - 1)).getUTCMonth();
const liveArmies = c => c.armies.filter(a => a.status !== 'battle');
const realmsWithCities = c => REALM_IDS.filter(r => c.realmCities(r).length);
const warPairs = c => {
  const out = [];
  for (let i = 0; i < REALM_IDS.length; i++) for (let j = i + 1; j < REALM_IDS.length; j++) {
    const a = REALM_IDS[i], b = REALM_IDS[j];
    if (relation(a, b, c.relations) === 'war' && c.realmCities(a).length && c.realmCities(b).length) out.push([a, b]);
  }
  return out;
};

// toglie una quota degli uomini (mai il comandante); restituisce quanti
function thin(units, frac, rand) {
  let lost = 0;
  for (const u of units) {
    if (u.type === 'comandante') continue;
    const n = Math.min(u.men.length - 1, Math.floor(u.men.length * frac + rand()));
    if (n > 0) { u.men.length -= n; lost += n; }
  }
  return lost;
}
function thinGarrison(c, cityId, frac) {
  const g = c.garrisons[cityId];
  return g && !g.battle ? thin(g.units, frac, c.rand) : 0;
}
function bolsterGarrison(c, cityId, perPlatoon) {
  const g = c.garrisons[cityId];
  if (!g || g.battle) return;
  for (const u of g.units) for (let i = 0; i < perPlatoon && u.men.length < fullMen(u.type); i++) u.men.push(maxHp(u.type, 'capitano'));
}
function relationEffect(c, a, b, rel, days, name, text, endText) {
  const key = pairKey(a, b);
  const prev = c.relations[key] ?? null;
  if (rel === 'peace') delete c.relations[key]; else c.relations[key] = rel;
  c.addEffect({ type: 'relation', key, prev, rel, until: c.day + days - 1, name, text, endText, icon: rel === 'ally' ? '💍' : '🕊️', realms: [a, b] });
}
// chi serve un potere in guerra con chi ha appena fatto pace non perde la condotta:
// semplicemente non potrà più attaccare quel potere finché dura la pace

// ---------------------------------------------------------------- eventi storici
// day: giorno della campagna (1 = 1 aprile 1176)
export const HISTORIC = [
  {
    id: 'rinforzi_tedeschi', day: 20, name: 'Rinforzi dalla Germania',
    run(c) {
      for (const city of c.realmCities('impero')) bolsterGarrison(c, city.id, 3);
      c.addEffect({ type: 'pay', realm: 'impero', mult: 1.3, until: c.day + 30, name: 'Oro imperiale', icon: '🦅', text: 'L\'imperatore paga meglio i suoi condottieri (+30%).' });
      return 'Dalle Alpi scendono i cavalieri tedeschi attesi dal Barbarossa a Como: le guarnigioni imperiali si rinforzano e l\'imperatore paga le condotte il 30% in più per un mese.';
    },
  },
  {
    id: 'legnano', day: 59, name: 'Battaglia di Legnano',
    run(c) {
      if (relation('impero', 'lega', c.relations) !== 'war') return null;
      for (const city of c.realmCities('impero')) thinGarrison(c, city.id, 0.4);
      for (const a of c.armies) {
        if (armyRealm(a) === 'lega') { a.glory += 25; a.gold += 50; }
        if (armyRealm(a) === 'impero') { a.glory = Math.max(0, a.glory - 10); }
      }
      c.addEffect({ type: 'pay', realm: 'lega', mult: 1.3, until: c.day + 13, name: 'Vittoria della Lega', icon: '✚', text: 'Dopo Legnano i comuni pagano il 30% in più.' });
      c.addEffect({ type: 'pay', realm: 'impero', mult: 0.7, until: c.day + 29, name: 'Casse imperiali vuote', icon: '🦅', text: 'Dopo la sconfitta l\'imperatore paga il 30% in meno.' });
      return '29 maggio 1176: a Legnano la fanteria milanese, stretta attorno al Carroccio, regge l\'urto della cavalleria imperiale e la Lega travolge il Barbarossa! Le guarnigioni imperiali perdono il 40% degli uomini; chi serve la Lega guadagna 50 fiorini e 25 di gloria.';
    },
  },
  {
    id: 'barbarossa_pavia', day: 62, name: 'Il Barbarossa ripara a Pavia',
    run() { return 'Creduto morto per giorni, Federico Barbarossa ricompare a Pavia con pochi fedeli. L\'imperatore cerca ora la via del negoziato.'; },
  },
  {
    id: 'anagni', day: 220, name: 'Accordi di Anagni',
    run(c) {
      if (relation('impero', 'chiesa', c.relations) !== 'war') return null;
      delete c.relations[pairKey('impero', 'chiesa')];
      return 'Novembre 1176: ad Anagni i legati imperiali e papa Alessandro III fissano i preliminari di pace. Impero e Chiesa non sono più in guerra.';
    },
  },
  {
    id: 'pace_venezia', day: 480, name: 'Pace di Venezia',
    run(c) {
      for (const r of ['lega', 'venezia', 'savoia']) delete c.relations[pairKey('impero', r)];
      return 'Luglio 1177: a Venezia, davanti a San Marco, il Barbarossa si inginocchia davanti al papa. Tregua di sei anni con la Lega Lombarda: l\'Impero non è più in guerra con la Lega, Venezia e Savoia.';
    },
  },
];

// ---------------------------------------------------------------- eventi casuali
// when(c) → contesto (o null se l'evento non può accadere oggi); run(c, ctx) → testo
export const RANDOM_EVENTS = [
  {
    id: 'carestia', name: 'Carestia', weight: 5,
    when: c => { const r = realmsWithCities(c); return r.length ? { realm: pick(c, r) } : null; },
    run(c, { realm }) {
      c.addEffect({ type: 'pay', realm, mult: 0.6, until: c.day + 9, name: `Carestia: ${REALMS[realm].short}`, icon: '🌾', text: `${REALMS[realm].name} paga le condotte il 40% in meno.` });
      for (const city of c.realmCities(realm)) thinGarrison(c, city.id, 0.15);
      return `Il raccolto è andato perduto nelle terre di ${REALMS[realm].name}: il pane costa come l'oro. Per 10 giorni le condotte sono pagate il 40% in meno e le guarnigioni si assottigliano.`;
    },
  },
  {
    id: 'pestilenza', name: 'Pestilenza', weight: 3,
    when: c => ({ city: pick(c, c.map.cities.filter(x => x.kind === 'city')) }),
    run(c, { city }) {
      c.addEffect({ type: 'norecruit', city: city.id, until: c.day + 9, name: `Pestilenza a ${city.name}`, icon: '☠️', text: `A ${city.name} non si arruola nessuno.` });
      thinGarrison(c, city.id, 0.3);
      const hit = liveArmies(c).filter(a => distance(a, city) <= 2).map(a => `${heroName(a.hero)} perde ${thin(a.units, 0.15, c.rand)} uomini`);
      return `La pestilenza scoppia a ${city.name}: per 10 giorni non vi si arruola nessuno e la guarnigione è decimata.${hit.length ? ' ' + hit.join(', ') + '.' : ''}`;
    },
  },
  {
    id: 'piena', name: 'Piena del Po', weight: 4,
    when: c => [2, 3, 4, 9, 10].includes(month(c.day)) && !c.effectOn('move', e => e.river) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', river: 2, until: c.day + 3, name: 'Fiumi in piena', icon: '🌊', text: 'Guadare un fiume costa 2 punti movimento in più.' });
      return 'Piogge torrenziali: il Po e i suoi affluenti escono dagli argini. Per 4 giorni i guadi sono difficili (+2 al costo di ogni fiume, la metà sui ponti).';
    },
  },
  {
    id: 'neve', name: 'Neve sui passi', weight: 5,
    when: c => [10, 11, 0, 1, 2].includes(month(c.day)) && !c.effectOn('move', e => e.mountain) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', mountain: 2, hill: 1, until: c.day + 5, name: 'Neve sui monti', icon: '❄️', text: 'Montagne +2, colline +1 al costo di marcia.' });
      return 'Una nevicata copre Alpi e Appennino: per 6 giorni marciare in montagna costa 2 punti in più, in collina 1.';
    },
  },
  {
    id: 'crociata', name: 'Predicazione della crociata', weight: 2,
    when: () => ({}),
    run(c) {
      const lost = liveArmies(c).map(a => `${heroName(a.hero)} ${thin(a.units, 0.06, c.rand)}`);
      return `Un frate predica la crociata per liberare Gerusalemme: molti soldati prendono la croce e partono per Oltremare. Uomini persi: ${lost.join(', ')}.`;
    },
  },
  {
    id: 'fiera', name: 'Fiera', weight: 4,
    when: c => ({ city: pick(c, c.map.cities.filter(x => x.kind === 'city' && x.size >= 2)) }),
    run(c, { city }) {
      c.addEffect({ type: 'income', city: city.id, mult: 2, until: c.day + 2, name: `Fiera di ${city.name}`, icon: '🎪', text: `${city.name} rende il doppio.` });
      const near = liveArmies(c).filter(a => distance(a, city) <= 3);
      for (const a of near) a.gold += 25;
      return `Grande fiera a ${city.name}: mercanti da tutta Europa. Per 3 giorni la città rende il doppio${near.length ? `; ${near.map(a => heroName(a.hero)).join(', ')} ${near.length > 1 ? 'vendono' : 'vende'} il bottino e incassa 25 fiorini` : ''}.`;
    },
  },
  {
    id: 'banchieri', name: 'Prestito dei banchieri', weight: 3,
    when: c => ({ a: pick(c, c.armies.filter(x => !x.sub)) }),
    run(c, { a }) { a.gold += 60; return `I banchieri lombardi aprono il credito a ${heroName(a.hero)}: 60 fiorini in cassa.`; },
  },
  {
    id: 'banditi', name: 'Briganti', weight: 4,
    when: c => {
      const list = liveArmies(c).filter(a => a.gold > 40 && !c.friendlyCityAt(a));
      return list.length ? { a: pick(c, list) } : null;
    },
    run(c, { a }) {
      const loss = Math.min(120, Math.floor(a.gold * 0.2)); a.gold -= loss;
      return `I briganti assaltano i carriaggi di ${heroName(a.hero)} ${c.placeName(a.col, a.row)}: perduti ${loss} fiorini.`;
    },
  },
  {
    id: 'torneo', name: 'Torneo', weight: 3,
    when: c => {
      const city = pick(c, c.map.cities.filter(x => x.kind === 'city'));
      const a = liveArmies(c).filter(x => distance(x, city) <= 4).sort((x, y) => distance(x, city) - distance(y, city))[0];
      return a ? { city, a } : null;
    },
    run(c, { city, a }) {
      a.gold += 40; a.glory += 20;
      return `Torneo a ${city.name}: i cavalieri di ${heroName(a.hero)} disarcionano tutti gli sfidanti. Premio di 40 fiorini e 20 di gloria.`;
    },
  },
  {
    id: 'reliquia', name: 'Reliquia miracolosa', weight: 2,
    when: c => ({ city: pick(c, c.map.cities) }),
    run(c, { city }) {
      const near = liveArmies(c).filter(a => distance(a, city) <= 2);
      for (const a of near) { a.glory += 10; for (const u of a.units) u.men = u.men.map(() => maxHp(u.type, a.hero)); }
      return `A ${city.name} si espone una reliquia miracolosa; i pellegrini accorrono.${near.length ? ` I feriti di ${near.map(a => heroName(a.hero)).join(', ')} guariscono d'incanto (+10 gloria).` : ''}`;
    },
  },
  {
    id: 'ribellione', name: 'Il comune si ribella', weight: 3,
    when: c => {
      const list = c.map.cities.filter(x => c.cityRealm[x.id] && !c.owners[x.id] && x.kind === 'city' && x.size <= 2
        && !c.garrisons[x.id]?.battle && !c.armyAt(x.col, x.row) && c.realmCities(c.cityRealm[x.id]).length > 2);
      return list.length ? { city: pick(c, list) } : null;
    },
    run(c, { city }) {
      const was = c.cityRealm[city.id];
      c.cityRealm[city.id] = null;
      thinGarrison(c, city.id, 0.3);
      return `I cittadini di ${city.name} cacciano i rappresentanti di ${REALMS[was].name} e si proclamano comune libero. Chiunque può ora tentare di prenderla.`;
    },
  },
  {
    id: 'guerra', name: 'Guerra tra i poteri', weight: 5,
    when: c => {
      const pairs = warPairs(c);
      if (!pairs.length) return null;
      const [x, y] = pick(c, pairs);
      const [att, def] = c.rand() < 0.5 ? [x, y] : [y, x];
      const mine = c.realmCities(att);
      const targets = c.realmCities(def).filter(t => !c.garrisons[t.id]?.battle && !c.armyAt(t.col, t.row) && t.size < 3 && mine.some(m => distance(m, t) <= 7));
      return targets.length ? { att, def, city: pick(c, targets) } : null;
    },
    run(c, { att, def, city }) {
      if (c.rand() < 0.5) {
        thinGarrison(c, city.id, 0.35);
        return `Le milizie di ${REALMS[att].name} assediano ${city.name} (${REALMS[def].short}) senza prenderla: la guarnigione perde un terzo degli uomini.`;
      }
      c.cityRealm[city.id] = att;
      c.garrisons[city.id] = c.newGarrison(city, 0.5);
      return `${REALMS[att].name} strappa ${city.name} a ${REALMS[def].name} con le sue milizie.`;
    },
  },
  {
    id: 'tregua', name: 'Tregua', weight: 3,
    when: c => {
      const pairs = warPairs(c).filter(([a, b]) => !c.effectOn('relation', e => e.key === pairKey(a, b)));
      return pairs.length ? { pair: pick(c, pairs) } : null;
    },
    run(c, { pair: [a, b] }) {
      const days = 10 + Math.floor(c.rand() * 11);
      relationEffect(c, a, b, 'peace', days, `Tregua ${REALMS[a].short}–${REALMS[b].short}`,
        `${REALMS[a].short} e ${REALMS[b].short} non si combattono.`, `la tregua tra ${REALMS[a].name} e ${REALMS[b].name} è scaduta`);
      return `Per intercessione di un vescovo, ${REALMS[a].name} e ${REALMS[b].name} giurano una tregua di ${days} giorni: i loro condottieri non possono attaccarsi.`;
    },
  },
  {
    id: 'matrimonio', name: 'Matrimonio dinastico', weight: 2,
    when: c => {
      const pairs = [];
      const rs = realmsWithCities(c);
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (relation(rs[i], rs[j], c.relations) === 'peace') pairs.push([rs[i], rs[j]]);
      return pairs.length ? { pair: pick(c, pairs) } : null;
    },
    run(c, { pair: [a, b] }) {
      relationEffect(c, a, b, 'ally', 40, `Alleanza ${REALMS[a].short}–${REALMS[b].short}`,
        `${REALMS[a].short} e ${REALMS[b].short} sono alleati.`, `l'alleanza tra ${REALMS[a].name} e ${REALMS[b].name} si scioglie`);
      return `Nozze solenni uniscono le famiglie di ${REALMS[a].ruler} e ${REALMS[b].ruler}: ${REALMS[a].name} e ${REALMS[b].name} sono alleati per 40 giorni.`;
    },
  },
  {
    id: 'scomunica', name: 'Scomunica', weight: 2,
    when: c => {
      if (relation('impero', 'chiesa', c.relations) !== 'war') return null;
      const list = c.armies.filter(a => !a.sub && armyRealm(a) === 'impero');
      return list.length ? { a: pick(c, list) } : null;
    },
    run(c, { a }) {
      a.glory = Math.max(0, a.glory - 10);
      const n = thin(a.units, 0.08, c.rand);
      return `Papa Alessandro III scomunica i fautori dell'imperatore: ${n} soldati di ${heroName(a.hero)} disertano per paura dell'inferno (−10 gloria).`;
    },
  },
  {
    id: 'eclissi', name: 'Eclissi', weight: 1,
    when: c => !c.effectOn('mp') ? {} : null,
    run(c) {
      c.addEffect({ type: 'mp', delta: -2, until: c.day, name: 'Presagio funesto', icon: '🌑', text: 'Tutti gli eserciti marciano 2 punti in meno oggi.' });
      return 'Il sole si oscura a mezzogiorno: i soldati gridano al presagio e rifiutano di marciare. Oggi tutti gli eserciti hanno 2 punti movimento in meno.';
    },
  },
  {
    id: 'cavalieri_erranti', name: 'Cavalieri erranti', weight: 2,
    when: c => { const list = liveArmies(c).filter(a => c.menOf(a) <= 240); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'cavalleria_leggera';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `Cinque cavalieri erranti in cerca di fortuna si uniscono alla compagnia di ${heroName(a.hero)}: un plotone di cavalleria leggera gratis.`;
    },
  },
  {
    id: 'incendio', name: 'Incendio', weight: 2,
    when: c => ({ city: pick(c, c.map.cities.filter(x => x.kind === 'city')) }),
    run(c, { city }) {
      c.addEffect({ type: 'income', city: city.id, mult: 0, until: c.day + 4, name: `Incendio a ${city.name}`, icon: '🔥', text: `${city.name} non rende nulla.` });
      thinGarrison(c, city.id, 0.15);
      return `Un incendio divora le case di legno di ${city.name}: per 5 giorni la città non rende nulla.`;
    },
  },
  {
    id: 'raccolto', name: 'Raccolto abbondante', weight: 3,
    when: c => [5, 6, 7, 8].includes(month(c.day)) && !c.effectOn('income', e => e.all) ? {} : null,
    run(c) {
      c.addEffect({ type: 'income', all: true, mult: 1.5, until: c.day + 6, name: 'Raccolto abbondante', icon: '🌻', text: 'Tutte le città rendono il 50% in più.' });
      return 'Granai pieni in tutta la pianura: per una settimana le città rendono il 50% in più.';
    },
  },
  {
    id: 'doge', name: 'Dono del doge', weight: 2,
    when: c => {
      const list = c.armies.filter(a => !a.sub && armyRealm(a) && ['self', 'ally'].includes(relation('venezia', armyRealm(a), c.relations)));
      return list.length ? { list } : null;
    },
    run(c, { list }) {
      for (const a of list) a.gold += 50;
      return `Il doge Sebastiano Ziani manda galee cariche di spezie e argento agli amici di Venezia: ${list.map(a => heroName(a.hero)).join(', ')} ricevono 50 fiorini.`;
    },
  },
  {
    id: 'febbri', name: 'Febbri di palude', weight: 3,
    when: c => {
      if (![5, 6, 7].includes(month(c.day))) return null;
      const wet = h => ['marsh', 'lagoon'].includes(c.map.terrain[h.row * c.map.cols + h.col]);
      const list = liveArmies(c).filter(a => wet(a) || neighbors(a.col, a.row, c.map.cols, c.map.rows).some(wet));
      return list.length ? { list } : null;
    },
    run(c, { list }) {
      return `Le febbri delle paludi colpiscono gli accampamenti: ${list.map(a => `${heroName(a.hero)} perde ${thin(a.units, 0.1, c.rand)} uomini`).join(', ')}.`;
    },
  },
  {
    id: 'guide', name: 'Guide locali', weight: 3,
    when: c => { const list = c.armies.filter(a => a.status === 'ready'); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      c.addEffect({ type: 'mp', hero: a.hero, delta: 3, until: c.day, name: `Guide per ${heroName(a.hero)}`, icon: '🧭', text: `${heroName(a.hero)} marcia 3 punti in più oggi.` });
      return `Pastori del luogo mostrano a ${heroName(a.hero)} sentieri sconosciuti: oggi marcia 3 punti in più.`;
    },
  },
  {
    id: 'monastero', name: 'Ospitalità dei monaci', weight: 2,
    when: c => {
      const list = liveArmies(c).filter(a => a.units.some(u => u.men.some(h => h < maxHp(u.type, a.hero))));
      return list.length ? { a: pick(c, list) } : null;
    },
    run(c, { a }) {
      for (const u of a.units) u.men = u.men.map(() => maxHp(u.type, a.hero));
      return `I monaci di un'abbazia vicina curano i feriti di ${heroName(a.hero)}: tutti guariti.`;
    },
  },
  {
    id: 'pontida', name: 'Giuramento rinnovato', weight: 1,
    when: c => relation('impero', 'lega', c.relations) === 'war' && !c.effectOn('pay', e => e.realm === 'lega') ? {} : null,
    run(c) {
      c.addEffect({ type: 'pay', realm: 'lega', mult: 1.25, until: c.day + 9, name: 'Giuramento della Lega', icon: '✚', text: 'La Lega paga il 25% in più.' });
      return 'I consoli delle città della Lega rinnovano il giuramento di Pontida: per 10 giorni la Lega paga le condotte il 25% in più.';
    },
  },
  {
    id: 'sardegna', name: 'Guerra per la Sardegna', weight: 2,
    when: c => relation('pisa', 'genova', c.relations) === 'war' ? {} : null,
    run(c) {
      const [w, l] = c.rand() < 0.5 ? ['pisa', 'genova'] : ['genova', 'pisa'];
      c.addEffect({ type: 'pay', realm: w, mult: 1.3, until: c.day + 9, name: `${REALMS[w].short} trionfa sul mare`, icon: '⚓', text: `${REALMS[w].name} paga il 30% in più.` });
      for (const city of c.realmCities(l)) thinGarrison(c, city.id, 0.15);
      return `Le galee di ${REALMS[w].name} sconfiggono quelle di ${REALMS[l].name} al largo della Sardegna: ${REALMS[w].short} paga le condotte il 30% in più per 10 giorni, le guarnigioni di ${REALMS[l].short} si indeboliscono.`;
    },
  },
  {
    id: 'siccita', name: 'Grande siccità', weight: 2,
    when: c => [5, 6, 7].includes(month(c.day)) && !c.effectOn('move', e => e.river) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', river: -1, until: c.day + 6, name: 'Fiumi in secca', icon: '☀️', text: 'I fiumi si guadano senza fatica.' });
      for (const city of c.map.cities.filter(x => x.kind === 'city')) if (c.rand() < 0.3) thinGarrison(c, city.id, 0.08);
      return 'Non piove da settimane: il Po si guada a piedi asciutti (per 7 giorni attraversare i fiumi non costa nulla in più), ma nelle città si soffre la sete.';
    },
  },
  {
    id: 'zecca', name: 'Nuova moneta', weight: 2,
    when: c => { const r = realmsWithCities(c); return r.length ? { realm: pick(c, r) } : null; },
    run(c, { realm }) {
      c.addEffect({ type: 'pay', realm, mult: 1.2, until: c.day + 9, name: `Zecca di ${REALMS[realm].short}`, icon: '🪙', text: `${REALMS[realm].name} paga il 20% in più.` });
      return `${REALMS[realm].name} conia una nuova moneta d'argento: per 10 giorni paga le condotte il 20% in più.`;
    },
  },
  {
    id: 'trovatori', name: 'Trovatori', weight: 2,
    when: c => { const list = c.armies.filter(a => !a.sub && a.glory >= 30); return list.length ? { a: list.sort((x, y) => y.glory - x.glory)[0] } : null; },
    run(c, { a }) { a.glory += 10; return `Un trovatore provenzale canta nelle corti le imprese di ${heroName(a.hero)}: +10 gloria.`; },
  },
  {
    id: 'mercenari', name: 'Mercenari brabantini', weight: 2,
    when: c => { const list = c.armies.filter(a => !a.token && !a.sub && c.menOf(a) <= 240 && a.status !== 'battle'); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'spadaccino';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `Una banda di mercenari brabantini scende dalle Alpi e si vende a ${heroName(a.hero)}: un plotone di spadaccini in più per lui.`;
    },
  },
  {
    id: 'inverno', name: 'Inverno rigido', weight: 3,
    when: c => [11, 0, 1].includes(month(c.day)) && !c.effectOn('mp') ? {} : null,
    run(c) {
      c.addEffect({ type: 'mp', delta: -1, until: c.day + 4, name: 'Gelo', icon: '🥶', text: 'Tutti gli eserciti marciano 1 punto in meno.' });
      return 'Gela il Po e le strade sono lastre di ghiaccio: per 5 giorni tutti gli eserciti marciano 1 punto in meno.';
    },
  },
];

// ---------------------------------------------------------------- scelte del condottiero
// describe → { title, icon, text, options: [{ id, label, hint }] } (l'ultima opzione è il rifiuto)
// resolve(c, a, params, option, { late }) → testo per la cronaca; ai → opzione scelta dal computer
// when(c, a) → parametri, se la scelta può presentarsi oggi a quel condottiero (eventi casuali)
const gold = (a, n) => { a.gold = Math.max(0, a.gold + n); };
const glory = (a, n) => { a.glory = Math.max(0, a.glory + n); };
const enemyRealmsOf = (c, r) => REALM_IDS.filter(x => relation(r, x, c.relations) === 'war' && c.realmCities(x).length);
export const CHOICES = {
  sacco: {
    describe(c, a, { city }) {
      const C = c.cityById[city], loot = conquestPrize(C).gold * 2;
      return { icon: '🔥', title: `${C.name} è presa`, text: `I soldati aspettano il tuo ordine davanti alle case di ${C.name}. Un sacco riempie le casse, ma la gente non dimentica.`,
        options: [
          { id: 'sacco', label: `Saccheggia (+${loot} fiorini)`, hint: '−15 gloria; i cittadini ricorderanno: rivolte nelle tue terre' },
          { id: 'risparmia', label: 'Risparmia la città', hint: '+10 gloria; la guarnigione si arruola con te (+30% uomini)' },
        ] };
    },
    resolve(c, a, { city }, opt) {
      const C = c.cityById[city];
      if (opt === 'sacco') {
        const loot = conquestPrize(C).gold * 2;
        gold(a, loot); glory(a, -15); a.deeds.sacks++;
        thinGarrison(c, city, 0.5);
        c.addEffect({ type: 'income', city, mult: 0.3, until: c.day + 9, name: `${C.name} saccheggiata`, icon: '🔥', text: `${C.name} rende poco per 10 giorni.` });
        return `${heroName(a.hero)} abbandona ${C.name} al saccheggio: ${loot} fiorini di bottino, ma il nome del condottiero ora è maledetto (−15 gloria).`;
      }
      glory(a, 10); a.deeds.spared++;
      bolsterGarrison(c, city, 3);
      return `${heroName(a.hero)} risparmia ${C.name}: la gente lo acclama e molti si arruolano nella guarnigione (+10 gloria).`;
    },
    ai: (c, a) => c.rand() < 0.3 ? 'sacco' : 'risparmia',
  },
  tradimento: {
    weight: 3,
    when(c, a) {
      if (!a.service) return null;
      const foes = enemyRealmsOf(c, a.service.realm).filter(r => !(a.banned?.[r] >= c.day));
      return foes.length ? { realm: pick(c, foes), bribe: 120 + Math.floor(c.rand() * 5) * 20 } : null;
    },
    describe(c, a, { realm, bribe }) {
      const R = REALMS[realm], L = REALMS[a.service?.realm] ?? R;
      return { icon: '🗝️', title: `Un'ambasceria di ${R.short}`, text: `Di notte un messo di ${R.ruler} entra nella tua tenda: ${bribe} fiorini se passi subito al servizio di ${R.name}, abbandonando ${L.name}.`,
        options: [
          { id: 'tradisci', label: `Accetta (+${bribe} fiorini)`, hint: `rompi la condotta: −30 gloria, ${L.short} ti sarà nemico` },
          { id: 'rifiuta', label: 'Rimanda indietro il messo', hint: '+15 gloria per la fedeltà; il tuo signore lo saprà' },
        ] };
    },
    resolve(c, a, { realm, bribe }, opt, { late } = {}) {
      if (opt === 'tradisci' && a.service && !late) {
        const old = a.service.realm;
        a.service = null; a.banned[old] = c.day + 30; a.feud[old] = c.day + 30; a.deeds.betrayals++; glory(a, -30);
        gold(a, bribe);
        c.signService(a, realm);
        return `${heroName(a.hero)} vende la sua spada: lascia ${REALMS[old].name} e passa con ${REALMS[realm].name} per ${bribe} fiorini.`;
      }
      glory(a, 15);
      if (a.service) a.service.until += 3;
      return `${heroName(a.hero)} rimanda indietro l'ambasciatore di ${REALMS[realm].short}: la sua fedeltà è lodata (+15 gloria) e il signore allunga la condotta di 3 giorni.`;
    },
    ai: (c, a) => c.rand() < 0.15 ? 'tradisci' : 'rifiuta',
  },
  vescovo: {
    weight: 3,
    when: (c, a) => a.gold >= 40 ? {} : null,
    describe(c, a) {
      return { icon: '⛪', title: 'Il vescovo chiede un dono', text: 'Il vescovo della diocesi chiede un\'offerta per la nuova cattedrale e promette preghiere per i tuoi soldati.',
        options: [
          { id: 'dona', label: 'Dona 40 fiorini', hint: '+15 gloria, i feriti vengono curati nell\'ospedale dei canonici' },
          { id: 'rifiuta', label: 'Non dare nulla', hint: a.deeds?.sacks ? 'chi ha saccheggiato rischia la scomunica' : 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, p, opt) {
      if (opt === 'dona' && a.gold >= 40) {
        gold(a, -40); glory(a, 15); a.deeds.pious++;
        for (const u of a.units) u.men = u.men.map(() => maxHp(u.type, a.hero));
        return `${heroName(a.hero)} dona 40 fiorini per la cattedrale: i canonici curano i feriti (+15 gloria).`;
      }
      if (a.deeds.sacks) { glory(a, -10); const n = thin(a.units, 0.05, c.rand); return `Il vescovo scaglia l'anatema contro ${heroName(a.hero)}, saccheggiatore di città: ${n} soldati disertano (−10 gloria).`; }
      return `${heroName(a.hero)} non dà nulla al vescovo.`;
    },
    ai: (c, a) => a.gold > 200 && c.rand() < 0.5 ? 'dona' : 'rifiuta',
  },
  disertori: {
    weight: 3,
    when: (c, a) => c.menOf(a) <= 240 && a.status === 'ready' ? {} : null,
    describe() {
      return { icon: '🏳️', title: 'Disertori nemici', text: 'Una ventina di fanti affamati, fuggiti da un altro esercito, chiedono di servire sotto la tua bandiera.',
        options: [
          { id: 'accogli', label: 'Accoglili', hint: 'un plotone di fanteria leggera gratis; ma tra loro potrebbe esserci una spia' },
          { id: 'cacciali', label: 'Cacciali', hint: 'nessun rischio' },
        ] };
    },
    resolve(c, a, p, opt) {
      if (opt !== 'accogli') return `${heroName(a.hero)} caccia i disertori.`;
      const type = 'fanteria_leggera';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      if (c.rand() < 0.25) { const stolen = Math.min(a.gold, 60); gold(a, -stolen); return `${heroName(a.hero)} accoglie i disertori... ma una spia fugge nella notte con ${stolen} fiorini della cassa.`; }
      return `${heroName(a.hero)} accoglie i disertori: un plotone di fanteria leggera in più.`;
    },
    ai: () => 'accogli',
  },
  mercante: {
    weight: 3,
    when: (c, a) => a.status === 'ready' ? { pay: 60 + Math.floor(c.rand() * 4) * 10 } : null,
    describe(c, a, { pay }) {
      return { icon: '🐫', title: 'Un mercante chiede scorta', text: `Un mercante di panni fiorentino chiede di essere scortato fino alla prossima città: paga ${pay} fiorini.`,
        options: [
          { id: 'scorta', label: `Scortalo (+${pay} fiorini)`, hint: 'l\'esercito non marcia più per oggi' },
          { id: 'rifiuta', label: 'Rifiuta', hint: 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, { pay }, opt, { late } = {}) {
      if (opt !== 'scorta' || late) return `${heroName(a.hero)} non scorta il mercante.`;
      gold(a, pay); a.mp = 0;
      return `${heroName(a.hero)} scorta il mercante e incassa ${pay} fiorini.`;
    },
    ai: () => 'rifiuta',
  },
  sfida: {
    weight: 2,
    when: (c, a) => {
      const foes = c.armies.filter(o => o !== a && o.status !== 'battle' && distance(o, a) <= 8);
      return foes.length ? { foe: pick(c, foes).hero } : null;
    },
    describe(c, a, { foe }) {
      return { icon: '🤺', title: 'Una sfida a singolar tenzone', text: `Un campione di ${heroName(foe)} ti sfida a duello davanti ai due eserciti.`,
        options: [
          { id: 'accetta', label: 'Accetta la sfida', hint: '60%: +30 gloria e 40 fiorini; altrimenti sei ferito e perdi gloria' },
          { id: 'rifiuta', label: 'Rifiuta', hint: '−5 gloria' },
        ] };
    },
    resolve(c, a, { foe }, opt) {
      if (opt !== 'accetta') { glory(a, -5); return `${heroName(a.hero)} rifiuta il duello con il campione di ${heroName(foe)} (−5 gloria).`; }
      if (c.rand() < 0.6) { glory(a, 30); gold(a, 40); return `${heroName(a.hero)} disarciona il campione di ${heroName(foe)}: +30 gloria e 40 fiorini di riscatto.`; }
      const cmd = a.units.find(u => u.type === 'comandante');
      if (cmd) cmd.men = cmd.men.map((h, i) => i === 0 ? 1 : h);
      glory(a, -10);
      return `${heroName(a.hero)} cade da cavallo sotto la lancia del campione di ${heroName(foe)}: ferito (−10 gloria).`;
    },
    ai: (c, a) => c.rand() < 0.5 ? 'accetta' : 'rifiuta',
  },
  vettovaglie: {
    weight: 3,
    when: (c, a) => !c.friendlyCityAt(a) && a.status === 'ready' ? {} : null,
    describe() {
      return { icon: '🌾', title: 'Vettovaglie', text: 'I viveri scarseggiano. I villaggi intorno hanno grano e bestiame.',
        options: [
          { id: 'requisisci', label: 'Requisisci con la forza', hint: '+35 fiorini risparmiati, −10 gloria; i contadini se ne ricorderanno' },
          { id: 'paga', label: 'Paga il giusto (−20 fiorini)', hint: '+5 gloria, i feriti guariscono meglio' },
          { id: 'niente', label: 'Stringete la cinghia', hint: 'qualche soldato se ne va' },
        ] };
    },
    resolve(c, a, p, opt) {
      if (opt === 'requisisci') { gold(a, 35); glory(a, -10); a.deeds.harsh++; return `${heroName(a.hero)} fa razziare i villaggi: viveri in abbondanza, ma i contadini lo maledicono (−10 gloria).`; }
      if (opt === 'paga' && a.gold >= 20) {
        gold(a, -20); glory(a, 5);
        for (const u of a.units) { const m = maxHp(u.type, a.hero); u.men = u.men.map(h => Math.min(m, h + Math.ceil(m / 3))); }
        return `${heroName(a.hero)} paga il grano ai contadini: soldati sazi e feriti in via di guarigione (+5 gloria).`;
      }
      const n = thin(a.units, 0.05, c.rand);
      return n ? `Le genti di ${heroName(a.hero)} patiscono la fame: ${n} soldati se ne vanno.` : `Le genti di ${heroName(a.hero)} stringono la cinghia e tirano avanti.`;
    },
    ai: (c, a) => a.gold > 100 ? 'paga' : 'requisisci',
  },
  reliquiario: {
    weight: 2,
    when: (c, a) => a.gold >= 80 ? {} : null,
    describe() {
      return { icon: '✝️', title: 'Una reliquia in vendita', text: 'Un frate girovago vende un frammento della Vera Croce: i soldati che la vedono combattono senza paura.',
        options: [
          { id: 'compra', label: 'Comprala (−80 fiorini)', hint: '+25 gloria; forse è falsa...' },
          { id: 'rifiuta', label: 'Lascia perdere', hint: 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, p, opt) {
      if (opt !== 'compra' || a.gold < 80) return `${heroName(a.hero)} non compra la reliquia.`;
      gold(a, -80); a.deeds.pious++;
      if (c.rand() < 0.2) return `${heroName(a.hero)} compra la reliquia... ma è un osso di pecora: il frate è sparito con 80 fiorini.`;
      glory(a, 25);
      return `${heroName(a.hero)} porta la reliquia della Vera Croce in testa all'esercito (+25 gloria).`;
    },
    ai: () => 'rifiuta',
  },
  cavalli: {
    weight: 2,
    when: (c, a) => c.friendlyCityAt(a) && c.menOf(a) <= 240 && a.gold >= 70 ? {} : null,
    describe() {
      return { icon: '🐎', title: 'Fiera dei cavalli', text: 'Mercanti ungheresi vendono destrieri da guerra a buon prezzo.',
        options: [
          { id: 'compra', label: 'Arma cinque cavalieri (−70 fiorini)', hint: 'un plotone di cavalleria pesante a metà prezzo' },
          { id: 'rifiuta', label: 'Non comprare', hint: 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, p, opt) {
      if (opt !== 'compra' || a.gold < 70 || c.menOf(a) > 245) return `${heroName(a.hero)} non compra cavalli.`;
      gold(a, -70);
      const type = 'cavalleria_pesante';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `${heroName(a.hero)} compra destrieri ungheresi: un plotone di cavalleria pesante per 70 fiorini.`;
    },
    ai: (c, a) => a.gold > 250 ? 'compra' : 'rifiuta',
  },
};
export function resolveChoice(c, a, d, option, opts = {}) {
  const def = CHOICES[d.kind];
  const text = def.resolve(c, a, d.params, option, opts);
  if (text && (a.token || option !== d.options.at(-1).id)) c.addLog(`${d.title}. ${text}`, 'choice');
  return text;
}
export const aiChoice = (c, a, d) => CHOICES[d.kind].ai?.(c, a, d.params) ?? d.options.at(-1).id;

// ---------------------------------------------------------------- conseguenze delle proprie azioni
// eventi che accadono a un condottiero per quello che ha fatto (saccheggi, fedeltà, fama, tradimenti)
export const REPUTATION = [
  {
    id: 'vendetta', chance: 0.08,
    when: (c, a) => {
      if (!a.deeds.sacks) return null;
      const mine = c.map.cities.filter(x => c.owners[x.id] === a.hero && !c.armyAt(x.col, x.row) && !c.garrisons[x.id]?.battle);
      return mine.length ? { city: pick(c, mine) } : null;
    },
    run(c, a, { city }) {
      delete c.owners[city.id]; c.cityRealm[city.id] = null;
      thinGarrison(c, city.id, 0.4);
      return `I cittadini di ${city.name}, che non hanno dimenticato i saccheggi di ${heroName(a.hero)}, si ribellano e cacciano i suoi uomini: la città torna libera.`;
    },
  },
  {
    id: 'feudo', chance: 0.5,
    when: (c, a) => {
      const r = a.service?.realm;
      if (!r || (a.deeds.served[r] ?? 0) < 28 || a.deeds.fiefs[r]) return null;
      const castles = c.realmCities(r).filter(x => x.kind !== 'city' && !c.armyAt(x.col, x.row) && !c.garrisons[x.id]?.battle);
      return castles.length ? { realm: r, city: castles.sort((x, y) => distance(x, a) - distance(y, a))[0] } : null;
    },
    run(c, a, { realm, city }) {
      a.deeds.fiefs[realm] = city.id;
      c.owners[city.id] = a.hero; glory(a, 25);
      return `Per i suoi lunghi e fedeli servigi, ${REALMS[realm].name} concede a ${heroName(a.hero)} il feudo di ${city.name}: ora è una sua signoria (+25 gloria).`;
    },
  },
  {
    id: 'fama', chance: 0.06,
    when: (c, a) => a.glory >= 120 && c.menOf(a) <= 240 && a.status !== 'battle' ? {} : null,
    run(c, a) {
      const type = pick(c, ['fanteria_leggera', 'arciere', 'cavalleria_leggera']);
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `La fama di ${heroName(a.hero)} corre per le contrade: giovani in cerca di gloria si presentano al campo (un plotone in più, gratis).`;
    },
  },
  {
    id: 'pieta', chance: 0.06,
    when: (c, a) => a.deeds.pious >= 2 ? {} : null,
    run(c, a) { gold(a, 40); return `I monaci pregano per ${heroName(a.hero)}, benefattore della Chiesa, e i fedeli raccolgono 40 fiorini per lui.`; },
  },
  {
    id: 'sfiducia', chance: 0.07,
    when: (c, a) => a.deeds.betrayals >= 2 && a.status !== 'battle' ? {} : null,
    run(c, a) { const n = thin(a.units, 0.06, c.rand); return `I soldati di ${heroName(a.hero)} non si fidano di un capitano che cambia bandiera: ${n} se ne vanno.`; },
  },
  {
    id: 'rivolta_contadina', chance: 0.07,
    when: (c, a) => a.deeds.harsh >= 2 && !c.friendlyCityAt(a) ? {} : null,
    run(c, a) { const loss = Math.min(a.gold, 50); gold(a, -loss); const n = thin(a.units, 0.04, c.rand); return `I contadini razziati da ${heroName(a.hero)} tendono un'imboscata ai carriaggi: perduti ${loss} fiorini e ${n} uomini.`; },
  },
];
export const CHOICE_CHANCE = 0.3; // probabilità al giorno che a un giocatore capiti una scelta

// eventi del giorno: prima quelli storici, poi forse uno casuale
export function rollEvents(c) {
  const out = [];
  const note = (ev, text) => { if (!text) return; c.addLog(`${ev.name}. ${text}`, 'event'); out.push({ id: ev.id, name: ev.name, text, day: c.day }); };
  for (const ev of HISTORIC) {
    if (c.flags[ev.id] || c.day < ev.day) continue;
    c.flags[ev.id] = true;
    note(ev, ev.run(c));
  }
  // conseguenze delle proprie azioni e scelte per i condottieri
  for (const a of c.armies.filter(x => !x.sub)) {
    for (const ev of REPUTATION) {
      if (c.rand() >= ev.chance) continue;
      const ctx = ev.when(c, a);
      if (ctx) { const text = ev.run(c, a, ctx); c.addLog(text, 'event'); out.push({ id: ev.id, text, day: c.day, hero: a.hero }); break; }
    }
    if (a.status === 'battle' || c.rand() >= (a.token ? CHOICE_CHANCE : 0.1)) continue;
    const opts = Object.entries(CHOICES).filter(([, d]) => d.when).map(([k, d]) => ({ k, d, ctx: d.when(c, a) })).filter(x => x.ctx);
    let roll = c.rand() * opts.reduce((n, x) => n + x.d.weight, 0);
    for (const x of opts) { roll -= x.d.weight; if (roll < 0) { c.addDecision(a, x.k, x.ctx); break; } }
  }
  if (out.some(e => !e.hero) || c.rand() >= DAILY_EVENT_CHANCE) return out;
  const options = RANDOM_EVENTS.map(ev => ({ ev, ctx: ev.when(c) })).filter(x => x.ctx);
  let roll = c.rand() * options.reduce((n, x) => n + x.ev.weight, 0);
  for (const { ev, ctx } of options) {
    roll -= ev.weight;
    if (roll < 0) { note(ev, ev.run(c, ctx)); break; }
  }
  return out;
}
