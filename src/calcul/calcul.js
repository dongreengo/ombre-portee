/* Calcul complet d'un projet : scène, images prêtes (noir et blanc), pochoirs, simulation.
   Utilisé par le travailleur (en arrière-plan) et, s'il est indisponible, directement par la page. */
import { calculerScene } from '../geometrie/scene.js';
import { calculerPochoirs, simuler } from '../geometrie/pochoir.js';
import { preparerImage } from '../image/traitement.js';
import { imagesUtilisees } from '../noyau/modele.js';

const maintenant = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/* sources : Map id → { l, h, gris } ; cache : Map clé → image préparée (gardé entre deux calculs). */
export function calculerTout(projet, sources, cache, pixels = 250000) {
  const t0 = maintenant();
  const scene = calculerScene(projet);
  const imgs = new Map(), manquantes = [], seuils = {};
  const im = projet.image;
  for (const id of imagesUtilisees(projet)) {
    const src = sources.get(id);
    if (!src) { manquantes.push(id); continue; }
    const cle = [id, im.seuilAuto, im.seuil, im.inverser, im.lissage].join('|');
    let pr = cache.get(cle);
    if (!pr) {
      pr = preparerImage(src, im);
      cache.set(cle, pr);
      while (cache.size > 6) cache.delete(cache.keys().next().value);
    }
    imgs.set(id, pr);
    seuils[id] = pr.seuil;
  }
  const t1 = maintenant();
  const pochoirs = calculerPochoirs(scene, imgs, projet);
  const t2 = maintenant();
  const simulation = simuler(scene, pochoirs, imgs, projet, pixels);
  const t3 = maintenant();
  return { pochoirs, simulation, manquantes, seuils, durees: { images: t1 - t0, pochoirs: t2 - t1, simulation: t3 - t2 } };
}
