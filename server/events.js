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
import { REALMS, REALM_IDS, CITY_REALM, relation, pairKey } from '../shared/realms.js';
import { armyRealm, cityMaster, cityStance, conquestPrize, garrisonMen, heroesHostile } from '../shared/campaignRules.js';
import { distance, neighbors } from '../shared/hex.js';
import { theatreOf } from '../shared/campaignMap.js';
import { fullMen, maxHp, daysToPay } from '../shared/economy.js';

export const DAILY_EVENT_CHANCE = 0.45;

const pick = (c, list) => list[Math.floor(c.rand() * list.length)];
const heroName = h => HEROES[h]?.name ?? h;
// mese della campagna in corso (il teatro si legge dalla campagna che sta tirando gli eventi)
let current = null;
const month = day => { const [y, m, d] = theatreOf(current?.theatre).campaign.startDate; return new Date(Date.UTC(y, m, d + day - 1)).getUTCMonth(); };
// gli eserciti dei regni non sono toccati dagli eventi dei condottieri (oro, tornei, briganti...)
const liveArmies = c => c.armies.filter(a => a.status !== 'battle' && !a.general);
const who = (c, a) => a.sub ? `il luogotenente ${a.leader}` : heroName(a.hero);
// a chi torna una città ribelle: al potere a cui apparteneva all'inizio, se ha ancora terre
const CITY_REALM_OF = (c, city) => { const r = CITY_REALM[city.id] ?? null; return r && c.realmCities(r).length ? r : null; };
const scale = c => 1 + ((c.threat?.() ?? 1) - 1) / 2;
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
    theatre: 'italia', id: 'rinforzi_tedeschi', day: 20, name: 'Rinforzi dalla Germania',
    run(c) {
      for (const city of c.realmCities('impero')) bolsterGarrison(c, city.id, 3);
      c.addEffect({ type: 'pay', realm: 'impero', mult: 1.3, until: c.day + 30, name: 'Oro imperiale', icon: '🦅', text: 'L\'imperatore paga meglio i suoi condottieri (+30%).' });
      return 'Dalle Alpi scendono i cavalieri tedeschi attesi dal Barbarossa a Como: le guarnigioni imperiali si rinforzano e l\'imperatore paga le condotte il 30% in più per un mese.';
    },
  },
  {
    theatre: 'italia', id: 'legnano', day: 59, name: 'Battaglia di Legnano',
    run(c) {
      if (relation('impero', 'lega', c.relations) !== 'war') return null;
      for (const city of c.realmCities('impero')) thinGarrison(c, city.id, 0.4);
      const fb = c.generalOf?.('impero');
      if (fb && fb.status !== 'battle') thin(fb.units, 0.5, c.rand);
      for (const a of c.armies) {
        if (armyRealm(a) === 'lega') { a.glory += 25; a.gold += 50; }
        if (armyRealm(a) === 'impero') { a.glory = Math.max(0, a.glory - 10); }
      }
      c.addEffect({ type: 'pay', realm: 'lega', mult: 1.3, until: c.day + 13, name: 'Vittoria della Lega', icon: '✚', text: 'Dopo Legnano i comuni pagano il 30% in più.' });
      c.addEffect({ type: 'pay', realm: 'impero', mult: 0.7, until: c.day + 29, name: 'Casse imperiali vuote', icon: '🦅', text: 'Dopo la sconfitta l\'imperatore paga il 30% in meno.' });
      return '29 maggio 1176: a Legnano la fanteria milanese, stretta attorno al Carroccio, regge l\'urto della cavalleria imperiale e la Lega travolge il Barbarossa! Le guarnigioni imperiali perdono il 40% degli uomini e l\'esercito del Barbarossa la metà; chi serve la Lega guadagna 50 fiorini e 25 di gloria.';
    },
  },
  {
    theatre: 'italia', id: 'barbarossa_pavia', day: 62, name: 'Il Barbarossa ripara a Pavia',
    run() { return 'Creduto morto per giorni, Federico Barbarossa ricompare a Pavia con pochi fedeli. L\'imperatore cerca ora la via del negoziato.'; },
  },
  {
    theatre: 'italia', id: 'anagni', day: 220, name: 'Accordi di Anagni',
    run(c) {
      if (relation('impero', 'chiesa', c.relations) !== 'war') return null;
      delete c.relations[pairKey('impero', 'chiesa')];
      return 'Novembre 1176: ad Anagni i legati imperiali e papa Alessandro III fissano i preliminari di pace. Impero e Chiesa non sono più in guerra.';
    },
  },
  {
    theatre: 'italia', id: 'pace_venezia', day: 480, name: 'Pace di Venezia',
    run(c) {
      for (const r of ['lega', 'venezia', 'savoia']) delete c.relations[pairKey('impero', r)];
      return 'Luglio 1177: a Venezia, davanti a San Marco, il Barbarossa si inginocchia davanti al papa. Tregua di sei anni con la Lega Lombarda: l\'Impero non è più in guerra con la Lega, Venezia e Savoia.';
    },
  },

  // ---------------------------------------------------------------- prima crociata (giorno 1 = 1 maggio 1097)
  {
    theatre: 'crociata', id: 'barche_ascanio', day: 12, name: 'Le barche sul lago Ascanio',
    run(c) {
      if (c.cityRealm.nicea !== 'rum' || c.owners.nicea) return null;
      thinGarrison(c, 'nicea', 0.3);
      return 'Alessio fa trascinare su carri le barche fino al lago Ascanio: Nicea è chiusa anche dalla parte dell\'acqua. La guarnigione perde il 30% degli uomini.';
    },
  },
  {
    theatre: 'crociata', id: 'nicea_bizantina', day: 50, name: 'Nicea apre le porte ai Bizantini',
    run(c) {
      const city = c.cityById.nicea;
      if (!city || c.cityRealm.nicea !== 'rum' || c.owners.nicea || c.garrisons.nicea?.battle) return null;
      const near = c.armies.some(a => a.status !== 'routed' && distance(a, city) <= 4 && ['crociata', 'bisanzio'].includes(armyRealm(a) ?? ''));
      if (!near) return null;
      c.cityRealm.nicea = 'bisanzio';
      c.garrisons.nicea = c.newGarrison(city, 0.6);
      for (const a of c.armies) if (armyRealm(a) === 'crociata' && !a.sub) a.gold += 30;
      return '19 giugno 1097: mentre i crociati preparano l\'assalto, il generale Butumite tratta in segreto con la guarnigione e all\'alba sulle torri di Nicea sventolano le insegne di Alessio. I principi, defraudati del saccheggio, ricevono doni dall\'imperatore (30 bisanti a chi serve la Croce).';
    },
  },
  {
    theatre: 'crociata', id: 'patto_turco', day: 55, name: 'I Turchi si uniscono',
    run(c) {
      if (relation('rum', 'danishmend', c.relations) !== 'war') return null;
      c.relations[pairKey('rum', 'danishmend')] = 'ally';
      return 'Kilij Arslan lascia l\'assedio di Melitene e fa pace con l\'emiro Danishmend: i Turchi d\'Anatolia ora combattono insieme contro i Franchi.';
    },
  },
  {
    theatre: 'crociata', id: 'dorileo', day: 62, name: 'Battaglia di Dorileo',
    run(c) {
      if (relation('rum', 'crociata', c.relations) !== 'war' || !c.realmCities('rum').length) return null;
      const ka = c.generalOf?.('rum');
      if (ka && ka.status !== 'battle') thin(ka.units, 0.5, c.rand);
      for (const city of c.realmCities('rum')) thinGarrison(c, city.id, 0.2);
      for (const a of c.armies) if (armyRealm(a) === 'crociata' && !a.sub && !a.general) { a.glory += 20; a.gold += 40; }
      c.addEffect({ type: 'pay', realm: 'rum', mult: 0.7, until: c.day + 14, name: 'Il sultano in fuga', icon: '☾', text: 'Dopo Dorileo Rum paga il 30% in meno.' });
      return '1 luglio 1097: a Dorileo gli arcieri a cavallo di Kilij Arslan circondano l\'avanguardia di Boemondo, ma l\'arrivo di Goffredo e Raimondo travolge i Turchi. L\'esercito del sultano perde metà degli uomini e le sue guarnigioni si assottigliano; chi serve la Croce guadagna 40 bisanti e 20 di gloria.';
    },
  },
  {
    theatre: 'crociata', id: 'ducas', day: 75, name: 'Giovanni Ducas riprende la costa',
    run(c) {
      const taken = ['smirne', 'efeso', 'sardi', 'filadelfia'].map(id => c.cityById[id])
        .filter(x => x && c.cityRealm[x.id] === 'rum' && !c.owners[x.id] && !c.garrisons[x.id]?.battle);
      if (!taken.length) return null;
      for (const x of taken) { c.cityRealm[x.id] = 'bisanzio'; c.garrisons[x.id] = c.newGarrison(x, 0.6); }
      return `Approfittando della sconfitta del sultano, il megaduca Giovanni Ducas sbarca in Asia con la flotta di Bisanzio: ${taken.map(x => x.name).join(', ')} tornano all'impero.`;
    },
  },
  {
    theatre: 'crociata', id: 'kerbogha', day: 110, name: 'Kerbogha raduna l\'esercito',
    run(c) {
      if (!c.realmCities('mosul').length) return null;
      const k = c.generalOf?.('mosul');
      if (k && k.status === 'ready') c.reinforceGeneral(k, 80);
      c.addEffect({ type: 'pay', realm: 'mosul', mult: 1.4, until: c.day + 20, name: 'L\'oro di Kerbogha', icon: '❂', text: 'Mosul paga il 40% in più.' });
      return `Il califfo di Baghdad e il sultano chiamano alla guerra contro i Franchi: l'atabeg Kerbogha raduna a Mosul gli emiri della Jazira${k ? `, e il suo esercito sale a ${c.menOf(k)} uomini` : ''}. Per tre settimane Mosul paga le condotte il 40% in più.`;
    },
  },
  {
    theatre: 'crociata', id: 'gerusalemme_fatimide', day: 140, name: 'I Fatimidi prendono Gerusalemme',
    run(c) {
      let text = '';
      if (c.cityRealm.gerusalemme === 'damasco' && !c.owners.gerusalemme && !c.garrisons.gerusalemme?.battle) {
        c.cityRealm.gerusalemme = 'fatimidi';
        c.garrisons.gerusalemme = c.newGarrison(c.cityById.gerusalemme, 1.2);
        text = 'Dopo quaranta giorni di bombardamento il visir al-Afdal toglie Gerusalemme agli Artuqidi: Iftikhar ad-Dawla ne è il nuovo governatore. ';
      }
      if (relation('crociata', 'fatimidi', c.relations) !== 'war' && c.realmCities('fatimidi').length) {
        c.relations[pairKey('crociata', 'fatimidi')] = 'war';
        text += 'Il visir offre ai Franchi il libero pellegrinaggio, ma non la Città Santa: l\'Esercito della Croce è ora in guerra con i Fatimidi.';
      }
      return text || null;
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
    theatre: 'italia', id: 'piena', name: 'Piena del Po', weight: 4,
    when: c => [2, 3, 4, 9, 10].includes(month(c.day)) && !c.effectOn('move', e => e.river) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', river: 2, until: c.day + 3, name: 'Fiumi in piena', icon: '🌊', text: 'Guadare un fiume costa 2 punti movimento in più.' });
      return 'Piogge torrenziali: il Po e i suoi affluenti escono dagli argini. Per 4 giorni i guadi sono difficili (+2 al costo di ogni fiume, la metà sui ponti).';
    },
  },
  {
    theatre: 'italia', id: 'neve', name: 'Neve sui passi', weight: 5,
    when: c => [10, 11, 0, 1, 2].includes(month(c.day)) && !c.effectOn('move', e => e.mountain) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', mountain: 2, hill: 1, until: c.day + 5, name: 'Neve sui monti', icon: '❄️', text: 'Montagne +2, colline +1 al costo di marcia.' });
      return 'Una nevicata copre Alpi e Appennino: per 6 giorni marciare in montagna costa 2 punti in più, in collina 1.';
    },
  },
  {
    theatre: 'italia', id: 'crociata', name: 'Predicazione della crociata', weight: 2,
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
    theatre: 'italia', id: 'banchieri', name: 'Prestito dei banchieri', weight: 3,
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
    theatre: 'italia', id: 'scomunica', name: 'Scomunica', weight: 2,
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
    theatre: 'italia', id: 'doge', name: 'Dono del doge', weight: 2,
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
    theatre: 'italia', id: 'febbri', name: 'Febbri di palude', weight: 3,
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
    theatre: 'italia', id: 'pontida', name: 'Giuramento rinnovato', weight: 1,
    when: c => relation('impero', 'lega', c.relations) === 'war' && !c.effectOn('pay', e => e.realm === 'lega') ? {} : null,
    run(c) {
      c.addEffect({ type: 'pay', realm: 'lega', mult: 1.25, until: c.day + 9, name: 'Giuramento della Lega', icon: '✚', text: 'La Lega paga il 25% in più.' });
      return 'I consoli delle città della Lega rinnovano il giuramento di Pontida: per 10 giorni la Lega paga le condotte il 25% in più.';
    },
  },
  {
    theatre: 'italia', id: 'sardegna', name: 'Guerra per la Sardegna', weight: 2,
    when: c => relation('pisa', 'genova', c.relations) === 'war' ? {} : null,
    run(c) {
      const [w, l] = c.rand() < 0.5 ? ['pisa', 'genova'] : ['genova', 'pisa'];
      c.addEffect({ type: 'pay', realm: w, mult: 1.3, until: c.day + 9, name: `${REALMS[w].short} trionfa sul mare`, icon: '⚓', text: `${REALMS[w].name} paga il 30% in più.` });
      for (const city of c.realmCities(l)) thinGarrison(c, city.id, 0.15);
      return `Le galee di ${REALMS[w].name} sconfiggono quelle di ${REALMS[l].name} al largo della Sardegna: ${REALMS[w].short} paga le condotte il 30% in più per 10 giorni, le guarnigioni di ${REALMS[l].short} si indeboliscono.`;
    },
  },
  {
    theatre: 'italia', id: 'siccita', name: 'Grande siccità', weight: 2,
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
    theatre: 'italia', id: 'mercenari', name: 'Mercenari brabantini', weight: 2,
    when: c => { const list = c.armies.filter(a => !a.token && !a.sub && c.menOf(a) <= 240 && a.status !== 'battle'); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'spadaccino';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `Una banda di mercenari brabantini scende dalle Alpi e si vende a ${heroName(a.hero)}: un plotone di spadaccini in più per lui.`;
    },
  },
  {
    theatre: 'italia', id: 'inverno', name: 'Inverno rigido', weight: 3,
    when: c => [11, 0, 1].includes(month(c.day)) && !c.effectOn('mp') ? {} : null,
    run(c) {
      c.addEffect({ type: 'mp', delta: -1, until: c.day + 4, name: 'Gelo', icon: '🥶', text: 'Tutti gli eserciti marciano 1 punto in meno.' });
      return 'Gela il Po e le strade sono lastre di ghiaccio: per 5 giorni tutti gli eserciti marciano 1 punto in meno.';
    },
  },
  // --- la guerra si fa dura: eventi che mettono alla prova il giocatore
  {
    id: 'taglia', name: 'Una taglia sulla tua testa', weight: 5,
    when(c) {
      if (c.day < 10) return null;
      const list = [];
      for (const a of c.humans()) for (const g of c.armies.filter(x => x.general && x.status !== 'routed')) {
        const r = g.general, mine = armyRealm(a);
        const foe = (mine && relation(mine, r, c.relations) === 'war') || a.feud?.[r] >= c.day || Object.values(c.owners).includes(a.hero);
        if (foe && heroesHostile(c, g, a) && distance(g, a) <= 16) list.push({ a, g });
      }
      return list.length ? pick(c, list) : null;
    },
    run(c, { a, g }) {
      const bounty = Math.round(150 * scale(c));
      g.hunt = { id: a.id, until: c.day + 8 };
      const hunters = c.armies.filter(x => !x.general && !x.token && armyRealm(x) === g.general && distance(x, a) <= 12);
      for (const h of hunters) h.hunt = { id: a.id, until: c.day + 6 };
      return `${REALMS[g.general].ruler[0].toUpperCase() + REALMS[g.general].ruler.slice(1)} mette una taglia di ${bounty} fiorini sulla testa di ${heroName(a.hero)}: ${heroName(g.hero)} e i suoi (${c.menOf(g)} uomini) gli danno la caccia per 8 giorni${hunters.length ? `, insieme a ${hunters.map(h => heroName(h.hero)).join(', ')}` : ''}.`;
    },
  },
  {
    id: 'leva', name: 'Chiamata alle armi', weight: 4,
    when(c) {
      const list = c.armies.filter(x => x.general && x.status === 'ready' && c.menOf(x) < c.generalTarget(x.general) - 30);
      return list.length ? { g: pick(c, list) } : null;
    },
    run(c, { g }) {
      const n = c.reinforceGeneral(g, Math.round(40 * scale(c)));
      for (const city of c.realmCities(g.general)) bolsterGarrison(c, city.id, 2);
      return `${REALMS[g.general].name} chiama alle armi vassalli e milizie: ${n} uomini raggiungono l'esercito di ${heroName(g.hero)} (ora ${c.menOf(g)}) e le guarnigioni si rinforzano.`;
    },
  },
  {
    id: 'dissenteria', name: 'Dissenteria nel campo', weight: 4,
    when(c) {
      const list = liveArmies(c).filter(a => c.menOf(a) >= 150 && !c.friendlyCityAt(a));
      return list.length ? { list } : null;
    },
    run(c, { list }) {
      return `Acqua cattiva e troppi uomini ammassati: la dissenteria colpisce i grandi accampamenti. ${list.map(a => `${who(c, a)} perde ${thin(a.units, 0.08, c.rand)} uomini`).join(', ')}. Le grandi armate stanno meglio al riparo di una città amica.`;
    },
  },
  {
    theatre: 'italia', id: 'veterani', name: 'Veterani d\'Oltralpe', weight: 3,
    when(c) {
      const list = c.armies.filter(a => !a.token && !a.general && !a.sub && a.status !== 'battle' && c.menOf(a) <= 235);
      return list.length ? { a: pick(c, list) } : null;
    },
    run(c, { a }) {
      for (const type of ['cavalleria_pesante', 'spadaccino']) {
        if (c.menOf(a) + fullMen(type) > 250) break;
        a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      }
      return `Una compagnia di veterani tedeschi e borgognoni passa al soldo di ${heroName(a.hero)}: cavalleria pesante e spadaccini rinforzano le sue genti (ora ${c.menOf(a)} uomini).`;
    },
  },
  {
    id: 'sobillatori', name: 'Sobillatori in città', weight: 3,
    when(c) {
      const list = c.map.cities.filter(x => c.owners[x.id] && c.armies.some(a => a.hero === c.owners[x.id] && a.token)
        && garrisonMen(c.garrisons[x.id]) < 40 && !c.garrisons[x.id]?.battle && !c.armyAt(x.col, x.row));
      return list.length ? { city: pick(c, list) } : null;
    },
    run(c, { city }) {
      const hero = c.owners[city.id], back = CITY_REALM_OF(c, city);
      delete c.owners[city.id]; c.cityRealm[city.id] = back;
      c.garrisons[city.id] = c.newGarrison(city, 0.6);
      return `Agenti ${back ? `di ${REALMS[back].name}` : 'dei vecchi consoli'} sobillano ${city.name}, lasciata con una guarnigione troppo esigua: la città caccia gli uomini di ${heroName(hero)} e torna ${back ? `a ${REALMS[back].short}` : 'libera'}. Le signorie vanno presidiate!`;
    },
  },
  // ---------------------------------------------------------------- eventi d'Oltremare
  {
    theatre: 'crociata', id: 'santa_lancia', name: 'La Santa Lancia', weight: 2,
    when: c => c.armies.some(a => armyRealm(a) === 'crociata' && !a.general) && !c.effectOn('pay', e => e.realm === 'crociata') ? {} : null,
    run(c) {
      const list = c.armies.filter(a => armyRealm(a) === 'crociata' && !a.sub && !a.general);
      for (const a of list) a.glory += 10;
      c.addEffect({ type: 'pay', realm: 'crociata', mult: 1.25, until: c.day + 9, name: 'La Santa Lancia', icon: '✠', text: 'La Croce paga il 25% in più.' });
      return `Il provenzale Pietro Bartolomeo scava sotto il pavimento di una chiesa e trova la lancia che trafisse Cristo: l'esercito ritrova il coraggio. +10 gloria a ${list.map(a => heroName(a.hero)).join(', ') || 'chi serve la Croce'} e per 10 giorni la Croce paga il 25% in più.`;
    },
  },
  {
    theatre: 'crociata', id: 'sete', name: 'La sete', weight: 4,
    when(c) {
      if (![5, 6, 7].includes(month(c.day))) return null;
      const list = liveArmies(c).filter(a => ['desert', 'plain', 'hill'].includes(c.map.terrain[a.row * c.map.cols + a.col]) && !c.friendlyCityAt(a) && !c.map.river[a.row * c.map.cols + a.col]);
      return list.length ? { list: list.slice(0, 4) } : null;
    },
    run(c, { list }) {
      return `Il sole d'estate secca i pozzi lungo la strada: muoiono di sete uomini e cavalli. ${list.map(a => `${heroName(a.hero)} perde ${thin(a.units, 0.08, c.rand)} uomini`).join(', ')}.`;
    },
  },
  {
    theatre: 'crociata', id: 'neve_tauro', name: 'Neve sul Tauro', weight: 5,
    when: c => [10, 11, 0, 1, 2].includes(month(c.day)) && !c.effectOn('move', e => e.mountain) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', mountain: 2, hill: 1, until: c.day + 5, name: 'Neve sui monti', icon: '❄️', text: 'Montagne +2, colline +1 al costo di marcia.' });
      return 'La neve chiude i passi del Tauro e dell\'Antitauro: sulla «montagna del diavolo» i cavalli precipitano nei burroni. Per 6 giorni marciare in montagna costa 2 punti in più, in collina 1.';
    },
  },
  {
    theatre: 'crociata', id: 'piogge_inverno', name: 'Piogge d\'inverno', weight: 4,
    when: c => [10, 11, 0, 1, 2].includes(month(c.day)) && !c.effectOn('move', e => e.river) ? {} : null,
    run(c) {
      c.addEffect({ type: 'move', river: 2, until: c.day + 3, name: 'Fiumi in piena', icon: '🌊', text: 'Guadare un fiume costa 2 punti movimento in più.' });
      return 'Le piogge d\'inverno gonfiano l\'Oronte e l\'Eufrate: per 4 giorni i guadi sono difficili (+2 al costo di ogni fiume, la metà sui ponti).';
    },
  },
  {
    theatre: 'crociata', id: 'flotta_genovese', name: 'Navi genovesi', weight: 3,
    when: c => { const list = c.armies.filter(a => !a.sub && !a.general && a.status !== 'battle' && c.menOf(a) <= 240); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'arciere';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      a.gold += 30;
      return `Una squadra di galee genovesi getta l'ancora a San Simeone con legname, viveri e balestrieri: ${heroName(a.hero)} assolda un plotone di arcieri e incassa 30 bisanti dalla vendita del bottino.`;
    },
  },
  {
    theatre: 'crociata', id: 'mercanti_italiani', name: 'Mercanti italiani', weight: 3,
    when: c => ({ a: pick(c, c.armies.filter(x => !x.sub && !x.general)) }),
    run(c, { a }) { a.gold += 60; return `Mercanti di Amalfi e di Pisa anticipano denaro a ${heroName(a.hero)} in cambio di un fondaco nella prossima città conquistata: 60 bisanti in cassa.`; },
  },
  {
    theatre: 'crociata', id: 'turcopoli', name: 'Turcopoli', weight: 2,
    when: c => { const list = liveArmies(c).filter(a => c.menOf(a) <= 240); return list.length ? { a: pick(c, list) } : null; },
    run(c, { a }) {
      const type = 'cavalleria_leggera';
      a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
      return `Arcieri a cavallo nati da padre turco e madre cristiana, i turcopoli, offrono le loro lance a ${heroName(a.hero)}: un plotone di cavalleria leggera in più.`;
    },
  },
  {
    theatre: 'crociata', id: 'carestia_campo', name: 'Fame nell\'accampamento', weight: 3,
    when(c) {
      const list = liveArmies(c).filter(a => !a.general && c.menOf(a) >= 120 && !c.friendlyCityAt(a));
      return list.length ? { a: pick(c, list) } : null;
    },
    run(c, { a }) {
      const n = thin(a.units, 0.06, c.rand);
      return `I foraggiatori tornano a mani vuote: nel campo di ${heroName(a.hero)} si mangiano i cavalli e le suole delle scarpe. ${n} uomini muoiono o disertano.`;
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
  // --- incarichi del signore: obiettivi con premi e penalità
  incarico: {
    weight: 7, cooldown: 4,
    when(c, a) {
      const r = a.service?.realm;
      if (!r || (a.missions?.length ?? 0) >= 2 || a.service.until - c.day < 5) return null;
      const mine = c.armiesOf(a.hero), near = (x, d) => mine.some(m => distance(m, x) <= d);
      const opts = [];
      const cities = c.map.cities.filter(x => cityStance(c, a, x) === 'assault' && cityMaster(c, x.id).realm && near(x, 10) && !a.missions?.some(m => m.target === x.id));
      if (cities.length) {
        const x = pick(c, cities.sort((p, q) => distance(p, a) - distance(q, a)).slice(0, 3));
        opts.push({ kind: 'city', realm: r, target: x.id, name: `prendere ${x.name}`, days: 12, gold: Math.round(conquestPrize(x).gold * 1.5 * scale(c)), glory: 30, penalty: 20 });
      }
      const foes = c.armies.filter(o => o.status !== 'battle' && armyRealm(o) && relation(r, armyRealm(o), c.relations) === 'war' && near(o, 12) && !a.missions?.some(m => m.target === o.id));
      if (foes.length) {
        const o = pick(c, foes);
        opts.push({ kind: 'army', realm: r, target: o.id, name: `sconfiggere ${o.sub ? `il luogotenente ${o.leader}` : heroName(o.hero)}`, days: 10, gold: Math.round((o.general ? 160 : 100) * scale(c)), glory: o.general ? 45 : 30, penalty: 15 });
      }
      const threatened = c.realmCities(r).filter(x => c.armies.some(o => o.status !== 'battle' && heroesHostile(c, a, o) && armyRealm(o) && distance(o, x) <= 5) && !a.missions?.some(m => m.target === x.id));
      if (threatened.length) {
        const x = pick(c, threatened);
        opts.push({ kind: 'defend', realm: r, target: x.id, name: `difendere ${x.name}`, days: 6, gold: Math.round(70 * scale(c)), glory: 20, penalty: 25 });
      }
      return opts.length ? pick(c, opts) : null;
    },
    describe(c, a, m) {
      const R = REALMS[m.realm];
      const what = m.kind === 'city' ? `Prendi ${c.cityById[m.target].name} per ${R.short} entro ${m.days} giorni.`
        : m.kind === 'army' ? `Sconfiggi in battaglia ${m.name.replace('sconfiggere ', '')} entro ${m.days} giorni.`
        : `Il nemico minaccia ${c.cityById[m.target].name}: non deve cadere nei prossimi ${m.days} giorni.`;
      return { icon: '📜', title: `Un incarico da ${R.short}`, text: `Un messo di ${R.ruler} porta un ordine sigillato. ${what}`,
        options: [
          { id: 'accetta', label: `Accetta (+${m.gold} fiorini, +${m.glory} gloria)`, hint: `se fallisci: −${m.penalty} gloria e la paga della condotta cala` },
          { id: 'rifiuta', label: 'Declina con una scusa', hint: '−5 gloria: il signore non dimentica' },
        ] };
    },
    resolve(c, a, m, opt) {
      if (opt === 'accetta' && a.service?.realm === m.realm) {
        c.addMission(a, { ...m, until: c.day + m.days });
        return `${heroName(a.hero)} accetta l'incarico di ${REALMS[m.realm].short}: ${m.name} entro ${m.days} giorni.`;
      }
      glory(a, -5);
      return `${heroName(a.hero)} declina l'incarico di ${REALMS[m.realm].short} (${m.name}).`;
    },
    ai: () => 'rifiuta',
  },
  traditore: {
    weight: 4,
    when(c, a) {
      const list = c.map.cities.filter(x => cityStance(c, a, x) === 'assault' && garrisonMen(c.garrisons[x.id]) >= 20 && !c.garrisons[x.id]?.battle && distance(x, a) <= 4);
      if (!list.length) return null;
      const x = pick(c, list);
      return { city: x.id, price: Math.round((30 + garrisonMen(c.garrisons[x.id]) * 0.6) / 5) * 5 };
    },
    describe(c, a, { city, price }) {
      const C = c.cityById[city];
      return { icon: '🗝️', title: `Un traditore a ${C.name}`, text: `Un mercante di ${C.name}, nemico dei consoli, giura di avvelenare il pozzo della caserma e aprirti una postierla. Chiede ${price} fiorini.`,
        options: [
          { id: 'paga', label: `Paga (−${price} fiorini)`, hint: 'la guarnigione si dimezza; ma potrebbe essere una trappola' },
          { id: 'rifiuta', label: 'Non fidarti', hint: 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, { city, price }, opt) {
      const C = c.cityById[city];
      if (opt !== 'paga' || a.gold < price) return `${heroName(a.hero)} non si fida del traditore di ${C.name}.`;
      gold(a, -price);
      if (c.rand() < 0.2) { bolsterGarrison(c, city, 2); return `Il traditore di ${C.name} era un doppiogiochista: intasca ${price} fiorini e avverte i consoli, che rinforzano le mura.`; }
      const n = thinGarrison(c, city, 0.5);
      return `Il traditore mantiene la parola: a ${C.name} ${n} difensori muoiono o fuggono. La città è più debole: è il momento di assaltarla!`;
    },
    ai: (c, a) => a.gold > 150 && c.rand() < 0.5 ? 'paga' : 'rifiuta',
  },
  protezione: {
    weight: 3,
    when(c, a) {
      const list = c.map.cities.filter(x => cityMaster(c, x.id).free && !c.garrisons[x.id]?.battle && !c.armyAt(x.col, x.row) && distance(x, a) <= 7);
      if (!list.length) return null;
      const x = pick(c, list);
      const foe = c.armies.filter(o => o.general).sort((p, q) => distance(p, x) - distance(q, x))[0];
      return { city: x.id, foe: foe?.general ?? null };
    },
    describe(c, a, { city, foe }) {
      const C = c.cityById[city], F = foe ? REALMS[foe] : null;
      const lord = armyRealm(a);
      return { icon: '🛡️', title: `${C.name} chiede protezione`, text: `I consoli del libero comune di ${C.name}${F ? `, spaventati da ${F.name}` : ''}, offrono le chiavi della città ${lord ? `a ${REALMS[lord].name} per mano tua` : 'a te'} in cambio della tua protezione.`,
        options: [
          { id: 'accetta', label: 'Accetta le chiavi', hint: `${lord ? `la città passa a ${REALMS[lord].short} (premio del signore)` : 'diventa una tua signoria'}${F && foe !== lord ? `; ${F.short} ti dichiara guerra e ti manda contro il suo esercito` : ''}` },
          { id: 'rifiuta', label: 'Declina', hint: 'la città resta libera' },
        ] };
    },
    resolve(c, a, { city, foe }, opt) {
      const C = c.cityById[city];
      if (opt !== 'accetta' || !cityMaster(c, city).free) return `${heroName(a.hero)} declina l'offerta di ${C.name}.`;
      const lord = armyRealm(a);
      if (lord) { c.cityRealm[city] = lord; gold(a, 60); glory(a, 25); } else { c.owners[city] = a.hero; glory(a, 20); }
      bolsterGarrison(c, city, 3);
      let extra = '';
      const g = foe && foe !== lord && c.generalOf(foe);
      if (g && heroesHostile(c, g, a)) { a.feud[foe] = c.day + 20; g.hunt = { id: a.id, until: c.day + 8 }; extra = ` Ma ${REALMS[foe].name} non lo perdona: ${heroName(g.hero)} marcia contro di lui.`; }
      return `${C.name} apre le porte a ${heroName(a.hero)}: ${lord ? `ora è di ${REALMS[lord].short} (+60 fiorini, +25 gloria)` : 'ora è una sua signoria (+20 gloria)'}.${extra}`;
    },
    ai: () => 'rifiuta',
  },
  ostaggi: {
    describe(c, a, { foeHero, gold: g }) {
      return { icon: '⛓️', title: 'Prigionieri illustri', text: `Tra i prigionieri ci sono cavalieri e parenti di ${heroName(foeHero)}. Le loro famiglie offrono ${g} fiorini di riscatto.`,
        options: [
          { id: 'riscatto', label: `Chiedi il riscatto (+${g} fiorini)`, hint: 'l\'uso della guerra' },
          { id: 'arruola', label: 'Arruola i soldati catturati', hint: 'un plotone di fanteria in più; −5 gloria' },
          { id: 'libera', label: 'Liberali senza riscatto', hint: '+15 gloria: un gesto cavalleresco' },
        ] };
    },
    resolve(c, a, { foeHero, gold: g }, opt, { late } = {}) {
      if (opt === 'riscatto' && !late) { gold(a, g); return `${heroName(a.hero)} incassa ${g} fiorini di riscatto per i prigionieri di ${heroName(foeHero)}.`; }
      if (opt === 'arruola' && !late && c.menOf(a) <= 240) {
        glory(a, -5);
        const type = 'fanteria_leggera';
        a.units.push({ id: `${a.id ?? a.hero}-${a.nextUnit++}`, type, men: Array(fullMen(type)).fill(maxHp(type, a.hero)) });
        return `I prigionieri di ${heroName(foeHero)} cambiano bandiera e si arruolano con ${heroName(a.hero)} (−5 gloria).`;
      }
      glory(a, 15); a.deeds.spared++;
      return `${heroName(a.hero)} libera i prigionieri di ${heroName(foeHero)} senza riscatto: le corti ne cantano la cortesia (+15 gloria).`;
    },
    ai: () => 'riscatto',
  },
  spia: {
    weight: 3,
    when: (c, a) => a.status === 'ready' ? { foe: pick(c, c.armies.filter(o => o.general) ?? [])?.general ?? null } : null,
    describe(c, a, { foe }) {
      return { icon: '🕵️', title: 'Una spia nel campo', text: `Le sentinelle catturano un uomo che contava le tende${foe ? `: porta il sigillo di ${REALMS[foe].name}` : ''}.`,
        options: [
          { id: 'interroga', label: 'Fallo interrogare', hint: 'scopri i piani del nemico: una carta bonus per la prossima battaglia; −5 gloria' },
          { id: 'doppio', label: 'Rimandalo con notizie false', hint: '60%: il nemico perde tempo e uomini; altrimenti nulla' },
          { id: 'libera', label: 'Lascialo andare', hint: 'nessuna conseguenza' },
        ] };
    },
    resolve(c, a, { foe }, opt, { late } = {}) {
      if (late || opt === 'libera') return `${heroName(a.hero)} lascia andare la spia.`;
      if (opt === 'interroga') {
        glory(a, -5); a.deeds.harsh++;
        const card = c.giveCard(a, 'dalla confessione della spia');
        if (!card) { gold(a, 30); return `La spia confessa sotto tortura; ${heroName(a.hero)} vende i suoi segreti per 30 fiorini (−5 gloria).`; }
        return `La spia confessa sotto tortura: ${heroName(a.hero)} conosce i piani del nemico (una carta bonus, −5 gloria).`;
      }
      const g = foe && c.generalOf(foe);
      if (g && g.status === 'ready' && c.rand() < 0.6) {
        const n = thin(g.units, 0.1, c.rand); g.hunt = null; g.mp = 0;
        return `La spia porta a ${heroName(g.hero)} notizie false: l'esercito di ${REALMS[foe].short} marcia a vuoto per le paludi e perde ${n} uomini.`;
      }
      return 'La spia non abbocca e sparisce nella notte.';
    },
    ai: () => 'libera',
  },
  ammutinamento: {
    weight: 8, cooldown: 6,
    when(c, a) {
      if (daysToPay(c.day) > 1) return null;
      const due = c.armiesOf(a.hero).reduce((n, x) => n + c.wageOf(x), 0);
      return a.gold < due ? { due } : null;
    },
    describe(c, a, { due }) {
      return { icon: '🔥', title: 'Aria di ammutinamento', text: `Si avvicina il giorno di paga: servono ${due} fiorini e in cassa ne hai ${a.gold}. I caporali rumoreggiano davanti alla tua tenda.`,
        options: [
          { id: 'razzia', label: 'Lasciali razziare le campagne', hint: '+60 fiorini, −15 gloria; i contadini se ne ricorderanno' },
          { id: 'discorso', label: 'Parla ai soldati', hint: 'con molta gloria li convinci ad aspettare; altrimenti qualcuno se ne va' },
          { id: 'nulla', label: 'Non fare nulla', hint: 'alcuni se ne vanno subito' },
        ] };
    },
    resolve(c, a, p, opt, { late } = {}) {
      if (opt === 'razzia' && !late) { gold(a, 60); glory(a, -15); a.deeds.harsh++; return `Le genti di ${heroName(a.hero)} razziano i villaggi per pagarsi da sé: 60 fiorini, ma nessuno lo dimenticherà (−15 gloria).`; }
      if (opt === 'discorso' && !late && c.rand() < Math.min(0.85, 0.3 + a.glory / 400)) { glory(a, 5); return `${heroName(a.hero)} parla ai soldati con la voce del capitano: restano fedeli e aspetteranno la paga (+5 gloria).`; }
      const n = c.armiesOf(a.hero).reduce((k, x) => k + thin(x.units, 0.07, c.rand), 0);
      return `I soldati di ${heroName(a.hero)} non si fidano più: ${n} disertano prima della paga.`;
    },
    ai: () => 'razzia',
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
  current = c;
  const here = ev => (ev.theatre ?? c.theatre ?? 'italia') === (c.theatre ?? 'italia');
  const out = [];
  const note = (ev, text) => { if (!text) return; c.addLog(`${ev.name}. ${text}`, 'event'); out.push({ id: ev.id, name: ev.name, text, day: c.day }); };
  for (const ev of HISTORIC) {
    if (!here(ev) || c.flags[ev.id] || c.day < ev.day) continue;
    c.flags[ev.id] = true;
    note(ev, ev.run(c));
  }
  // conseguenze delle proprie azioni e scelte per i condottieri
  c.seen ??= {};
  const fresh = (key, days) => !(c.seen[key] > c.day - days);
  for (const a of c.armies.filter(x => !x.sub && !x.general)) {
    for (const ev of REPUTATION) {
      if (c.rand() >= ev.chance || !fresh(`${a.hero}:${ev.id}`, 10)) continue;
      const ctx = ev.when(c, a);
      if (ctx) { c.seen[`${a.hero}:${ev.id}`] = c.day; const text = ev.run(c, a, ctx); c.addLog(text, 'event'); out.push({ id: ev.id, text, day: c.day, hero: a.hero }); break; }
    }
    if (a.status === 'battle') continue;
    // chi serve un potere riceve spesso incarichi dal suo signore
    if (a.token && a.service && !a.missions?.length && fresh(`${a.hero}:incarico`, CHOICES.incarico.cooldown) && c.rand() < 0.3) {
      const ctx = CHOICES.incarico.when(c, a);
      if (ctx) { c.seen[`${a.hero}:incarico`] = c.day; c.addDecision(a, 'incarico', ctx); continue; }
    }
    if (c.rand() >= (a.token ? CHOICE_CHANCE : 0.1)) continue;
    // la stessa scelta non si ripresenta prima di qualche giorno
    const opts = Object.entries(CHOICES).filter(([k, d]) => d.when && fresh(`${a.hero}:${k}`, d.cooldown ?? 12))
      .map(([k, d]) => ({ k, d, ctx: d.when(c, a) })).filter(x => x.ctx);
    let roll = c.rand() * opts.reduce((n, x) => n + x.d.weight, 0);
    for (const x of opts) { roll -= x.d.weight; if (roll < 0) { c.seen[`${a.hero}:${x.k}`] = c.day; c.addDecision(a, x.k, x.ctx); break; } }
  }
  if (out.some(e => !e.hero) || c.rand() >= DAILY_EVENT_CHANCE) return out;
  // un evento già accaduto non torna per un paio di settimane
  const options = RANDOM_EVENTS.filter(ev => here(ev) && fresh(ev.id, 15)).map(ev => ({ ev, ctx: ev.when(c) })).filter(x => x.ctx);
  let roll = c.rand() * options.reduce((n, x) => n + x.ev.weight, 0);
  for (const { ev, ctx } of options) {
    roll -= ev.weight;
    if (roll < 0) { c.seen[ev.id] = c.day; note(ev, ev.run(c, ctx)); break; }
  }
  return out;
}
