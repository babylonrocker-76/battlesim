// Tutorial della battaglia: accompagna il primo scontro, dalla prima pedina al rapporto.
// Funziona in ogni battaglia (allenamento, campagna, contro un amico): i passi seguono la fase in corso.
import { center } from '/shared/hex.js';
import { botFormation, FORMATIONS } from '/shared/formations.js';
import { HEROES } from '/shared/heroes.js';
import { HEX } from './mapRenderer.js';
import { startTour } from './tour.js';

const $ = s => document.querySelector(s);
const alive = u => u.men.some(h => h > 0);

// Battaglia del tutorial: campo aperto, nemico debole e inesperto, così si impara vincendo
export const TUTORIAL_BATTLE = {
  scenario: 'radura',
  army: ['spadaccino', 'spadaccino', 'fanteria_leggera', 'fanteria_leggera', 'arciere', 'arciere', 'cavalleria_pesante'],
  enemy: { difficulty: 'recluta', army: ['milizia', 'milizia', 'fanteria_leggera', 'arciere'] },
};

export function startBattleTour({ app, cam, onEnd }) {
  const s = () => app.state, me = () => app.side, foe = () => (me() === 'red' ? 'blue' : 'red');
  const stage = () => s().stage ?? 'facing';
  const playing = () => s().phase === 'playing';
  const facing = () => playing() && stage() === 'facing';
  const myTurn = () => facing() && s().active === me();
  const shown = sel => { const e = $(sel); return !!e && !e.hidden; };
  const report = () => shown('#battle-report');
  const mine = () => s().units.filter(u => u.side === me() && alive(u));
  const color = side => `<b class="tour-${side}">${side === 'red' ? 'Rosso' : 'Blu'}</b>`;
  const advised = () => botFormation(mine(), s().units.filter(u => u.side === foe() && alive(u)));
  // rettangolo sullo schermo che contiene queste pedine
  const unitsRect = list => {
    if (!list.length) return null;
    const r = $('#map').getBoundingClientRect(), c = list.map(u => center(u.col, u.row, HEX)), k = HEX * cam.zoom;
    const x = c.map(p => r.left + cam.ox + p.x * cam.zoom), y = c.map(p => r.top + cam.oy + p.y * cam.zoom);
    const left = Math.max(r.left, Math.min(...x) - k), top = Math.max(r.top, Math.min(...y) - k);
    return { left, top, width: Math.min(r.right, Math.max(...x) + k) - left, height: Math.min(r.bottom, Math.max(...y) + k) - top };
  };
  const chooser = () => (stage() === 'refuge' ? (s().pending.challenger === 'red' ? 'blue' : 'red') : s().pending?.challenger);
  const picked = () => !!$('#flow-panel .fl-opt.sel');
  const preparing = () => playing() && stage() === 'prepare' && !s().pending.prepare[me()];

  const steps = [
    {
      extra: true, title: 'Ti serve un avversario', when: () => s().phase === 'waiting', done: () => s().phase !== 'waiting',
      text: 'La battaglia comincia quando siete in due. Manda il codice a un amico, oppure gioca subito contro il computer.',
      todo: 'Premi «Gioca contro il computer» o aspetta l\'amico.', target: () => $('#map-status'),
    },
    {
      title: 'Il tuo esercito', when: facing,
      text: () => `Queste pedine sono i tuoi soldati: tu sei il ${color(me())}. Di fronte c'è il nemico, il ${color(foe())}.<br><br><b>Per vincere</b> devi abbattere il comandante nemico (la pedina con il cavaliere) oppure tutti i suoi plotoni.`,
      target: () => unitsRect(mine()), next: 'Avanti',
    },
    {
      title: 'Una pedina, un plotone', when: facing, done: () => mine().some(u => u.id === app.sel.unitId),
      enter: () => { app.sel.unitId = null; app.sel.group = []; },
      text: 'Ogni pedina è un plotone. Il numero accanto dice quanti uomini ha: 10 a piedi o 5 a cavallo.',
      todo: 'Clicca la pedina illuminata.', target: () => unitsRect(mine().filter(u => u.type !== 'comandante').slice(0, 1)), avoid: () => unitsRect(mine()),
    },
    {
      title: 'Attacca!', when: () => myTurn() && !s().siege, done: () => !facing(),
      text: 'Qui a destra vedi chi sono i soldati scelti e contro chi sono forti.<br><br>Quando attacchi, combatte <b>tutto l\'esercito insieme</b>. Non serve avvicinare le pedine: ci pensano loro.',
      todo: 'Premi il pulsante dorato «Dai battaglia».', target: () => $('#btn-attack'), light: true,
    },
    {
      extra: true, title: 'Il nemico è sotto le tue mura', when: () => playing() && stage() === 'refuge' && chooser() === me(), done: () => stage() !== 'refuge',
      text: 'Se hai <b>meno uomini</b> di lui, chiuditi dietro le mura: colpirti sarà più difficile. Se ne hai <b>di più</b>, combatti fuori.',
      todo: 'Scegli una delle due.', target: () => $('#flow-panel'),
    },
    {
      extra: true, title: 'Il nemico si è chiuso dietro le mura', when: () => playing() && stage() === 'siegeChoice' && chooser() === me(), done: () => stage() !== 'siegeChoice',
      text: '<b>Assalto</b>: combatti subito, ma le mura proteggono lui. Conviene solo se hai almeno il doppio degli uomini.<br><b>Assedio</b>: aspetti che finiscano i viveri e costruisci macchine. È più lento e costa oro, ma perdi meno uomini.',
      todo: 'Scegli una delle due.', target: () => $('#flow-panel'),
    },
    {
      extra: true, title: 'L\'assedio', when: () => myTurn() && !!s().siege, next: 'Ho capito',
      text: () => (s().siege.attacker === me()
        ? 'A ogni turno puoi far costruire <b>una macchina</b> che aiuta a superare le mura, oppure premere <b>Fine turno</b> e aspettare: finiti i viveri, i difensori soffrono la fame. Quando ti senti pronto premi <b>Assalto alle mura</b>.'
        : 'Resta al riparo con <b>Fine turno</b> finché hai viveri, oppure esci a combattere con la <b>Sortita</b>.'),
      target: () => $('#flow-panel'),
    },
    {
      title: 'Come schierarsi', when: () => playing() && stage() === 'deploy' && !s().pending.deploy[me()], done: () => stage() !== 'deploy' || s().pending.deploy[me()],
      text: () => `${s().pending?.challenger === foe() ? 'Il nemico ti attacca. ' : ''}Prima dello scontro scegli come disporre i soldati. Anche il nemico sceglie, senza che tu lo veda.<br><br>Per le truppe che hai ti consiglio <b>${FORMATIONS[advised()].name}</b>.`,
      todo: 'Clicca lo schieramento illuminato, o un altro se preferisci.', target: () => $(`#flow-panel [data-deploy="${advised()}"]`), avoid: () => $('#flow-panel'),
    },
    {
      title: 'Un aiuto per lo scontro', when: () => preparing() && !picked(), done: () => picked() || !preparing(),
      text: () => {
        const h = HEROES[s().heroes?.[me()]];
        return `Puoi usare <b>una sola cosa</b>: il potere del tuo eroe o una carta.<br><br>${h && !s().heroUsed[me()] ? `Il potere di ${h.name} si usa <b>una volta sola</b> in tutta la battaglia: qui conviene usarlo subito, all'inizio.` : 'Se non vuoi usare niente scegli «Nessuno».'} Le carte si trovano vincendo gli scontri.`;
      },
      todo: 'Clicca una delle caselle.', target: () => $('#flow-panel [data-prep="hero"]:not(:disabled)') ?? $('#flow-panel [data-prep="none"]'), avoid: () => $('#flow-panel'),
    },
    {
      title: 'Si combatte', when: () => preparing() && picked(), done: () => !preparing(),
      text: 'Hai scelto. Ora i soldati combattono da soli: per ognuno il gioco tira i dadi.',
      todo: () => ($('#flow-panel [data-prep-go]')?.disabled ? 'Scegli su quale plotone usare la carta.' : 'Premi «Conferma e combatti».'),
      target: () => ($('#flow-panel [data-prep-go]')?.disabled ? $('#flow-panel .fl-units') : $('#flow-panel [data-prep-go]')), avoid: () => $('#flow-panel'),
    },
    {
      title: 'Com\'è andata?', when: report, done: () => !report(),
      text: () => `Questo rapporto dice chi ha avuto la meglio. Guarda la riga <b>uomini in piedi</b>: i tuoi sono quelli segnati «(tu)». Le altre cifre sono dettagli, puoi ignorarle.<br><br>Chi vince trova anche una <b>carta</b> da usare più avanti.`,
      todo: 'Quando hai guardato, chiudi con la ✕ in alto a destra.', target: () => $('#battle-report .br-front'),
      enter: () => $('#battle-report .br-front')?.scrollIntoView({ block: 'center' }),
    },
    {
      title: 'Ora tocca al nemico', when: () => playing() && !report() && !!s().lastBattle,
      text: 'Attaccate <b>un turno a testa</b>. Quando attacca lui, scegli di nuovo schieramento e aiuto, come hai appena fatto.<br><br>Si va avanti così finché uno dei due perde il comandante o tutto l\'esercito. Il comandante si può colpire solo quando è caduta metà dei suoi plotoni.',
      target: () => $('#turn-plaque'), light: true, next: 'Avanti',
    },
    {
      title: 'Adesso sai giocare', when: () => playing() && !report() && !!s().lastBattle,
      text: 'Continua da solo fino alla vittoria. Se ti serve un ripasso premi <b>?</b>: c\'è anche la tabella di chi batte chi.',
      target: () => $('#btn-help'), avoid: () => (shown('#flow-panel') ? $('#flow-panel') : null), light: true, next: 'Continua da solo',
    },
  ];
  return startTour({
    steps, onEnd,
    paused: () => !s() || shown('#help-modal') || shown('#victory-modal') || shown('#hero-modal') || !!$('.save-modal'),
    ended: () => s()?.phase === 'ended' && !report(),
  });
}
