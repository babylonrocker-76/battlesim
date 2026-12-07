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
import { armyRealm } from '../shared/campaignRules.js';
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
    when: c => ({ a: pick(c, c.armies) }),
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
      const list = c.armies.filter(a => armyRealm(a) === 'impero');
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
    when: c => { const list = liveArmies(c).filter(a => a.units.length < 10); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'cavalleria_leggera';
      a.units.push({ id: `${a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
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
      const list = c.armies.filter(a => armyRealm(a) && ['self', 'ally'].includes(relation('venezia', armyRealm(a), c.relations)));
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
];

// eventi del giorno: prima quelli storici, poi forse uno casuale
export function rollEvents(c) {
  const out = [];
  const note = (ev, text) => { if (!text) return; c.addLog(`${ev.name}. ${text}`, 'event'); out.push({ id: ev.id, name: ev.name, text, day: c.day }); };
  for (const ev of HISTORIC) {
    if (c.flags[ev.id] || c.day < ev.day) continue;
    c.flags[ev.id] = true;
    note(ev, ev.run(c));
  }
  if (out.length || c.rand() >= DAILY_EVENT_CHANCE) return out;
  const options = RANDOM_EVENTS.map(ev => ({ ev, ctx: ev.when(c) })).filter(x => x.ctx);
  let roll = c.rand() * options.reduce((n, x) => n + x.ev.weight, 0);
  for (const { ev, ctx } of options) {
    roll -= ev.weight;
    if (roll < 0) { note(ev, ev.run(c, ctx)); break; }
  }
  return out;
}
