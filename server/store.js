// Salvataggio su disco di campagne e partite: un riavvio del server (es. docker compose
// up --build dopo un aggiornamento) non fa perdere eserciti, oro, giorni e battaglie in corso.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const FILE = path.join(DIR, 'stato.json');

export function loadState() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error('Stato salvato illeggibile:', e.message); return null; }
}

let timer = null;
export function scheduleSave(snapshot) {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(FILE + '.tmp', JSON.stringify(snapshot()));
      fs.renameSync(FILE + '.tmp', FILE);
    } catch (e) { console.error('Salvataggio non riuscito:', e.message); }
  }, 1000);
}
