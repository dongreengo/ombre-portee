/* Vecteurs 3D ([x, y, z]) et matrices 3×3 (tableau de 9 nombres, ligne par ligne).
   Repère « monde » de toute l'appli : origine sur la LED, X vers la droite (pour quelqu'un
   qui regarde le mur), Y vers le haut, Z vers le mur. Toutes les longueurs sont en mm. */

export const RAD = Math.PI / 180;

export const ajouter = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const soustraire = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const fois = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const scalaire = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vectoriel = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norme = (a) => Math.hypot(a[0], a[1], a[2]);
export function unitaire(a) {
  const n = norme(a);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
}
/* Moyenne de points (centre d'un polygone plan, assez précis pour servir d'origine). */
export function moyenne(pts) {
  const m = [0, 0, 0];
  for (const p of pts) { m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; }
  return fois(m, 1 / pts.length);
}

/* ---------- Matrices 3×3 ---------- */
export function m3Produit(A, B) {
  const C = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return C;
}
export function m3Vecteur(A, v) {
  return [
    A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
    A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
    A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
  ];
}
export const m3Transposee = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
export function m3Determinant(A) {
  return A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
}
export function m3Inverse(A) {
  const d = m3Determinant(A);
  if (!Number.isFinite(d) || Math.abs(d) < 1e-14) throw new Error('Matrice non inversible');
  const k = 1 / d;
  return [
    (A[4] * A[8] - A[5] * A[7]) * k, (A[2] * A[7] - A[1] * A[8]) * k, (A[1] * A[5] - A[2] * A[4]) * k,
    (A[5] * A[6] - A[3] * A[8]) * k, (A[0] * A[8] - A[2] * A[6]) * k, (A[2] * A[3] - A[0] * A[5]) * k,
    (A[3] * A[7] - A[4] * A[6]) * k, (A[1] * A[6] - A[0] * A[7]) * k, (A[0] * A[4] - A[1] * A[3]) * k,
  ];
}

/* Rotation (angles en degrés) :
   - lacet   : tourne vers la droite (l'axe Z part vers +X) ;
   - tangage : incline vers le haut (l'axe Z part vers +Y) ;
   - roulis  : fait tourner dans son plan (X part vers +Y).
   Ordre : roulis, puis tangage, puis lacet. */
export function rotation(lacet = 0, tangage = 0, roulis = 0) {
  const a = lacet * RAD, b = tangage * RAD, c = roulis * RAD;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  const Ry = [ca, 0, sa, 0, 1, 0, -sa, 0, ca];
  const Rx = [1, 0, 0, 0, cb, sb, 0, -sb, cb];
  const Rz = [cc, -sc, 0, sc, cc, 0, 0, 0, 1];
  return m3Produit(Ry, m3Produit(Rx, Rz));
}
