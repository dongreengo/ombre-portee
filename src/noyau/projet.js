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
  vignette: (id) => APP.cle + ':vignette:' + id,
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
  if (!etat || miroir) return;
  emettre('sauvegarde:etat', 'enCours');
  try {
    localStorage.setItem(K.projet(etat.id), JSON.stringify(etat));
    const l = lireListe(), ancien = l.find((x) => x.id === etat.id), reste = l.filter((x) => x.id !== etat.id);
    reste.push({ id: etat.id, nom: etat.nom, maj: Date.now(), ...(ancien?.modele ? { modele: true } : {}), ...(ancien?.cree ? { cree: ancien.cree } : { cree: Date.now() }) });
    const l2 = reste;
    ecrireListe(l2);
    localStorage.setItem(K.courant, etat.id);
    emettre('sauvegarde:etat', 'ok');
  } catch (e) {
    console.error(e);
    emettre('sauvegarde:etat', 'erreur');
  }
}
function programmerSauvegarde() {
  if (miroir) return;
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
  // Fenêtre de rendu : la modification est appliquée ici tout de suite, et envoyée à la fenêtre principale
  // (qui l'enregistre et la rend annulable).
  if (miroir) { etat = apres; emettre('projet:change', etat); miroir({ libelle, fusion, projet: cloner(apres) }); return; }
  historique.executer({ libelle, fusion, faire: () => appliquer(cloner(apres)), defaire: () => appliquer(cloner(avant)) });
}

/* Remplace tout le projet ouvert (annulable) : modification venue de la fenêtre de rendu. */
export function remplacer(libelle, nouveau, fusion) {
  if (!etat || !nouveau || nouveau.id !== etat.id) return;
  modifier(libelle, (p) => { for (const k of Object.keys(p)) delete p[k]; Object.assign(p, cloner(nouveau)); }, fusion);
}

/* ---------- Fenêtre de rendu (2ᵉ écran) : copie du projet de la fenêtre principale ---------- */
let miroir = null;
export const estMiroir = () => !!miroir;
/* envoyer({ libelle, fusion, projet }) : transmet une modification faite dans la fenêtre de rendu. */
export function demarrerMiroir(envoyer) { miroir = envoyer; }
export function recevoir(p) {
  if (!p) return;
  if (etat && JSON.stringify(etat) === JSON.stringify(p)) return;
  etat = completer(p);
  emettre('projet:change', etat);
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

/* Retouche d'un nouveau projet (lampe et matériau de départ choisis dans les Paramètres). */
let preparerNouveau = null;
export function quandNouveau(fn) { preparerNouveau = fn; }

export function nouveau() {
  const p = projetParDefaut();
  try { preparerNouveau?.(p); } catch (e) { console.warn('[nouveau]', e); }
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
  localStorage.removeItem(K.vignette(id));
  ecrireListe(lireListe().filter((x) => x.id !== id));
  if (etat && etat.id === id) {
    const reste = liste()[0];
    if (reste) { etat = null; ouvrir(reste.id); } else { etat = null; nouveau(); }
  }
  emettre('projets:liste');
}

/* ---------- Bibliothèque ---------- */
/* Un projet marqué « modèle » sert de point de départ : « Nouveau à partir de ce modèle » en fait une copie. */
export function marquerModele(id, oui) {
  const l = lireListe(), x = l.find((y) => y.id === id);
  if (!x) return;
  if (oui) x.modele = true; else delete x.modele;
  ecrireListe(l);
  emettre('projets:liste');
}
export function depuisModele(id) {
  const m = id === etat?.id ? cloner(etat) : lireProjet(id);
  if (!m) return;
  m.id = uid(); m.nom = nomLibre(m.nom.replace(/ \(copie\)$/, ''));
  ouvrirObjet(m);
}
/* Petite image du rendu (JPEG en data URL), pour les fiches de la bibliothèque. */
export function enregistrerVignette(id, url) {
  try { localStorage.setItem(K.vignette(id), url); } catch { /* stockage plein : pas de vignette */ }
}
export const vignette = (id) => localStorage.getItem(K.vignette(id));
/* Infos d'un projet enregistré, pour une fiche (sans l'ouvrir). */
export function resume(id) {
  const p = id === etat?.id ? etat : lireProjet(id);
  if (!p) return null;
  return { type: p.boite.type, l: p.boite.face?.l, h: p.boite.face?.h, profondeur: p.boite.profondeur, distance: p.mur.distance, surface: p.mur.surface || 'mur', image: p.image?.source?.nom || '' };
}

/* Sauvegarde complète : tous les projets, leurs vignettes et toutes les images (y compris « Mes images »). */
export async function exporterTout() {
  enregistrerMaintenant();
  const projets = [], imgs = {};
  const ids = new Set((await images.liste()).filter((x) => x.garder).map((x) => x.id));
  for (const x of lireListe()) {
    const p = lireProjet(x.id);
    if (!p) continue;
    projets.push({ ...x, projet: p, vignette: vignette(x.id) || undefined });
    for (const id of tousIdsImages(p)) ids.add(id);
  }
  for (const id of ids) {
    try { const d = await images.enDataURL(id); if (d) imgs[id] = d; } catch (e) { console.warn('[sauvegarde] image', id, e); }
  }
  const garder = (await images.liste()).filter((x) => x.garder).map((x) => x.id);
  return JSON.stringify({ format: 'ombre-portee-tout', version: APP.version, exporte: new Date().toISOString(), projets, images: imgs, garder });
}
/* Restaure une sauvegarde complète. Les projets déjà présents (même identifiant) sont remplacés seulement
   s'ils sont plus anciens. Renvoie le nombre de projets et d'images ajoutés. */
export async function importerTout(texte) {
  let d;
  try { d = JSON.parse(texte); } catch { throw new Error('Ce fichier n\'est pas un JSON lisible.'); }
  if (d?.format === 'ombre-portee') { const nom = await importerJSON(texte); return { projets: 1, images: 0, nom }; }
  if (d?.format !== 'ombre-portee-tout' || !Array.isArray(d.projets)) throw new Error('Ce fichier n\'est pas une sauvegarde Ombre Portée.');
  enregistrerMaintenant();
  let ni = 0, np = 0;
  for (const [id, x] of Object.entries(d.images || {})) {
    try { if (!(await images.lire(id))) { await images.depuisDataURL(id, x); ni++; } } catch (e) { console.warn('[restaurer] image', id, e); }
  }
  for (const id of d.garder || []) { try { await images.garder(id, true); } catch { /* rien */ } }
  const l = lireListe();
  for (const x of d.projets) {
    if (!x?.projet?.boite) continue;
    const p = completer(x.projet), deja = l.find((y) => y.id === x.id);
    if (deja && deja.maj >= (x.maj || 0)) continue;
    try {
      localStorage.setItem(K.projet(x.id), JSON.stringify(p));
      if (x.vignette) enregistrerVignette(x.id, x.vignette);
    } catch { throw new Error('Stockage du navigateur plein : supprime des projets avant de restaurer.'); }
    const entree = { id: x.id, nom: x.nom || p.nom, maj: x.maj || Date.now(), cree: x.cree || x.maj || Date.now(), ...(x.modele ? { modele: true } : {}) };
    if (deja) Object.assign(deja, entree); else l.push(entree);
    np++;
  }
  ecrireListe(l);
  emettre('projets:liste');
  if (etat && l.some((x) => x.id === etat.id)) { const p = lireProjet(etat.id); if (p && JSON.stringify(p) !== JSON.stringify(etat)) { historique.vider(); etat = p; emettre('projet:change', etat); } }
  return { projets: np, images: ni };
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
