// ============================================================================
//  CARTE EROE — capitani di ventura italiani
// ----------------------------------------------------------------------------
//  Ogni giocatore sceglie un eroe: l'eroe È il comandante del suo esercito.
//  - stats  : sostituiscono quelle del comandante generico
//  - passive: bonus sempre attivo (applicato da heroAttackMods/heroDefenseMods,
//             heroMoveBonus, heroRangeBonus, heroTerrainCost, auraFor)
//  - active : abilità speciale, utilizzabile UNA volta per battaglia
//  Licenza storica: i condottieri sono di XIV–XVI secolo, usati come eroi
//  "leggendari" in un'ambientazione XII secolo. Valori di gioco PROVVISORI.
// ============================================================================
import { distance } from './hex.js';
import { siegeAttackMods, siegeDefenseMods } from './siege.js';
import { REALMS } from './realms.js';

const CAVALRY = ['cavalleria_leggera', 'cavalleria_pesante', 'comandante'];
const HEAVY_INF = ['picchiere', 'spadaccino'];

export const HEROES = {
  bande_nere: {
    id: 'bande_nere',
    name: 'Giovanni dalle Bande Nere',
    epithet: 'Il Gran Diavolo',
    years: '1498 – 1526',
    company: 'Le Bande Nere',
    motto: '«Chi mi ama mi segua.»',
    palette: { bg1: '#1a1a1d', bg2: '#3b3b42', accent: '#d4af37', glow: '#ff5a3a' },
    rarity: 'Leggendario',
    stats: { armorClass: 14, damage: '1d8+2', hp: 12, move: 7 },
    passive: {
      name: 'Cavalleria leggera moderna',
      text: 'La cavalleria leggera ha +1 movimento e +1 all\'attacco.',
    },
    active: {
      name: 'Carica delle Bande Nere',
      text: 'In questa battaglia tutta la tua cavalleria ha +3 al colpire.',
    },
    lore: 'Figlio di Caterina Sforza, l\'ultimo grande condottiero italiano. Alla morte di papa Leone X listò a lutto le insegne: da allora le sue compagnie furono le Bande Nere.',
  },
  colleoni: {
    id: 'colleoni',
    name: 'Bartolomeo Colleoni',
    epithet: 'Capitano Generale della Serenissima',
    years: '1400 – 1475',
    company: 'Repubblica di Venezia',
    motto: '«Bisogna essere leoni, non volpi.»',
    palette: { bg1: '#3a0d12', bg2: '#7a1a22', accent: '#e8c766', glow: '#ffd27a' },
    rarity: 'Leggendario',
    stats: { armorClass: 16, damage: '1d8+1', hp: 12, move: 5 },
    passive: {
      name: 'Disciplina veneziana',
      text: 'Picchieri e spadaccini a 2 esagoni o meno dal comandante hanno +2 CA.',
    },
    active: {
      name: 'Bombarde da campo',
      text: 'Prima dello scontro ogni plotone nemico entro 6 esagoni dal comandante subisce 4 tiri d20+3 (danno 1d8).',
    },
    lore: 'Tra i primi a portare l\'artiglieria in campo aperto. Venezia gli dedicò il celebre monumento equestre del Verrocchio.',
  },
  acuto: {
    id: 'acuto',
    name: 'Giovanni Acuto',
    epithet: 'John Hawkwood, l\'Inglese',
    years: '1323 – 1394',
    company: 'La Compagnia Bianca',
    motto: '«Che Dio ti tolga la tua elemosina.»',
    palette: { bg1: '#0f2a1e', bg2: '#24543c', accent: '#e6d7a3', glow: '#a8f0c0' },
    rarity: 'Leggendario',
    stats: { armorClass: 15, damage: '1d8+1', hp: 12, move: 5 },
    passive: {
      name: 'Arcieri inglesi',
      text: 'Gli arcieri hanno +1 gittata e +1 all\'attacco.',
    },
    active: {
      name: 'Imboscata nel bosco',
      text: 'In questa battaglia i tuoi arcieri hanno +2 al colpire e i plotoni nel bosco +3 al colpire e +2 CA.',
    },
    lore: 'Veterano della Guerra dei Cent\'anni, guidò la Compagnia Bianca e servì Firenze, che lo onorò con l\'affresco di Paolo Uccello in Santa Maria del Fiore.',
  },
  sforza: {
    id: 'sforza',
    name: 'Francesco Sforza',
    epithet: 'Lo Stratega, Duca di Milano',
    years: '1401 – 1466',
    company: 'Scuola sforzesca',
    motto: '«Mérito e fortuna.»',
    palette: { bg1: '#0e1f3d', bg2: '#23407a', accent: '#f0d27a', glow: '#8ab4ff' },
    rarity: 'Leggendario',
    stats: { armorClass: 15, damage: '1d8+1', hp: 12, move: 5 },
    passive: {
      name: 'Comando superiore',
      text: 'L\'aura del comandante vale +2 e si estende a 2 esagoni.',
    },
    active: {
      name: 'Rinforzi di riserva',
      text: 'Rinforzi freschi: in questa battaglia tutti i tuoi plotoni hanno +1 al colpire, e peschi 2 carte bonus.',
    },
    lore: 'Da capitano di ventura a duca di Milano: maestro di manovra, vinse più con la strategia che con la forza.',
  },
  gattamelata: {
    id: 'gattamelata',
    name: 'Erasmo da Narni',
    epithet: 'detto il Gattamelata',
    years: '1370 – 1443',
    company: 'Repubblica di Venezia',
    motto: '«Galeas per montes.»',
    palette: { bg1: '#2e1d0b', bg2: '#6b4519', accent: '#f2c46b', glow: '#ffcf70' },
    rarity: 'Leggendario',
    stats: { armorClass: 15, damage: '1d8+1', hp: 12, move: 6 },
    passive: {
      name: 'Marce impossibili',
      text: 'Bosco, palude, collina e guado costano 1 punto movimento in meno ai tuoi plotoni.',
    },
    active: {
      name: 'Galeas per montes',
      text: 'Manovra a sorpresa: +3 all\'iniziativa e +1 CA a tutti i tuoi plotoni in questa battaglia.',
    },
    lore: 'Astuto e prudente, fece trasportare una flotta via terra fino al lago di Garda. Donatello lo ritrasse a cavallo a Padova.',
  },
  braccio: {
    id: 'braccio',
    name: 'Braccio da Montone',
    epithet: 'Il Fortebraccio',
    years: '1368 – 1424',
    company: 'Scuola braccesca',
    motto: '«Chi non osa non vince.»',
    palette: { bg1: '#1d1206', bg2: '#5a3a12', accent: '#e8b84a', glow: '#ff9d3a' },
    rarity: 'Leggendario',
    stats: { armorClass: 15, damage: '1d8+2', hp: 12, move: 5 },
    passive: {
      name: 'Assalto braccesco',
      text: 'Spadaccini e fanteria leggera hanno +1 all\'attacco.',
    },
    active: {
      name: 'Squadre a rotazione',
      text: 'Squadre fresche entrano in linea a turno: in questa battaglia tutti i tuoi plotoni hanno +1 al colpire e +1 movimento.',
    },
    lore: 'Perugino, signore di mezza Italia centrale: inventò il combattimento a squadre che si danno il cambio, rivale eterno degli Sforza.',
  },
  alberico: {
    id: 'alberico',
    name: 'Alberico da Barbiano',
    epithet: 'Gran Conestabile del Regno',
    years: '1348 – 1409',
    company: 'Compagnia di San Giorgio',
    motto: '«Liberata l\'Italia dai barbari.»',
    palette: { bg1: '#2a0a0a', bg2: '#6e1414', accent: '#f2f2f2', glow: '#ff6a6a' },
    rarity: 'Leggendario',
    stats: { armorClass: 16, damage: '1d8+1', hp: 12, move: 5 },
    passive: {
      name: 'Lancia italiana',
      text: 'La cavalleria pesante ha +1 CA e +1 all\'attacco.',
    },
    active: {
      name: 'Carica di San Giorgio',
      text: 'In questa battaglia tutta la tua cavalleria ha +3 al colpire e +2 movimento.',
    },
    lore: 'Romagnolo, fondò la prima grande compagnia di soli italiani e sconfisse i bretoni a Marino nel 1379. Servì il Regno di Napoli come gran conestabile.',
  },
  federico: {
    id: 'federico',
    name: 'Federico da Montefeltro',
    epithet: 'Il Duca di Urbino',
    years: '1422 – 1482',
    company: 'Signoria di Urbino',
    motto: '«Ich bin.»',
    palette: { bg1: '#0c1a33', bg2: '#1f3f73', accent: '#e9c46a', glow: '#9cc4ff' },
    rarity: 'Leggendario',
    stats: { armorClass: 16, damage: '1d8+1', hp: 12, move: 5 },
    passive: {
      name: 'Prudenza del capitano',
      text: 'I plotoni a 1 esagono dal comandante hanno +1 CA.',
    },
    active: {
      name: 'Mai sconfitto',
      text: 'Manovra studiata a tavolino: +3 all\'iniziativa e +1 CA a tutti i tuoi plotoni in questa battaglia.',
    },
    lore: 'Il condottiero umanista: non perse quasi mai una battaglia e con i guadagni della guerra costruì il palazzo di Urbino e la sua biblioteca.',
  },
  piccinino: {
    id: 'piccinino',
    name: 'Niccolò Piccinino',
    epithet: 'Il piccolo grande capitano',
    years: '1386 – 1444',
    company: 'Scuola braccesca',
    motto: '«Piccolo di corpo, grande d\'animo.»',
    palette: { bg1: '#0f2414', bg2: '#2c5a2a', accent: '#f0d27a', glow: '#b8f07a' },
    rarity: 'Leggendario',
    stats: { armorClass: 15, damage: '1d8+1', hp: 11, move: 6 },
    passive: {
      name: 'Audacia',
      text: 'Fanteria leggera e arcieri hanno +1 movimento.',
    },
    active: {
      name: 'Colpo di mano',
      text: 'In questa battaglia i tuoi arcieri hanno +2 al colpire, i plotoni nel bosco +3 al colpire e +2 CA, e il primo scontro +1.',
    },
    lore: 'Allievo di Braccio, minuto e zoppo, servì i Visconti per vent\'anni: famoso per le sue marce fulminee e i colpi di mano.',
  },
};

// ---------------------------------------------------------------- principi della prima crociata
// Eroi della campagna di Terrasanta. Ogni principe usa le regole di gioco (kit) di un
// condottiero italiano, con nomi, motti e storie propri.
const CRUSADERS = {
  goffredo: {
    kit: 'sforza', name: 'Goffredo di Buglione', epithet: 'Duca della Bassa Lorena', years: '1060 – 1100', company: 'Lorenesi e Fiamminghi',
    motto: '«Non porterò corona d\'oro dove Cristo portò corona di spine.»',
    palette: { bg1: '#2a0c0c', bg2: '#7a1f1f', accent: '#f0d27a', glow: '#ffd27a' },
    passive: { name: 'Avvocato del Santo Sepolcro', text: 'L\'aura del comandante vale +2 e si estende a 2 esagoni.' },
    active: { name: 'Dio lo vuole!', text: 'Il grido dei pellegrini: in questa battaglia tutti i tuoi plotoni hanno +1 al colpire, e peschi 2 carte bonus.' },
    lore: 'Primo a salire sulle mura di Gerusalemme il 15 luglio 1099, ne fu eletto signore ma rifiutò il titolo di re.',
  },
  boemondo: {
    kit: 'federico', name: 'Boemondo di Taranto', epithet: 'Il Gigante normanno', years: '1054 – 1111', company: 'Normanni di Puglia',
    motto: '«Antiochia sarà di chi la prende.»',
    palette: { bg1: '#0c1a33', bg2: '#1f3f73', accent: '#e9c46a', glow: '#9cc4ff' },
    passive: { name: 'Astuzia normanna', text: 'I plotoni a 1 esagono dal comandante hanno +1 CA.' },
    active: { name: 'La torre delle Due Sorelle', text: 'Un traditore apre una porta: +3 all\'iniziativa e +1 CA a tutti i tuoi plotoni in questa battaglia.' },
    lore: 'Figlio di Roberto il Guiscardo, il più abile capitano della crociata: prese Antiochia con l\'aiuto di Firuz e se la tenne per sé.',
  },
  tancredi: {
    kit: 'bande_nere', name: 'Tancredi d\'Altavilla', epithet: 'Il cavaliere senza giuramento', years: '1075 – 1112', company: 'Normanni di Puglia',
    motto: '«Non giurerò a nessun re della terra.»',
    palette: { bg1: '#1a1a1d', bg2: '#3b3b42', accent: '#d4af37', glow: '#ff5a3a' },
    passive: { name: 'Cavalieri leggeri', text: 'La cavalleria leggera ha +1 movimento e +1 all\'attacco; l\'esercito marcia 1 punto in più al giorno.' },
    active: { name: 'Galoppata in Cilicia', text: 'In questa battaglia tutta la tua cavalleria ha +3 al colpire.' },
    lore: 'Nipote di Boemondo, attraversò l\'Ellesponto travestito per non giurare fedeltà ad Alessio; tolse Tarso e la Cilicia ai Turchi. Il Tasso lo cantò nella Gerusalemme liberata.',
  },
  raimondo: {
    kit: 'colleoni', name: 'Raimondo di Tolosa', epithet: 'Conte di Saint-Gilles', years: '1041 – 1105', company: 'Provenzali',
    motto: '«Ho venduto le mie terre per non tornare.»',
    palette: { bg1: '#3a0d12', bg2: '#7a1a22', accent: '#e8c766', glow: '#ffd27a' },
    passive: { name: 'Fanti provenzali', text: 'Picchieri e spadaccini a 2 esagoni o meno dal comandante hanno +2 CA.' },
    active: { name: 'Mangani e torri d\'assedio', text: 'Prima dello scontro ogni plotone nemico entro 6 esagoni dal comandante subisce 4 tiri d20+3 (danno 1d8).' },
    lore: 'Il più ricco e anziano dei principi, con il legato Ademaro: le sue torri d\'assedio batterono le mura di Gerusalemme.',
  },
  baldovino: {
    kit: 'gattamelata', name: 'Baldovino di Boulogne', epithet: 'Conte di Edessa', years: '1060 – 1118', company: 'Lorenesi',
    motto: '«Oltre l\'Eufrate c\'è un regno.»',
    palette: { bg1: '#2e1d0b', bg2: '#6b4519', accent: '#f2c46b', glow: '#ffcf70' },
    passive: { name: 'Marce oltre l\'Eufrate', text: 'Bosco, palude, collina e guado costano 1 punto movimento in meno ai tuoi plotoni; in campagna i terreni difficili costano 1 in meno.' },
    active: { name: 'Avanzata a sorpresa', text: 'Manovra a sorpresa: +3 all\'iniziativa e +1 CA a tutti i tuoi plotoni in questa battaglia.' },
    lore: 'Fratello di Goffredo, lasciò la crociata con ottanta cavalieri e si fece adottare dal signore armeno di Edessa: fu il primo stato crociato. Poi re di Gerusalemme.',
  },
  roberto_normandia: {
    kit: 'alberico', name: 'Roberto di Normandia', epithet: 'Cortacoscia', years: '1051 – 1134', company: 'Normanni e Inglesi',
    motto: '«Normandia! Dio aiuta!»',
    palette: { bg1: '#2a0a0a', bg2: '#6e1414', accent: '#f2f2f2', glow: '#ff6a6a' },
    passive: { name: 'Cavalleria pesante normanna', text: 'La cavalleria pesante ha +1 CA e +1 all\'attacco.' },
    active: { name: 'Carica di Dorileo', text: 'In questa battaglia tutta la tua cavalleria ha +3 al colpire e +2 movimento.' },
    lore: 'Figlio di Guglielmo il Conquistatore, impegnò il ducato al fratello per partire. A Dorileo tenne il campo contro Kilij Arslan.',
  },
  roberto_fiandra: {
    kit: 'braccio', name: 'Roberto di Fiandra', epithet: 'Il Gerosolimitano', years: '1065 – 1111', company: 'Fiamminghi',
    motto: '«Leone di Fiandra, avanti!»',
    palette: { bg1: '#1d1206', bg2: '#5a3a12', accent: '#e8b84a', glow: '#ff9d3a' },
    passive: { name: 'Fanti fiamminghi', text: 'Spadaccini e fanteria leggera hanno +1 all\'attacco.' },
    active: { name: 'Foraggiatori a rotazione', text: 'Squadre fresche entrano in linea a turno: in questa battaglia tutti i tuoi plotoni hanno +1 al colpire e +1 movimento.' },
    lore: 'Conte di Fiandra, guidò le grandi spedizioni di foraggiamento durante l\'assedio di Antiochia e tornò a casa con il nome di Gerosolimitano.',
  },
  ugo: {
    kit: 'piccinino', name: 'Ugo di Vermandois', epithet: 'Il Grande, fratello del re di Francia', years: '1057 – 1101', company: 'Francesi',
    motto: '«Sono il fratello del re dei re.»',
    palette: { bg1: '#0f2414', bg2: '#2c5a2a', accent: '#f0d27a', glow: '#b8f07a' },
    passive: { name: 'Avanguardia', text: 'Fanteria leggera e arcieri hanno +1 movimento.' },
    active: { name: 'Colpo di mano', text: 'In questa battaglia i tuoi arcieri hanno +2 al colpire, i plotoni nel bosco +3 al colpire e +2 CA, e il primo scontro +1.' },
    lore: 'Fratello di Filippo I di Francia, arrivò per primo a Costantinopoli dopo un naufragio. Fu mandato ad Alessio a chiedere aiuto dopo Antiochia.',
  },
  stefano: {
    kit: 'acuto', name: 'Stefano di Blois', epithet: 'Conte di Blois e di Chartres', years: '1045 – 1102', company: 'Francesi del Nord',
    motto: '«Mia dolce Adele, ti scrivo da Antiochia.»',
    palette: { bg1: '#0f2a1e', bg2: '#24543c', accent: '#e6d7a3', glow: '#a8f0c0' },
    passive: { name: 'Balestrieri e arcieri', text: 'Gli arcieri hanno +1 gittata e +1 all\'attacco.' },
    active: { name: 'Agguato nella valle', text: 'In questa battaglia i tuoi arcieri hanno +2 al colpire e i plotoni nel bosco +3 al colpire e +2 CA.' },
    lore: 'Ricchissimo genero del Conquistatore, eletto capo dell\'esercito davanti ad Antiochia; le sue lettere alla moglie Adele raccontano la crociata.',
  },
};
for (const [id, h] of Object.entries(CRUSADERS)) HEROES[id] = { id, theatre: 'crociata', rarity: 'Leggendario', stats: { ...HEROES[h.kit].stats }, ...h };
// regole di gioco di un eroe: un principe crociato usa quelle di un condottiero
export const kitOf = id => HEROES[id]?.kit ?? id;

// comandante non giocabile delle guarnigioni cittadine (campagna)
HEROES.capitano = {
  id: 'capitano', npc: true,
  name: 'Capitano della guarnigione', epithet: 'al soldo del comune', years: 'XII secolo', company: 'Milizie cittadine',
  motto: '«Le mura prima di tutto.»',
  palette: { bg1: '#2a0d0d', bg2: '#6b1a1a', accent: '#d8c8a0', glow: '#ffb070' },
  rarity: 'Comune',
  stats: { armorClass: 14, damage: '1d8', hp: 10, move: 5 },
  passive: { name: 'Difesa delle mura', text: 'Combatte per la sua città.' },
  active: { name: 'Campane a martello', text: 'Chiama a raccolta la milizia.' },
  lore: 'Ogni comune affidava la difesa delle mura a un capitano e alla milizia dei cittadini.',
};

HEROES.luogotenente = {
  id: 'luogotenente', npc: true,
  name: 'Luogotenente', epithet: 'al comando di una seconda compagnia', years: 'XII secolo', company: 'Compagnia di ventura',
  motto: '«Per il mio capitano.»',
  palette: { bg1: '#1c2310', bg2: '#4a5a22', accent: '#e8d8a0', glow: '#d8e070' },
  rarity: 'Comune',
  stats: { armorClass: 14, damage: '1d8', hp: 10, move: 5 },
  passive: { name: 'Fedeltà', text: 'Combatte nel nome del suo capitano.' },
  active: { name: 'Avanti, per il capitano!', text: 'Rincuora i suoi uomini.' },
  lore: 'I grandi capitani affidavano parte delle loro genti a luogotenenti fidati.',
};

// generali dei poteri: guidano gli eserciti dei regni nella campagna (non giocabili)
export const GENERALS = {
  impero: { name: 'Federico Barbarossa', epithet: 'l\'imperatore in persona', hp: 14, ac: 17, lore: 'Sceso in Italia per la quinta volta, guida la cavalleria tedesca contro i comuni ribelli.' },
  lega: { name: 'Guido da Landriano', epithet: 'capitano delle milizie della Lega', hp: 12, ac: 16, lore: 'Console di Milano, guida le milizie dei comuni giurati a Pontida.' },
  venezia: { name: 'Enrico Dandolo', epithet: 'provveditore della Serenissima', hp: 11, ac: 15, lore: 'Patrizio veneziano: un giorno, doge cieco e novantenne, prenderà Costantinopoli.' },
  chiesa: { name: 'Il cardinale Ildebrando', epithet: 'legato di papa Alessandro III', hp: 11, ac: 15, lore: 'Legato pontificio in Lombardia, benedice le armi della Lega.' },
  monferrato: { name: 'Guglielmo il Vecchio', epithet: 'marchese del Monferrato', hp: 12, ac: 16, lore: 'Fedele al Barbarossa, padre di guerrieri e crociati.' },
  savoia: { name: 'Umberto III di Savoia', epithet: 'il conte santo', hp: 11, ac: 15, lore: 'Conte pio e testardo, nemico giurato dell\'imperatore.' },
  genova: { name: 'Ingo della Volta', epithet: 'console di Genova', hp: 11, ac: 15, lore: 'Mercante e ammiraglio, difende i traffici del Tirreno.' },
  pisa: { name: 'Ranieri Gaetani', epithet: 'console di Pisa', hp: 11, ac: 15, lore: 'Capitano della repubblica marinara amica dell\'impero.' },
  firenze: { name: 'Gherardo Caponsacchi', epithet: 'console di Firenze', hp: 11, ac: 15, lore: 'Guida i cavalieri del giovane comune toscano.' },
  sicilia: { name: 'Tancredi di Lecce', epithet: 'conte di Lecce, gran conestabile del Regno', hp: 13, ac: 16, lore: 'Nipote di re Ruggero, comanda gli eserciti normanni del Regno di Sicilia; un giorno ne sarà re.' },
  roma: { name: 'Giordano Pierleoni', epithet: 'patrizio del Senato romano', hp: 11, ac: 15, lore: 'Guida le milizie del Campidoglio, gelose della libertà di Roma.' },
  lucca: { name: 'Ugolino Antelminelli', epithet: 'console di Lucca', hp: 11, ac: 15, lore: 'Difende l\'antica capitale della Tuscia.' },
  // prima crociata
  crociata: { name: 'Pietro l\'Eremita', epithet: 'predicatore della crociata dei poveri', hp: 10, ac: 13, lore: 'Sul suo asino ha trascinato in Oriente migliaia di poveri pellegrini: più fede che armi.' },
  bisanzio: { name: 'Taticio', epithet: 'megas primikerios dell\'imperatore', hp: 12, ac: 16, lore: 'Generale di Alessio dal naso d\'oro, accompagna i crociati con un reparto bizantino.' },
  rum: { name: 'Kilij Arslan', epithet: 'sultano di Rum', hp: 13, ac: 16, lore: 'Il giovane sultano ha già annientato la crociata dei poveri a Civetot: i suoi arcieri a cavallo sono la piaga dei Franchi.' },
  danishmend: { name: 'Malik Ghazi', epithet: 'emiro danishmendide', hp: 13, ac: 16, lore: 'Signore di Sebastea e Neocesarea, un giorno catturerà Boemondo in persona.' },
  armeni: { name: 'Costantino il Rubenide', epithet: 'signore delle montagne di Cilicia', hp: 11, ac: 15, lore: 'Dai castelli del Tauro guida gli Armeni che resistono ai Turchi.' },
  antiochia: { name: 'Shams ad-Dawla', epithet: 'figlio di Yaghi-Siyan', hp: 11, ac: 15, lore: 'Difende Antiochia e corre a chiamare aiuto da Damasco, Aleppo e Mosul.' },
  aleppo: { name: 'Ridwan di Aleppo', epithet: 'malik selgiuchide', hp: 12, ac: 15, lore: 'Ambizioso e diffidente, combatte il fratello Duqaq più volentieri dei Franchi.' },
  damasco: { name: 'Toghtekin', epithet: 'atabeg di Damasco', hp: 12, ac: 16, lore: 'L\'uomo forte di Duqaq: un giorno sarà lui il signore di Damasco.' },
  mosul: { name: 'Kerbogha', epithet: 'atabeg di Mosul', hp: 14, ac: 17, lore: 'Raduna l\'esercito di mezzo Oriente per schiacciare i Franchi davanti ad Antiochia.' },
  tripoli: { name: 'Fakhr al-Mulk', epithet: 'qadi di Tripoli', hp: 10, ac: 14, lore: 'Signore di una città di biblioteche e mercanti: paga i Franchi pur di vederli passare.' },
  fatimidi: { name: 'al-Afdal Shahanshah', epithet: 'visir del califfo fatimide', hp: 13, ac: 16, lore: 'Il visir armeno del Cairo: guiderà l\'esercito d\'Egitto ad Ascalona.' },
};
export const generalId = realm => `gen_${realm}`;
for (const [realm, g] of Object.entries(GENERALS)) {
  const R = REALMS[realm];
  HEROES[generalId(realm)] = {
    id: generalId(realm), npc: true, general: realm,
    name: g.name, epithet: g.epithet, years: 'XII secolo', company: `Esercito di ${R.name}`,
    motto: `«Per ${R.short}!»`,
    palette: { bg1: '#141414', bg2: R.color, accent: '#f0d27a', glow: R.color },
    rarity: 'Generale',
    stats: { armorClass: g.ac, damage: '1d8+1', hp: g.hp, move: 5 },
    passive: { name: 'Esercito del regno', text: `Combatte per ${R.name}.` },
    active: { name: 'Stendardo del regno', text: 'Rincuora i suoi uomini.' },
    lore: g.lore,
  };
}

for (const h of Object.values(HEROES)) h.kit ??= h.id;

// eroi giocabili (lobby, campagna)
export const HERO_IDS = Object.keys(HEROES).filter(id => !HEROES[id].npc);
// eroi di una campagna (i condottieri d'Italia o i principi della crociata)
export const heroesOf = theatre => HERO_IDS.filter(id => (HEROES[id].theatre ?? 'italia') === theatre);

// ---------------------------------------------------------------- passivi
// ctx: { units, heroes: { red, blue }, effects: { red: {...}, blue: {...} } }
const heroOf = (side, heroes) => HEROES[heroes?.[side]];
// nome del bonus: quello storico per i condottieri, il passivo o il potere per chi ne usa il kit
const pl = (h, label) => (h && h.kit !== h.id ? h.passive.name : label);
const al = (h, label) => (h && h.kit !== h.id ? h.active.name : label);
const commanderOf = (side, units) => units.find(u => u.side === side && u.type === 'comandante' && u.men.some(h => h > 0));

export function auraFor(unit, units, heroes) {
  if (unit.type === 'comandante') return null;
  const cmd = commanderOf(unit.side, units);
  if (!cmd) return null;
  const h = heroOf(unit.side, heroes);
  const radius = h?.kit === 'sforza' ? 2 : 1;
  const value = h?.kit === 'sforza' ? 2 : 1;
  return distance(cmd, unit) <= radius ? value : null;
}

export function heroAttackMods(unit, ctx, sideFx = {}) {
  const h = heroOf(unit.side, ctx.heroes);
  const mods = [];
  if (!h) return mods;
  if (h.kit === 'bande_nere' && unit.type === 'cavalleria_leggera') mods.push({ label: pl(h, 'Bande Nere'), value: 1 });
  if (h.kit === 'acuto' && unit.type === 'arciere') mods.push({ label: pl(h, 'Arcieri inglesi'), value: 1 });
  if (h.kit === 'braccio' && ['spadaccino', 'fanteria_leggera'].includes(unit.type)) mods.push({ label: pl(h, 'Assalto braccesco'), value: 1 });
  if (h.kit === 'alberico' && unit.type === 'cavalleria_pesante') mods.push({ label: pl(h, 'Lancia italiana'), value: 1 });
  if (sideFx.cavalryCharge && CAVALRY.includes(unit.type)) mods.push({ label: al(h, 'Carica delle Bande Nere'), value: 3 });
  if (sideFx.ambush && ctx.attackerTerrain === 'forest') mods.push({ label: 'Imboscata', value: 3 });
  if (sideFx.ambush && unit.type === 'arciere') mods.push({ label: al(h, 'Arcieri della Compagnia Bianca'), value: 2 });
  if (sideFx.reserves) mods.push({ label: al(h, 'Rinforzi di riserva'), value: 1 });
  if (sideFx.battleCry && ctx.clash === 1) mods.push({ label: 'Grido di battaglia', value: 1 });
  mods.push(...siegeAttackMods(unit, ctx, sideFx, CAVALRY));
  if (sideFx.training?.hit) mods.push({ label: `Allenamento: ${sideFx.training.name}`, value: sideFx.training.hit });
  return mods;
}

export function heroDefenseMods(unit, ctx, sideFx = {}) {
  const h = heroOf(unit.side, ctx.heroes);
  const parts = [];
  if (!h) return parts;
  if (h.kit === 'colleoni' && HEAVY_INF.includes(unit.type)) {
    const cmd = commanderOf(unit.side, ctx.units);
    if (cmd && distance(cmd, unit) <= 2) parts.push({ label: pl(h, 'Disciplina veneziana'), value: 2 });
  }
  if (h.kit === 'alberico' && unit.type === 'cavalleria_pesante') parts.push({ label: pl(h, 'Lancia italiana'), value: 1 });
  if (h.kit === 'federico' && unit.type !== 'comandante') {
    const cmd = commanderOf(unit.side, ctx.units);
    if (cmd && distance(cmd, unit) <= 1) parts.push({ label: pl(h, 'Prudenza del capitano'), value: 1 });
  }
  if (sideFx.ambushDefense && ctx.defenderTerrain === 'forest') parts.push({ label: 'Imboscata', value: 2 });
  if (sideFx.surprise) parts.push({ label: h.kit !== h.id ? h.active.name : h.id === 'federico' ? 'Mai sconfitto' : 'Galeas per montes', value: 1 });
  parts.push(...siegeDefenseMods(unit, ctx, sideFx));
  if (sideFx.training?.ac) parts.push({ label: `Allenamento: ${sideFx.training.name}`, value: sideFx.training.ac });
  return parts;
}

export function heroMoveBonus(unit, heroes, sideFx = {}) {
  const h = heroOf(unit.side, heroes);
  let b = 0;
  if (h?.kit === 'bande_nere' && unit.type === 'cavalleria_leggera') b += 1;
  if (h?.kit === 'piccinino' && ['fanteria_leggera', 'arciere'].includes(unit.type)) b += 1;
  if (sideFx.cavalryCharge && CAVALRY.includes(unit.type)) b += 2;
  if (sideFx.reserves) b += 1;
  return b;
}

export function heroRangeBonus(unit, heroes) {
  const h = heroOf(unit.side, heroes);
  return h?.kit === 'acuto' && unit.type === 'arciere' ? 1 : 0;
}

export function heroTerrainCost(side, heroes, terrain, cost) {
  const h = heroOf(side, heroes);
  if (h?.kit === 'gattamelata' && ['forest', 'marsh', 'hill', 'ford'].includes(terrain)) return Math.max(1, cost - 1);
  return cost;
}
