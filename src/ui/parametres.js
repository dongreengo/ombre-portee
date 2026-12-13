/* Paramètres de l'appli (pas du projet) : apparence, curseurs, bulles d'aide, valeurs des nouveaux projets.
   Gardés dans ce navigateur (localStorage), appliqués tout de suite (classes et variables sur <html>). */
import { APP } from '../config.js';
import { emettre } from '../noyau/bus.js';

const CLE = APP.cle + ':parametres';
export const ACCENTS = {
  orange: { nom: 'Orange', clair: '#B4560B', sombre: '#FFB547', douxClair: '#FBE8D3', douxSombre: '#3B2A12' },
  bleu: { nom: 'Bleu', clair: '#1F5FBF', sombre: '#7FB2FF', douxClair: '#DDE8FA', douxSombre: '#16253D' },
  vert: { nom: 'Vert', clair: '#1E7A46', sombre: '#5EDB98', douxClair: '#D9F1E3', douxSombre: '#123223' },
  violet: { nom: 'Violet', clair: '#6D3FC0', sombre: '#B79BFF', douxClair: '#E8DFFA', douxSombre: '#261B3D' },
  rose: { nom: 'Rose', clair: '#B8336A', sombre: '#FF8FBF', douxClair: '#F8DDE8', douxSombre: '#3A1626' },
};
export const TAILLES_TEXTE = [[90, 'Petite'], [100, 'Normale'], [112, 'Grande'], [125, 'Très grande']];

const DEFAUT = {
  curseurs: true,       // un curseur sous chaque valeur
  bulles: true,         // bouton « i » et bulle d'aide à côté des réglages
  texte: 100,           // taille du texte (%)
  accent: 'orange',
  animations: true,     // animations de la LED (RGB, arc-en-ciel) et des tiroirs
  nouveau: { boite: '', materiau: '' }, // valeurs des nouveaux projets ('' : celles de l'appli)
};

let actuels = null;

export function lire() {
  if (actuels) return actuels;
  let s = {};
  try { s = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* rien */ }
  actuels = { ...DEFAUT, ...s, nouveau: { ...DEFAUT.nouveau, ...(s.nouveau || {}) } };
  if (!ACCENTS[actuels.accent]) actuels.accent = 'orange';
  return actuels;
}

export function regler(cle, valeur) {
  const p = lire();
  if (cle.startsWith('nouveau.')) p.nouveau[cle.slice(8)] = valeur; else p[cle] = valeur;
  try { localStorage.setItem(CLE, JSON.stringify(p)); } catch { /* stockage plein : réglage gardé pour la session */ }
  appliquer();
  emettre('parametres:change', p);
}

export function reinitialiser() {
  actuels = null;
  try { localStorage.removeItem(CLE); } catch { /* rien */ }
  appliquer();
  emettre('parametres:change', lire());
}

/* Classes et variables CSS de la racine. */
export function appliquer(doc = document) {
  const p = lire(), r = doc.documentElement, a = ACCENTS[p.accent];
  r.classList.toggle('sans-curseurs', !p.curseurs);
  r.classList.toggle('sans-bulles', !p.bulles);
  r.classList.toggle('sans-animations', !p.animations);
  r.style.fontSize = p.texte === 100 ? '' : `${p.texte}%`;
  if (p.accent === 'orange') for (const v of ['--accent-c', '--accent-s', '--accent-doux-c', '--accent-doux-s']) r.style.removeProperty(v);
  else {
    r.style.setProperty('--accent-c', a.clair); r.style.setProperty('--accent-s', a.sombre);
    r.style.setProperty('--accent-doux-c', a.douxClair); r.style.setProperty('--accent-doux-s', a.douxSombre);
  }
  r.dataset.accent = p.accent;
}
