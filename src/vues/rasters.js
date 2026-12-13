/* Images (PNG en data URL) de la simulation et de l'image visée, pour les poser sur la vue du mur.
   Résultat gardé par objet de simulation (pas de recalcul si rien n'a changé). */
import { HORS_SURFACE } from '../geometrie/pochoir.js';

const cache = new WeakMap();

function hexEnRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xfff2d8;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* type : 'lumiere' (simulation fidèle), 'ponctuelle' (LED ponctuelle, tout ou rien) ou 'cible' (image visée).
   couleur : couleur de la LED. */
export function rasterSimulation(sim, type, couleur) {
  if (!sim) return null;
  let parType = cache.get(sim);
  if (!parType) { parType = {}; cache.set(sim, parType); }
  const cle = type + couleur;
  if (parType[cle]) return parType[cle];
  const c = document.createElement('canvas');
  c.width = sim.l; c.height = sim.h;
  const x = c.getContext('2d'), d = x.createImageData(sim.l, sim.h), px = d.data;
  const [r, g, b] = hexEnRgb(couleur);
  const src = type === 'cible' ? sim.cible : sim.lumiere, ecl = sim.eclairement;
  for (let k = 0, j = 0; k < src.length; k++, j += 4) {
    const v = src[k];
    if (type === 'lumiere' && ecl) {
      // Simulation fidèle : pénombre, épaisseur, baisse de l'éclairement, couleur de la LED, sur un mur sombre.
      if (v === HORS_SURFACE) { px[j + 3] = 0; continue; }
      const a = ecl[k] / 255;
      px[j] = 14 + (r - 14) * a; px[j + 1] = 12 + (g - 12) * a; px[j + 2] = 16 + (b - 16) * a; px[j + 3] = 255;
    } else if (type !== 'cible') {
      if (v === HORS_SURFACE) { px[j + 3] = 0; continue; }
      if (v) { px[j] = r; px[j + 1] = g; px[j + 2] = b; px[j + 3] = 255; } else { px[j] = 14; px[j + 1] = 12; px[j + 2] = 16; px[j + 3] = 235; }
    } else {
      if (v === 3) { px[j + 3] = 0; continue; }
      const dansRegion = sim.region[k] === 1;
      if (v === 1) { px[j] = 255; px[j + 1] = 255; px[j + 2] = 255; px[j + 3] = dansRegion ? 255 : 150; } else { px[j] = 20; px[j + 1] = 18; px[j + 2] = 22; px[j + 3] = dansRegion ? 230 : 130; }
    }
  }
  x.putImageData(d, 0, 0);
  const res = { url: c.toDataURL('image/png'), x: sim.x0, y: -sim.y1, l: sim.l * sim.px, h: sim.h * sim.py };
  parType[cle] = res;
  return res;
}

/* PNG de la simulation (mur, et plafond déplié au-dessus), pour montrer le rendu avant fabrication.
   echelle : agrandissement (lissé) de la grille de simulation. */
export async function pngSimulation(sim, couleur, echelle = 3) {
  const ra = rasterSimulation(sim, 'lumiere', couleur);
  if (!ra) return null;
  const img = new Image();
  img.src = ra.url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = sim.l * echelle; c.height = sim.h * echelle;
  const x = c.getContext('2d');
  x.fillStyle = '#0e0c10'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}