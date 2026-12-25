// Tutorial della campagna: i primi passi sulla mappa (oro, condotta, truppe, marcia, fine giornata).
import { center, distance } from '/shared/hex.js';
import { REALMS } from '/shared/realms.js';
import { cityStance, garrisonMen } from '/shared/campaignRules.js';
import { startTour } from './tour.js';

const $ = s => document.querySelector(s);

// ctx: { app, cam, S (lato dell'esagono), map(), me() esercito principale, sel() esercito scelto, centerOn(), cur() moneta }
export function startCampaignTour({ app, cam, S, map, me, sel, centerOn, cur, startAt, onStep, onEnd }) {
  const st = () => app.state;
  const shown = q => { const e = $(q); return !!e && !e.hidden; };
  const hexRect = (o, k = 1.3) => {
    if (!o) return null;
    const r = $('#cmap').getBoundingClientRect(), p = center(o.col, o.row, S), h = S * cam.zoom * k;
    const x = r.left + cam.ox + p.x * cam.zoom, y = r.top + cam.oy + p.y * cam.zoom;
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    return { left: x - h, top: y - h, width: 2 * h, height: 2 * h };
  };
  // apre il riquadro del pannello di destra e lo porta in vista
  const openPanel = id => {
    const p = $(id);
    if (p.classList.contains('collapsed')) p.querySelector('h3')?.click();
    p.scrollIntoView({ block: 'start' });
  };
  // il signore della città in cui ci si trova, se offre una condotta: così si può arruolare subito
  const advisedOffer = () => {
    const a = me(), here = map().cities.find(c => c.col === a.col && c.row === a.row), realm = here && st().cityRealm?.[here.id];
    return (a.offers ?? []).find(o => o.realm === realm) ?? null;
  };
  // il luogo da conquistare con meno difensori, fra quelli vicini
  const prey = () => {
    const a = sel();
    return map().cities.filter(c => ['assault', 'capture'].includes(cityStance(st(), a, c)) && !(c.col === a.col && c.row === a.row))
      .map(c => ({ c, men: garrisonMen(st().garrisons?.[c.id]), d: distance(c, a) }))
      .filter(x => x.d <= 16).sort((x, y) => x.men + x.d * 3 - y.men - y.d * 3)[0] ?? null;
  };
  let from = null, target = null, day = null;
  const steps = [
    {
      title: 'Sei qui', enter: () => { const a = me(); centerOn(a.col, a.row, 1.1); $('#c-side-scroll').scrollTop = 0; },
      text: 'Questa pedina è il tuo esercito. Sulla mappa lo sposti, conquisti città e castelli e affronti gli altri eserciti.<br><br><b>Non c\'è un traguardo fisso</b>: lo scopo è diventare sempre più potente, con più città, più oro e più gloria.',
      target: () => hexRect(me()), next: 'Avanti',
    },
    {
      title: 'L\'oro', enter: () => openPanel('#c-me'),
      text: () => `L'oro serve per assoldare soldati. Una volta al mese devi anche <b>pagarli</b>: se non hai abbastanza ${cur()}, qualcuno se ne va.<br><br>All'inizio non guadagni nulla. L'oro arriva dalle città che conquisti o da un signore che ti assume.`,
      target: () => $('#c-me .c-gold'), next: 'Avanti',
    },
    {
      title: 'Trovati un signore', when: () => !me().service && me().offers?.length > 0, done: () => !!me().service, enter: () => openPanel('#c-service'),
      text: () => {
        const o = advisedOffer();
        return `Una <b>condotta</b> è un contratto: combatti per un signore e lui ti paga ogni giorno. In cambio i suoi nemici diventano i tuoi e le città che prendi vanno a lui.<br><br>${o ? `Il mio consiglio per cominciare: <b>${REALMS[o.realm].name}</b>. Sei già in una sua città e puoi arruolare subito.` : 'Per cominciare conviene: l\'oro arriva subito.'} Puoi anche restare libero e tenere per te le città che prendi.`;
      },
      todo: 'Premi «Firma» accanto a un signore, oppure vai avanti.',
      target: () => { const o = advisedOffer(); return (o && $(`#c-service [data-sign="${o.realm}"]`)?.closest('.c-offer')) ?? $('#c-service .c-offers'); }, next: 'Decido più tardi',
    },
    {
      title: 'Più soldati', enter: () => { openPanel('#c-troops'); $('#c-troops .c-shop, #c-troops .c-shop-note')?.scrollIntoView({ block: 'center' }); },
      text: () => ($('#c-troops .c-shop')
        ? 'Ora sei in una città che ti accoglie, quindi puoi assoldare altri plotoni: ogni pulsante mostra il prezzo. Più uomini hai, più facile è vincere. Tieni però da parte un po\' d\'oro per la paga.'
        : 'I soldati si assoldano solo nelle <b>città amiche</b>: le tue, quelle del tuo signore e dei suoi alleati. Quando ci entri, qui compaiono i pulsanti con i prezzi.'),
      target: () => $('#c-troops .c-shop') ?? $('#c-troops .c-shop-note'), next: 'Avanti',
    },
    {
      title: 'Una preda vicina', when: () => !!prey(),
      enter: () => { target = prey().c; const a = sel(); centerOn((a.col + target.col) / 2 | 0, (a.row + target.row) / 2 | 0, 0.9); },
      text: () => {
        const p = target && { men: garrisonMen(st().garrisons?.[target.id]) }, m = sel().men;
        return `Qui vicino, il luogo meno difeso è <b>${target?.name}</b>: ${p?.men ?? 0} difensori contro i tuoi ${m} uomini.<br><br>${m >= 2 * (p?.men ?? 0) ? 'Sei molto più forte: puoi andarci subito.' : 'Le mura aiutano chi difende: prima di attaccare cerca di avere circa il doppio dei suoi uomini.'} Passa il mouse su una città per vedere di chi è e quanti la difendono.`;
      },
      target: () => hexRect(target, 1.6), next: 'Avanti',
    },
    {
      title: 'In marcia', when: () => sel().status === 'ready' && sel().mp > 0 && !me().done,
      enter: () => { const a = sel(); from = `${a.id}:${a.col},${a.row}`; day = st().day; centerOn(a.col, a.row, 1); },
      done: () => { const a = sel(); return a.status === 'battle' || st().day !== day || from !== `${a.id}:${a.col},${a.row}`; },
      text: 'Gli <b>esagoni chiari</b> sono i posti che puoi raggiungere oggi. Le strade fanno arrivare più lontano, montagne e boschi rallentano.<br><br>Un <b>cerchio rosso</b> segna chi puoi attaccare: cliccalo solo quando vuoi combattere.',
      todo: 'Clicca un esagono chiaro.', target: () => hexRect(sel()), light: true, next: 'Resto fermo',
    },
    {
      title: 'Fine giornata', when: () => !me().done && me().status !== 'battle', enter: () => { day ??= st().day; }, done: () => st().day !== day || me().done,
      text: 'Quando hai finito di muoverti chiudi la giornata. Gli altri eserciti fanno la loro mossa, incassi l\'oro e il giorno dopo puoi marciare di nuovo.',
      todo: 'Premi «Fine giornata».', target: () => $('#c-endday-map'), light: true,
    },
    {
      title: 'Ora tocca a te', when: () => !me().done,
      text: 'Ogni giorno è così: marci, a volte combatti, chiudi la giornata. Per attaccare avvicinati e clicca chi è cerchiato di rosso: si apre il campo di battaglia.<br><br>Premi <b>?</b> quando vuoi rileggere la guida.',
      target: () => $('#btn-help'), light: true, next: 'Comincia',
    },
  ];
  return startTour({
    steps, startAt, onStep, onEnd,
    paused: () => !st() || !me() || !app.terrain || shown('#c-loading') || shown('#c-decision') || shown('#c-battle') || shown('#c-target') || shown('#help-modal') || !!$('.save-modal'),
  });
}
