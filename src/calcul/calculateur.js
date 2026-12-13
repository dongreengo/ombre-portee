/* Chef d'orchestre du calcul des pochoirs : à chaque changement du projet, envoie le travail au
   travailleur (un seul calcul à la fois, le plus récent gagne), lui passe les images nécessaires,
   et diffuse le résultat (« pochoirs:change »). Sans travailleur, calcule dans la page. */
import { ecouter, emettre } from '../noyau/bus.js';
import { differer } from '../noyau/utils.js';
import * as images from '../noyau/images.js';
import { imagesUtilisees } from '../noyau/modele.js';
import { calculerScene } from '../geometrie/scene.js';
import { calculerAssemblage } from '../geometrie/assemblage.js';

/* Ce qui agit sur les pochoirs : tout le projet sauf son nom, l'assemblage et l'export. Si seul ceci change,
   les pochoirs sont gardés et seul l'assemblage (rapide) est refait, dans la page. */
const cleCalcul = (p) => JSON.stringify({ ...p, id: 0, nom: 0, assemblage: 0, export: 0 });

let travailleur = null, occupe = false, attente = null, num = 0, dernier = null;
const envoyees = new Set(), introuvables = new Set();
const repli = { sources: new Map(), cache: new Map() };

function creerTravailleur() {
  try {
    const w = new Worker(new URL('./travailleur.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => fini(e.data);
    w.onerror = (e) => {
      console.warn('[calcul] travailleur indisponible, calcul dans la page', e.message);
      e.preventDefault?.();
      travailleur = null; envoyees.clear(); occupe = false;
      if (dernierProjet) { attente = dernierProjet; lancer(); }
    };
    return w;
  } catch (e) {
    console.warn('[calcul] pas de travailleur', e);
    return null;
  }
}

let dernierProjet = null, enVol = null;
export function demarrer() {
  travailleur = creerTravailleur();
  ecouter('projet:change', (p) => { attente = p; dernierProjet = p; planifier(); });
}
const planifier = differer(() => lancer(), 120);

export const resultat = () => dernier;
export const enCours = () => occupe || !!attente;

/* Résultat à jour (attend la fin du calcul en cours s'il y en a un). null en cas d'erreur. */
const attenteFin = [];
export function attendreResultat() {
  if (!occupe && !attente && dernier) return Promise.resolve(dernier);
  return new Promise((ok) => attenteFin.push(ok));
}

async function lancer() {
  if (occupe || !attente) return;
  const p = attente; attente = null; occupe = true; enVol = p;
  const n = ++num;
  if (dernier && dernier.cle === cleCalcul(p)) { setTimeout(() => fini({ ...dernier, num: n }), 0); return; }
  emettre('calcul:etat', { etat: 'en-cours' });
  for (const id of imagesUtilisees(p)) {
    if (envoyees.has(id) || introuvables.has(id)) continue;
    try {
      const g = await images.chargerGris(id);
      if (travailleur) travailleur.postMessage({ type: 'image', id, l: g.l, h: g.h, gris: g.gris });
      else repli.sources.set(id, g);
      envoyees.add(id);
    } catch (e) {
      console.warn('[calcul] image', id, e);
      introuvables.add(id);
    }
  }
  if (travailleur) travailleur.postMessage({ type: 'calcul', num: n, projet: p });
  else {
    setTimeout(async () => {
      try {
        const { calculerTout } = await import('./calcul.js');
        fini({ num: n, ...calculerTout(p, repli.sources, repli.cache) });
      } catch (e) { fini({ num: n, erreur: e.message }); }
    }, 0);
  }
}

function fini(r) {
  occupe = false;
  r.projet = enVol; // le projet exact qui a donné ce résultat (pour l'export)
  if (r.erreur) {
    console.error('[calcul]', r.erreur);
    emettre('calcul:etat', { etat: 'erreur', message: r.erreur });
  } else {
    r.cle = cleCalcul(r.projet);
    try { r.assemblage = calculerAssemblage(calculerScene(r.projet), r.pochoirs, r.projet); }
    catch (e) { console.error('[assemblage]', e); r.assemblage = null; }
    dernier = r;
    emettre('pochoirs:change', r);
    emettre('calcul:etat', { etat: attente ? 'en-cours' : 'pret' });
  }
  if (attente) lancer();
  else for (const ok of attenteFin.splice(0)) ok(r.erreur ? null : dernier);
}
