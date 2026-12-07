// Modalità Allenamento: pannello nella pagina iniziale per scegliere il proprio esercito,
// l'avversario (eroe, difficoltà, truppe) e il campo, poi la battaglia contro il computer.
import { TROOP_TYPES, typeName } from '/shared/troops.js';
import { HEROES, HERO_IDS } from '/shared/heroes.js';
import { SCENARIOS } from '/shared/scenarios.js';
import { TRAINING, DIFFICULTIES, DEFAULT_DIFFICULTY, TRAINING_TYPES, BASE_ARMY, randomArmy } from '/shared/training.js';
import { troopIconSVG } from './troopArt.js';
import { heroArtSVG } from './heroArt.js';

const KEY = 'bs-training';
const toCounts = list => Object.fromEntries(TRAINING_TYPES.map(t => [t, list.filter(x => x === t).length]));
const toList = counts => TRAINING_TYPES.flatMap(t => Array(counts[t] ?? 0).fill(t));
const total = counts => TRAINING_TYPES.reduce((a, t) => a + (counts[t] ?? 0), 0);

function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* impostazioni rovinate: si riparte */ }
  return {
    mine: s.mine ?? toCounts(BASE_ARMY),
    foe: s.foe ?? toCounts(BASE_ARMY),
    foeHero: s.foeHero ?? 'random',
    difficulty: DIFFICULTIES[s.difficulty] ? s.difficulty : DEFAULT_DIFFICULTY,
    scenario: SCENARIOS[s.scenario] ? s.scenario : 'radura',
  };
}

export function lastTrainingRequest() {
  const s = load();
  return { scenario: s.scenario, army: toList(s.mine), enemy: { hero: s.foeHero === 'random' ? null : s.foeHero, difficulty: s.difficulty, army: toList(s.foe) } };
}

// opts: { hero: () => id dell'eroe scelto, start: request => void }
export function initTraining(opts) {
  const modal = document.querySelector('#training-modal');
  const panel = modal.querySelector('.tr-panel');
  let st = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(st));

  const bonusLine = t => {
    const T = TROOP_TYPES[t];
    const b = T.bonusVs.filter(x => TROOP_TYPES[x]).map(typeName), m = T.malusVs.map(typeName);
    return `${b.length ? `<span class="tr-b">▲ ${b.join(', ')}</span>` : ''}${m.length ? `<span class="tr-m">▼ ${m.join(', ')}</span>` : ''}`;
  };
  const roster = (side, counts) => `
    <div class="tr-roster">
      ${TRAINING_TYPES.map(t => {
        const T = TROOP_TYPES[t], n = counts[t] ?? 0;
        return `<div class="tr-row ${n ? 'on' : ''}">
          <span class="tr-ico">${troopIconSVG(t, 34)}</span>
          <span class="tr-name"><b>${T.name}</b><small>CA ${T.armorClass} · ${T.damage} · ${T.hp} PV · ${T.men} uomini${T.range > 1 ? ` · gittata ${T.range}` : ''}</small><small class="tr-edges">${bonusLine(t)}</small></span>
          <span class="tr-step">
            <button data-side="${side}" data-type="${t}" data-d="-1" ${n ? '' : 'disabled'} title="Togli un plotone">−</button>
            <b>${n}</b>
            <button data-side="${side}" data-type="${t}" data-d="1" ${n >= TRAINING.maxPerType || total(counts) >= TRAINING.maxPlatoons ? 'disabled' : ''} title="Aggiungi un plotone">+</button>
          </span>
        </div>`;
      }).join('')}
    </div>`;
  const men = counts => TRAINING_TYPES.reduce((a, t) => a + (counts[t] ?? 0) * TROOP_TYPES[t].men, 0);
  const tally = counts => `<span class="tr-tally"><b>${total(counts)}</b>/${TRAINING.maxPlatoons} plotoni · ${men(counts)} uomini + comandante</span>`;

  function render() {
    const myHero = opts.hero();
    if (st.foeHero === myHero) st.foeHero = 'random';
    const foes = HERO_IDS.filter(h => h !== myHero);
    const fh = st.foeHero !== 'random' ? HEROES[st.foeHero] : null;
    const ready = total(st.mine) > 0 && total(st.foe) > 0;
    panel.innerHTML = `
      <button class="tr-close" data-act="close" title="Chiudi">✕</button>
      <header class="tr-head"><h2>⚒ Allenamento</h2><p>Arruola il tuo esercito, scegli il nemico e scendi in campo contro il computer. La battaglia non conta per la campagna.</p></header>
      <div class="tr-cols">
        <section class="tr-side red">
          <div class="tr-side-head">
            <span class="tr-portrait">${heroArtSVG(myHero, 'trm' + myHero)}</span>
            <div><h3>Il tuo esercito</h3><b class="tr-hero">${HEROES[myHero].name}</b><small>L'eroe si sceglie nella pagina iniziale.</small></div>
          </div>
          <div class="tr-presets"><button data-act="preset" data-side="mine" data-p="base">Esercito base</button><button data-act="preset" data-side="mine" data-p="random">Casuale</button><button data-act="preset" data-side="mine" data-p="empty">Svuota</button>${tally(st.mine)}</div>
          ${roster('mine', st.mine)}
        </section>
        <div class="tr-vs">⚔</div>
        <section class="tr-side blue">
          <div class="tr-side-head">
            <span class="tr-portrait">${fh ? heroArtSVG(fh.id, 'trf' + fh.id) : '<span class="tr-q">?</span>'}</span>
            <div><h3>L'avversario</h3><b class="tr-hero">${fh ? fh.name : 'Eroe a sorte'}</b><small>Guidato dal computer.</small></div>
          </div>
          <div class="tr-heroes">
            <button class="${st.foeHero === 'random' ? 'on' : ''}" data-act="foehero" data-h="random">🎲 A sorte</button>
            ${foes.map(h => `<button class="${st.foeHero === h ? 'on' : ''}" data-act="foehero" data-h="${h}">${HEROES[h].name}</button>`).join('')}
          </div>
          <h4>Difficoltà</h4>
          <div class="tr-diff">
            ${Object.values(DIFFICULTIES).map(d => `<button class="${st.difficulty === d.id ? 'on' : ''}" data-act="diff" data-d="${d.id}"><span>${d.icon}</span><b>${d.name}</b><small>${d.description}</small></button>`).join('')}
          </div>
          <h4>Truppe nemiche</h4>
          <div class="tr-presets"><button data-act="preset" data-side="foe" data-p="mirror">Come il mio</button><button data-act="preset" data-side="foe" data-p="base">Esercito base</button><button data-act="preset" data-side="foe" data-p="random">Casuale</button><button data-act="preset" data-side="foe" data-p="empty">Svuota</button>${tally(st.foe)}</div>
          ${roster('foe', st.foe)}
        </section>
      </div>
      <footer class="tr-foot">
        <div class="tr-fields"><span>Campo:</span>${Object.entries(SCENARIOS).map(([id, s]) => `<button class="${st.scenario === id ? 'on' : ''}" data-act="field" data-s="${id}" title="${s.description}">${s.name}</button>`).join('')}</div>
        <button class="primary tr-go" data-act="start" ${ready ? '' : 'disabled'}>${ready ? '⚔ Inizia l\'allenamento' : 'Serve almeno un plotone per parte'}</button>
      </footer>`;
  }

  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.d && b.dataset.type) {
      const c = st[b.dataset.side], t = b.dataset.type;
      c[t] = Math.max(0, Math.min(TRAINING.maxPerType, (c[t] ?? 0) + Number(b.dataset.d)));
      if (total(c) > TRAINING.maxPlatoons) c[t]--;
    }
    switch (b.dataset.act) {
      case 'close': modal.hidden = true; return;
      case 'preset': {
        const p = b.dataset.p;
        st[b.dataset.side] = toCounts(p === 'base' ? BASE_ARMY : p === 'random' ? randomArmy(6) : p === 'mirror' ? toList(st.mine) : []);
        break;
      }
      case 'foehero': st.foeHero = b.dataset.h; break;
      case 'diff': st.difficulty = b.dataset.d; break;
      case 'field': st.scenario = b.dataset.s; break;
      case 'start': save(); opts.start(lastTrainingRequest()); return;
    }
    save(); render();
  });
  modal.addEventListener('click', e => { if (e.target === modal) modal.hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) modal.hidden = true; });

  return {
    open() { st = load(); render(); modal.hidden = false; },
    close() { modal.hidden = true; },
  };
}
