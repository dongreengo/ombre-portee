/* Couleur de la LED au fil du temps : fixe, cycle de couleurs (LED RGB) ou arc-en-ciel (fondu continu).
   Le calcul des pochoirs ne dépend pas de la couleur : seules les vues (mur, 3D) l'animent. */

export const TEINTES = [
  ['#fff1d6', 'Blanc chaud'], ['#ffffff', 'Blanc neutre'], ['#e6f0ff', 'Blanc froid'], ['#ffb15c', 'Bougie'],
  ['#ff3b30', 'Rouge'], ['#ff9500', 'Orange'], ['#ffd60a', 'Jaune'], ['#34c759', 'Vert'],
  ['#00c7be', 'Turquoise'], ['#0a84ff', 'Bleu'], ['#5e5ce6', 'Indigo'], ['#bf5af2', 'Violet'], ['#ff2d92', 'Rose'],
];
export const PALETTE_RGB = ['#ff3b30', '#ffd60a', '#34c759', '#00c7be', '#0a84ff', '#bf5af2'];

export function hexEnRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xfff2d8;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function teinte(h) { // h de 0 à 1 → couleur pure (saturée, lumineuse)
  const f = (n) => { const k = (n + h * 6) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
export const anime = (led) => led && (led.mode === 'cycle' || led.mode === 'arcenciel');

/* Couleur [r, g, b] (0 à 1) à l'instant t (secondes). */
export function couleurA(led, t) {
  if (!anime(led)) return hexEnRgb(led?.couleur);
  const periode = Math.max(0.5, +led.vitesse || 6);
  if (led.mode === 'arcenciel') return teinte(((t / periode) % 1 + 1) % 1);
  const l = (Array.isArray(led.couleurs) && led.couleurs.length ? led.couleurs : PALETTE_RGB).map(hexEnRgb);
  // Chaque couleur reste allumée, puis un court fondu vers la suivante.
  const pas = periode / l.length, i = Math.floor(t / pas) % l.length, f = (t % pas) / pas;
  const a = l[i], b = l[(i + 1) % l.length], m = f < 0.8 ? 0 : (f - 0.8) / 0.2;
  return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * m);
}
export const enHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
