/* Tests de la géométrie : cas calculés à la main, aller-retour panneau ↔ mur, contrôle indépendant. */
import { test, vrai, proche, prochePoint } from './mini-test.js';
import { completer, appliquerPrereglageBoite } from '../src/noyau/modele.js';
import { calculerScene, surfaces } from '../src/geometrie/scene.js';
import { appliquer, appliquerBrut, projeterPoint } from '../src/geometrie/homographie.js';
import { dimensionsArriere } from '../src/geometrie/lampe.js';
import { aire, retrecirConvexe, boite } from '../src/geometrie/polygone.js';
import { RAD } from '../src/geometrie/vec.js';

const TOL = 1e-6;          // les calculs exacts doivent tomber juste à 1 millionième de mm
const TOL_FAB = 0.1;       // exigence du cahier des charges : moins de 0,1 mm

function projet(reglages = {}) {
  const p = completer({});
  if (reglages.prereglage) appliquerPrereglageBoite(p, reglages.prereglage);
  for (const [chemin, v] of Object.entries(reglages)) {
    if (chemin === 'prereglage') continue;
    const cles = chemin.split('.'); const der = cles.pop();
    cles.reduce((o, k) => o[k], p)[der] = v;
  }
  return p;
}
const panneau = (scene, id) => scene.panneaux.find((P) => P.id === id);
const zone = (P, s = 'mur') => P.zones.find((z) => z.surface === s);

/* ---------- Cas calculés à la main ---------- */

test('Panneau parallèle au mur : 100 mm de la LED, mur à 1000 mm → ×10, image en miroir', () => {
  const s = calculerScene(projet({ prereglage: 'plat', 'mur.distance': 1000 }));
  const P = panneau(s, 'face');
  prochePoint(P.repere.u, [-1, 0, 0], TOL, 'axe u (vers la droite, vu de l\'extérieur)');
  prochePoint(P.repere.v, [0, 1, 0], TOL, 'axe v');
  // (10 ; 5) sur le panneau vu de l'extérieur → point du panneau en X = −10, Y = 5 → mur (−100 ; 50)
  prochePoint(appliquer(P.H.mur, [10, 5]), [-100, 50], TOL, 'point (10 ; 5)');
  prochePoint(appliquer(P.H.mur, [-50, -80]), [500, -800], TOL, 'point (−50 ; −80)');
  return 'droite du pochoir (vu de l\'extérieur) = gauche du mur : le miroir est géré par le repère';
});

test('Panneau incliné à 45° : point connu (20 ; 50 ; 50) → mur (400 ; 1000)', () => {
  const s = calculerScene(projet({
    'boite.type': 'libre', 'led.x': 0, 'led.y': 0, 'led.z': 0, 'mur.distance': 1000, 'mur.distancePlafond': 3000,
    'boite.libres': [{ id: 'a', nom: 'A', x: 0, y: 0, z: 100, l: 300, h: 300, lacet: 0, tangage: 45, roulis: 0 }],
  }));
  const P = panneau(s, 'a'), r = Math.SQRT1_2;
  prochePoint(P.repere.v, [0, r, -r], TOL, 'axe v incliné');
  prochePoint(P.repere.u, [-1, 0, 0], TOL, 'axe u');
  // point du panneau : centre (0;0;100) − 20·u + 50√2·v = (20 ; 50 ; 50) → λ = 1000/50 = 20
  prochePoint(appliquer(P.H.mur, [-20, 50 * Math.SQRT2]), [400, 1000], TOL, 'point haut');
  // centre − 50√2·v = (0 ; −50 ; 150) → λ = 1000/150
  prochePoint(appliquer(P.H.mur, [0, -50 * Math.SQRT2]), [0, -1000 / 3], TOL, 'point bas');
  prochePoint(appliquer(P.H.mur, [0, 0]), [0, 0], TOL, 'centre');
});

test('LED décentrée (10 ; −5 ; 0) : point (30 ; 20 ; 100) de la boîte → mur (200 ; 250)', () => {
  const s = calculerScene(projet({ prereglage: 'plat', 'led.x': 10, 'led.y': -5, 'mur.distance': 1000 }));
  const P = panneau(s, 'face');
  // le panneau est centré sur l'axe de la boîte (0 ; 0 ; 100) ; vu de l'extérieur, X = 30 → u = −30
  prochePoint(appliquer(P.H.mur, [-30, 20]), [200, 250], TOL);
});

test('Lampe tournée de 30° : le centre du panneau tombe à D·tan 30° = 577,350 mm', () => {
  const s = calculerScene(projet({ prereglage: 'plat', 'mur.distance': 1000, 'mur.lacet': 30 }));
  const P = panneau(s, 'face');
  prochePoint(P.repere.O, [50, 0, 100 * Math.cos(30 * RAD)], TOL, 'centre du panneau dans le monde');
  prochePoint(appliquer(P.H.mur, [0, 0]), [1000 * Math.tan(30 * RAD), 0], TOL);
});

test('Lampe inclinée de 10° vers le haut : le centre tombe à D·tan 10° = 176,327 mm', () => {
  const s = calculerScene(projet({ prereglage: 'plat', 'mur.distance': 1000, 'mur.tangage': 10 }));
  prochePoint(appliquer(panneau(s, 'face').H.mur, [0, 0]), [0, 1000 * Math.tan(10 * RAD)], TOL);
});

test('Pyramide : ouverture 60 mm à 80 mm de la LED, mur à 800 mm → carré de 600 mm, ×10, 41,11°', () => {
  const s = calculerScene(projet({ prereglage: 'pyramide' }));
  const c = s.mesures.centrale;
  proche(c.boite.x0, -300, TOL, 'gauche'); proche(c.boite.x1, 300, TOL, 'droite');
  proche(c.boite.y0, -300, TOL, 'bas'); proche(c.boite.y1, 300, TOL, 'haut');
  proche(c.grossissement, 10, TOL, 'grossissement');
  proche(c.angleH, 2 * Math.atan(30 / 80) / RAD, TOL, 'angle horizontal');
});

test('Raccord : le coin commun Haut / Droite / Face tombe au même point du mur depuis chaque panneau', () => {
  const s = calculerScene(projet({ prereglage: 'pyramide', 'led.x': 7, 'led.y': -4, 'mur.lacet': 12, 'mur.tangage': -6 }));
  const coin = s.versMonde([30, 30, 100]); // coin haut droit de la face
  const attendu = projeterPoint(s.surfaces[0], coin);
  for (const id of ['haut', 'droite', 'face']) {
    const P = panneau(s, id), d = [coin[0] - P.repere.O[0], coin[1] - P.repere.O[1], coin[2] - P.repere.O[2]];
    const uv = [d[0] * P.repere.u[0] + d[1] * P.repere.u[1] + d[2] * P.repere.u[2], d[0] * P.repere.v[0] + d[1] * P.repere.v[1] + d[2] * P.repere.v[2]];
    prochePoint(appliquer(P.H.mur, uv), attendu, TOL, id);
  }
});

test('Pyramide centrée : les zones Gauche et Droite sont symétriques', () => {
  const s = calculerScene(projet({ prereglage: 'pyramide' }));
  const g = zone(panneau(s, 'gauche')), d = zone(panneau(s, 'droite'));
  vrai(g && d, 'zones présentes');
  proche(g.boite.x0, -d.boite.x1, TOL, 'bords extérieurs'); proche(g.boite.x1, -d.boite.x0, TOL, 'bords intérieurs');
  proche(g.aire, d.aire, 1e-3, 'aires');
});

test('Plafond : le rayon (0 ; 2 ; 1) touche le plafond à 250 mm du mur → t déplié = 1750', () => {
  const [, plafond] = surfaces({ ...completer({}).mur, distance: 1000, distancePlafond: 1500, plafond: true });
  prochePoint(projeterPoint(plafond, [0, 2, 1]), [0, 1750], TOL);
  // continuité : le coin mur / plafond a la même coordonnée sur les deux surfaces
  const [mur] = surfaces({ ...completer({}).mur, distance: 1000, distancePlafond: 1500, plafond: true });
  prochePoint(projeterPoint(mur, [0, 1500, 1000]), [0, 1500], TOL, 'mur');
  prochePoint(projeterPoint(plafond, [0, 1500, 1000]), [0, 1500], TOL, 'plafond');
});

test('Angle imposé : face 60, profondeur 100, 20° → arrière 132,794 mm', () => {
  const b = { ...completer({}).boite, angleImpose: true, angle: 20 };
  proche(dimensionsArriere(b).l, 60 + 200 * Math.tan(20 * RAD), TOL);
  proche(dimensionsArriere(b).l, 132.794, 1e-3);
});

test('Pénombre : LED de 2 mm, panneau à 100 mm, mur à 1000 mm → flou 18 mm, détail mini 1,8 mm', () => {
  const s = calculerScene(projet({ prereglage: 'plat', 'boite.plat': { l: 100, h: 100 }, 'mur.distance': 1000, 'led.taille': 2 }));
  const m = zone(panneau(s, 'face')).mesures;
  proche(m.penombre, 18, 1e-6, 'pénombre');
  proche(m.detailMin, 1.8, 1e-6, 'détail mini');
});

test('Bord non découpé : carré de 100 mm rétréci de 6 mm → 88 mm ; 60 mm → disparaît', () => {
  const carre = [[-50, 50], [50, 50], [50, -50], [-50, -50]];
  const r = retrecirConvexe(carre, 6);
  proche(Math.abs(aire(r)), 88 * 88, 1e-6);
  vrai(retrecirConvexe(carre, 60) === null, 'devrait disparaître');
});

/* ---------- Aller-retour et contrôle indépendant ---------- */

const CONFIGS = [
  ['pyramide de face', { prereglage: 'pyramide' }],
  ['pyramide décentrée et tournée', { prereglage: 'pyramide', 'led.x': 12, 'led.y': -8, 'led.z': 25, 'mur.lacet': 20, 'mur.tangage': -8 }],
  ['cube avec plafond', { prereglage: 'cube150', 'mur.plafond': true }],
  ['panneau libre penché', {
    'boite.type': 'libre', 'led.z': 0,
    'boite.libres': [{ id: 'a', nom: 'A', x: 20, y: -10, z: 120, l: 200, h: 160, lacet: 25, tangage: -15, roulis: 10 }],
  }],
];

test('Aller-retour panneau → mur → panneau sur une grille de 2 mm : erreur < 0,1 mm', () => {
  let pire = 0, n = 0;
  for (const [nom, cfg] of CONFIGS) {
    const s = calculerScene(projet(cfg));
    for (const P of s.panneaux) for (const z of P.zones) {
      const H = P.H[z.surface], Hi = P.Hinv[z.surface], b = boite(z.uv);
      for (let x = b.x0; x <= b.x1; x += 2) for (let y = b.y0; y <= b.y1; y += 2) {
        if (!dansConvexe(z.uv, [x, y])) continue;
        const m = appliquer(H, [x, y]);
        vrai(m, `${nom} / ${P.nom} : point perdu`);
        const r = appliquerBrut(Hi, m);
        pire = Math.max(pire, Math.hypot(r[0] - x, r[1] - y)); n++;
      }
    }
  }
  vrai(n > 1000, 'trop peu de points testés : ' + n);
  proche(pire, 0, TOL_FAB, 'erreur maximale');
  return `${n} points, erreur maximale ${pire.toExponential(1)} mm`;
});

test('Aller-retour mur → panneau → mur sur une grille de 10 mm : erreur < 0,1 mm', () => {
  let pire = 0, n = 0;
  for (const [, cfg] of CONFIGS) {
    const s = calculerScene(projet(cfg));
    for (const P of s.panneaux) for (const z of P.zones) {
      const H = P.H[z.surface], Hi = P.Hinv[z.surface], b = boite(z.poly);
      const pas = Math.max(10, Math.max(b.l, b.h) / 120);
      for (let x = b.x0; x <= b.x1; x += pas) for (let y = b.y0; y <= b.y1; y += pas) {
        if (!dansConvexe(z.poly, [x, y])) continue;
        const q = appliquerBrut(Hi, [x, y]), r = appliquer(H, q);
        pire = Math.max(pire, Math.hypot(r[0] - x, r[1] - y)); n++;
      }
    }
  }
  proche(pire, 0, TOL_FAB, 'erreur maximale');
  return `${n} points, erreur maximale ${pire.toExponential(1)} mm`;
});

test('Contrôle indépendant : homographie = intersection rayon / plan sur 2000 points au hasard', () => {
  let pire = 0, n = 0, graine = 12345;
  const hasard = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (const [, cfg] of CONFIGS) {
    const s = calculerScene(projet(cfg));
    for (const P of s.panneaux) for (const z of P.zones) {
      const S = s.surfaces.find((x) => x.id === z.surface), b = boite(z.uv);
      for (let k = 0; k < 100; k++) {
        const q = [b.x0 + hasard() * b.l, b.y0 + hasard() * b.h];
        if (!dansConvexe(z.uv, q)) continue;
        // calcul direct, écrit ici sans passer par les matrices
        const { O, u, v } = P.repere;
        const X = [O[0] + q[0] * u[0] + q[1] * v[0], O[1] + q[0] * u[1] + q[1] * v[1], O[2] + q[0] * u[2] + q[1] * v[2]];
        const den = S.n[0] * X[0] + S.n[1] * X[1] + S.n[2] * X[2], lam = S.d / den;
        const Y = [X[0] * lam - S.O[0], X[1] * lam - S.O[1], X[2] * lam - S.O[2]];
        const direct = [Y[0] * S.es[0] + Y[1] * S.es[1] + Y[2] * S.es[2], Y[0] * S.et[0] + Y[1] * S.et[1] + Y[2] * S.et[2]];
        const m = appliquer(P.H[z.surface], q);
        pire = Math.max(pire, Math.hypot(m[0] - direct[0], m[1] - direct[1])); n++;
      }
    }
  }
  vrai(n > 500, 'trop peu de points : ' + n);
  proche(pire, 0, TOL, 'écart maximal');
  return `${n} points, écart maximal ${pire.toExponential(1)} mm`;
});

/* ---------- Zones ---------- */

test('Cube, LED au centre : zones dans le cadre du mur, moitié arrière des côtés perdue et signalée', () => {
  const s = calculerScene(projet({ prereglage: 'cube150' }));
  const mur = s.surfaces[0], c = boite(mur.cadre);
  for (const P of s.panneaux) for (const z of P.zones) for (const q of z.poly) {
    vrai(q[0] >= c.x0 - 1e-6 && q[0] <= c.x1 + 1e-6 && q[1] >= c.y0 - 1e-6 && q[1] <= c.y1 + 1e-6, `${P.nom} : point hors cadre ${q}`);
  }
  const g = panneau(s, 'gauche');
  vrai(g.fraction > 0 && g.fraction < 0.6, 'fraction projetée du côté gauche : ' + g.fraction);
  vrai(s.alertes.some((a) => a.texte.startsWith('Gauche')), 'alerte attendue pour Gauche');
});

test('Recouvrements : aucun pour la pyramide, détectés pour deux panneaux libres superposés', () => {
  vrai(calculerScene(projet({ prereglage: 'pyramide' })).recouvrements.length === 0, 'la pyramide ne doit pas se recouvrir');
  const s = calculerScene(projet({
    'boite.type': 'libre', 'led.z': 0,
    'boite.libres': [
      { id: 'a', nom: 'A', x: 0, y: 0, z: 100, l: 100, h: 100, lacet: 0, tangage: 0, roulis: 0 },
      { id: 'b', nom: 'B', x: 30, y: 0, z: 150, l: 100, h: 100, lacet: 0, tangage: 0, roulis: 0 },
    ],
  }));
  vrai(s.recouvrements.length === 1, 'un recouvrement attendu, trouvé ' + s.recouvrements.length);
});

function dansConvexe(poly, p) {
  let signe = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (signe === 0) signe = Math.sign(c); else if (Math.sign(c) !== signe) return false;
  }
  return true;
}
