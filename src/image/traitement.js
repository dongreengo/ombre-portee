/* Traitement d'image et vectorisation, sans affichage (utilisé par le calcul, le « travailleur » et les tests).
   Flou, seuil d'Otsu, nettoyage des taches, distance exacte et simplification de contour : repris de
   « Photo → pochoir » (pochoir-v2), adaptés en modules.
   Le contour est tracé par « marching squares » sur un champ continu : précision sous le pixel. */

const INF = 1e20;

/* ---------- Flous ---------- */
function passeBoite(src, dst, w, h, r, horiz) {
  const n = horiz ? w : h, lignes = horiz ? h : w, pas = horiz ? 1 : w, ls = horiz ? w : 1, k = 1 / (2 * r + 1);
  for (let l = 0; l < lignes; l++) {
    const o = l * ls;
    let acc = src[o] * (r + 1);
    for (let i = 1; i <= r; i++) acc += src[o + Math.min(i, n - 1) * pas];
    for (let i = 0; i < n; i++) {
      dst[o + i * pas] = acc * k;
      acc += src[o + Math.min(i + r + 1, n - 1) * pas] - src[o + Math.max(i - r, 0) * pas];
    }
  }
}
function taillesBoites(s, n) {
  const wI = Math.sqrt(12 * s * s / n + 1);
  let wl = Math.floor(wI); if (wl % 2 === 0) wl--;
  const m = Math.round((12 * s * s - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  const z = []; for (let i = 0; i < n; i++) z.push(i < m ? wl : wl + 2);
  return z;
}
function flouBoites(src, w, h, s) {
  const a = Float32Array.from(src), b = new Float32Array(src.length);
  for (const z of taillesBoites(s, 3)) { const r = Math.max(0, (z - 1) / 2); if (!r) continue; passeBoite(a, b, w, h, r, true); passeBoite(b, a, w, h, r, false); }
  return a;
}
/* Flou gaussien d'écart-type s (pixels). */
export function flou(src, w, h, s) {
  const N = w * h;
  if (!(s > 0.15)) return Float32Array.from(src);
  if (s > 3.5) return flouBoites(src, w, h, s);
  const r = Math.ceil(s * 3), K = 2 * r + 1, k = new Float32Array(K);
  let somme = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * s * s)); k[i + r] = v; somme += v; }
  for (let i = 0; i < K; i++) k[i] /= somme;
  const tmp = new Float32Array(N), out = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let a = 0;
      for (let j = 0; j < K; j++) { let xx = x + j - r; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; a += src[o + xx] * k[j]; }
      tmp[o + x] = a;
    }
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let j = 0; j < K; j++) {
      let yy = y + j - r; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy;
      const oo = yy * w, kj = k[j];
      for (let x = 0; x < w; x++) out[o + x] += tmp[oo + x] * kj;
    }
  }
  return out;
}

/* Seuil d'Otsu (niveaux 0–255) : sépare au mieux le clair et le foncé. */
export function otsu(a) {
  const hist = new Float64Array(256);
  for (let i = 0; i < a.length; i++) hist[Math.max(0, Math.min(255, Math.round(a[i])))]++;
  const N = a.length;
  let somme = 0; for (let t = 0; t < 256; t++) somme += t * hist[t];
  let sB = 0, wB = 0, meilleur = 0, t0 = 127, t1 = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = N - wB; if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (somme - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > meilleur * (1 + 1e-9)) { meilleur = v; t0 = t1 = t; } else if (v >= meilleur * (1 - 1e-9)) t1 = t;
  }
  // Plusieurs seuils également bons (image déjà en noir et blanc) : on prend le milieu.
  return (t0 + t1) / 2 + 0.5;
}

/* ---------- Distance exacte (Felzenszwalb), dilatation / érosion par un disque ---------- */
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
/* Distance² de chaque pixel au pixel le plus proche où masque === val. */
export function distance2(masque, w, h, val) {
  const N = w * h, g = new Float32Array(N), M = Math.max(w, h);
  const f = new Float64Array(M), d = new Float64Array(M), v = new Int32Array(M), z = new Float64Array(M + 1);
  for (let i = 0; i < N; i++) g[i] = masque[i] === val ? 0 : INF;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1d(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) f[x] = g[o + x]; edt1d(f, w, d, v, z); for (let x = 0; x < w; x++) g[o + x] = d[x]; }
  return g;
}
export function dilater(m, w, h, r) { if (!(r >= 0.5)) return Uint8Array.from(m); const d = distance2(m, w, h, 1), o = new Uint8Array(m.length), r2 = r * r; for (let i = 0; i < m.length; i++) o[i] = d[i] <= r2 ? 1 : 0; return o; }
export function eroder(m, w, h, r) { if (!(r >= 0.5)) return Uint8Array.from(m); const d = distance2(m, w, h, 0), o = new Uint8Array(m.length), r2 = r * r; for (let i = 0; i < m.length; i++) o[i] = (m[i] && d[i] > r2) ? 1 : 0; return o; }

/* Taches de valeur val plus petites que aireMin pixels : on les inverse (rend la liste des pixels changés).
   Une tache qui touche le bord de l'image n'est pas touchée quand val = 0 (c'est le fond). */
export function nettoyer(m, W, H, aireMin, val) {
  const vu = new Uint8Array(m.length), pile = new Int32Array(m.length), liste = new Int32Array(m.length);
  const changes = [];
  for (let s = 0; s < m.length; s++) {
    if (vu[s] || m[s] !== val) continue;
    let sp = 0, n = 0, bord = false;
    pile[sp++] = s; vu[s] = 1;
    while (sp) {
      const i = pile[--sp]; liste[n++] = i;
      const x = i % W, y = (i / W) | 0;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) bord = true;
      if (x > 0 && !vu[i - 1] && m[i - 1] === val) { vu[i - 1] = 1; pile[sp++] = i - 1; }
      if (x < W - 1 && !vu[i + 1] && m[i + 1] === val) { vu[i + 1] = 1; pile[sp++] = i + 1; }
      if (y > 0 && !vu[i - W] && m[i - W] === val) { vu[i - W] = 1; pile[sp++] = i - W; }
      if (y < H - 1 && !vu[i + W] && m[i + W] === val) { vu[i + W] = 1; pile[sp++] = i + W; }
    }
    if (n < aireMin && !(val === 0 && bord)) for (let k = 0; k < n; k++) { m[liste[k]] = 1 - val; changes.push(liste[k]); }
  }
  return changes;
}

/* ---------- Simplification (Ramer–Douglas–Peucker sur une boucle fermée) ---------- */
export function simplifierBoucle(pts, eps) {
  const n = pts.length;
  if (n < 4 || !(eps > 0)) return pts;
  let loin = 0, dl = -1;
  for (let i = 1; i < n; i++) { const q = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (q > dl) { dl = q; loin = i; } }
  const anneau = pts.concat([pts[0]]), garder = new Uint8Array(anneau.length);
  garder[0] = garder[loin] = garder[anneau.length - 1] = 1;
  const pile = [[0, loin], [loin, anneau.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    if (b - a < 2) continue;
    let md = -1, mi = -1;
    const ax = anneau[a][0], ay = anneau[a][1], dx = anneau[b][0] - ax, dy = anneau[b][1] - ay, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d = L > 1e-12 ? Math.abs(dy * (anneau[i][0] - ax) - dx * (anneau[i][1] - ay)) / L : Math.hypot(anneau[i][0] - ax, anneau[i][1] - ay);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { garder[mi] = 1; pile.push([a, mi], [mi, b]); }
  }
  return anneau.filter((p, i) => garder[i] && i < anneau.length - 1);
}

/* ---------- Contours d'un champ (marching squares) ----------
   F : valeurs aux centres des pixels (w × h). La zone F > 0 est « dedans ».
   Renvoie des boucles fermées en coordonnées pixel (x, y) avec la zone F > 0 à gauche
   (sens trigonométrique pour un repère y vers le haut). Le bord de la grille est considéré « dehors ». */
export function contours(F, w, h) {
  // On travaille sur une grille agrandie d'une rangée « dehors » tout autour, pour fermer les boucles.
  const W = w + 2, H = h + 2;
  const val = (x, y) => (x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1 ? -1 : F[(y - 1) * w + (x - 1)]);
  // Identifiant d'arête : horizontale (x,y)-(x+1,y) → 2*(y*W+x) ; verticale (x,y)-(x,y+1) → 2*(y*W+x)+1.
  const point = new Map();
  const pointArete = (id) => {
    let p = point.get(id);
    if (p) return p;
    const k = id >> 1, x = k % W, y = (k / W) | 0, vert = id & 1;
    const a = val(x, y), b = vert ? val(x, y + 1) : val(x + 1, y);
    const t = a / (a - b);
    p = vert ? [x - 1, y - 1 + t] : [x - 1 + t, y - 1];
    point.set(id, p);
    return p;
  };
  const suivant = new Map(); // arête de départ → arête d'arrivée
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const v0 = val(x, y), v1 = val(x + 1, y), v2 = val(x + 1, y + 1), v3 = val(x, y + 1);
      const c = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const B = 2 * (y * W + x), R = 2 * (y * W + x + 1) + 1, T = 2 * ((y + 1) * W + x), L = 2 * (y * W + x) + 1;
      // Arêtes de la cellule : B (bas, y), R (droite, x+1), T (haut, y+1), L (gauche, x).
      // seg(a, b) enregistre le segment b → a : le « dedans » est alors à gauche (repère x droite, y haut),
      // donc le contour extérieur d'une zone tourne dans le sens trigonométrique (aire positive).
      const seg = (a, b) => suivant.set(b, a);
      switch (c) {
        case 1: seg(L, B); break;
        case 2: seg(B, R); break;
        case 3: seg(L, R); break;
        case 4: seg(R, T); break;
        case 5: { const m = (v0 + v1 + v2 + v3) / 4; if (m > 0) { seg(L, T); seg(R, B); } else { seg(L, B); seg(R, T); } break; }
        case 6: seg(B, T); break;
        case 7: seg(L, T); break;
        case 8: seg(T, L); break;
        case 9: seg(T, B); break;
        case 10: { const m = (v0 + v1 + v2 + v3) / 4; if (m > 0) { seg(B, L); seg(T, R); } else { seg(B, R); seg(T, L); } break; }
        case 11: seg(T, R); break;
        case 12: seg(R, L); break;
        case 13: seg(R, B); break;
        case 14: seg(B, L); break;
        default: break;
      }
    }
  }
  const boucles = [];
  for (const depart of suivant.keys()) {
    if (!suivant.has(depart)) continue;
    const boucle = [];
    let a = depart, garde = 0;
    while (suivant.has(a) && garde++ < 1e7) {
      const b = suivant.get(a);
      suivant.delete(a);
      boucle.push(pointArete(a));
      a = b;
      if (a === depart) break;
    }
    if (boucle.length >= 3) boucles.push(boucle);
  }
  return boucles;
}

export function aireBoucle(p) {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/* Test « point dans les boucles » (pair-impair), accéléré par bandes horizontales.
   Sert à la simulation : on teste la découpe réelle (les boucles vectorielles), pas l'image. */
export function creerTesteur(boucles, pasBande = 0.5) {
  let y0 = Infinity, y1 = -Infinity;
  for (const b of boucles) for (const p of b) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  if (!boucles.length || !(y1 > y0)) return () => false;
  const nb = Math.max(1, Math.ceil((y1 - y0) / pasBande));
  const bandes = Array.from({ length: nb }, () => []);
  for (const b of boucles) {
    for (let i = 0, n = b.length; i < n; i++) {
      const a = b[i], c = b[(i + 1) % n];
      if (a[1] === c[1]) continue;
      const lo = Math.min(a[1], c[1]), hi = Math.max(a[1], c[1]);
      const i0 = Math.max(0, Math.floor((lo - y0) / pasBande)), i1 = Math.min(nb - 1, Math.floor((hi - y0) / pasBande));
      for (let k = i0; k <= i1; k++) bandes[k].push(a[0], a[1], c[0], c[1]);
    }
  }
  return (x, y) => {
    if (y < y0 || y > y1) return false;
    const e = bandes[Math.min(nb - 1, Math.floor((y - y0) / pasBande))];
    let dedans = false;
    for (let i = 0; i < e.length; i += 4) {
      const ay = e[i + 1], cy = e[i + 3];
      if ((ay > y) !== (cy > y)) {
        const xi = e[i] + (y - ay) * (e[i + 2] - e[i]) / (cy - ay);
        if (xi > x) dedans = !dedans;
      }
    }
    return dedans;
  };
}

/* ---------- Image noir et blanc ----------
   src = { l, h, gris } (gris : Float32Array 0–255, luminance).
   Renvoie un champ « lumière » : > 0 là où la lumière doit passer (clair sur le mur), < 0 dans l'ombre. */
export function preparerImage(src, { seuilAuto = true, seuil = 128, inverser = false, lissage = 0 } = {}) {
  const g = lissage > 0 ? flou(src.gris, src.l, src.h, lissage) : src.gris;
  const s = seuilAuto ? otsu(g) : seuil;
  const champ = new Float32Array(g.length), signe = inverser ? -1 : 1;
  for (let i = 0; i < g.length; i++) champ[i] = signe * (g[i] - s);
  return { l: src.l, h: src.h, champ, seuil: s };
}

/* Valeur du champ en un point (x, y) en pixels (bilinéaire). Hors de l'image : valeur « dehors ». */
export function echantillonner(img, x, y, dehors) {
  const l = img.l, h = img.h, c = img.champ;
  const fx = x - 0.5, fy = y - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const v = (i, j) => (i < 0 || j < 0 || i >= l || j >= h ? dehors : c[j * l + i]);
  if (x0 >= 0 && y0 >= 0 && x0 < l - 1 && y0 < h - 1) {
    const o = y0 * l + x0;
    return (c[o] * (1 - tx) + c[o + 1] * tx) * (1 - ty) + (c[o + l] * (1 - tx) + c[o + l + 1] * tx) * ty;
  }
  return (v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty;
}
