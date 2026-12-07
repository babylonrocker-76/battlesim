// Carte speciali: si parte SENZA carte e si guadagnano vincendo gli scontri e, nella
// campagna, vincendo le battaglie ed espugnando città e castelli (al massimo HAND_SIZE).
// Se ne gioca UNA per battaglia, nella fase
// «Potere o carta», in alternativa al potere dell'eroe. Effetti PROVVISORI.
//  target 'unit' : si gioca su un proprio plotone; 'army' : vale per tutto l'esercito.
//  Gli effetti durano per la battaglia che sta per iniziare.
export const SPECIAL_CARDS = {
  carica:        { id: 'carica',        name: 'Carica!',            icon: '📯', target: 'unit', text: 'Un plotone di cavalleria ha +3 al colpire in questa battaglia.', cavalryOnly: true },
  muro_scudi:    { id: 'muro_scudi',    name: 'Muro di scudi',      icon: '🛡️', target: 'unit', text: 'Un plotone ha +2 CA in questa battaglia.' },
  pioggia_frecce:{ id: 'pioggia_frecce',name: 'Pioggia di frecce',  icon: '🌧️', target: 'unit', text: 'Un plotone di arcieri ha +2 al colpire in questa battaglia.', archerOnly: true },
  grido:         { id: 'grido',         name: 'Grido di battaglia', icon: '📣', target: 'army', text: 'Tutto l\'esercito ha +1 al colpire nel 1° scontro.' },
  cerusico:      { id: 'cerusico',      name: 'Cerusico',           icon: '⚕️', target: 'unit', text: 'Cura 2d6 punti vita a un plotone prima dello scontro (rialza anche un caduto).' },
  marcia_forzata:{ id: 'marcia_forzata',name: 'Marcia forzata',     icon: '👣', target: 'army', text: 'Si arriva per primi sul campo: +3 all\'iniziativa.' },
};

export const HAND_SIZE = 5;
export const CARD_IDS = Object.keys(SPECIAL_CARDS);
export const randomCard = (rand = Math.random) => CARD_IDS[Math.floor(rand() * CARD_IDS.length)];
