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
