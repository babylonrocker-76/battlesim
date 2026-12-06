// Carte speciali (5 slot per giocatore). Effetti PROVVISORI e semplici.
export const SPECIAL_CARDS = {
  carica:        { id: 'carica',        name: 'Carica!',            icon: '📯', target: 'own',  text: '+3 al prossimo attacco dell\'unità (solo cavalleria).', cavalryOnly: true },
  muro_scudi:    { id: 'muro_scudi',    name: 'Muro di scudi',      icon: '🛡️', target: 'own',  text: '+2 CA all\'unità fino al tuo prossimo turno.' },
  pioggia_frecce:{ id: 'pioggia_frecce',name: 'Pioggia di frecce',  icon: '🌧️', target: 'own',  text: '+2 gittata e +1 all\'attacco per un tiro (solo arcieri).', archerOnly: true },
  grido:         { id: 'grido',         name: 'Grido di battaglia', icon: '📣', target: 'own',  text: 'L\'unità può muovere e attaccare di nuovo in questo turno.' },
  cerusico:      { id: 'cerusico',      name: 'Cerusico',           icon: '⚕️', target: 'own',  text: 'Cura 1d6 punti vita all\'unità.' },
  marcia_forzata:{ id: 'marcia_forzata',name: 'Marcia forzata',     icon: '👣', target: 'own',  text: '+2 movimento all\'unità in questo turno.' },
};

export const HAND_SIZE = 5;
