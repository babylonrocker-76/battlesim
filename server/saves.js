// Partite salvate: istantanee con nome di una campagna (con le sue battaglie in corso)
// o di una battaglia libera. Restano su disco (cartella salvataggi/ accanto a stato.json)
// finché il giocatore non le elimina, e si possono scaricare e ricaricare come file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.join(process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../data'), 'salvataggi');
export const SAVE_FORMAT = 'battlesim-salvataggio';
export const MAX_SAVES_PER_PLAYER = 30;

const file = id => path.join(DIR, `${id.replace(/[^a-z0-9-]/gi, '')}.json`);
const meta = ({ data, owner, ...m }) => m;

function readAll() {
  try {
    return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => {
      try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return null; }
    }).filter(Boolean);
  } catch { return []; }
}

export function listSaves(owner) {
  return readAll().filter(s => s.owner === owner).map(meta).sort((a, b) => b.savedAt - a.savedAt);
}

export function getSave(id, owner) {
  try {
    const s = JSON.parse(fs.readFileSync(file(id), 'utf8'));
    return s.owner === owner ? s : null;
  } catch { return null; }
}

// save = { kind: 'campaign'|'game', name, summary, data }
export function writeSave(owner, save) {
  const mine = listSaves(owner);
  if (mine.length >= MAX_SAVES_PER_PLAYER) throw new Error(`Hai già ${MAX_SAVES_PER_PLAYER} partite salvate: eliminane qualcuna`);
  const s = { format: SAVE_FORMAT, version: 1, id: crypto.randomUUID(), owner, savedAt: Date.now(), ...save };
  s.name = String(s.name || 'Partita salvata').slice(0, 60);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file(s.id), JSON.stringify(s));
  return meta(s);
}

export function deleteSave(id, owner) {
  const s = getSave(id, owner);
  if (!s) throw new Error('Salvataggio non trovato');
  fs.unlinkSync(file(id));
}

// file scaricato dal giocatore: si controlla la forma prima di accettarlo
const clean = x => {
  if (Array.isArray(x)) return x.map(clean);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).filter(([k]) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype').map(([k, v]) => [k, clean(v)]));
  return x;
};
export function validateImport(d0) {
  const d = clean(d0);
  if (!d || d.format !== SAVE_FORMAT || !['campaign', 'game'].includes(d.kind) || !d.data) throw new Error('Questo file non è una partita salvata di BattleSim');
  if (d.kind === 'campaign' && (!d.data.campaign?.armies || !Array.isArray(d.data.games))) throw new Error('Salvataggio della campagna incompleto');
  if (d.kind === 'game' && !d.data.game?.units) throw new Error('Salvataggio della battaglia incompleto');
  return { kind: d.kind, name: d.name, summary: d.summary ?? {}, data: d.data, imported: true, from: d.owner ?? null };
}
