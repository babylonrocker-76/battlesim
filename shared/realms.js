// ============================================================================
//  REGNI E POTERI dell'Italia settentrionale nel 1176 (vigilia di Legnano)
// ----------------------------------------------------------------------------
//  Ogni città/castello appartiene all'inizio a un potere documentato. I poteri
//  sono in guerra o alleati tra loro; i condottieri possono servirli a condotta
//  (fiorini e gloria) oppure restare indipendenti e conquistare per sé.
//  Semplificazioni: alcune appartenenze erano fluide (Cremona passò all'imperatore
//  proprio nel 1176; Asti oscillava tra il marchese e il comune).
// ============================================================================
import { neighbors } from './hex.js';

export const REALMS = {
  impero:     { name: 'Sacro Romano Impero', short: 'Impero', ruler: 'Federico I Barbarossa', color: '#e3b51c', ink: '#2a2000', emblem: '🦅',
                note: 'L\'imperatore è sceso in Italia per piegare i comuni ribelli.' },
  lega:       { name: 'Lega Lombarda', short: 'Lega', ruler: 'i consoli di Milano e delle città alleate', color: '#c0392b', ink: '#fff', emblem: '✚',
                note: 'Giurata a Pontida nel 1167 contro il Barbarossa.' },
  venezia:    { name: 'Repubblica di Venezia', short: 'Venezia', ruler: 'il doge Sebastiano Ziani', color: '#9b2d6f', ink: '#fff', emblem: '🦁',
                note: 'Sostiene la Lega e il papa, ma pensa ai suoi commerci.' },
  chiesa:     { name: 'Stato della Chiesa', short: 'Chiesa', ruler: 'papa Alessandro III', color: '#f2f2f2', ink: '#5a1a1a', emblem: '⚷',
                note: 'Il papa scomunicò il Barbarossa e benedisse la Lega.' },
  monferrato: { name: 'Marchesato del Monferrato', short: 'Monferrato', ruler: 'il marchese Guglielmo V il Vecchio', color: '#3a7bd5', ink: '#fff', emblem: '✦',
                note: 'Fedele alleato dell\'imperatore.' },
  savoia:     { name: 'Contea di Savoia', short: 'Savoia', ruler: 'il conte Umberto III il Santo', color: '#2e86c1', ink: '#fff', emblem: '✠',
                note: 'Nemico del Barbarossa, che gli tolse Torino.' },
  genova:     { name: 'Repubblica di Genova', short: 'Genova', ruler: 'i consoli del comune', color: '#d35400', ink: '#fff', emblem: '⚓',
                note: 'Rivale di Pisa per il dominio del Tirreno.' },
  pisa:       { name: 'Repubblica di Pisa', short: 'Pisa', ruler: 'i consoli del comune', color: '#16a085', ink: '#fff', emblem: '✙',
                note: 'Potenza marinara, fedele all\'impero.' },
  firenze:    { name: 'Comune di Firenze', short: 'Firenze', ruler: 'i consoli del comune', color: '#8e44ad', ink: '#fff', emblem: '⚜',
                note: 'In ascesa, alleato di Pisa contro Lucca.' },
  sicilia:    { name: 'Regno di Sicilia', short: 'Sicilia', ruler: 're Guglielmo II il Buono', color: '#34495e', ink: '#f7dc6f', emblem: '♔',
                note: 'Il regno normanno del Sud, da Palermo all\'Abruzzo: ricco, alleato del papa e della Lega contro l\'imperatore.' },
  roma:       { name: 'Comune di Roma', short: 'Roma', ruler: 'il Senato romano', color: '#7b241c', ink: '#f5d76e', emblem: '✪',
                note: 'Il Senato del Campidoglio non accoglie il papa in città: Alessandro III siede ad Anagni.' },
  lucca:      { name: 'Comune di Lucca', short: 'Lucca', ruler: 'i consoli del comune', color: '#27ae60', ink: '#fff', emblem: '◆',
                note: 'Antica capitale della Tuscia, alleata di Genova.' },
};

// ---------------------------------------------------------------- prima crociata (1097)
// Il giocatore è un principe crociato: può servire l'Esercito della Croce, l'imperatore
// di Bisanzio, i principi armeni, perfino un emiro, oppure prendersi terre per sé.
// Semplificazioni: la Siria era un mosaico di signorie (Homs, Shaizar, i Banu Munqidh)
// raccolte qui sotto Aleppo; Gerusalemme è degli Artuqidi, vassalli di Damasco, finché
// i Fatimidi non la prendono (evento storico).
const CRUSADE_REALMS = {
  crociata:   { name: 'Esercito della Croce', short: 'Crociati', ruler: 'il legato pontificio Ademaro di Monteil', color: '#ecebe4', ink: '#a01d1d', emblem: '✠',
                note: 'I pellegrini armati partiti alla chiamata di papa Urbano II a Clermont: la meta è Gerusalemme.' },
  bisanzio:   { name: 'Impero bizantino', short: 'Bisanzio', ruler: 'l\'imperatore Alessio I Comneno', color: '#7d3c98', ink: '#f7dc6f', emblem: '☩',
                note: 'Ha chiamato in aiuto l\'Occidente e pretende dai principi il giuramento di restituirgli le terre perdute.' },
  rum:        { name: 'Sultanato di Rum', short: 'Rum', ruler: 'il sultano Kilij Arslan I', color: '#1e8449', ink: '#fff', emblem: '☾',
                note: 'I Turchi selgiuchidi d\'Anatolia, con capitale a Nicea.' },
  danishmend: { name: 'Emirato danishmendide', short: 'Danishmendidi', ruler: 'l\'emiro Malik Ghazi Gümüshtigin', color: '#9a7d0a', ink: '#fff', emblem: '✶',
                note: 'Signori turchi della Cappadocia e del Ponto, rivali del sultano di Rum.' },
  armeni:     { name: 'Principati armeni', short: 'Armeni', ruler: 'Costantino il Rubenide e Thoros di Edessa', color: '#a93226', ink: '#fdebd0', emblem: '✙',
                note: 'Cristiani tra i Turchi: nelle montagne della Cilicia e oltre l\'Eufrate attendono i crociati come liberatori.' },
  antiochia:  { name: 'Emirato di Antiochia', short: 'Antiochia', ruler: 'l\'emiro Yaghi-Siyan', color: '#5d6d7e', ink: '#fff', emblem: '☪',
                note: 'La grande città dalle quattrocento torri, nelle mani di un emiro turco.' },
  aleppo:     { name: 'Selgiuchidi di Aleppo', short: 'Aleppo', ruler: 'il malik Ridwan', color: '#ca6f1e', ink: '#fff', emblem: '✷',
                note: 'Ridwan regna su Aleppo e sugli emiri della valle dell\'Oronte; è in guerra col fratello Duqaq.' },
  damasco:    { name: 'Selgiuchidi di Damasco', short: 'Damasco', ruler: 'il malik Duqaq', color: '#117a65', ink: '#fff', emblem: '✵',
                note: 'Duqaq e l\'atabeg Toghtekin; i loro vassalli artuqidi tengono Gerusalemme.' },
  mosul:      { name: 'Atabeg di Mosul', short: 'Mosul', ruler: 'l\'atabeg Kerbogha', color: '#2c3e50', ink: '#f0d27a', emblem: '❂',
                note: 'Il signore della Jazira: può radunare il più grande esercito dell\'Oriente turco.' },
  tripoli:    { name: 'Emirato di Tripoli', short: 'Tripoli', ruler: 'il qadi Fakhr al-Mulk ibn Ammar', color: '#2e86c1', ink: '#fff', emblem: '✧',
                note: 'Ricca città di dotti e mercanti: preferisce pagare che combattere.' },
  fatimidi:   { name: 'Califfato fatimide', short: 'Fatimidi', ruler: 'il visir al-Afdal Shahanshah', color: '#d4ac0d', ink: '#1a1200', emblem: '✺',
                note: 'Il califfato sciita del Cairo, nemico dei Turchi sunniti: tiene la costa della Palestina.' },
};
for (const [id, r] of Object.entries(CRUSADE_REALMS)) REALMS[id] = { ...r, theatre: 'crociata' };
export const REALM_IDS = Object.keys(REALMS);
export const realmsOf = theatre => REALM_IDS.filter(r => (REALMS[r].theatre ?? 'italia') === theatre);

// appartenenza iniziale di città, castelli e fortezze
export const CITY_REALM = {
  pavia: 'impero', como: 'impero', cremona: 'impero', seprio: 'impero', trezzo: 'impero', garda: 'impero',
  monselice: 'impero', canossa: 'impero', pontremoli: 'impero',
  milano: 'lega', lodi: 'lega', bergamo: 'lega', brescia: 'lega', mantova: 'lega', verona: 'lega', vicenza: 'lega',
  padova: 'lega', treviso: 'lega', piacenza: 'lega', parma: 'lega', reggio: 'lega', modena: 'lega', bologna: 'lega',
  ferrara: 'lega', novara: 'lega', vercelli: 'lega', alessandria: 'lega', bardi: 'lega', castell_arquato: 'lega',
  vignola: 'lega', soave: 'lega', bassano: 'lega', castel_san_pietro: 'lega',
  venezia: 'venezia',
  ravenna: 'chiesa', imola: 'chiesa', rimini: 'chiesa', san_leo: 'chiesa', montefeltro: 'chiesa',
  asti: 'monferrato',
  torino: 'savoia', ivrea: 'savoia',
  genova: 'genova', gavi: 'genova',
  pisa: 'pisa', lerici: 'pisa',
  firenze: 'firenze', rocca_san_casciano: 'firenze',
  lucca: 'lucca',
  // Italia centrale: ducato di Spoleto e Siena con l'imperatore, il Patrimonio di San Pietro col papa
  siena: 'impero', foligno: 'impero', spoleto: 'impero', tuscolo: 'impero',
  orvieto: 'chiesa', viterbo: 'chiesa', tivoli: 'chiesa', anagni: 'chiesa', terracina: 'chiesa', benevento: 'chiesa',
  roma: 'roma',
  // Regno di Sicilia
  civitella: 'sicilia', chieti: 'sicilia', sulmona: 'sicilia', montecassino: 'sicilia', gaeta: 'sicilia', capua: 'sicilia', napoli: 'sicilia',
  amalfi: 'sicilia', salerno: 'sicilia', melfi: 'sicilia', foggia: 'sicilia', trani: 'sicilia', bari: 'sicilia', matera: 'sicilia',
  taranto: 'sicilia', brindisi: 'sicilia', lecce: 'sicilia', otranto: 'sicilia', rossano: 'sicilia', cosenza: 'sicilia',
  catanzaro: 'sicilia', reggio_calabria: 'sicilia', messina: 'sicilia', catania: 'sicilia', siracusa: 'sicilia',
  castrogiovanni: 'sicilia', agrigento: 'sicilia', palermo: 'sicilia', cefalu: 'sicilia', trapani: 'sicilia',
  // comuni liberi: Arezzo, Perugia, Grosseto, Sovana, Ancona (alleata di Bisanzio), Fermo, Ascoli

  // ---------------------------------------------------------------- prima crociata
  civetot: 'crociata', pelecano: 'crociata',
  costantinopoli: 'bisanzio', adrianopoli: 'bisanzio', rodosto: 'bisanzio', selimbria: 'bisanzio', nicomedia: 'bisanzio',
  heraclea_pontica: 'bisanzio', cizico: 'bisanzio', abido: 'bisanzio', attalia: 'bisanzio', trebisonda: 'bisanzio', seleucia: 'bisanzio',
  nicea: 'rum', prusa: 'rum', pergamo: 'rum', smirne: 'rum', efeso: 'rum', sardi: 'rum', filadelfia: 'rum', laodicea: 'rum', dorileo: 'rum',
  cotieo: 'rum', amorio: 'rum', filomelio: 'rum', iconio: 'rum', eraclea: 'rum', archelaide: 'rum', ancira: 'rum', tarso: 'rum', adana: 'rum', mamistra: 'rum',
  gangra: 'danishmend', castamone: 'danishmend', sinope: 'danishmend', amiso: 'danishmend', amasea: 'danishmend', neocesarea: 'danishmend',
  sebastea: 'danishmend', cesarea: 'danishmend',
  melitene: 'armeni', coxon: 'armeni', marash: 'armeni', lampron: 'armeni', sis: 'armeni', vahka: 'armeni', edessa: 'armeni', turbessel: 'armeni', bira: 'armeni',
  samosata: 'mosul', harran: 'mosul', raqqa: 'mosul', qalat_jabar: 'mosul', amida: 'mosul', mardin: 'mosul',
  antiochia: 'antiochia', san_simeone: 'antiochia', alessandretta: 'antiochia', artah: 'antiochia', latakia: 'antiochia',
  aleppo: 'aleppo', azaz: 'aleppo', atharib: 'aleppo', maarat: 'aleppo', apamea: 'aleppo', shaizar: 'aleppo', hama: 'aleppo', homs: 'aleppo', krak: 'aleppo',
  jableh: 'tripoli', tortosa: 'tripoli', arqa: 'tripoli', tripoli: 'tripoli',
  damasco: 'damasco', baalbek: 'damasco', banias: 'damasco', bosra: 'damasco', tiberiade: 'damasco', nablus: 'damasco', gerusalemme: 'damasco', hebron: 'damasco',
  beirut: 'fatimidi', sidone: 'fatimidi', tiro: 'fatimidi', acri: 'fatimidi', cesarea_marittima: 'fatimidi', arsuf: 'fatimidi', giaffa: 'fatimidi', ramla: 'fatimidi',
  ascalona: 'fatimidi', gaza: 'fatimidi', el_arish: 'fatimidi', farama: 'fatimidi', damietta: 'fatimidi', alessandria: 'fatimidi', bilbeis: 'fatimidi', il_cairo: 'fatimidi',
};

// guerre e alleanze del 1176 (simmetriche)
const WARS = [
  ['impero', 'lega'], ['impero', 'venezia'], ['impero', 'chiesa'], ['impero', 'savoia'],
  ['lega', 'monferrato'], ['monferrato', 'savoia'], ['pisa', 'genova'], ['pisa', 'lucca'], ['lucca', 'firenze'],
  ['impero', 'sicilia'], ['chiesa', 'roma'],
  // prima crociata
  ['crociata', 'rum'], ['crociata', 'danishmend'], ['crociata', 'antiochia'], ['crociata', 'aleppo'], ['crociata', 'damasco'], ['crociata', 'mosul'],
  ['bisanzio', 'rum'], ['bisanzio', 'danishmend'], ['armeni', 'rum'], ['armeni', 'danishmend'], ['armeni', 'mosul'], ['armeni', 'antiochia'],
  ['rum', 'danishmend'], ['aleppo', 'damasco'], ['fatimidi', 'damasco'], ['fatimidi', 'aleppo'],
];
const ALLIANCES = [
  ['lega', 'venezia'], ['lega', 'chiesa'], ['venezia', 'chiesa'], ['impero', 'pisa'], ['impero', 'monferrato'],
  ['genova', 'lucca'], ['pisa', 'firenze'],
  ['sicilia', 'chiesa'], ['sicilia', 'lega'], ['sicilia', 'venezia'],
  // prima crociata
  ['crociata', 'bisanzio'], ['crociata', 'armeni'], ['bisanzio', 'armeni'], ['antiochia', 'aleppo'], ['mosul', 'antiochia'], ['mosul', 'damasco'],
];
const pairKey = (a, b) => [a, b].sort().join('|');
export const INITIAL_RELATIONS = Object.fromEntries([
  ...WARS.map(([a, b]) => [pairKey(a, b), 'war']),
  ...ALLIANCES.map(([a, b]) => [pairKey(a, b), 'ally']),
]);
// relations: mappa corrente (può cambiare con gli eventi: tregue, paci)
export function relation(a, b, relations = INITIAL_RELATIONS) {
  if (!a || !b) return 'peace';
  if (a === b) return 'self';
  return relations[pairKey(a, b)] ?? 'peace';
}
export { pairKey };
export const enemiesOf = (r, relations = INITIAL_RELATIONS) => REALM_IDS.filter(x => relation(r, x, relations) === 'war');
export const alliesOf = (r, relations = INITIAL_RELATIONS) => REALM_IDS.filter(x => relation(r, x, relations) === 'ally');

// Territorio: ogni esagono di terra va alla città più vicina via terra (entro 7 esagoni).
// Restituisce un array (indice esagono) -> indice della città, oppure -1 (terra di nessuno, mare).
let cachedTerr = null;
export function cityTerritory(map) {
  if (cachedTerr?.map === map) return cachedTerr.terr;
  const N = map.cols * map.rows, terr = new Int16Array(N).fill(-1), dist = new Int16Array(N).fill(999);
  const blocked = t => t === 'sea' || t === 'lake' || t === 'peak';
  let frontier = [];
  map.cities.forEach((c, k) => { const i = c.row * map.cols + c.col; terr[i] = k; dist[i] = 0; frontier.push(i); });
  for (let d = 1; d <= 7 && frontier.length; d++) {
    const next = [];
    for (const i of frontier) {
      const c = i % map.cols, r = (i - c) / map.cols;
      for (const n of neighbors(c, r, map.cols, map.rows)) {
        const j = n.row * map.cols + n.col;
        if (dist[j] <= d || blocked(map.terrain[j])) continue;
        // le città grandi si estendono un po' di più
        const owner = map.cities[terr[i]];
        if (d > 3 + owner.size + (owner.kind === 'city' ? 1 : 0)) continue;
        dist[j] = d; terr[j] = terr[i]; next.push(j);
      }
    }
    frontier = next;
  }
  cachedTerr = { map, terr };
  return terr;
}
