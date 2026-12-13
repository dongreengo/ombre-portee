/* Images sources, gardées sur l'appareil (IndexedDB) : le projet ne garde que leur identifiant.
   Base « ombre-portee », magasin « images » : { id, nom, type, blob, l, h, date }.
   chargerGris(id) décode l'image en niveaux de gris (au plus TAILLE_MAX pixels de côté), avec un cache. */
import { uid } from './utils.js';

const BASE = 'ombre-portee', MAGASIN = 'images';
export const TAILLE_MAX = 2000;
let base = null;

function ouvrir() {
  if (base) return base;
  base = new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(MAGASIN)) r.result.createObjectStore(MAGASIN, { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { base = null; ko(r.error); };
  });
  return base;
}

async function transaction(mode, fn) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(MAGASIN, mode), st = tx.objectStore(MAGASIN);
    let res;
    const r = fn(st);
    if (r) r.onsuccess = () => { res = r.result; };
    tx.oncomplete = () => ok(res);
    tx.onerror = () => ko(tx.error);
    tx.onabort = () => ko(tx.error || new Error('Stockage refusé'));
  });
}

export const lire = (id) => transaction('readonly', (st) => st.get(id));
export const ids = () => transaction('readonly', (st) => st.getAllKeys());
/* Bibliothèque « Mes images » : liste sans les données (rapide), et marque « à garder » (jamais nettoyée). */
export async function liste() {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const res = [], r = db.transaction(MAGASIN, 'readonly').objectStore(MAGASIN).openCursor();
    r.onsuccess = () => { const c = r.result; if (!c) { ok(res.sort((a, b) => b.date - a.date)); return; } const v = c.value; res.push({ id: v.id, nom: v.nom, l: v.l, h: v.h, date: v.date, garder: !!v.garder, taille: v.blob?.size || 0 }); c.continue(); };
    r.onerror = () => ko(r.error);
  });
}
export async function garder(id, oui = true) {
  const rec = await lire(id);
  if (!rec) return;
  rec.garder = !!oui;
  await transaction('readwrite', (st) => st.put(rec));
}
export async function renommer(id, nom) {
  const rec = await lire(id);
  if (!rec) return;
  rec.nom = String(nom || 'image').slice(0, 120);
  await transaction('readwrite', (st) => st.put(rec));
}
export async function supprimer(id) { gris.delete(id); vignettes.delete(id); return transaction('readwrite', (st) => st.delete(id)); }

/* Ajoute une image (fichier ou Blob). Renvoie la référence à mettre dans le projet : { id, nom, l, h }. */
export async function ajouter(blob, nom, id = uid()) {
  let bmp;
  try { bmp = await createImageBitmap(blob); }
  catch { throw new Error('Image illisible (formats acceptés : JPEG, PNG, WebP, GIF, BMP, SVG…).'); }
  const l = bmp.width, h = bmp.height;
  bmp.close?.();
  const rec = { id, nom: String(nom || 'image').slice(0, 120), type: blob.type || 'image/png', blob, l, h, date: Date.now() };
  await transaction('readwrite', (st) => st.put(rec));
  return { id, nom: rec.nom, l, h };
}

/* ---------- Niveaux de gris (pour le calcul) ---------- */
const gris = new Map();
export function chargerGris(id) {
  if (gris.has(id)) return gris.get(id);
  const p = (async () => {
    const rec = await lire(id);
    if (!rec) throw new Error('Image introuvable sur cet appareil.');
    const bmp = await createImageBitmap(rec.blob);
    const k = Math.min(1, TAILLE_MAX / Math.max(bmp.width, bmp.height));
    const l = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(l, h) : Object.assign(document.createElement('canvas'), { width: l, height: h });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, l, h); // transparent = blanc (lumière)
    x.drawImage(bmp, 0, 0, l, h);
    bmp.close?.();
    const d = x.getImageData(0, 0, l, h).data, g = new Float32Array(l * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    return { id, l, h, gris: g };
  })();
  gris.set(id, p);
  p.catch(() => gris.delete(id));
  return p;
}

/* Petite vignette (URL d'objet) pour l'interface. */
const vignettes = new Map();
export async function vignette(id) {
  if (vignettes.has(id)) return vignettes.get(id);
  const rec = await lire(id);
  if (!rec) return null;
  const url = URL.createObjectURL(rec.blob);
  vignettes.set(id, url);
  return url;
}

/* ---------- Export / import avec le projet (JSON) ---------- */
export async function enDataURL(id) {
  const rec = await lire(id);
  if (!rec) return null;
  const url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(rec.blob); });
  return { nom: rec.nom, l: rec.l, h: rec.h, donnees: url };
}
export async function depuisDataURL(id, { nom, donnees }) {
  if (await lire(id)) return;
  const blob = await (await fetch(donnees)).blob();
  await ajouter(blob, nom, id);
}

/* Supprime les images qu'aucun projet enregistré n'utilise plus. */
/* Seules les images enregistrées avant « avant » sont concernées (pas celle qu'on vient d'ajouter). */
export async function nettoyerOrphelines(idsUtilises, avant = Date.now()) {
  const garder = new Set(idsUtilises);
  let n = 0;
  for (const id of await ids()) {
    if (garder.has(id)) continue;
    const rec = await lire(id);
    if (rec && !rec.garder && rec.date < avant) { await supprimer(id); n++; }
  }
  return n;
}
