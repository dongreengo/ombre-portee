/* Le cœur du calcul : correspondance exacte entre un panneau et une surface (mur, plafond).

   La LED est à l'origine. Un point X du panneau, la LED et le point Y de la surface sont alignés :
   Y = λ·X, avec λ = d / (n·X) pour la surface d'équation n·Y = d.
   Le panneau est un plan, repéré par (O, u, v) : X = O + x·u + y·v.
   La surface est repérée par (O', es, et) : s = (Y − O')·es, t = (Y − O')·et.
   Tout cela se résume à une matrice 3×3 (une homographie) : [s·w, t·w, w] = H · [x, y, 1].
   C'est exact : une droite du panneau reste une droite sur le mur ; seules les courbes devront
   être subdivisées (étape 2). */
import { scalaire, m3Produit, m3Inverse } from './vec.js';

/* Matrice « monde → surface ». S = { n, d, O, es, et }. */
export function matriceSurface(S) {
  const { n, d, O, es, et } = S;
  const Os = scalaire(O, es), Ot = scalaire(O, et);
  return [
    d * es[0] - Os * n[0], d * es[1] - Os * n[1], d * es[2] - Os * n[2],
    d * et[0] - Ot * n[0], d * et[1] - Ot * n[1], d * et[2] - Ot * n[2],
    n[0], n[1], n[2],
  ];
}

/* Matrice « panneau (x, y, 1) → monde ». R = { O, u, v }. */
export function matriceRepere(R) {
  return [R.u[0], R.v[0], R.O[0], R.u[1], R.v[1], R.O[1], R.u[2], R.v[2], R.O[2]];
}

/* Homographie panneau → surface. */
export function homographie(S, repere) {
  return m3Produit(matriceSurface(S), matriceRepere(repere));
}

export const inverser = m3Inverse;

/* Applique H à un point 2D. Renvoie null si le point part à l'infini ou vers l'arrière (w ≤ 0). */
export function appliquer(H, p) {
  const x = p[0], y = p[1];
  const w = H[6] * x + H[7] * y + H[8];
  if (!(w > 1e-12)) return null;
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/* Même calcul, sans contrôle du signe : pour l'inverse (surface → panneau), où w peut être négatif
   selon l'orientation, mais le point reste valable. */
export function appliquerBrut(H, p) {
  const x = p[0], y = p[1];
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/* Dérivées de l'homographie au point p : [ds/dx, ds/dy, dt/dx, dt/dy]. */
export function jacobien(H, p) {
  const x = p[0], y = p[1];
  const X = H[0] * x + H[1] * y + H[2], Y = H[3] * x + H[4] * y + H[5], w = H[6] * x + H[7] * y + H[8];
  const w2 = w * w;
  return [
    (H[0] * w - X * H[6]) / w2, (H[1] * w - X * H[7]) / w2,
    (H[3] * w - Y * H[6]) / w2, (H[4] * w - Y * H[7]) / w2,
  ];
}

/* Grossissement linéaire moyen au point p (racine du rapport des aires). */
export function grossissement(H, p) {
  const [a, b, c, d] = jacobien(H, p);
  return Math.sqrt(Math.abs(a * d - b * c));
}

/* Grossissements le plus fort et le plus faible au point p (étirement selon la direction). */
export function etirements(H, p) {
  const [a, b, c, d] = jacobien(H, p);
  const e = (a * a + b * b + c * c + d * d) / 2, f = Math.abs(a * d - b * c);
  const r = Math.sqrt(Math.max(0, e * e - f * f));
  return [Math.sqrt(e + r), Math.sqrt(Math.max(0, e - r))];
}

/* Projection directe d'un point 3D (monde) sur une surface, par intersection rayon / plan.
   Sert au découpage des zones et de contrôle indépendant dans les tests. */
export function projeterPoint(S, X) {
  const den = scalaire(S.n, X);
  if (!(den > 1e-12)) return null;
  const k = S.d / den;
  const Y = [X[0] * k - S.O[0], X[1] * k - S.O[1], X[2] * k - S.O[2]];
  return [scalaire(Y, S.es), scalaire(Y, S.et)];
}

/* Point 3D (monde) d'une surface à partir de ses coordonnées (s, t). */
export function pointSurface(S, st) {
  return [
    S.O[0] + st[0] * S.es[0] + st[1] * S.et[0],
    S.O[1] + st[0] * S.es[1] + st[1] * S.et[1],
    S.O[2] + st[0] * S.es[2] + st[1] * S.et[2],
  ];
}
