// Cache della mappa della campagna nel browser (IndexedDB): la prima volta la mappa
// si disegna e si salva come immagine; le volte successive si carica in un attimo.
const DB = 'battlesim-cache', STORE = 'maps';

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function loadMap(key) {
  try {
    const blob = await tx('readonly', s => s.get(key));
    return blob ? await createImageBitmap(blob) : null;
  } catch { return null; }
}

export async function saveMap(key, canvas) {
  try {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.92));
    if (!blob) return;
    await tx('readwrite', s => { s.clear(); return s.put(blob, key); }); // tiene solo la versione attuale
  } catch { /* cache non disponibile (navigazione privata, spazio): pazienza */ }
}

export async function hasMap(key) {
  try { return (await tx('readonly', s => s.count(key))) > 0; } catch { return true; } // senza cache: non preparare
}
