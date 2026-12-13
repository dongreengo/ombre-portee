/* Pochoirs : de l'image voulue sur le mur aux découpes de chaque panneau, puis retour (simulation).

   Pour chaque panneau, on parcourt une grille fine dans le repère du panneau vu de l'extérieur (u, v),
   on envoie chaque point sur le mur avec l'homographie exacte, et on lit l'image à cet endroit.
   On obtient un champ « lumière » continu dont on trace le contour (marching squares, précision sous
   le pixel), puis on simplifie à la tolérance voulue. Le bord de la fenêtre (bord non découpé) et les
   limites des zones (sol, plafond, rayons perdus) entrent dans le champ par leur distance signée :
   les découpes s'arrêtent donc exactement dessus.

   Fonctions pures (pas d'affichage) : utilisées par le « travailleur » de calcul et par les tests. */
import { pointSurface } from './homographie.js';
import { boite as boiteDe, aire as airePoly, insererProfil } from './polygone.js';
import { scalaire, soustraire, unitaire, vectoriel } from './vec.js';
import { estOpaque } from './lampe.js';
import { contours, simplifierBoucle, aireBoucle, nettoyer, echantillonner, creerTesteur } from '../image/traitement.js';
import { epaissirFins, balayer, tracerBande, ajouterPonts, controler, masque, reduire } from './fabrication.js';

const ECHELLE_IMAGE = 16; // niveaux de gris → « pixels » de champ (seul le signe compte, sauf près des bords)
export const HORS_SURFACE = 255;

/* ---------- Placement des images sur la feuille mur + plafond ---------- */
/* Renvoie, pour chaque panneau qui projette, { id (image), rect: {x0, y0, l, h}, miroir } ou null. */
export function placements(projet, scene) {
  const im = projet.image, res = {};
  for (const P of scene.panneaux) {
    if (P.role !== 'pochoir') continue;
    if (im.mode === 'continue') {
      const s = im.source;
      if (!s || !(s.l > 0) || !(s.h > 0) || !(im.largeur > 0)) { res[P.id] = null; continue; }
      const l = im.largeur, h = l * s.h / s.l;
      res[P.id] = { id: s.id, rect: { x0: im.x - l / 2, y0: im.y - h / 2, l, h }, miroir: !!im.miroir };
    } else {
      const pp = im.parPanneau[P.id];
      const s = pp?.source;
      if (!s || !(s.l > 0) || !(s.h > 0) || !P.zones.length) { res[P.id] = null; continue; }
      const b = boiteDe(P.zones.flatMap((z) => z.poly));
      res[P.id] = { id: s.id, rect: ajuster(b, s.l / s.h, pp.ajustement), miroir: !!im.miroir };
    }
  }
  return res;
}

/* Rectangle de proportions r (largeur / hauteur) qui couvre ou tient dans la boîte b, centré. */
export function ajuster(b, r, mode = 'couvrir') {
  const kl = b.l, kh = b.h;
  let l, h;
  if ((mode === 'contenir') === (kl / kh > r)) { h = kh; l = h * r; } else { l = kl; h = l / r; }
  return { x0: b.x0 + kl / 2 - l / 2, y0: b.y0 + kh / 2 - h / 2, l, h };
}

/* Valeur de l'image placée au point (s, t) de la feuille. */
function lireImage(pl, img, s, t, dehors) {
  if (!pl || !img) return dehors;
  const r = pl.rect;
  const fx = pl.miroir ? (r.x0 + r.l - s) / r.l : (s - r.x0) / r.l;
  const fy = (r.y0 + r.h - t) / r.h;
  return echantillonner(img, fx * img.l, fy * img.h, dehors);
}

/* Arêtes d'un polygone convexe : [x, y, nx, ny] × n, normale intérieure unitaire. */
function aretesConvexe(poly) {
  const sens = airePoly(poly) >= 0 ? 1 : -1, e = new Float64Array(poly.length * 4);
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    e.set([a[0], a[1], -dy / L * sens, dx / L * sens], i * 4);
  });
  return e;
}
/* Distance signée à un polygone convexe (positive dedans), en mm. */
function distanceConvexe(poly) {
  const e = aretesConvexe(poly);
  return (x, y) => {
    let d = Infinity;
    for (let k = 0; k < e.length; k += 4) { const v = (x - e[k]) * e[k + 2] + (y - e[k + 1]) * e[k + 3]; if (v < d) d = v; }
    return d;
  };
}

/* Bord libre d'un panneau (applique) : côté i du contour, de a à b. dehors(u, v) > 0 au-delà du bord ;
   t(u, v) : position le long du bord (0 en a, L en b). */
function coteLibre(contour, i) {
  const a = contour[i], b = contour[(i + 1) % contour.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], sens = airePoly(contour) >= 0 ? 1 : -1;
  const n = [d[1] * sens, -d[0] * sens]; // normale vers l'extérieur
  return { a, b, L, d, n, dehors: (u, v) => (u - a[0]) * n[0] + (v - a[1]) * n[1], t: (u, v) => (u - a[0]) * d[0] + (v - a[1]) * d[1] };
}

/* Profil du bord libre, tiré de la boucle qui entoure « le vide au-delà du bord + les trous qui l'ouvrent » :
   la partie de cette boucle qui est sur la pièce (ou sur le bord), de a vers b. */
function extraireProfil(q, libre, pas) {
  // On part du point le plus loin dans le vide, puis on garde, dans l'ordre de la boucle, les points
  // posés sur la pièce ou sur le bord (la limite du champ peut flotter d'un pas au-dessus du bord).
  const n = q.length, eps = 1.2 * pas;
  let s = 0;
  for (let i = 1; i < n; i++) if (libre.dehors(...q[i]) > libre.dehors(...q[s])) s = i;
  const run = [];
  for (let k = 1; k < n; k++) { const x = q[(s + k) % n]; if (libre.dehors(x[0], x[1]) <= eps) run.push(x); }
  if (!run.length) return null;
  const pts = run.map((x) => { const o = libre.dehors(x[0], x[1]); return o > 0 ? [x[0] - libre.n[0] * o, x[1] - libre.n[1] * o] : x; })
    .filter((x) => { const tt = libre.t(x[0], x[1]); return tt > 0.5 * pas && tt < libre.L - 0.5 * pas; });
  if (pts.length > 1 && libre.t(...pts[0]) > libre.t(...pts[pts.length - 1])) pts.reverse();
  const r = (x) => [Math.round(x[0] * 1e4) / 1e4, Math.round(x[1] * 1e4) / 1e4];
  return [libre.a, ...pts, libre.b].map(r);
}

/* ---------- Pochoir d'un panneau ---------- */
/* Réglages de fabrication complétés (anciens projets, tests) : mêmes valeurs que le modèle. */
export function reglagesFab(fab = {}) {
  return {
    mode: fab.mode === 'gravure' ? 'gravure' : 'decoupe',
    pas: Math.max(0.02, +fab.pas || 0.125), tolerance: Math.max(0, +fab.tolerance || 0),
    trouMin: Math.max(0, +fab.trouMin || 0), ilotMin: Math.max(0, +fab.ilotMin || 0),
    ponts: fab.ponts !== false, largeurPont: Math.max(0.1, +fab.largeurPont || 1.5), pontsParIlot: fab.pontsParIlot === 2 ? 2 : 1,
    manuels: fab.manuels || {}, retires: fab.retires || {},
    epaissirDetails: !!fab.epaissirDetails,
    epaisseurCorrection: ['signaler', 'elargir', 'biais'].includes(fab.epaisseurCorrection) ? fab.epaisseurCorrection : 'elargir',
    matiereMin: Math.max(0, +fab.matiereMin || 0), renforcer: !!fab.renforcer,
  };
}

/* Plus petit détail net sur ce panneau (flou de la LED ramené sur le panneau, au plus défavorable). */
export function detailMinPanneau(P) {
  const d = P.zones.map((z) => z.mesures?.detailMin).filter((x) => Number.isFinite(x));
  return d.length ? Math.max(...d) : 0;
}

/* Masque → boucles en mm (pour dessiner les zones signalées), et son aire. */
function masqueEnBoucles(m, w, h, u0, v0, pas) {
  const G = new Float32Array(m.length);
  let n = 0;
  for (let k = 0; k < m.length; k++) { G[k] = m[k] ? 1 : -1; n += m[k]; }
  if (!n) return null;
  const boucles = [];
  for (const b of contours(G, w, h)) {
    const q = simplifierBoucle(b.map(([x, y]) => [u0 + (x + 0.5) * pas, v0 + (y + 0.5) * pas]), pas * 0.75);
    if (q.length >= 3) boucles.push(q.map(([x, y]) => [Math.round(x * 1e3) / 1e3, Math.round(y * 1e3) / 1e3]));
  }
  return { boucles, aire: n * pas * pas };
}

export function calculerPochoir(P, pl, img, fabBrut, horsImage, { epaisseur = 0, bord = 0 } = {}) {
  const fab = reglagesFab(fabBrut), decoupe = fab.mode === 'decoupe';
  const base = {
    id: P.id, nom: P.nom, role: P.role, couleur: P.couleur, contour: P.contour, fenetre: P.fenetre, mode: fab.mode,
    boucles: [], ilots: [], ponts: [], biais: null, controles: {}, profil: null, ouvert: null, bordLibre: P.bordLibre ?? null,
    stats: { trous: 0, ilots: 0, aire: 0, longueur: 0, noeuds: 0, ponts: 0, ilotsRestants: 0, passe: 1 },
  };
  // Pied de la LED sur le panneau (plan intérieur) : repère de montage sur le fond, centre des rayons ailleurs.
  const pied = [-scalaire(P.repere.O, P.repere.u), -scalaire(P.repere.O, P.repere.v)];
  if (P.role === 'fond') base.led = pied;
  if (P.role !== 'pochoir' || !P.fenetre || !P.zones.length) return base;
  const pas = fab.pas;
  const dmin = detailMinPanneau(P);
  const ep = decoupe ? Math.max(0, +epaisseur || 0) : 0, k = P.distance > 1e-9 ? ep / P.distance : 0;
  // Infos de fabrication du panneau : angle maxi des rayons, décalage entre les deux faces.
  const rmax = Math.max(...P.fenetre.map((q) => Math.hypot(q[0] - pied[0], q[1] - pied[1])));
  base.fab = { detailMin: dmin, epaisseur: ep, angleMax: Math.atan2(rmax, P.distance) * 180 / Math.PI, decalageMax: k * rmax, pied };

  // Bord libre : la grille couvre toute la pièce, pour que la matière des coins (reliée par le bord plein des
  // côtés) soit vue attachée, et que le vide au-delà du bord libre soit dans la grille.
  const bb = boiteDe(P.bordLibre != null ? P.contour : P.fenetre);
  // Marge de matière autour de la fenêtre : les contrôles par disque doivent « voir » le bord plein.
  const marge = Math.ceil(Math.max(dmin, fab.matiereMin, fab.largeurPont, 0.5) / pas) + 2;
  const w = Math.ceil(bb.l / pas) + 2 * marge + 1, h = Math.ceil(bb.h / pas) + 2 * marge + 1;
  if (w * h > 3e7) throw new Error(`${P.nom} : grille de calcul trop grande, choisis une finesse de calcul plus grossière.`);
  const u0 = bb.x0 - marge * pas, v0 = bb.y0 - marge * pas;
  const dehors = (horsImage === 'lumiere' ? 255 : -255) / ECHELLE_IMAGE;
  // Boucle la plus sollicitée du programme : calculs écrits « à plat » (sans tableaux intermédiaires).
  const zones = P.zones.map((z) => ({ H: P.H[z.surface], e: aretesConvexe(z.uv) }));
  const avecImage = !!(pl && img), r = pl?.rect, mi = !!pl?.miroir, kx = img ? img.l / (r?.l || 1) : 0, ky = img ? img.h / (r?.h || 1) : 0;
  const dehorsBrut = dehors * ECHELLE_IMAGE;
  const F = new Float32Array(w * h), Z = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * pas;
    for (let i = 0; i < w; i++) {
      const u = u0 + (i + 0.5) * pas;
      let meilleur = -Infinity, zmax = -Infinity;
      for (let zi = 0; zi < zones.length; zi++) {
        const z = zones[zi], e = z.e;
        let d = Infinity;
        for (let q = 0; q < e.length; q += 4) { const s = (u - e[q]) * e[q + 2] + (v - e[q + 1]) * e[q + 3]; if (s < d) d = s; }
        d /= pas;
        if (d > zmax) zmax = d;
        let val;
        if (d < -2) val = d;
        else if (!avecImage) val = d < dehors ? d : dehors;
        else {
          const H = z.H, ww = H[6] * u + H[7] * v + H[8];
          if (!(ww > 1e-12)) val = d < -1 ? d : -1;
          else {
            const s = (H[0] * u + H[1] * v + H[2]) / ww, t = (H[3] * u + H[4] * v + H[5]) / ww;
            const x = (mi ? r.x0 + r.l - s : s - r.x0) * kx, y = (r.y0 + r.h - t) * ky;
            const im = echantillonner(img, x, y, dehorsBrut) / ECHELLE_IMAGE;
            val = d < im ? d : im;
          }
        }
        if (val > meilleur) meilleur = val;
      }
      F[j * w + i] = meilleur; Z[j * w + i] = zmax;
    }
  }
  // Bord libre (applique, découpe) : au-delà de ce côté, c'est le vide. Un trou qui l'atteint l'ouvre
  // (profil découpé, comme les pointes d'une silhouette) et le contour de la pièce suit ce profil.
  const libre = decoupe && P.bordLibre != null ? coteLibre(P.contour, P.bordLibre) : null;
  const dansContour = libre ? distanceConvexe(P.contour) : null;
  const ouvrir = () => {
    if (!libre) return;
    for (let j = 0; j < h; j++) {
      const v = v0 + (j + 0.5) * pas;
      for (let i = 0; i < w; i++) {
        const u = u0 + (i + 0.5) * pas, o = libre.dehors(u, v);
        if (o <= 0) continue;
        const tt = libre.t(u, v);
        if (tt < 0 || tt > libre.L) continue;
        const k = j * w + i, val = o / pas;
        if (F[k] < val) F[k] = val;
      }
    }
  };
  ouvrir();
  // Petits trous supprimés, petits îlots enlevés (ils tomberaient) : en pixels de calcul.
  const m = new Uint8Array(w * h);
  for (let q = 0; q < m.length; q++) m[q] = F[q] > 0 ? 1 : 0;
  const px2 = pas * pas;
  for (const q of nettoyer(m, w, h, fab.trouMin / px2, 1)) F[q] = -Math.abs(F[q]) - 1e-3;
  for (const q of nettoyer(m, w, h, fab.ilotMin / px2, 0)) F[q] = Math.abs(F[q]) + 1e-3;

  // ---- Fabrication (étape 3) : en pixels de la grille ----
  const versPx = (q) => [(q[0] - u0) / pas - 0.5, (q[1] - v0) / pas - 0.5];
  const versMm = (q) => [u0 + (q[0] + 0.5) * pas, v0 + (q[1] + 0.5) * pas];
  const piedPx = versPx(pied), rPont = fab.largeurPont / 2 / pas;
  const manuels = decoupe ? (fab.manuels[P.id] || []).filter((s) => s.length === 4 && s.every(Number.isFinite)) : [];
  const tracerManuels = () => { for (const s of manuels) tracerBande(F, w, h, versPx([s[0], s[1]]), versPx([s[2], s[3]]), rPont); };
  tracerManuels();
  if (fab.epaissirDetails && dmin > 0) epaissirFins(F, Z, w, h, dmin / 2 / pas, 1);
  const voulu = k > 0 ? masque(F, true) : null; // lumière voulue, avant la correction d'épaisseur
  if (k > 0 && fab.epaisseurCorrection === 'elargir') {
    // Bord plein gardé autour de la fenêtre : au moins la matière minimale le long des arêtes.
    const ef = aretesConvexe(P.fenetre), gard = Math.max(0, bord - fab.matiereMin) / pas, W = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = u0 + (i + 0.5) * pas, v = v0 + (j + 0.5) * pas;
      let d = Infinity;
      for (let q = 0; q < ef.length; q += 4) { const s = (u - ef[q]) * ef[q + 2] + (v - ef[q + 1]) * ef[q + 3]; if (s < d) d = s; }
      W[j * w + i] = d / pas + gard;
    }
    balayer(F, Z, w, h, k, piedPx, W);
  }
  const rMat = Math.max(fab.epaissirDetails ? dmin / 2 : 0, decoupe && fab.renforcer ? fab.matiereMin / 2 : 0) / pas;
  if (rMat >= 0.5) epaissirFins(F, Z, w, h, rMat, -1);
  tracerManuels();
  ouvrir();
  let ponts = { ponts: [], ilots: 0, restants: 0 };
  if (decoupe && fab.ponts) {
    // Coût d'un pixel de trou : aire couverte sur le mur (grossissement en surface de l'homographie).
    const dets = zones.map((z) => { const H = z.H; return H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]); });
    const cout = (i, j) => {
      const u = u0 + (i + 0.5) * pas, v = v0 + (j + 0.5) * pas;
      if (dansContour && dansContour(u, v) < 0) return 1e9 * px2; // jamais de pont dans le vide, hors de la pièce
      let best = -Infinity, c = 1e4;
      zones.forEach((z, zi) => {
        const e = z.e;
        let d = Infinity;
        for (let q = 0; q < e.length; q += 4) { const s = (u - e[q]) * e[q + 2] + (v - e[q + 1]) * e[q + 3]; if (s < d) d = s; }
        if (d > best) { best = d; const H = z.H, ww = H[6] * u + H[7] * v + H[8]; c = ww > 1e-12 ? Math.abs(dets[zi]) / (ww * ww * ww) : 1e4; }
      });
      return c * px2;
    };
    const R = Math.max(4, 3 * fab.largeurPont) / pas; // un pont retiré écarte les suivants de quelques mm
    const interdits = (fab.retires[P.id] || []).filter((q) => q.length === 2 && q.every(Number.isFinite)).map((q) => [...versPx(q), R]);
    ponts = ajouterPonts(F, w, h, { r: rPont, parIlot: fab.pontsParIlot, grand: (6 * fab.largeurPont) ** 2 / px2, interdits, cout });
  }
  ouvrir();
  base.ponts = [
    ...manuels.map((s) => ({ chemin: [[s[0], s[1]], [s[2], s[3]]], manuel: true })),
    ...ponts.ponts.map((c) => ({ chemin: c.map((q) => versMm(q).map((x) => Math.round(x * 1e3) / 1e3)), manuel: false })),
  ];

  // ---- Contrôles ----
  // Sur une grille réduite (≈ 0,25 mm) : ce sont des avertissements, pas la découpe.
  const fr = Math.max(1, Math.round(0.25 / pas)), pr = pas * fr;
  const R = fr > 1 ? reduire(F, w, h, fr) : { G: F, w, h };
  let vr = null;
  if (voulu) { const V = fr > 1 ? reduire(voulu, w, h, fr) : { G: voulu }; vr = new Uint8Array(V.G.length); for (let q = 0; q < vr.length; q++) vr[q] = V.G[q] > 0.5 ? 1 : 0; }
  const biais = fab.epaisseurCorrection === 'biais';
  const ctl = controler(R.G, R.w, R.h, {
    rFlou: dmin / 2 / pr, rMatiere: decoupe ? fab.matiereMin / 2 / pr : 0,
    k, pied: [(pied[0] - u0) / pr - 0.5, (pied[1] - v0) / pr - 0.5], decoupe, biais, voulu: vr,
  });
  for (const cle of ['flou', 'casse']) if (ctl[cle]) base.controles[cle] = masqueEnBoucles(ctl[cle], R.w, R.h, u0, v0, pr);
  // Lumière qui passe malgré l'épaisseur : en pleine finesse (une fente de 1 mm ne fait que 4 points à 0,25 mm).
  const ep2 = controler(F, w, h, { k, pied: piedPx, decoupe, biais, voulu });
  if (ep2.bouche) {
    const B = fr > 1 ? reduire(ep2.bouche, w, h, fr) : { G: ep2.bouche, w, h }, mb = new Uint8Array(B.G.length);
    for (let q = 0; q < mb.length; q++) mb[q] = B.G[q] >= 0.5 ? 1 : 0;
    base.controles.bouche = masqueEnBoucles(mb, B.w, B.h, u0, v0, pr);
    if (!base.controles.bouche) delete base.controles.bouche;
  }
  ctl.passe = ep2.passe;

  const tol = fab.tolerance;
  const boucles = [], ilots = [];
  let aireT = 0, longueur = 0, noeuds = 0, trous = 0;
  for (const b of contours(F, w, h)) {
    let q = b.map(([x, y]) => [u0 + (x + 0.5) * pas, v0 + (y + 0.5) * pas]);
    q = simplifierBoucle(q, tol);
    if (q.length < 3) continue;
    if (libre && q.some((x) => libre.dehors(x[0], x[1]) > 1.5 * pas)) { base.profil = extraireProfil(q, libre, pas); continue; }
    const A = aireBoucle(q);
    if (Math.abs(A) < px2 * 0.5) continue;
    if (A < 0) ilots.push(boucles.length); else trous++;
    boucles.push(q.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]));
    aireT += A; noeuds += q.length;
    for (let i = 0; i < q.length; i++) { const a = q[i], c = q[(i + 1) % q.length]; longueur += Math.hypot(c[0] - a[0], c[1] - a[1]); }
  }
  base.boucles = boucles;
  base.ilots = ilots;
  // Profil ouvert : zone découpée entre le bord libre et le profil (fermée par le bord), et contour de la pièce.
  if (base.profil) {
    const Ao = Math.abs(airePoly(base.profil));
    if (Ao > px2) {
      base.ouvert = base.profil;
      base.contour = insererProfil(P.contour, libre.a, libre.b, base.profil); // contour de la pièce (sans créneaux)
      aireT += Ao; trous++;
      for (let i = 0; i + 1 < base.profil.length; i++) { const a = base.profil[i], c = base.profil[i + 1]; longueur += Math.hypot(c[0] - a[0], c[1] - a[1]); }
      longueur -= libre.L;
    } else base.profil = null;
  }
  // Découpe en biais : contour des trous sur la face extérieure (repère pour la découpe inclinée).
  if (k > 0 && fab.epaisseurCorrection === 'biais' && boucles.length) {
    base.biais = boucles.map((b) => b.map((q) => [pied[0] + (q[0] - pied[0]) * (1 + k), pied[1] + (q[1] - pied[1]) * (1 + k)].map((x) => Math.round(x * 1e4) / 1e4)));
  }
  base.stats = { trous, ilots: ilots.length, aire: aireT, longueur, noeuds, ponts: base.ponts.length, ilotsRestants: decoupe ? ilots.length : 0, passe: ctl.passe };
  return base;
}
/* Tous les panneaux physiques (pas l'ouverture de face, qui n'est pas une pièce à découper). */
export function calculerPochoirs(scene, images, projet = scene.projet) {
  const pl = placements(projet, scene);
  const fab = projet.fabrication, hors = projet.image.horsImage;
  return scene.panneaux.filter((P) => P.role !== 'ouverture').map((P) => {
    const p = pl[P.id];
    return calculerPochoir(P, p, p ? images.get(p.id) : null, fab, hors, { epaisseur: projet.boite.epaisseur, bord: projet.boite.bord });
  });
}

/* ---------- Simulation (source ponctuelle) ----------
   Pour chaque point de la feuille mur + plafond, on suit le rayon jusqu'à la LED et on regarde
   s'il traverse les panneaux par un trou des boucles découpées (calcul direct rayon / plan,
   indépendant des homographies). On calcule en même temps l'image visée (cible) et la zone
   où un pochoir agit (région), pour mesurer la ressemblance (IoU). */
export function cadreSimulation(scene, pl) {
  const rects = [];
  for (const P of scene.panneaux) for (const z of P.zones) rects.push(z.boite);
  for (const v of Object.values(pl)) if (v) rects.push({ x0: v.rect.x0, y0: v.rect.y0, x1: v.rect.x0 + v.rect.l, y1: v.rect.y0 + v.rect.h });
  if (!rects.length) return null;
  const tout = scene.surfaces.map((S) => boiteDe(S.cadre));
  const lim = { x0: Math.min(...tout.map((b) => b.x0)), y0: Math.min(...tout.map((b) => b.y0)), x1: Math.max(...tout.map((b) => b.x1)), y1: Math.max(...tout.map((b) => b.y1)) };
  const x0 = Math.max(lim.x0, Math.min(...rects.map((b) => b.x0))), x1 = Math.min(lim.x1, Math.max(...rects.map((b) => b.x1)));
  const y0 = Math.max(lim.y0, Math.min(...rects.map((b) => b.y0))), y1 = Math.min(lim.y1, Math.max(...rects.map((b) => b.y1)));
  if (!(x1 > x0) || !(y1 > y0)) return null;
  return { x0, y0, x1, y1, l: x1 - x0, h: y1 - y0 };
}

export function simuler(scene, pochoirs, images, projet = scene.projet, pixels = 250000, { echantillons = ECHANTILLONS_LED } = {}) {
  const pl = placements(projet, scene);
  const cadre = cadreSimulation(scene, pl);
  if (!cadre) return null;
  const ps = Math.sqrt(cadre.l * cadre.h / pixels);
  const L = Math.max(1, Math.round(cadre.l / ps)), Hh = Math.max(1, Math.round(cadre.h / ps));
  const px = cadre.l / L, py = cadre.h / Hh;
  const dehors = projet.image.horsImage === 'lumiere' ? 255 : -255;
  const parId = new Map(pochoirs.map((p) => [p.id, p]));
  const biaisOk = reglagesFab(projet.fabrication).epaisseurCorrection !== 'biais';
  // Panneaux traversables : repère intérieur, contour convexe, testeur de trous.
  const panneaux = scene.panneaux.map((P) => {
    const po = parId.get(P.id);
    return {
      P, po, O: P.repere.O, u: P.repere.u, v: P.repere.v, n: P.repere.n, dist: P.distance,
      dedans: distanceConvexe(P.contour),
      fenetre: P.fenetre ? distanceConvexe(P.fenetre) : null,
      zones: P.zones.map((z) => ({ surface: z.surface, d: distanceConvexe(z.uv) })),
      trou: P.role === 'pochoir' && po ? creerTesteur(po.ouvert ? po.boucles.concat([po.ouvert]) : po.boucles) : null,
      // Épaisseur (découpe droite) : le rayon doit aussi sortir par le trou sur la face extérieure.
      k: po?.fab && P.distance > 1e-9 && biaisOk ? po.fab.epaisseur / P.distance : 0, pied: po?.fab?.pied || [0, 0],
    };
  });
  const surfaces = scene.surfaces.map((S) => ({ S, b: boiteDe(S.cadre) }));
  const lumiere = new Uint8Array(L * Hh), cible = new Uint8Array(L * Hh), region = new Uint8Array(L * Hh);
  let inter = 0, union = 0, nRegion = 0;
  const continu = projet.image.mode === 'continue' ? Object.values(pl).find((x) => x) || null : null;
  const parPanneau = {};
  for (let j = 0; j < Hh; j++) {
    const t = cadre.y1 - (j + 0.5) * py;
    for (let i = 0; i < L; i++) {
      const s = cadre.x0 + (i + 0.5) * px, k = j * L + i;
      const sf = surfaces.find((x) => s >= x.b.x0 && s <= x.b.x1 && t >= x.b.y0 && t <= x.b.y1);
      if (!sf) { lumiere[k] = HORS_SURFACE; cible[k] = 3; continue; }
      const Y = pointSurface(sf.S, [s, t]);
      let allume = true, proprio = null;
      for (const q of panneaux) {
        const den = scalaire(q.n, Y);
        if (!(den > 1e-12)) continue;
        const k2 = q.dist / den;
        if (!(k2 > 0 && k2 < 1)) continue;
        const d = soustraire([Y[0] * k2, Y[1] * k2, Y[2] * k2], q.O);
        const uu = scalaire(d, q.u), vv = scalaire(d, q.v);
        if (q.dedans(uu, vv) < 0) continue;
        if (q.P.role === 'ouverture') continue;
        if (estOpaque(q.P) || !q.trou) { allume = false; break; }
        if (q.fenetre && q.fenetre(uu, vv) > 0 && q.zones.some((z) => z.surface === sf.S.id && z.d(uu, vv) > 0)) proprio = q.P.id;
        if (!q.trou(uu, vv) || (q.k > 0 && !q.trou(q.pied[0] + (uu - q.pied[0]) * (1 + q.k), q.pied[1] + (vv - q.pied[1]) * (1 + q.k)))) { allume = false; break; }
      }
      lumiere[k] = allume ? 1 : 0;
      // Image visée : celle du panneau qui couvre ce point (une image par panneau), ou l'image continue.
      let v = null;
      if (projet.image.mode === 'continue') v = continu ? lireImage(continu, images.get(continu.id), s, t, dehors) : null;
      else if (proprio && pl[proprio]) v = lireImage(pl[proprio], images.get(pl[proprio].id), s, t, dehors);
      cible[k] = v == null ? 3 : v > 0 ? 1 : 0;
      if (proprio) {
        region[k] = 1; nRegion++;
        const a = cible[k] === 1, b = allume;
        const st = parPanneau[proprio] || (parPanneau[proprio] = { inter: 0, union: 0 });
        if (a && b) { inter++; st.inter++; }
        if (a || b) { union++; st.union++; }
      }
    }
  }
  const iou = union ? inter / union : (nRegion ? 1 : null);
  for (const st of Object.values(parPanneau)) st.iou = st.union ? st.inter / st.union : 1;
  const sim = { x0: cadre.x0, y1: cadre.y1, l: L, h: Hh, px, py, lumiere, cible, region, iou, parPanneau };
  Object.assign(sim, simulerPenombre(scene, panneaux, surfaces, sim, echantillons));
  return sim;
}

/* ---------- Simulation fidèle : LED étendue, épaisseur, éclairement ----------
   La LED est un disque de diamètre « taille », perpendiculaire à l'axe de la lampe, échantillonné en
   N points (spirale de Vogel). Un point du mur reçoit la part des points de la LED qu'il voit à travers
   les découpes : on suit chaque rayon (point de la LED → point du mur) à travers la face intérieure ET
   la face extérieure de chaque panneau (épaisseur réelle traversée). Loin d'un bord d'ombre, tous les
   points de la LED donnent le même résultat que la LED ponctuelle : on n'échantillonne que dans une
   bande autour des bords, de la largeur de la pénombre (calcul rapide, résultat identique).
   Éclairement : LED lambertienne (cos de l'angle à l'axe), cos d'incidence sur le mur, 1/r². */
export const ECHANTILLONS_LED = 32;

export function pointsLed(axe, taille, n) {
  if (!(taille > 0) || n <= 1) return [[0, 0, 0]];
  const a = unitaire(Math.abs(axe[1]) < 0.9 ? vectoriel(axe, [0, 1, 0]) : vectoriel(axe, [1, 0, 0])), b = vectoriel(axe, a);
  const R = taille / 2, pts = [];
  for (let i = 0; i < n; i++) {
    const r = R * Math.sqrt((i + 0.5) / n), th = i * 2.399963229728653;
    const c = r * Math.cos(th), s = r * Math.sin(th);
    pts.push([a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]);
  }
  return pts;
}

/* Le rayon du point e (LED) au point Y passe-t-il à travers tous les panneaux ? */
export function rayonPasse(panneaux, e, Y) {
  const dx = Y[0] - e[0], dy = Y[1] - e[1], dz = Y[2] - e[2];
  for (const q of panneaux) {
    const n = q.n, den = n[0] * dx + n[1] * dy + n[2] * dz;
    if (!(den > 1e-12)) continue;
    const ne = n[0] * e[0] + n[1] * e[1] + n[2] * e[2], t = (q.dist - ne) / den;
    if (!(t > 0 && t < 1)) continue;
    const X0 = e[0] + dx * t - q.O[0], X1 = e[1] + dy * t - q.O[1], X2 = e[2] + dz * t - q.O[2];
    const uu = X0 * q.u[0] + X1 * q.u[1] + X2 * q.u[2], vv = X0 * q.v[0] + X1 * q.v[1] + X2 * q.v[2];
    if (q.dedans(uu, vv) < 0) continue;
    if (q.P.role === 'ouverture') continue;
    if (q.opaque || !q.trou || !q.trou(uu, vv)) return false;
    if (q.ep > 0) {
      const t2 = (q.dist + q.ep - ne) / den;
      if (t2 < 1) {
        const Z0 = e[0] + dx * t2 - q.O[0], Z1 = e[1] + dy * t2 - q.O[1], Z2 = e[2] + dz * t2 - q.O[2];
        let u2 = Z0 * q.u[0] + Z1 * q.u[1] + Z2 * q.u[2], v2 = Z0 * q.v[0] + Z1 * q.v[1] + Z2 * q.v[2];
        // Découpe en biais : le trou de la face extérieure est celui de l'intérieur agrandi depuis le pied de la LED.
        if (q.biais) { u2 = q.pied[0] + (u2 - q.pied[0]) / (1 + q.kb); v2 = q.pied[1] + (v2 - q.pied[1]) / (1 + q.kb); }
        if (!q.trou(u2, v2)) return false;
      }
    }
  }
  return true;
}

function simulerPenombre(scene, panneaux, surfaces, sim, n) {
  const { l: L, h: Hh, px, py, lumiere, cible, region } = sim;
  const p = scene.projet, biais = reglagesFab(p.fabrication).epaisseurCorrection === 'biais';
  const ep = Math.max(0, +p.boite.epaisseur || 0);
  const pq = panneaux.map((q) => {
    const po = q.po, epq = q.P.role === 'pochoir' && po?.fab ? po.fab.epaisseur : (q.P.role === 'ouverture' ? 0 : ep);
    return { ...q, opaque: estOpaque(q.P), ep: epq, biais: biais && q.P.role === 'pochoir', kb: q.dist > 1e-9 ? epq / q.dist : 0 };
  });
  const taille = Math.max(0, +scene.led.taille || 0), axe = scene.axe;
  // Largeur de la pénombre sur les surfaces (en pixels) : au plus défavorable, avec une marge.
  let penMax = 0;
  for (const P of scene.panneaux) for (const z of P.zones) if (Number.isFinite(z.mesures?.penombre)) penMax = Math.max(penMax, z.mesures.penombre);
  const N = taille > 0 && penMax > 0.3 * Math.min(px, py) ? n : 1;
  const R = N > 1 ? Math.min(120, Math.ceil(penMax * 0.75 / Math.min(px, py)) + 2) : 0;
  const leds = pointsLed(axe, taille, N);
  const vis = new Uint8Array(L * Hh), G = new Float32Array(L * Hh);
  // Bande autour des bords d'ombre (LED ponctuelle) : là seulement, la pénombre change quelque chose.
  let bande = null;
  if (R > 0) {
    const bord = new Uint8Array(L * Hh);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < L; i++) {
      const k = j * L + i, a = lumiere[k];
      if (a === HORS_SURFACE) continue;
      if ((i + 1 < L && lumiere[k + 1] !== a && lumiere[k + 1] !== HORS_SURFACE) || (j + 1 < Hh && lumiere[k + L] !== a && lumiere[k + L] !== HORS_SURFACE)) { bord[k] = 1; if (i + 1 < L) bord[k + 1] = 1; if (j + 1 < Hh) bord[k + L] = 1; }
    }
    bande = dilaterCarre(bord, L, Hh, R);
  }
  let nEch = 0;
  const Y = [0, 0, 0];
  for (let j = 0; j < Hh; j++) {
    const t = sim.y1 - (j + 0.5) * py;
    for (let i = 0; i < L; i++) {
      const k = j * L + i;
      if (lumiere[k] === HORS_SURFACE) continue;
      const s = sim.x0 + (i + 0.5) * px;
      const sf = surfaces.find((x) => s >= x.b.x0 && s <= x.b.x1 && t >= x.b.y0 && t <= x.b.y1);
      const Q = pointSurface(sf.S, [s, t]);
      Y[0] = Q[0]; Y[1] = Q[1]; Y[2] = Q[2];
      const r2 = Y[0] * Y[0] + Y[1] * Y[1] + Y[2] * Y[2], r = Math.sqrt(r2);
      const cosS = Math.max(0, scalaire(sf.S.n, Y) / r), cosL = Math.max(0, scalaire(axe, Y) / r);
      G[k] = cosS * cosL / r2;
      if (bande && bande[k]) {
        let c = 0;
        for (const e of leds) if (rayonPasse(pq, e, Y)) c++;
        vis[k] = Math.round(255 * c / leds.length);
        nEch++;
      } else vis[k] = lumiere[k] ? 255 : 0;
    }
  }
  // Exposition « appareil photo » : le 95ᵉ centile de l'éclairement des zones éclairées donne le blanc.
  const ech = [];
  for (let k = 0; k < vis.length; k += 3) if (vis[k] > 127) ech.push(G[k]);
  ech.sort((a, b) => a - b);
  const ref = ech.length ? ech[Math.floor(ech.length * 0.95)] : 1;
  const eclairement = new Uint8Array(L * Hh);
  let inter = 0, union = 0;
  for (let k = 0; k < vis.length; k++) {
    if (lumiere[k] === HORS_SURFACE) continue;
    const e = Math.min(1, (G[k] * vis[k] / 255) / ref);
    eclairement[k] = Math.round(255 * Math.pow(e, 1 / 2.2));
    if (region[k]) { const a = cible[k] === 1, b = vis[k] >= 128; if (a && b) inter++; if (a || b) union++; }
  }
  return { visibilite: vis, eclairement, iouPenombre: union ? inter / union : null, echantillons: N, rayonPenombre: R, pixelsEchantillonnes: nEch, reference: ref };
}

/* Dilatation par un carré de demi-côté R (deux passes de maximum glissant). */
function dilaterCarre(m, w, h, R) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    let dernier = -Infinity;
    for (let i = 0; i < w; i++) { if (m[j * w + i]) dernier = i; if (i - dernier <= R) t[j * w + i] = 1; }
    dernier = Infinity;
    for (let i = w - 1; i >= 0; i--) { if (m[j * w + i]) dernier = i; if (dernier - i <= R) t[j * w + i] = 1; }
  }
  for (let i = 0; i < w; i++) {
    let dernier = -Infinity;
    for (let j = 0; j < h; j++) { if (t[j * w + i]) dernier = j; if (j - dernier <= R) o[j * w + i] = 1; }
    dernier = Infinity;
    for (let j = h - 1; j >= 0; j--) { if (t[j * w + i]) dernier = j; if (dernier - j <= R) o[j * w + i] = 1; }
  }
  return o;
}
