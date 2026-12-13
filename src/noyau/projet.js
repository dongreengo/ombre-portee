/* Le projet ouvert : lecture, modification (avec annuler / rétablir), sauvegarde en localStorage,
   export et import JSON.
   Toute modification passe par modifier(libelle, fn) : on garde une copie avant / après,
   ce qui donne l'annulation gratuitement pour toutes les actions.
   Clés localStorage : ombre-portee:projets (liste), ombre-portee:projet:<id>, ombre-portee:courant. */
import { APP } from '../config.js';
import { emettre } from './bus.js';
import * as historique from './historique.js';
import { uid, cloner } from './utils.js';
import { projetParDefaut, completer, imagesUtilisees, harmoniser } from './modele.js';
import * as images from './images.js';

const K = {
  liste: APP.cle + ':projets',
  projet: (id) => APP.cle + ':projet:' + id,
  courant: APP.cle + ':courant',
};

let etat = null;
let minuteur = 0;

export const courant = () => etat;

/* ---------- Liste des projets ---------- */
function lireListe() {
  try { const l = JSON.parse(localStorage.getItem(K.liste)); return Array.isArray(l) ? l : []; }
  catch { return []; }
}
function ecrireListe(l) { localStorage.setItem(K.liste, JSON.stringify(l)); }
export function liste() { return lireListe().sort((a, b) => b.maj - a.maj); }

/* ---------- Sauvegarde ---------- */
function enregistrerMaintenant() {
  clearTimeout(minuteur);
  if (!etat) return;
  emettre('sauvegarde:etat', 'enCours');
  try {
    localStorage.setItem(K.projet(etat.id), JSON.stringify(etat));
    const l = lireListe().filter((x) => x.id !== etat.id);
    l.push({ id: etat.id, nom: etat.nom, maj: Date.now() });
    ecrireListe(l);
    localStorage.setItem(K.courant, etat.id);
    emettre('sauvegarde:etat', 'ok');
  } catch (e) {
    console.error(e);
    emettre('sauvegarde:etat', 'erreur');
  }
}
function programmerSauvegarde() {
  clearTimeout(minuteur);
  emettre('sauvegarde:etat', 'enCours');
  minuteur = setTimeout(enregistrerMaintenant, 300);
}
addEventListener('pagehide', () => { if (minuteur) enregistrerMaintenant(); });

function appliquer(nouveau) {
  etat = nouveau;
  emettre('projet:change', etat);
  programmerSauvegarde();
}

/* ---------- Démarrage ---------- */
export function demarrer() {
  localStorage.getItem(K.liste); // lève une erreur si le stockage est indisponible
  const id = localStorage.getItem(K.courant);
  const p = id && lireProjet(id);
  if (p) { etat = p; emettre('projet:change', etat); }
  else nouveau();
}

function lireProjet(id) {
  try {
    const brut = localStorage.getItem(K.projet(id));
    return brut ? completer(JSON.parse(brut)) : null;
  } catch { return null; }
}

/* ---------- Modifier (annulable) ---------- */
/* fusion : un nom commun pour les modifications qui se suivent (frappe dans un champ) → une seule annulation. */
export function modifier(libelle, fn, fusion) {
  const avant = cloner(etat), apres = cloner(etat);
  fn(apres);
  harmoniser(apres);
  if (JSON.stringify(avant) === JSON.stringify(apres)) return;
  historique.executer({ libelle, fusion, faire: () => appliquer(cloner(apres)), defaire: () => appliquer(cloner(avant)) });
}

/* ---------- Gestion des projets (non annulable : change de projet) ---------- */
function nomLibre(base = 'Ma lampe') {
  const noms = new Set(lireListe().map((x) => x.nom));
  if (!noms.has(base)) return base;
  let i = 2;
  while (noms.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

function ouvrirObjet(p) {
  enregistrerMaintenant();
  historique.vider();
  etat = p;
  emettre('projet:change', etat);
  enregistrerMaintenant();
}

export function nouveau() {
  const p = projetParDefaut();
  p.id = uid(); p.nom = nomLibre();
  ouvrirObjet(p);
}

export function ouvrir(id) {
  if (etat && id === etat.id) return;
  const p = lireProjet(id);
  if (p) ouvrirObjet(p);
}

export function dupliquer() {
  const p = cloner(etat);
  p.id = uid(); p.nom = nomLibre(etat.nom + ' (copie)');
  ouvrirObjet(p);
}

export function renommer(nom) {
  nom = String(nom || '').trim().slice(0, 80);
  if (nom) modifier('Renommer', (p) => { p.nom = nom; }, 'renommer');
}

export function supprimer(id) {
  localStorage.removeItem(K.projet(id));
  ecrireListe(lireListe().filter((x) => x.id !== id));
  if (etat && etat.id === id) {
    const reste = liste()[0];
    if (reste) { etat = null; ouvrir(reste.id); } else { etat = null; nouveau(); }
  }
  emettre('projets:liste');
}

/* Export JSON : le projet et ses images (en données intégrées), pour le passer sur un autre appareil. */
export async function exporterJSON() {
  const imgs = {};
  for (const id of tousIdsImages(etat)) {
    try { const d = await images.enDataURL(id); if (d) imgs[id] = d; } catch (e) { console.warn('[export] image', id, e); }
  }
  return JSON.stringify({ format: 'ombre-portee', version: etat.version, exporte: new Date().toISOString(), projet: etat, images: imgs }, null, 2);
}

/* Toutes les images citées par un projet (y compris celles des panneaux, même dans l'autre mode). */
function tousIdsImages(p) {
  const ids = new Set(imagesUtilisees(p));
  if (p.image?.source) ids.add(p.image.source.id);
  for (const v of Object.values(p.image?.parPanneau || {})) if (v?.source) ids.add(v.source.id);
  return [...ids];
}

/* Images citées par tous les projets enregistrés sur l'appareil (pour le ménage au démarrage). */
export function imagesDeTousLesProjets() {
  const ids = new Set(etat ? tousIdsImages(etat) : []);
  for (const x of lireListe()) { const p = lireProjet(x.id); if (p) for (const id of tousIdsImages(p)) ids.add(id); }
  return [...ids];
}

/* Import d'un fichier JSON exporté par l'appli. Renvoie le nom du projet importé. */
export async function importerJSON(texte) {
  let donnees;
  try { donnees = JSON.parse(texte); } catch { throw new Error('Ce fichier n\'est pas un JSON lisible.'); }
  const brut = donnees && donnees.format === 'ombre-portee' ? donnees.projet : donnees;
  if (!brut || typeof brut !== 'object' || !brut.boite || !brut.led || !brut.mur) throw new Error('Ce fichier n\'est pas un projet Ombre Portée.');
  if (donnees.images && typeof donnees.images === 'object') {
    for (const [id, d] of Object.entries(donnees.images)) {
      try { await images.depuisDataURL(id, d); } catch (e) { console.warn('[import] image', id, e); }
    }
  }
  const p = completer(brut);
  p.id = uid();
  p.nom = nomLibre(String(brut.nom || 'Projet importé').slice(0, 80));
  ouvrirObjet(p);
  return p.nom;
}
