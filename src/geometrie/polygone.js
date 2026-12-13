/* Outils sur les polygones (listes de points [x, y] ou [x, y, z]). */
import { scalaire } from './vec.js';

/* Aire signée (positive si le polygone tourne dans le sens trigonométrique). */
export function aire(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/* Centre de gravité d'un polygone 2D (moyenne des sommets si l'aire est nulle). */
export function centroide(pts) {
  const A = aire(pts);
  if (Math.abs(A) < 1e-9) {
    let x = 0, y = 0;
    for (const p of pts) { x += p[0]; y += p[1]; }
    return [x / pts.length, y / pts.length];
  }
  let cx = 0, cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], c = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
  }
  return [cx / (6 * A), cy / (6 * A)];
}

export function boite(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return { x0, y0, x1, y1, l: x1 - x0, h: y1 - y0 };
}

export function unionBoites(boites) {
  const b = boites.filter(Boolean);
  if (!b.length) return null;
  const x0 = Math.min(...b.map((c) => c.x0)), y0 = Math.min(...b.map((c) => c.y0));
  const x1 = Math.max(...b.map((c) => c.x1)), y1 = Math.max(...b.map((c) => c.y1));
  return { x0, y0, x1, y1, l: x1 - x0, h: y1 - y0 };
}

/* Découpe d'un polygone 3D par le demi-espace m·X ≥ 0 (plan passant par la LED).
   Algorithme de Sutherland–Hodgman. */
export function couperDemiEspace(poly, m) {
  const out = [];
  for (let i = 0, n = poly.length; i < n; i++) {
    const P = poly[i], Q = poly[(i + 1) % n];
    const a = scalaire(m, P), b = scalaire(m, Q);
    if (a >= 0) out.push(P);
    if ((a >= 0) !== (b >= 0)) {
      const k = a / (a - b);
      out.push([P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k, P[2] + (Q[2] - P[2]) * k]);
    }
  }
  return out;
}

/* Découpe d'un polygone 2D par le demi-plan a·x + b·y + c ≥ 0. */
export function couperDemiPlan(poly, a, b, c) {
  const out = [];
  for (let i = 0, n = poly.length; i < n; i++) {
    const P = poly[i], Q = poly[(i + 1) % n];
    const fp = a * P[0] + b * P[1] + c, fq = a * Q[0] + b * Q[1] + c;
    if (fp >= 0) out.push(P);
    if ((fp >= 0) !== (fq >= 0)) {
      const k = fp / (fp - fq);
      out.push([P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k]);
    }
  }
  return out;
}

/* Intersection d'un polygone avec un polygone CONVEXE (les zones projetées le sont). */
export function intersectionConvexe(P, Q) {
  const sens = aire(Q) >= 0 ? 1 : -1;
  let r = P;
  for (let i = 0, n = Q.length; i < n && r.length; i++) {
    const A = Q[i], B = Q[(i + 1) % n];
    // côté intérieur : à gauche de AB si Q tourne dans le sens trigonométrique
    const a = -(B[1] - A[1]) * sens, b = (B[0] - A[0]) * sens;
    r = couperDemiPlan(r, a, b, -(a * A[0] + b * A[1]));
  }
  return r.length >= 3 ? r : [];
}

/* Rétrécit un polygone convexe de « marge » mm (bord non découpé du panneau).
   Renvoie null si le polygone disparaît. */
export function retrecirConvexe(pts, marge) {
  if (!(marge > 0)) return pts.map((p) => [p[0], p[1]]);
  const n = pts.length, sens = aire(pts) >= 0 ? 1 : -1;
  const lignes = [];
  for (let i = 0; i < n; i++) {
    const A = pts[i], B = pts[(i + 1) % n];
    let dx = B[0] - A[0], dy = B[1] - A[1];
    const L = Math.hypot(dx, dy);
    if (L < 1e-9) continue;
    dx /= L; dy /= L;
    const nx = -dy * sens, ny = dx * sens; // normale vers l'intérieur
    lignes.push({ px: A[0] + nx * marge, py: A[1] + ny * marge, dx, dy });
  }
  const out = [];
  for (let i = 0, m = lignes.length; i < m; i++) {
    const a = lignes[(i - 1 + m) % m], b = lignes[i];
    const det = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(det) < 1e-12) continue;
    const k = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / det;
    out.push([a.px + a.dx * k, a.py + a.dy * k]);
  }
  if (out.length < 3) return null;
  const A = aire(out);
  if (Math.sign(A) !== sens || Math.abs(A) < 1e-6) return null;
  // chaque côté (out[i] → out[i+1] est porté par la ligne i) doit garder son sens,
  // sinon le polygone s'est retourné
  if (out.length === lignes.length) {
    for (let i = 0; i < out.length; i++) {
      const p = out[i], q = out[(i + 1) % out.length], l = lignes[i];
      if ((q[0] - p[0]) * l.dx + (q[1] - p[1]) * l.dy < -1e-9) return null;
    }
  }
  return out;
}

/* Rétrécit un polygone convexe d'une marge différente pour chaque côté (marges[i] : côté i → i+1 ;
   0 garde le côté, une valeur négative l'élargit). Renvoie null si le polygone disparaît. */
export function retrecirCotes(pts, marges) {
  const sens = aire(pts) >= 0 ? 1 : -1, n = pts.length;
  // On part d'un grand polygone (le contour élargi) et on coupe par chaque demi-plan décalé.
  const b = boite(pts), m = Math.max(b.l, b.h) + Math.max(0, ...marges.map((x) => -x)) * 4 + 10;
  let r = [[b.x0 - m, b.y0 - m], [b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y1 + m]];
  if (sens < 0) r.reverse();
  for (let i = 0; i < n && r.length >= 3; i++) {
    const A = pts[i], B = pts[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 1e-9) continue;
    const nx = -(B[1] - A[1]) / L * sens, ny = (B[0] - A[0]) / L * sens; // normale vers l'intérieur
    r = couperDemiPlan(r, nx, ny, -(nx * A[0] + ny * A[1]) - (marges[i] || 0));
  }
  if (r.length < 3 || Math.abs(aire(r)) < 1e-6) return null;
  return r;
}

/* Remplace le côté droit d'un contour (de a à b, sur la ligne a → b) par une ligne brisée « profil »
   allant de a à b : contour d'une pièce dont le bord libre a été découpé. Les points du contour qui
   sont sur cette ligne sont cherchés (le contour peut avoir des créneaux ailleurs). */
export function insererProfil(contour, a, b, profil) {
  if (!profil || profil.length < 2) return contour;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const surLigne = (q) => Math.abs((q[0] - a[0]) * d[1] - (q[1] - a[1]) * d[0]) < 1e-5;
  const t = (q) => (q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1];
  const n = contour.length;
  for (let k = 0; k < n; k++) {
    const p = contour[k], q = contour[(k + 1) % n];
    if (!surLigne(p) || !surLigne(q) || t(q) <= t(p)) continue;
    const t0 = t(p), t1 = t(q);
    const milieu = profil.filter((x) => t(x) > t0 + 1e-6 && t(x) < t1 - 1e-6);
    return [...contour.slice(0, k + 1), ...milieu, ...contour.slice(k + 1)];
  }
  return contour;
}
