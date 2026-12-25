// Guida «Come si gioca», uguale in battaglia e nella campagna: si apre con il pulsante «?».
import { TROOP_TYPES } from '/shared/troops.js';
import { troopIconSVG } from './troopArt.js';

const short = t => TROOP_TYPES[t].name.replace('Fanteria pesante — ', '');
const icons = list => {
  const known = list.filter(t => TROOP_TYPES[t]);
  return known.length ? known.map(t => `<span class="hp-troop">${troopIconSVG(t, 20)} ${short(t)}</span>`).join('') : '<span class="muted">nessuno in particolare</span>';
};

const PAGES = {
  battle: ['⚔ Battaglia', () => `
    <p class="hp-goal"><b>Scopo:</b> abbattere il comandante nemico, oppure tutti i suoi plotoni.</p>
    <ol class="help-steps">
      <li><b>Attacca.</b> Nel tuo turno premi <b>⚔ Dai battaglia</b>. Combatte tutto l'esercito, anche se le pedine sono lontane.</li>
      <li><b>Scegli come schierarti.</b> Ogni schieramento ha i suoi vantaggi. Il nemico sceglie nello stesso momento, in segreto.</li>
      <li><b>Scegli un aiuto.</b> Il potere dell'eroe (una volta sola in tutta la battaglia) oppure una carta. Puoi anche non usare niente.</li>
      <li><b>Guarda il risultato.</b> I soldati combattono da soli e un rapporto mostra chi è caduto. Chi vince lo scontro trova una carta.</li>
      <li><b>Tocca all'altro.</b> Si attacca un turno a testa finché uno dei due perde.</li>
    </ol>
    <h4>Spostare le pedine (se vuoi)</h4>
    <p>Prima di attaccare puoi cliccare una pedina e poi un esagono chiaro. Serve a occupare un terreno che protegge, come colline e boschi. Nella fase dello schieramento scegli poi <b>Resta come sei</b>, altrimenti le truppe si ridispongono.</p>
    <h4>Castelli e città con le mura</h4>
    <p>Chi difende può chiudersi dentro. Tu puoi <b>assaltare</b> subito, meglio se hai il doppio degli uomini, oppure <b>assediare</b>: costruisci macchine e aspetti che finiscano i viveri.</p>`],
  troops: ['🛡 Chi batte chi', () => `
    <p>Un soldato colpisce meglio i nemici contro cui è forte e peggio quelli contro cui è debole.</p>
    <div class="hp-scroll"><table class="hp-table"><thead><tr><th>Truppa</th><th>Forte contro</th><th>Debole contro</th></tr></thead><tbody>
    ${Object.keys(TROOP_TYPES).map(t => `<tr><th>${troopIconSVG(t, 26)} ${short(t)}</th><td>${icons(TROOP_TYPES[t].bonusVs)}</td><td>${icons(TROOP_TYPES[t].malusVs)}</td></tr>`).join('')}
    </tbody></table></div>`],
  campaign: ['⚑ Campagna', () => `
    <p class="hp-goal"><b>Scopo:</b> diventare sempre più potente. Non c'è un traguardo fisso: contano città, oro e gloria.</p>
    <ol class="help-steps">
      <li><b>Marcia.</b> Clicca un esagono chiaro: è fin dove arrivi oggi.</li>
      <li><b>Combatti.</b> Clicca un esercito o una città con il <b>cerchio rosso</b>. Si apre il campo di battaglia, poi si torna alla mappa.</li>
      <li><b>Chiudi la giornata</b> con <b>☾ Fine giornata</b>: gli altri si muovono, incassi l'oro e comincia un nuovo giorno.</li>
    </ol>
    <h4>L'oro</h4>
    <p>Arriva dalle tue città, dal bottino e dal signore che servi. Serve per assoldare soldati e per <b>pagarli una volta al mese</b>: chi non è pagato se ne va.</p>
    <h4>Servire un signore o restare liberi</h4>
    <p>Con una <b>condotta</b> ricevi oro ogni giorno e puoi arruolare nelle città del tuo signore, ma le città che prendi vanno a lui. Da libero le tieni tu, ma nessuno ti paga. Rompere il contratto prima del tempo costa gloria.</p>
    <h4>Soldati</h4>
    <p>I caduti non tornano, i feriti guariscono in circa tre giorni. Per arruolare devi essere in una città amica.</p>`],
  words: ['📖 Parole e simboli', () => `
    <dl class="hp-words">
      <dt>Plotone</dt><dd>Una pedina sulla mappa: 10 uomini a piedi o 5 a cavallo.</dd>
      <dt>CA (scudo)</dt><dd>Classe armatura: quanto è difficile colpire quel soldato. Più è alta, meglio è protetto.</dd>
      <dt>1d8, 1d10… (dado)</dt><dd>Il danno di un colpo. «1d8» vuol dire un dado a 8 facce, «+2» si somma al risultato.</dd>
      <dt>PV (cuore)</dt><dd>Punti vita di ogni soldato: a zero cade.</dd>
      <dt>▲ e ▼ sulle carte</dt><dd>I nemici contro cui quella truppa è forte (▲) e debole (▼).</dd>
      <dt>Iniziativa</dt><dd>Un tiro di dado all'inizio della battaglia: chi vince colpisce un po' meglio nel primo scontro.</dd>
      <dt>Condotta</dt><dd>Il contratto con un signore che ti paga per combattere.</dd>
      <dt>Signoria</dt><dd>Una città o un castello che hai conquistato per te.</dd>
      <dt>Gloria</dt><dd>La tua fama. Cresce vincendo e conquistando, e ti dà titoli sempre più alti.</dd>
      <dt>Muovere la mappa</dt><dd>Rotellina: ingrandisci. Tasto destro (o spazio) e trascina: sposti la mappa. Nella campagna basta trascinare. Sul telefono: un dito sposta, due ingrandiscono.</dd>
    </dl>`],
};

// opts: { page: pagina iniziale, replay(): fa ripartire il tutorial guidato (se manca, il pulsante non c'è) }
export function initHelp({ page = 'battle', replay } = {}) {
  const modal = document.createElement('div');
  modal.id = 'help-modal'; modal.hidden = true;
  modal.innerHTML = `<div class="help-box" role="dialog" aria-label="Come si gioca"><button class="help-close" title="Chiudi">✕</button><h2>Come si gioca</h2>
    <nav class="hp-tabs">${Object.entries(PAGES).map(([id, [name]]) => `<button data-page="${id}">${name}</button>`).join('')}</nav>
    <div class="hp-body"></div>${replay ? '<div class="hp-foot"><button class="primary" data-replay>▶ Mostrami passo per passo</button></div>' : ''}</div>`;
  document.body.append(modal);
  const open = p => {
    modal.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === p));
    modal.querySelector('.hp-body').innerHTML = PAGES[p][1]();
    modal.hidden = false; modal.querySelector('.help-box').scrollTop = 0;
  };
  const close = () => { modal.hidden = true; };
  modal.addEventListener('click', e => {
    const t = e.target.closest('[data-page]');
    if (t) return open(t.dataset.page);
    if (e.target.closest('[data-replay]')) { close(); return replay(); }
    if (e.target === modal || e.target.closest('.help-close')) close();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.querySelector('#btn-help').onclick = () => open(page);
  return { open: () => open(page), close };
}
