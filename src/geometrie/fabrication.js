/* Rendre un pochoir fabricable (étape 3), sur la grille fine du panneau.

   Le champ F (une valeur au centre de chaque pixel, en pixels de calcul) vaut > 0 là où la lumière passe
   (trou) et ≤ 0 dans la matière. Z est la limite permise : > 0 dans la fenêtre découpable, là où les
   rayons atteignent le mur ou le plafond. Les fonctions modifient F sur place, en coordonnées pixel :
   le centre du pixel (i, j) est au point (i, j).

   Épaisseur : le « pied » de la LED est le point du plan intérieur du panneau le plus proche de la LED.
   Un rayon qui passe au point p de la face intérieure ressort au point pied + (p − pied)(1 + k) de la
   face extérieure, avec k = épaisseur / distance LED → plan intérieur. Une découpe droite ne laisse donc
   passer que les points p dont l'image sur l'autre face est aussi dans le trou.

   Fonctions pures (pas d'affichage) : utilisées par le calcul des pochoirs et par les tests. */
import { distance2 } from '../image/traitement.js';

const INF = 1e20;

/* Valeur de F en un point quelconque (bilinéaire ; hors de la grille : valeur du bord). */
export function bilineaire(F, w, h, x, y) {
  x = x < 0 ? 0 : x > w - 1 ? w - 1 : x;
  y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0;
  const tx = x - x0, ty = y - y0, a = y0 * w, b = y1 * w;
  return (F[a + x0] * (1 - tx) + F[a + x1] * tx) * (1 - ty) + (F[b + x0] * (1 - tx) + F[b + x1] * tx) * ty;
}

export function masque(F, trous = true) {
  const m = new Uint8Array(F.length);
  if (trous) for (let k = 0; k < F.length; k++) m[k] = F[k] > 0 ? 1 : 0;
  else for (let k = 0; k < F.length; k++) m[k] = F[k] > 0 ? 0 : 1;
  return m;
}

/* Composantes connexes des pixels m === 1 (4 ou 8 voisins). lab : 0 hors masque, 1..n sinon. */
export function etiqueter(m, w, h, huit = false) {
  const N = m.length, lab = new Int32Array(N), pile = new Int32Array(N);
  const aire = [0], sx = [0], sy = [0];
  let n = 0;
  for (let s = 0; s < N; s++) {
    if (!m[s] || lab[s]) continue;
    n++; let sp = 0, a = 0, X = 0, Y = 0;
    pile[sp++] = s; lab[s] = n;
    while (sp) {
      const i = pile[--sp], x = i % w, y = (i - x) / w;
      a++; X += x; Y += y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!huit && dx && dy)) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (m[j] && !lab[j]) { lab[j] = n; pile[sp++] = j; }
        }
      }
    }
    aire.push(a); sx.push(X / a); sy.push(Y / a);
  }
  return { lab, n, aire, cx: sx, cy: sy };
}

/* Parties « fines » de m (valeur 1) : là où un disque de rayon r (pixels) ne tient pas.
   On ne garde que les parties assez profondes (au moins prof × r du reste) : un coin à angle droit,
   qu'un disque ne remplit jamais tout à fait, ne compte pas ; un coin aigu (< 84° environ), si.
   Renvoie aussi d0 (distance² au bord de m), qui sert à trouver l'axe des parties fines. */
export function partiesFines(m, w, h, r, prof = 0.5) {
  const N = m.length, fin = new Uint8Array(N);
  if (!(r >= 0.5)) return { fin, n: 0, d0: null };
  const r2 = r * r, d0 = distance2(m, w, h, 0);
  const centres = new Uint8Array(N);
  let nc = 0;
  for (let k = 0; k < N; k++) if (m[k] && d0[k] >= r2) { centres[k] = 1; nc++; }
  const d1 = nc ? distance2(centres, w, h, 1) : null;
  let nf = 0;
  for (let k = 0; k < N; k++) if (m[k] && !(d1 && d1[k] <= r2)) { fin[k] = 1; nf++; }
  if (!nf || !(prof > 0) || !d1) return { fin, n: nf, d0 };
  // Profondeur d'un pixel fin : distance au disque le plus proche (centre le plus proche − r).
  const seuil = (r + prof * r) ** 2;
  const { lab, n } = etiqueter(fin, w, h, true);
  const garde = new Uint8Array(n + 1);
  for (let k = 0; k < N; k++) if (lab[k] && d1[k] >= seuil) garde[lab[k]] = 1;
  nf = 0;
  for (let k = 0; k < N; k++) { if (fin[k] && !garde[lab[k]]) fin[k] = 0; else if (fin[k]) nf++; }
  return { fin, n: nf, d0 };
}

/* Élargit les trous trop fins (sens = 1) ou renforce la matière trop fine (sens = −1) jusqu'à une
   largeur 2r, autour de l'axe de chaque partie fine. Les trous ne dépassent jamais la limite Z. */
export function epaissirFins(F, Z, w, h, r, sens) {
  const N = F.length, m = masque(F, sens > 0);
  const { fin, n, d0 } = partiesFines(m, w, h, r);
  if (!n) return 0;
  // Axe : pixels fins les plus éloignés du bord, dans au moins une direction.
  const axe = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    if (!fin[k]) continue;
    const x = k % w, d = d0[k];
    const mx = (x === 0 || d >= d0[k - 1]) && (x === w - 1 || d >= d0[k + 1]);
    const my = (k < w || d >= d0[k - w]) && (k >= N - w || d >= d0[k + w]);
    if (mx || my) axe[k] = 1;
  }
  const d = distance2(axe, w, h, 1), lim = (r + 1.5) ** 2;
  for (let k = 0; k < N; k++) {
    if (d[k] >= lim) continue;
    const v = r - 0.5 - Math.sqrt(d[k]); // axe d'un pixel de large : largeur finale ≈ 2r
    if (sens > 0) { const c = v < Z[k] ? v : Z[k]; if (c > F[k]) F[k] = c; } else if (-v < F[k]) F[k] = -v;
  }
  return n;
}

/* Épaisseur, correction « élargir » : chaque trou est balayé de sa place sur la face intérieure à sa
   place sur la face extérieure. Avec une découpe droite de cette forme, tout rayon voulu passe.
   Limite : la zone permise Z, balayée de la même façon (un trou au bord de la fenêtre déborde un peu
   dans le bord plein, du côté où sortent les rayons), sans dépasser W (bord plein minimal gardé). */
export function balayer(F, Z, w, h, k, pied, W = null) {
  if (!(k > 0)) return;
  const m = masque(F, true), dT = distance2(m, w, h, 1), G = Float32Array.from(F);
  const [fx, fy] = pied;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const q = j * w + i;
      if (F[q] > 0 || (W && W[q] <= 0)) continue;
      const rx = i - fx, ry = j - fy, dep = Math.hypot(rx, ry) * k / (1 + k);
      if (dT[q] > (dep + 1.5) ** 2) continue;
      const n = Math.ceil(dep / 1.25) + 1;
      let best = F[q];
      for (let s = 1; s <= n; s++) {
        const f = 1 / (1 + k * s / n), v = bilineaire(F, w, h, fx + rx * f, fy + ry * f);
        if (v > best) best = v;
      }
      if (!(best > F[q])) continue;
      let zs = Z[q];
      if (best > zs) {
        // Le trou dépasse la zone permise : on la balaie aussi (seulement dans ce cas, plus rare).
        for (let s = 1; s <= n; s++) { const f = 1 / (1 + k * s / n), z = bilineaire(Z, w, h, fx + rx * f, fy + ry * f); if (z > zs) zs = z; }
        if (W && W[q] < zs) zs = W[q];
      }
      G[q] = best < zs ? best : zs;
    }
  }
  F.set(G);
}
/* Grille réduite d'un facteur f (moyenne par blocs f × f) : les contrôles n'ont pas besoin de la pleine finesse. */
export function reduire(F, w, h, f) {
  const W = Math.floor(w / f), H = Math.floor(h / f), G = new Float32Array(W * H), k = 1 / (f * f);
  for (let J = 0; J < H; J++) for (let I = 0; I < W; I++) {
    let s = 0;
    for (let y = J * f; y < J * f + f; y++) { const o = y * w; for (let x = I * f; x < I * f + f; x++) s += F[o + x]; }
    G[J * W + I] = s * k;
  }
  return { G, w: W, h: H };
}

/* Lumière qui traverse vraiment une découpe droite (masque, en pixels de la face intérieure). */
export function lumiereEffective(F, w, h, k, pied) {
  const E = new Uint8Array(F.length), [fx, fy] = pied;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const q = j * w + i;
      if (!(F[q] > 0)) continue;
      E[q] = bilineaire(F, w, h, fx + (i - fx) * (1 + k), fy + (j - fy) * (1 + k)) > 0 ? 1 : 0;
    }
  }
  return E;
}

/* Bande de matière (pont) de rayon r autour du segment a–b. */
export function tracerBande(F, w, h, a, b, r) {
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - 2)), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + r + 2));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - 2)), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + r + 2));
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let t = L2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) - r, k = y * w + x;
      if (d < F[k]) F[k] = d;
    }
  }
}

/* Simplification d'une ligne ouverte (Ramer–Douglas–Peucker). */
function simplifierLigne(p, eps) {
  if (p.length < 3) return p;
  const garder = new Uint8Array(p.length);
  garder[0] = garder[p.length - 1] = 1;
  const pile = [[0, p.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    if (b - a < 2) continue;
    const ax = p[a][0], ay = p[a][1], dx = p[b][0] - ax, dy = p[b][1] - ay, L = Math.hypot(dx, dy);
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L > 1e-9 ? Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / L : Math.hypot(p[i][0] - ax, p[i][1] - ay);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { garder[mi] = 1; pile.push([a, mi], [mi, b]); }
  }
  return p.filter((q, i) => garder[i]);
}

/* File de priorité (tas binaire), pour le plus court chemin. */
class Tas {
  constructor(n) { this.k = new Float64Array(n); this.v = new Int32Array(n); this.n = 0; this.cle = 0; }
  pousser(cle, val) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2);
      k.set(this.k); v.set(this.v); this.k = k; this.v = v;
    }
    let i = this.n++;
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= cle) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = cle; this.v[i] = val;
  }
  sortir() {
    const val = this.v[0]; this.cle = this.k[0];
    const n = --this.n, ck = this.k[n], cv = this.v[n];
    let i = 0;
    while (true) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
      if (this.k[c] >= ck) break;
      this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
    }
    this.k[i] = ck; this.v[i] = cv;
    return val;
  }
}

/* Ponts automatiques. Les îlots (matière qui n'est plus reliée au bord) sont reliés par les ponts les
   moins visibles une fois projetés : le « coût » d'un pixel de trou est l'aire qu'il couvre sur le mur
   (cout(i, j), grossissement en surface). On cherche en une passe, depuis toute la matière, le plus
   court chemin pondéré à travers les trous, puis l'arbre de ponts le moins coûteux qui relie tout
   (algorithme de Kruskal). Les zones « interdites » (ponts retirés à la main) ne sont pas traversées.
     r : demi-largeur du pont (pixels) ; parIlot : 1 ou 2 ; grand : aire mini (pixels) d'un îlot pour
     un 2ᵉ pont ; interdits : [[x, y, rayon], …] en pixels.
   Renvoie { ponts: [chemins en pixels], ilots: îlots trouvés, restants: îlots qu'on n'a pas pu relier }. */
export function ajouterPonts(F, w, h, { r, parIlot = 1, grand = Infinity, interdits = [], cout }) {
  const N = F.length, M = masque(F, false);
  const { lab, n, aire, cx, cy } = etiqueter(M, w, h, false);
  const bord = lab[0];
  const res = { ponts: [], ilots: Math.max(0, n - 1), restants: 0 };
  if (n <= 1 || !bord) return res;

  const interdit = new Uint8Array(N);
  for (const [x, y, R] of interdits) {
    for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(h - 1, Math.ceil(y + R)); j++)
      for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(w - 1, Math.ceil(x + R)); i++)
        if ((i - x) ** 2 + (j - y) ** 2 <= R * R) interdit[j * w + i] = 1;
  }
  const C = new Float32Array(N).fill(-1);
  const c = (q) => { if (C[q] < 0) { const x = q % w; C[q] = Math.max(1e-6, cout(x, (q - x) / w)); } return C[q]; };

  // Plus court chemin depuis toute la matière à la fois.
  const dist = new Float64Array(N).fill(INF), src = new Int32Array(N), par = new Int32Array(N).fill(-1);
  const tas = new Tas(1 << 16);
  for (let q = 0; q < N; q++) {
    if (!M[q]) continue;
    dist[q] = 0; src[q] = lab[q];
    const x = q % w, y = (q - x) / w;
    if ((x > 0 && !M[q - 1]) || (x < w - 1 && !M[q + 1]) || (y > 0 && !M[q - w]) || (y < h - 1 && !M[q + w])) tas.pousser(0, q);
  }
  const VX = [1, -1, 0, 0, 1, 1, -1, -1], VY = [0, 0, 1, -1, 1, -1, 1, -1], VL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
  while (tas.n) {
    const p = tas.sortir();
    if (tas.cle > dist[p]) continue;
    const x = p % w, y = (p - x) / w;
    for (let d = 0; d < 8; d++) {
      const xx = x + VX[d], yy = y + VY[d];
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      if (M[q] || interdit[q]) continue;
      const nd = dist[p] + c(q) * VL[d];
      if (nd < dist[q]) { dist[q] = nd; src[q] = src[p]; par[q] = p; tas.pousser(nd, q); }
    }
  }

  // Ponts possibles : deux pixels voisins atteints depuis deux morceaux différents.
  const cand = [];
  const ajouterCand = (a, b, pa, pb, cout) => { if (a !== b && cout < INF) cand.push({ a, b, pa, pb, cout }); };
  for (let q = 0; q < N; q++) {
    const x = q % w;
    for (const q2 of [x < w - 1 ? q + 1 : -1, q + w < N ? q + w : -1]) {
      if (q2 < 0) continue;
      const m1 = M[q], m2 = M[q2];
      if (m1 && m2) continue;
      if (!m1 && dist[q] >= INF) continue;
      if (!m2 && dist[q2] >= INF) continue;
      if (!m1 && !m2) ajouterCand(src[q], src[q2], q, q2, dist[q] + dist[q2] + (c(q) + c(q2)) / 2);
      else if (!m1) ajouterCand(src[q], lab[q2], q, q2, dist[q] + c(q) / 2);
      else ajouterCand(lab[q], src[q2], q, q2, dist[q2] + c(q2) / 2);
    }
  }
  cand.sort((u, v) => u.cout - v.cout);

  // Arbre le moins coûteux (Kruskal) avec un ensemble « union-find ».
  const pere = Int32Array.from({ length: n + 1 }, (_, i) => i);
  const trouver = (i) => { while (pere[i] !== i) { pere[i] = pere[pere[i]]; i = pere[i]; } return i; };
  const choisis = [];
  let reste = n - 1;
  for (const e of cand) {
    if (!reste) break;
    const ra = trouver(e.a), rb = trouver(e.b);
    if (ra === rb) continue;
    pere[ra] = rb; reste--; choisis.push(e);
  }
  // Îlots qui n'ont pas pu être reliés (tout passage interdit).
  const rb = trouver(bord);
  for (let i = 1; i <= n; i++) if (i !== bord && trouver(i) !== rb) res.restants++;

  // 2ᵉ pont pour les grands îlots, du côté opposé au premier (au moins 90° autour de l'îlot).
  if (parIlot >= 2) {
    const angle = (ilot, q) => { const x = q % w; return Math.atan2((q - x) / w - cy[ilot], x - cx[ilot]); };
    const ecart = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
    const deja = new Map();
    const noter = (e) => {
      for (const [i, q] of [[e.a, e.pa], [e.b, e.pb]]) if (i !== bord) { if (!deja.has(i)) deja.set(i, []); deja.get(i).push(angle(i, q)); }
    };
    choisis.forEach(noter);
    const nb = choisis.length;
    for (let i = 1; i <= n; i++) {
      if (i === bord || aire[i] < grand || !deja.has(i)) continue;
      const e = cand.find((x) => (x.a === i || x.b === i) && !choisis.includes(x)
        && deja.get(i).every((a) => ecart(a, angle(i, x.a === i ? x.pa : x.pb)) >= Math.PI / 2));
      if (e) { choisis.push(e); noter(e); }
    }
    res.seconds = choisis.length - nb;
  }

  // Tracé : chemin réel (simplifié), puis bande de matière.
  const remonter = (q) => { const t = []; let x = q; while (x >= 0) { t.push(x); if (M[x]) break; x = par[x]; } return t; };
  for (const e of choisis) {
    const ids = remonter(e.pa).reverse().concat(remonter(e.pb));
    const pts = simplifierLigne(ids.map((q) => { const x = q % w; return [x, (q - x) / w]; }), Math.max(0.75, r * 0.5));
    for (let i = 0; i + 1 < pts.length; i++) tracerBande(F, w, h, pts[i], pts[i + 1], r);
    if (pts.length === 1) tracerBande(F, w, h, pts[0], pts[0], r);
    res.ponts.push(pts);
  }
  return res;
}

/* Contrôles sur le pochoir final :
     flou   : détails (trous ou traits de matière) plus fins que le flou de la LED, ramené sur le panneau ;
     casse  : matière plus fine que la largeur minimale (découpe) ;
     bouche : trous que l'épaisseur referme (moins de la moitié de la lumière voulue passe).
   Renvoie des masques (Uint8Array) ou null, et la part de lumière qui passe malgré l'épaisseur. */
export function controler(F, w, h, { rFlou = 0, rMatiere = 0, k = 0, pied = [0, 0], decoupe = true, biais = false, voulu = null }) {
  // (rFlou = rMatiere = 0 : seulement l'épaisseur.)
  const H = masque(F, true), V = voulu || H;
  let E = H, passe = 1;
  const res = { flou: null, casse: null, bouche: null, passe: 1 };
  if (decoupe && k > 0 && !biais) {
    E = lumiereEffective(F, w, h, k, pied);
    // Part de la lumière voulue qui passe vraiment, trou par trou.
    const { lab, n } = etiqueter(V, w, h, true);
    const aH = new Float64Array(n + 1), aE = new Float64Array(n + 1);
    let tH = 0, tE = 0;
    for (let q = 0; q < H.length; q++) if (lab[q]) { aH[lab[q]]++; tH++; if (E[q]) { aE[lab[q]]++; tE++; } }
    passe = tH ? tE / tH : 1;
    const bouche = new Uint8Array(H.length);
    let nb = 0;
    for (let q = 0; q < H.length; q++) if (lab[q] && aE[lab[q]] < 0.5 * aH[lab[q]]) { bouche[q] = 1; nb++; }
    if (nb) res.bouche = bouche;
  }
  res.passe = passe;
  if (rFlou >= 0.5) {
    const a = partiesFines(E, w, h, rFlou), b = partiesFines(masque(F, false), w, h, rFlou);
    if (a.n || b.n) { const f = a.fin; for (let q = 0; q < f.length; q++) f[q] |= b.fin[q]; res.flou = f; }
  }
  if (decoupe && rMatiere >= 0.5) {
    const c = partiesFines(masque(F, false), w, h, rMatiere);
    if (c.n) res.casse = c.fin;
  }
  return res;
}
