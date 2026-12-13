/* Thème clair / sombre / automatique (suit le réglage du téléphone ou du PC). */
import { emettre } from '../noyau/bus.js';
import { APP } from '../config.js';

export const THEMES = ['auto', 'clair', 'sombre'];
const CLE = APP.cle + ':theme';
let actuel = 'auto';

export function themeActuel() { return actuel; }

export function appliquer(theme) {
  actuel = THEMES.includes(theme) ? theme : 'auto';
  const racine = document.documentElement;
  if (actuel === 'auto') racine.removeAttribute('data-theme');
  else racine.setAttribute('data-theme', actuel === 'sombre' ? 'dark' : 'light');
  requestAnimationFrame(() => {
    const fond = getComputedStyle(racine).getPropertyValue('--bg').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fond || '#121014');
    // Appli Android : couleur des barres du téléphone (claires ou sombres).
    const sombre = actuel === 'sombre' || (actuel === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    try { window.OmbrePorteeAndroid?.setDark(sombre); } catch { /* hors de l'appli Android */ }
  });
  emettre('theme:change', actuel);
}

export function demarrer() {
  let t = 'auto';
  try { t = localStorage.getItem(CLE) || 'auto'; } catch { /* stockage indisponible */ }
  appliquer(t);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => actuel === 'auto' && appliquer('auto'));
}

export function suivant() { choisir(THEMES[(THEMES.indexOf(actuel) + 1) % THEMES.length]); }

export function choisir(t) {
  appliquer(t);
  try { localStorage.setItem(CLE, actuel); } catch { /* stockage indisponible */ }
}
