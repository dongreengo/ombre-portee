/* Tests de l'étape 4 : créneaux (contrôle en 3D : aucune pièce n'en chevauche une autre, la coque du cube est
   remplie), biseaux (les faces extérieures se rejoignent), kerf, fond équipé, imbrication, notice. */
import { test, vrai, proche } from './mini-test.js';
import { completer, appliquerPrereglageBoite } from '../src/noyau/modele.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerAssemblage, kerfContour, kerfTrous, rectangle, construireContour } from '../src/geometrie/assemblage.js';
import { aire, boite } from '../src/geometrie/polygone.js';
import { planches, transformationPiece, svgPanneau } from '../src/export/svg.js';
import { noticeMontage } from '../src/export/notice.js';

function lampe(prereglage, reglages = {}) {
  const p = completer({});
  appliquerPrereglageBoite(p, prereglage);
  for (const [chemin, v] of Object.entries(reglages)) { const c = chemin.split('.'), d = c.pop(); c.reduce((o, k) => o[k], p)[d] = v; }
  const s = calculerScene(p);
  return { p, s, a: calculerAssemblage(s, [], p) };
}
function dans(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/* Tire des points au hasard autour de la boîte ; pour chacun, liste des pièces (prismes : contour découpé ×
   épaisseur, côté extérieur du panneau) qui le contiennent. */
function sonder(s, a, ep, n, filtre = () => true) {
  const prismes = s.panneaux.filter((P) => P.role !== 'ouverture').map((P) => ({ P, pc: a.pieces.find((x) => x.id === P.id) }));
  const tous = s.panneaux.flatMap((P) => P.coinsBoite);
  const lo = [0, 1, 2].map((k) => Math.min(...tous.map((q) => q[k])) - 8), hi = [0, 1, 2].map((k) => Math.max(...tous.map((q) => q[k])) + 8);
  let graine = 7;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const res = [];
  for (let it = 0; it < n; it++) {
    const X = [0, 1, 2].map((k) => lo[k] + hasard() * (hi[k] - lo[k]));
    if (!filtre(X)) continue;
    const W = s.versMonde(X), ids = [];
    for (const { P, pc } of prismes) {
      const R = P.repere, d = [W[0] - R.O[0], W[1] - R.O[1], W[2] - R.O[2]];
      const z = d[0] * R.n[0] + d[1] * R.n[1] + d[2] * R.n[2];
      if (z < 0 || z > ep) continue;
      if (dans(pc.contourNominal, d[0] * R.u[0] + d[1] * R.u[1] + d[2] * R.u[2], d[0] * R.v[0] + d[1] * R.v[1] + d[2] * R.v[2])) ids.push(P.id);
    }
    res.push({ X, ids });
  }
  return res;
}

test('Cube à créneaux, contrôle en 3D : les 6 pièces remplissent exactement la coque de 3 mm (aucun trou, aucun chevauchement)', () => {
  const { s, a } = lampe('cube150', { 'assemblage.kerf': 0, 'assemblage.acces': 'colle' }); // fond collé : sans le jeu du fond amovible
  // Coque : entre le cube intérieur (150 mm) et le cube extérieur (156 mm). Le fond est en z ∈ [−3, 0].
  const dansCoque = (X) => Math.max(Math.abs(X[0]), Math.abs(X[1]), Math.abs(X[2] - 75)) < 78 && Math.max(Math.abs(X[0]), Math.abs(X[1]), Math.abs(X[2] - 75)) > 75;
  const pts = sonder(s, a, 3, 120000);
  let trous = 0, doubles = 0, dehors = 0, dedans = 0;
  for (const { X, ids } of pts) {
    if (ids.length > 1) doubles++;
    if (dansCoque(X)) { dedans++; if (!ids.length) trous++; } else if (ids.length) dehors++;
  }
  vrai(doubles === 0, `${doubles} points dans deux pièces à la fois`);
  vrai(trous === 0, `${trous} points de la coque dans aucune pièce`);
  vrai(dehors === 0, `${dehors} points de matière hors de la coque`);
  return `${dedans} points tirés dans la coque, tous dans une seule pièce`;
});

test('Pyramide à créneaux (angles de 65,8° et 99,7°) : aucune pièce n\'en chevauche une autre, la boîte est fermée', () => {
  const { s, a } = lampe('pyramide', { 'assemblage.kerf': 0, 'assemblage.acces': 'colle' });
  const angles = a.aretes.map((x) => x.angle);
  proche(Math.min(...angles), 90 - Math.atan2(45, 100) * 180 / Math.PI, 0.01, 'angle fond / côtés');
  const pts = sonder(s, a, 3, 150000);
  const doubles = pts.filter((x) => x.ids.length > 1).length;
  vrai(doubles === 0, `${doubles} points dans deux pièces`);
  // Fermée : le long de chaque arête, juste à l'extérieur de l'arête intérieure, il y a toujours de la matière.
  let vides = 0, n = 0;
  for (const ar of a.aretes) {
    const PA = s.panneaux.find((P) => P.id === ar.a.id), PB = s.panneaux.find((P) => P.id === ar.b.id);
    const e0 = PA.coinsBoite[ar.a.i], e1 = PA.coinsBoite[(ar.a.i + 1) % PA.contour.length];
    const nA = s.versBoite(PA.repere.n).map((x, k) => x - s.versBoite([0, 0, 0])[k]), nB = s.versBoite(PB.repere.n).map((x, k) => x - s.versBoite([0, 0, 0])[k]);
    const m = [0, 1, 2].map((k) => (nA[k] + nB[k]));
    const lm = Math.hypot(...m);
    for (let t = 0.0213; t < 0.99; t += 0.0119) { // pas « irrégulier » : jamais pile sur une limite de créneau
      const X = [0, 1, 2].map((k) => e0[k] + (e1[k] - e0[k]) * t + m[k] / lm * 0.4);
      const ids = sonderPoint(s, a, 3, X);
      n++; if (!ids.length) vides++;
    }
  }
  vrai(vides === 0, `${vides} points sans matière le long des arêtes, sur ${n}`);
  return `${a.aretes.length} arêtes, ${n} points testés le long des arêtes, ${pts.filter((x) => x.ids.length).length} points de matière sans chevauchement`;
});
function sonderPoint(s, a, ep, X) {
  const W = s.versMonde(X), ids = [];
  for (const P of s.panneaux) {
    if (P.role === 'ouverture') continue;
    const pc = a.pieces.find((x) => x.id === P.id), R = P.repere, d = [W[0] - R.O[0], W[1] - R.O[1], W[2] - R.O[2]];
    const z = d[0] * R.n[0] + d[1] * R.n[1] + d[2] * R.n[2];
    if (z < -1e-9 || z > ep + 1e-9) continue;
    if (dans(pc.contourNominal, d[0] * R.u[0] + d[1] * R.u[1] + d[2] * R.u[2], d[0] * R.v[0] + d[1] * R.v[1] + d[2] * R.v[2])) ids.push(P.id);
  }
  return ids;
}

test('Créneaux : nombre impair de segments, les créneaux d\'une pièce tombent en face des encoches de l\'autre', () => {
  const { a } = lampe('cube150', { 'assemblage.kerf': 0, 'assemblage.largeurCreneau': 20 });
  for (const ar of a.aretes) vrai(ar.n % 2 === 1 && ar.n >= 3, `arête ${ar.lettre} : ${ar.n} segments`);
  proche(a.aretes[0].n, 7, 0, 'segments sur 150 mm avec des créneaux de 20 mm'); // 150 / 20 = 7,5 → 7
  const b = lampe('cube150', { 'assemblage.kerf': 0, 'assemblage.nombreCreneaux': 4 }).a;
  vrai(b.aretes.every((x) => x.n === 5), 'nombre imposé pair → impair au-dessus');
  // Chaque pièce du cube mesure 150 + 2 × 3 au plus (créneaux), et son aire = intérieur + créneaux − encoches.
  for (const pc of a.pieces.filter((x) => x.type === 'panneau')) {
    const b2 = boite(pc.contourNominal);
    vrai(b2.l <= 156 + 1e-6 && b2.h <= 156 + 1e-6, `${pc.nom} : ${b2.l} × ${b2.h}`);
  }
});

test('Biseaux : retrait e / tan(θ/2) et coupe à 90° − θ/2 ; les arêtes extérieures de deux pièces voisines se rejoignent en 3D', () => {
  const { s, a } = lampe('pyramide', { 'assemblage.joint': 'biseau', 'assemblage.kerf': 0 });
  const ep = 3;
  let ecartMax = 0;
  for (const ar of a.aretes) {
    proche(ar.retrait, ep / Math.tan(ar.angle * Math.PI / 360), 1e-9, 'retrait');
    proche(ar.biseau, 90 - ar.angle / 2, 1e-9, 'angle de coupe');
    // Arête extérieure de chaque pièce : côté du contour découpé, sur la face extérieure, en 3D.
    const bord3D = (id, i) => {
      const P = s.panneaux.find((x) => x.id === id), pc = a.pieces.find((x) => x.id === id), R = P.repere;
      const c = P.contour, A = c[i], B = c[(i + 1) % c.length];
      // Point du contour découpé le plus proche du milieu de l'arête intérieure, décalé vers l'extérieur.
      const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let best = null;
      for (let k = 0; k < pc.contourNominal.length; k++) {
        const p = pc.contourNominal[k], q = pc.contourNominal[(k + 1) % pc.contourNominal.length];
        const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((m[0] - p[0]) * dx + (m[1] - p[1]) * dy) / L2));
        const x = [p[0] + t * dx, p[1] + t * dy], d = Math.hypot(x[0] - m[0], x[1] - m[1]);
        if (!best || d < best.d) best = { x, d };
      }
      const E = R.O.map((o, k) => o + R.u[k] * best.x[0] + R.v[k] * best.x[1] + R.n[k] * ep);
      return E;
    };
    const ea = bord3D(ar.a.id, ar.a.i), eb = bord3D(ar.b.id, ar.b.i);
    ecartMax = Math.max(ecartMax, Math.hypot(ea[0] - eb[0], ea[1] - eb[1], ea[2] - eb[2]));
  }
  vrai(ecartMax < 1e-6, `écart entre arêtes extérieures : ${ecartMax} mm`);
  return `${a.aretes.length} arêtes, coupes de ${Math.min(...a.aretes.map((x) => x.biseau)).toFixed(1)}° à ${Math.max(...a.aretes.map((x) => x.biseau)).toFixed(1)}°, écart maxi ${ecartMax.toExponential(1)} mm`;
});

test('Kerf 0,2 mm : un carré de 100 mm devient 100,2 mm, un trou de 20 mm devient 19,8 mm (et le sens de parcours n\'y change rien)', () => {
  const c = rectangle(0, 0, 100, 100), t = rectangle(10, 10, 20, 20);
  for (const sens of [1, -1]) {
    const cc = sens > 0 ? c : [...c].reverse(), tt = sens > 0 ? t : [...t].reverse();
    const b = boite(kerfContour(cc, 0.2));
    proche(b.l, 100.2, 1e-9, 'contour (largeur)'); proche(b.h, 100.2, 1e-9, 'contour (hauteur)');
  }
  const bt = boite(kerfTrous([t], 0.2)[0]);
  proche(bt.l, 19.8, 1e-9, 'trou (largeur)'); proche(bt.h, 19.8, 1e-9, 'trou (hauteur)');
  vrai(kerfTrous([rectangle(0, 0, 0.15, 5)], 0.2).length === 0, 'un trou plus fin que le kerf disparaît');
  // Créneau : le contour à créneaux d'un carré garde des angles droits nets après le kerf.
  const cr = construireContour(rectangle(0, 0, 60, 60), [0, 1, 2, 3].map(() => [{ t0: 0, t1: 20, o: 3 }, { t0: 20, t1: 40, o: 0 }, { t0: 40, t1: 60, o: 3 }]));
  proche(Math.abs(aire(kerfContour(cr, 0.2))) - Math.abs(aire(cr)), 0.1 * (cr.reduce((s, p, i) => { const q = cr[(i + 1) % cr.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0)), 0.05, 'aire ajoutée ≈ demi-kerf × périmètre');
});

test('Fond : support en croix à la hauteur exacte de la LED, cales si la LED est basse, trappe vissée, interrupteur à une place libre', () => {
  const pyr = lampe('pyramide').a;
  proche(pyr.fond.support.hauteur, 20 - 1.5, 1e-9, 'hauteur de la croix (LED à 20 mm, puce 1,5 mm)');
  vrai(pyr.pieces.filter((x) => x.role === 'support').length === 2, 'deux plaques de support');
  const fond = pyr.pieces.find((x) => x.role === 'fond');
  vrai(fond.trous.length === 4 + 1 + 1, `${fond.trous.length} trous dans le fond (4 mortises, câble, interrupteur)`);
  const it = pyr.fond.interrupteur;
  vrai(it && boite(fond.interieur).y0 + 6 < it.centre[1] - it.h / 2, 'interrupteur dans le bord non découpé');
  const bas = lampe('pyramide', { 'led.z': 7 }).a;
  vrai(bas.fond.support.type === 'pile' && bas.fond.support.n === 2, `LED à 7 mm : ${bas.fond.support.type} ${bas.fond.support.n}`);
  proche(bas.fond.support.zObtenu, 2 * 3 + 1.5, 1e-9, 'hauteur obtenue avec 2 cales');
  vrai(bas.pieces.find((x) => x.id === 'cale').quantite === 2, 'quantité des cales');
  const tr = lampe('pyramide', { 'assemblage.acces': 'trappe' }).a;
  const porte = tr.pieces.find((x) => x.id === 'trappe');
  vrai(!!porte && tr.fond.trappe.porte === tr.fond.trappe.ouverture + 16, 'trappe plus grande que l\'ouverture de 8 mm tout autour');
  proche(tr.fond.support.hauteur, 20 - 1.5 + 3, 1e-9, 'sur la trappe, la croix est plus haute d\'une épaisseur');
  vrai(porte.trous.length === 4 + 4 + 1, `trappe : ${porte.trous.length} trous (4 vis, 4 mortises, câble)`);
  return `croix ${pyr.fond.support.hauteur} mm · cales ×2 pour une LED à 7 mm · trappe ${tr.fond.trappe.porte} mm`;
});

test('Imbrication 600 × 400 : pièces dans la plaque, jamais l\'une sur l\'autre, écart ≥ 4 mm ; les trapèzes s\'emboîtent', () => {
  const { a } = lampe('pyramide');
  const pl = planches(a.pieces, { plaque: { l: 600, h: 400 }, espacement: 4 });
  vrai(pl.length === 1, `${pl.length} plaques`);
  const formes = pl[0].pieces.map((pc) => { const T = transformationPiece(pc); return pc.g.contour.map(T); });
  for (const f of formes) { const b = boite(f); vrai(b.x0 >= 2 - 1e-6 && b.y0 >= 2 - 1e-6 && b.x1 <= 598 + 1e-6 && b.y1 <= 398 + 1e-6, 'pièce trop près du bord de la plaque'); }
  // Distance mini entre contours (sommets d'une pièce aux côtés de l'autre) et pas de sommet dedans.
  let dmin = Infinity;
  for (let i = 0; i < formes.length; i++) for (let j = 0; j < formes.length; j++) {
    if (i === j) continue;
    for (const p of formes[i]) {
      vrai(!dans(formes[j], p[0], p[1]), 'deux pièces se chevauchent');
      for (let k = 0; k < formes[j].length; k++) {
        const q = formes[j][k], r = formes[j][(k + 1) % formes[j].length], dx = r[0] - q[0], dy = r[1] - q[1], L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / L2)) : 0;
        dmin = Math.min(dmin, Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy));
      }
    }
  }
  vrai(dmin >= 4 - 1e-6, `écart mini ${dmin.toFixed(2)} mm`);
  // Emboîtement : les rectangles englobants de deux trapèzes se recouvrent (tête-bêche).
  const bb = formes.map(boite);
  let recouvre = false;
  for (let i = 0; i < bb.length; i++) for (let j = i + 1; j < bb.length; j++) if (bb[i].x0 < bb[j].x1 && bb[j].x0 < bb[i].x1 && bb[i].y0 < bb[j].y1 && bb[j].y0 < bb[i].y1) recouvre = true;
  vrai(recouvre, 'aucun emboîtement (rangement par rectangles)');
  const utile = Math.max(...formes.flat().map((p) => p[0]));
  return `${formes.length} pièces sur une plaque, largeur utilisée ${utile.toFixed(0)} mm sur 600, écart mini ${dmin.toFixed(1)} mm`;
});

test('Imbrication : les copies comptent (7 cales → 7 pièces), une pièce trop grande a sa plaque « hors format »', () => {
  const pieces = [{ id: 'x', nom: 'X', contour: rectangle(0, 0, 20, 20), boucles: [], quantite: 7 }, { id: 'g', nom: 'G', contour: rectangle(0, 0, 700, 100), boucles: [] }];
  const pl = planches(pieces, { plaque: { l: 600, h: 400 }, espacement: 4 });
  vrai(pl.reduce((s, x) => s + x.pieces.filter((pc) => pc.po.id === 'x').length, 0) === 7, 'copies');
  vrai(pl.some((x) => x.trop && x.pieces[0].po.id === 'g'), 'plaque hors format');
});

test('SVG d\'une pièce assemblée : numéro et lettres d\'arêtes gravés, trous du fond sur le calque bleu, taille avec les créneaux', () => {
  const { a } = lampe('pyramide', { 'assemblage.kerf': 0 });
  const fond = a.pieces.find((x) => x.role === 'fond');
  const svg = svgPanneau(fond, { bord: 6 });
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const b = boite(fond.contourNominal);
  vrai(doc.documentElement.getAttribute('width') === `${Math.round(b.l * 1000) / 1000}mm`, 'largeur');
  vrai(b.l > 150 + 2 * 3, `fond de ${b.l.toFixed(2)} mm : les créneaux traversent les côtés inclinés`);
  const bleu = doc.querySelector('#calque-01-decoupe-interieure path');
  vrai(bleu && (bleu.getAttribute('d').match(/Z/g) || []).length === fond.trous.length, 'trous du fond');
  vrai(!!doc.querySelector('#calque-00-gravure'), 'gravure');
});

test('Notice de montage : pièces, arêtes avec lettres, vue éclatée et étapes', () => {
  const { s, a } = lampe('pyramide', { 'assemblage.acces': 'trappe' });
  const html = noticeMontage(s, a, { titre: 'Essai', plaques: { nombre: 1, l: 600, h: 400 } });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lignes = doc.querySelectorAll('table')[0].querySelectorAll('tbody tr');
  vrai(lignes.length === a.pieces.length, `${lignes.length} lignes de pièces`);
  vrai(doc.querySelectorAll('table')[1].querySelectorAll('tbody tr').length === 8, 'arêtes');
  vrai(doc.querySelector('.eclate svg polygon'), 'vue éclatée');
  vrai(doc.querySelectorAll('ol li').length >= 6, 'étapes');
  vrai(html.includes('Visse la trappe'), 'étape de la trappe');
});
