// Visita guidata: un fumetto alla volta accanto alla cosa di cui parla, illuminata da un bordo d'oro.
// Il giocatore gioca davvero: la guida non blocca nulla e va avanti da sola quando fa la mossa richiesta.
//
// Passo: {
//   title, text      testo (stringa o funzione)
//   todo             cosa deve fare il giocatore («👉 ...»), se il passo aspetta una mossa
//   next             scritta del pulsante per andare avanti (se manca, il passo aspetta la mossa)
//   target()         rettangolo o elemento da illuminare; avoid(): riquadro che il fumetto non deve coprire
//   when()           il passo ha senso adesso? (se no si salta al primo passo successivo che ne ha)
//   done()           la mossa è stata fatta
//   enter()          all'ingresso nel passo
//   light            non scurisce il resto dello schermo (quando serve vedere anche la mappa)
//   extra            passo che compare solo in certe situazioni: non conta nella numerazione
// }
const val = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
const visible = el => !!el && el.getClientRects().length > 0;

function rectOf(t) {
  if (!t) return null;
  if (typeof t === 'string') t = document.querySelector(t);
  if (t instanceof Element) {
    if (!visible(t)) return null;
    const r = t.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  return t;
}

// posizione del fumetto (w × h) accanto al riquadro R: il primo lato con abbastanza spazio, altrimenti l'angolo che copre meno
export function placeBubble(R, w, h, W, H, gap = 16, m = 10) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  if (!R) return { left: (W - w) / 2, top: Math.max(m, (H - h) / 2) };
  const cx = clamp(R.left + R.width / 2 - w / 2, m, W - w - m), cy = clamp(R.top + R.height / 2 - h / 2, m, H - h - m);
  const sides = [
    { left: R.left + R.width + gap, top: cy }, { left: R.left - w - gap, top: cy },
    { left: cx, top: R.top - h - gap }, { left: cx, top: R.top + R.height + gap },
  ];
  const ok = sides.find(p => p.left >= m && p.top >= m && p.left + w <= W - m && p.top + h <= H - m);
  if (ok) return ok;
  const over = p => Math.max(0, Math.min(p.left + w, R.left + R.width) - Math.max(p.left, R.left)) * Math.max(0, Math.min(p.top + h, R.top + R.height) - Math.max(p.top, R.top));
  return [[m, m], [W - w - m, m], [m, H - h - m], [W - w - m, H - h - m]].map(([left, top]) => ({ left, top })).sort((a, b) => over(a) - over(b))[0];
}

let running = null;
// opts: { steps, paused(): nasconde la guida finché è vero, ended(): chiude la guida, onEnd(), startAt }
export function startTour({ steps, paused = () => false, ended = () => false, onEnd = () => {}, onStep = () => {}, startAt = 0 }) {
  running?.stop(false);
  const ring = document.createElement('div'); ring.className = 'tour-ring'; ring.hidden = true;
  const box = document.createElement('div'); box.className = 'tour-box'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-live', 'polite'); box.setAttribute('aria-label', 'Tutorial');
  document.body.append(ring, box);
  const main = steps.filter(s => !s.extra);
  let i = Math.min(startAt, steps.length - 1), entered = -1, html = '';

  const stop = (finished = true) => { clearInterval(timer); ring.remove(); box.remove(); if (running === self) running = null; if (finished) onEnd(); };
  const go = k => { if (k >= steps.length) return stop(); i = k; onStep(i); tick(); };
  const fits = s => (s.when ? !!s.when() : true);

  function tick() {
    if (ended()) return stop();
    const hide = () => { ring.hidden = box.hidden = true; };
    if (paused()) return hide();
    let s = steps[i];
    if (entered === i && s.done?.()) return go(i + 1);
    if (!fits(s)) {
      const k = steps.findIndex((x, n) => n > i && fits(x));
      if (k < 0) return hide();
      i = k; onStep(i); s = steps[i];
    }
    if (entered !== i) { entered = i; s.enter?.(); if (s.done?.()) return go(i + 1); }
    const n = main.indexOf(s) + 1;
    const out = `<div class="tour-head">${n ? `<span>Passo ${n} di ${main.length}</span>` : '<span>Da sapere</span>'}<button data-tour="skip">Chiudi il tutorial</button></div>
      <h3>${val(s.title)}</h3><div class="tour-text">${val(s.text)}</div>
      ${s.todo ? `<div class="tour-todo">👉 <span>${val(s.todo)}</span></div>` : ''}
      ${s.next ? `<div class="tour-btns"><button class="primary" data-tour="next">${val(s.next)}</button></div>` : ''}`;
    if (out !== html) { html = out; box.innerHTML = out; }
    const R = rectOf(val(s.target)), P = 6;
    box.hidden = false;
    ring.hidden = !R;
    if (R) Object.assign(ring.style, { left: `${R.left - P}px`, top: `${R.top - P}px`, width: `${R.width + 2 * P}px`, height: `${R.height + 2 * P}px` });
    ring.classList.toggle('todo', !!s.todo);
    ring.classList.toggle('light', !!s.light);
    const p = placeBubble(rectOf(val(s.avoid)) ?? R, box.offsetWidth, box.offsetHeight, innerWidth, innerHeight);
    box.style.left = `${p.left}px`; box.style.top = `${p.top}px`;
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-tour]'); if (!b) return;
    if (b.dataset.tour === 'skip') stop(); else go(i + 1);
  });
  const timer = setInterval(tick, 150);
  const self = { stop, get step() { return steps[i]; } };
  running = self;
  tick();
  return self;
}
