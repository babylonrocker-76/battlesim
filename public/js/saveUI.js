// Salvare e riprendere le partite: finestra "Salva partita" (campagna e battaglia) e
// elenco delle partite salvate nella lobby (riprendi, scarica, elimina, carica da file).
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const when = t => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function download(file) {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const a = document.createElement('a');
  const name = String(file.name || 'partita').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-').toLowerCase() || 'partita';
  a.href = URL.createObjectURL(blob); a.download = `battlesim-${name}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function modal(html) {
  const wrap = document.createElement('div');
  wrap.className = 'save-modal';
  wrap.innerHTML = `<div class="sm-box">${html}</div>`;
  document.body.append(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-sm=close]')) wrap.remove(); });
  return wrap;
}

// finestra "Salva partita" dalla campagna o dalla battaglia
export function openSaveDialog(socket, token, { defaultName = '', toast = alert } = {}) {
  const m = modal(`<h3>💾 Salva la partita</h3>
    <p class="muted">Il salvataggio contiene tutto: mappa, oro, truppe, carte, eventi, condotta e le battaglie in corso. Lo ritrovi nella lobby, sotto <b>Partite salvate</b>, anche dopo giorni.</p>
    <label>Nome <input id="sm-name" maxlength="60" value="${esc(defaultName)}"></label>
    <div class="sm-btns"><button class="primary" data-sm="save">Salva</button><button data-sm="file" title="Scarica il salvataggio sul tuo computer: potrai caricarlo anche su un altro server">⬇ Scarica come file</button><button data-sm="close">Annulla</button></div>`);
  const input = m.querySelector('#sm-name');
  input.focus(); input.select();
  const save = () => socket.emit('save:create', { name: input.value.trim() || defaultName, token }, res => {
    if (!res.ok) return toast(res.error);
    m.remove(); toast(`Partita salvata: «${res.save.name}»`);
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
  m.querySelector('[data-sm=save]').onclick = save;
  m.querySelector('[data-sm=file]').onclick = () => socket.emit('save:export', { token }, res => {
    if (!res.ok) return toast(res.error);
    download({ ...res.file, name: input.value.trim() || res.file.name });
    m.remove(); toast('File di salvataggio scaricato');
  });
}

export function goToSave(res) {
  if (res.kind === 'campaign') { localStorage.setItem('bs-campaign', res.code); location.href = `/campagna.html?campagna=${res.code}`; }
  else location.href = `/?partita=${res.code}`;
}

// elenco nella lobby
export function mountSavesList(el, socket, token, { toast = alert } = {}) {
  let armed = null;
  const render = saves => {
    el.innerHTML = `<div class="sv-head"><b>💾 Partite salvate</b>
      <label class="sv-import" title="Carica un salvataggio scaricato in precedenza">Carica da file<input type="file" accept=".json,application/json" hidden></label></div>
      ${saves.length ? `<ul class="sv-list">${saves.map(s => {
        const m = s.summary ?? {};
        const what = s.kind === 'campaign'
          ? `${m.theatre === 'crociata' ? '✠ ' : '⚜ '}${esc(m.heroName ?? 'Campagna')} · ${esc(m.date ?? `giorno ${m.day ?? '?'}`)} · 💰 ${m.gold ?? 0} · 🏆 ${m.glory ?? 0}${m.service ? ` · al servizio di ${esc(m.service)}` : ''}${m.battle ? ' · ⚔ in battaglia' : ''}`
          : `Battaglia · ${esc(m.scenarioName ?? '')} · ${esc(m.heroName ?? '')} · turno ${m.turn ?? 1}`;
        return `<li data-id="${esc(s.id)}"><div class="sv-txt"><b>${esc(s.name)}</b><small>${what}</small><small class="muted">salvata ${when(s.savedAt)}${s.imported ? ' · da file' : ''}</small></div>
          <button class="primary" data-sv="load">Riprendi</button><button data-sv="file" title="Scarica come file">⬇</button>
          <button data-sv="del" title="Elimina">${armed === s.id ? 'Sicuro?' : '✕'}</button></li>`;
      }).join('')}</ul>` : '<p class="muted sv-empty">Nessuna partita salvata. Nella campagna o in battaglia premi 💾 Salva.</p>'}`;
    el.querySelector('input[type=file]').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 8e6) return toast('File troppo grande');
      f.text().then(txt => {
        let file; try { file = JSON.parse(txt); } catch { return toast('Il file non è un salvataggio valido'); }
        socket.emit('save:import', { file, token }, res => { if (!res.ok) return toast(res.error); toast(`Caricata «${res.save.name}»`); refresh(); });
      });
    };
  };
  const refresh = () => socket.emit('save:list', { token }, res => { if (res.ok) { el.hidden = false; render(res.saves); } });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-sv]'); if (!b) return;
    const id = b.closest('li').dataset.id;
    if (b.dataset.sv === 'load') socket.emit('save:load', { id, token }, res => res.ok ? goToSave(res) : toast(res.error));
    if (b.dataset.sv === 'file') socket.emit('save:export', { id, token }, res => res.ok ? download(res.file) : toast(res.error));
    if (b.dataset.sv === 'del') {
      if (armed !== id) { armed = id; refresh(); setTimeout(() => { if (armed === id) { armed = null; refresh(); } }, 4000); return; }
      armed = null;
      socket.emit('save:delete', { id, token }, res => { if (!res.ok) toast(res.error); refresh(); });
    }
  });
  refresh();
  return refresh;
}
