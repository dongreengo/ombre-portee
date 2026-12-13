/* Triangulation d'un polygone avec trous, par « oreilles » (méthode d'earcut : trous reliés au contour par un
   pont, oreilles cherchées avec un index en courbe de Morton pour rester rapide sur des milliers de points).
   trianguler(exterieur, trous) → liste de triangles [a, b, c] (points [x, y]), tournant dans le sens direct. */

class Noeud {
  constructor(i, x, y) { this.i = i; this.x = x; this.y = y; this.prev = null; this.next = null; this.z = 0; this.prevZ = null; this.nextZ = null; this.steiner = false; }
}

/* Aire signée « à la earcut » : négative pour un virage à gauche (sens direct, Y vers le haut). */
const aireT = (p, q, r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
const egaux = (a, b) => a.x === b.x && a.y === b.y;

function inserer(i, x, y, dernier) {
  const p = new Noeud(i, x, y);
  if (!dernier) { p.prev = p; p.next = p; }
  else { p.next = dernier.next; p.prev = dernier; dernier.next.prev = p; dernier.next = p; }
  return p;
}
function retirer(p) {
  p.next.prev = p.prev; p.prev.next = p.next;
  if (p.prevZ) p.prevZ.nextZ = p.nextZ;
  if (p.nextZ) p.nextZ.prevZ = p.prevZ;
}
function aireAnneau(pts, debut, fin) {
  let s = 0;
  for (let i = debut, j = fin - 1; i < fin; j = i++) s += (pts[j][0] - pts[i][0]) * (pts[i][1] + pts[j][1]);
  return s;
}
/* Liste chaînée d'un anneau ; direct = true : sens direct (contour), false : sens horaire (trou). */
function anneau(pts, debut, fin, direct) {
  let dernier = null;
  if (direct === (aireAnneau(pts, debut, fin) > 0)) for (let i = debut; i < fin; i++) dernier = inserer(i, pts[i][0], pts[i][1], dernier);
  else for (let i = fin - 1; i >= debut; i--) dernier = inserer(i, pts[i][0], pts[i][1], dernier);
  if (dernier && egaux(dernier, dernier.next)) { retirer(dernier); dernier = dernier.next; }
  return dernier;
}
/* Enlève les points doublés et alignés. */
function filtrer(debut, fin) {
  if (!debut) return debut;
  if (!fin) fin = debut;
  let p = debut, encore;
  do {
    encore = false;
    if (!p.steiner && (egaux(p, p.next) || aireT(p.prev, p, p.next) === 0)) {
      retirer(p); p = fin = p.prev;
      if (p === p.next) break;
      encore = true;
    } else p = p.next;
  } while (encore || p !== fin);
  return fin;
}

const dansTriangle = (ax, ay, bx, by, cx, cy, px, py) =>
  (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py);

function estOreille(o) {
  const a = o.prev, b = o, c = o.next;
  if (aireT(a, b, c) >= 0) return false;
  let p = o.next.next;
  while (p !== o.prev) {
    if (dansTriangle(a.x, a.y, b.x, b.y, c.x, c.y, p.x, p.y) && aireT(p.prev, p, p.next) >= 0) return false;
    p = p.next;
  }
  return true;
}
function estOreilleZ(o, minX, minY, inv) {
  const a = o.prev, b = o, c = o.next;
  if (aireT(a, b, c) >= 0) return false;
  const x0 = Math.min(a.x, b.x, c.x), y0 = Math.min(a.y, b.y, c.y), x1 = Math.max(a.x, b.x, c.x), y1 = Math.max(a.y, b.y, c.y);
  const zMin = ordreZ(x0, y0, minX, minY, inv), zMax = ordreZ(x1, y1, minX, minY, inv);
  let p = o.prevZ, n = o.nextZ;
  const bloque = (q) => q !== a && q !== c && dansTriangle(a.x, a.y, b.x, b.y, c.x, c.y, q.x, q.y) && aireT(q.prev, q, q.next) >= 0;
  while (p && p.z >= zMin && n && n.z <= zMax) {
    if (bloque(p) || bloque(n)) return false;
    p = p.prevZ; n = n.nextZ;
  }
  while (p && p.z >= zMin) { if (bloque(p)) return false; p = p.prevZ; }
  while (n && n.z <= zMax) { if (bloque(n)) return false; n = n.nextZ; }
  return true;
}
function ordreZ(x, y, minX, minY, inv) {
  x = ((x - minX) * inv) | 0; y = ((y - minY) * inv) | 0;
  x = (x | (x << 8)) & 0x00FF00FF; x = (x | (x << 4)) & 0x0F0F0F0F; x = (x | (x << 2)) & 0x33333333; x = (x | (x << 1)) & 0x55555555;
  y = (y | (y << 8)) & 0x00FF00FF; y = (y | (y << 4)) & 0x0F0F0F0F; y = (y | (y << 2)) & 0x33333333; y = (y | (y << 1)) & 0x55555555;
  return x | (y << 1);
}
function indexer(debut, minX, minY, inv) {
  let p = debut;
  do { if (p.z === 0) p.z = ordreZ(p.x, p.y, minX, minY, inv); p.prevZ = p.prev; p.nextZ = p.next; p = p.next; } while (p !== debut);
  p.prevZ.nextZ = null; p.prevZ = null;
  trierZ(p);
}
/* Tri fusion de la liste chaînée sur z (en place). */
function trierZ(liste) {
  let taille = 1, n;
  do {
    let p = liste, q, e, queue = null;
    liste = null; n = 0;
    while (p) {
      n++; q = p;
      let pT = 0;
      for (let i = 0; i < taille; i++) { pT++; q = q.nextZ; if (!q) break; }
      let qT = taille;
      while (pT > 0 || (qT > 0 && q)) {
        if (pT !== 0 && (qT === 0 || !q || p.z <= q.z)) { e = p; p = p.nextZ; pT--; } else { e = q; q = q.nextZ; qT--; }
        if (queue) queue.nextZ = e; else liste = e;
        e.prevZ = queue; queue = e;
      }
      p = q;
    }
    queue.nextZ = null;
    taille *= 2;
  } while (n > 1);
  return liste;
}

function surSegment(p, q, r) { return q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) && q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y); }
const signe = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
function secants(p1, q1, p2, q2) {
  const o1 = signe(aireT(p1, q1, p2)), o2 = signe(aireT(p1, q1, q2)), o3 = signe(aireT(p2, q2, p1)), o4 = signe(aireT(p2, q2, q1));
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && surSegment(p1, p2, q1)) return true;
  if (o2 === 0 && surSegment(p1, q2, q1)) return true;
  if (o3 === 0 && surSegment(p2, p1, q2)) return true;
  if (o4 === 0 && surSegment(p2, q1, q2)) return true;
  return false;
}
function coupePolygone(a, b) {
  let p = a;
  do {
    if (p.i !== a.i && p.next.i !== a.i && p.i !== b.i && p.next.i !== b.i && secants(p, p.next, a, b)) return true;
    p = p.next;
  } while (p !== a);
  return false;
}
const localementDedans = (a, b) => (aireT(a.prev, a, a.next) < 0
  ? aireT(a, b, a.next) >= 0 && aireT(a, a.prev, b) >= 0
  : aireT(a, b, a.prev) < 0 || aireT(a, a.next, b) < 0);
function milieuDedans(a, b) {
  let p = a, dedans = false;
  const px = (a.x + b.x) / 2, py = (a.y + b.y) / 2;
  do {
    if (((p.y > py) !== (p.next.y > py)) && p.next.y !== p.y && (px < (p.next.x - p.x) * (py - p.y) / (p.next.y - p.y) + p.x)) dedans = !dedans;
    p = p.next;
  } while (p !== a);
  return dedans;
}
function diagonaleValide(a, b) {
  return a.next.i !== b.i && a.prev.i !== b.i && !coupePolygone(a, b)
    && ((localementDedans(a, b) && localementDedans(b, a) && milieuDedans(a, b) && (aireT(a.prev, a, b.prev) || aireT(a, b.prev, b)))
      || (egaux(a, b) && aireT(a.prev, a, a.next) > 0 && aireT(b.prev, b, b.next) > 0));
}
/* Coupe le polygone en deux par la diagonale a–b (ou relie un trou par le pont a–b). */
function scinder(a, b) {
  const a2 = new Noeud(a.i, a.x, a.y), b2 = new Noeud(b.i, b.x, b.y), an = a.next, bp = b.prev;
  a.next = b; b.prev = a;
  a2.next = an; an.prev = a2;
  b2.next = a2; a2.prev = b2;
  bp.next = b2; b2.prev = bp;
  return b2;
}

function soignerCroisements(debut, tris) {
  let p = debut;
  do {
    const a = p.prev, b = p.next.next;
    if (!egaux(a, b) && secants(a, p, p.next, b) && localementDedans(a, b) && localementDedans(b, a)) {
      tris.push(a.i, p.i, b.i);
      retirer(p); retirer(p.next);
      p = debut = b;
    }
    p = p.next;
  } while (p !== debut);
  return filtrer(p);
}
function couperEnDeux(debut, tris, minX, minY, inv) {
  let a = debut;
  do {
    let b = a.next.next;
    while (b !== a.prev) {
      if (a.i !== b.i && diagonaleValide(a, b)) {
        let c = scinder(a, b);
        a = filtrer(a, a.next); c = filtrer(c, c.next);
        oreilles(a, tris, minX, minY, inv, 0);
        oreilles(c, tris, minX, minY, inv, 0);
        return;
      }
      b = b.next;
    }
    a = a.next;
  } while (a !== debut);
}
function oreilles(o, tris, minX, minY, inv, passe) {
  if (!o) return;
  if (!passe && inv) indexer(o, minX, minY, inv);
  let arret = o;
  while (o.prev !== o.next) {
    const prev = o.prev, next = o.next;
    if (inv ? estOreilleZ(o, minX, minY, inv) : estOreille(o)) {
      tris.push(prev.i, o.i, next.i);
      retirer(o);
      o = next.next; arret = next.next;
      continue;
    }
    o = next;
    if (o === arret) {
      if (!passe) oreilles(filtrer(o), tris, minX, minY, inv, 1);
      else if (passe === 1) { o = soignerCroisements(filtrer(o), tris); oreilles(o, tris, minX, minY, inv, 2); }
      else if (passe === 2) couperEnDeux(o, tris, minX, minY, inv);
      break;
    }
  }
}

/* ---------- Trous ---------- */
function plusAGauche(debut) {
  let p = debut, g = debut;
  do { if (p.x < g.x || (p.x === g.x && p.y < g.y)) g = p; p = p.next; } while (p !== debut);
  return g;
}
const secteurDansSecteur = (m, p) => aireT(m.prev, m, p.prev) < 0 && aireT(p.next, m, m.next) < 0;
function pontDuTrou(trou, ext) {
  let p = ext, qx = -Infinity, m = null;
  const hx = trou.x, hy = trou.y;
  do {
    if (hy <= p.y && hy >= p.next.y && p.next.y !== p.y) {
      const x = p.x + (hy - p.y) * (p.next.x - p.x) / (p.next.y - p.y);
      if (x <= hx && x > qx) { qx = x; m = p.x < p.next.x ? p : p.next; if (x === hx) return m; }
    }
    p = p.next;
  } while (p !== ext);
  if (!m) return null;
  const arret = m, mx = m.x, my = m.y;
  let tanMin = Infinity;
  p = m;
  do {
    if (hx >= p.x && p.x >= mx && hx !== p.x && dansTriangle(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)) {
      const tan = Math.abs(hy - p.y) / (hx - p.x);
      if (localementDedans(p, trou) && (tan < tanMin || (tan === tanMin && (p.x > m.x || (p.x === m.x && secteurDansSecteur(m, p)))))) { m = p; tanMin = tan; }
    }
    p = p.next;
  } while (p !== arret);
  return m;
}
function relierTrous(pts, debuts, ext) {
  const files = [];
  for (let k = 0; k < debuts.length; k++) {
    const d = debuts[k], f = k < debuts.length - 1 ? debuts[k + 1] : pts.length;
    const l = anneau(pts, d, f, false);
    if (!l) continue;
    if (l === l.next) l.steiner = true;
    files.push(plusAGauche(l));
  }
  files.sort((a, b) => a.x - b.x || a.y - b.y);
  for (const t of files) {
    const pont = pontDuTrou(t, ext);
    if (!pont) continue;
    const inverse = scinder(pont, t);
    filtrer(inverse, inverse.next);
    ext = filtrer(pont, pont.next);
  }
  return ext;
}

/* exterieur : [[x, y], …] ; trous : [[[x, y], …], …]. Renvoie des triangles [[x, y] × 3], sens direct. */
export function trianguler(exterieur, trous = []) {
  const pts = exterieur.slice(), debuts = [];
  for (const t of trous) { if (t.length < 3) continue; debuts.push(pts.length); pts.push(...t); }
  const n0 = debuts.length ? debuts[0] : pts.length;
  let ext = anneau(pts, 0, n0, true);
  if (!ext || ext.next === ext.prev) return [];
  if (debuts.length) ext = relierTrous(pts, debuts, ext);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, inv = 0;
  if (pts.length > 80) {
    for (const [x, y] of pts) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
    inv = Math.max(maxX - minX, maxY - minY);
    inv = inv !== 0 ? 32767 / inv : 0;
  }
  const idx = [];
  oreilles(ext, idx, minX, minY, inv, 0);
  const res = [];
  for (let k = 0; k < idx.length; k += 3) {
    const a = pts[idx[k]], b = pts[idx[k + 1]], c = pts[idx[k + 2]];
    const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    // Triangle plat (points alignés) gardé : l'enlever ouvrirait une fente dans le solide.
    res.push(s >= 0 ? [a, b, c] : [a, c, b]);
  }
  return reparerJonctions(res, pts, [exterieur, ...trous]);
}

/* Points alignés enlevés pendant la triangulation (le long d'une même droite, entre deux trous) : ils restent des
   sommets des contours, et un côté de triangle passe dessus (jonction en T, le solide ne serait pas fermé).
   On repère les côtés « orphelins » (ni partagés par deux triangles, ni côté d'un contour) et on coupe le
   triangle en éventail aux points qui sont dessus. */
function reparerJonctions(tris, pts, anneaux) {
  const cle = (q) => q[0] + ',' + q[1];
  const ka = (a, b) => { const A = cle(a), B = cle(b); return A < B ? A + '|' + B : B + '|' + A; };
  const bords = new Set();
  for (const r of anneaux) for (let i = 0; i < r.length; i++) bords.add(ka(r[i], r[(i + 1) % r.length]));
  const compte = new Map();
  for (const t of tris) for (let i = 0; i < 3; i++) { const k = ka(t[i], t[(i + 1) % 3]); compte.set(k, (compte.get(k) || 0) + 1); }
  const sur = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, res = [];
    if (!L2) return res;
    for (const v of pts) {
      const pr = (v[0] - a[0]) * dx + (v[1] - a[1]) * dy;
      if (pr <= 1e-12 * L2 || pr >= L2 * (1 - 1e-12)) continue;
      if (Math.abs((v[0] - a[0]) * dy - (v[1] - a[1]) * dx) > 1e-9 * L2) continue;
      res.push([pr, v]);
    }
    return res.sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  };
  const n0 = tris.length;
  for (let k = 0; k < n0; k++) {
    const t = tris[k];
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], key = ka(a, b);
      if (bords.has(key) || compte.get(key) !== 1) continue;
      const vs = sur(a, b);
      if (!vs.length) continue;
      const chaine = [a, ...vs, b];
      tris[k] = [chaine[0], chaine[1], c];
      for (let j = 1; j + 1 < chaine.length; j++) tris.push([chaine[j], chaine[j + 1], c]);
      break;
    }
  }
  return tris;
}