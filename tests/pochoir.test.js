/* Tests de l'étape 2 : contours, pochoirs (taille, position, miroir), simulation de bout en bout (IoU). */
import { test, vrai, proche } from './mini-test.js';
import { completer, appliquerPrereglageBoite } from '../src/noyau/modele.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs, simuler, placements, ajuster } from '../src/geometrie/pochoir.js';
import { contours, aireBoucle, preparerImage, creerTesteur } from '../src/image/traitement.js';
import { boite, aire } from '../src/geometrie/polygone.js';

export function projet(reglages = {}) {
  const p = completer({});
  if (reglages.prereglage) appliquerPrereglageBoite(p, reglages.prereglage);
  for (const [chemin, v] of Object.entries(reglages)) {
    if (chemin === 'prereglage') continue;
    const cles = chemin.split('.'); const der = cles.pop();
    cles.reduce((o, k) => o[k], p)[der] = v;
  }
  return p;
}

/* Image de test calculée (sans fichier) : formes claires sur fond noir, dont un anneau (îlot au centre). */
export function imageTest(l = 400, h = 250) {
  const gris = new Float32Array(l * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const X = (x + 0.5) / l, Y = (y + 0.5) / h * (h / l); // coordonnées en largeurs d'image
    const d = (a, b) => Math.hypot(X - a, Y - b);
    const allume = d(0.2, 0.2) < 0.09
      || (X > 0.55 && X < 0.85 && Y > 0.08 && Y < 0.22)
      || (d(0.72, 0.45) > 0.05 && d(0.72, 0.45) < 0.1)
      || (Math.abs(X - Y - 0.05) < 0.035 && X < 0.5)
      || (X > 0.08 && X < 0.42 && Y > 0.48 && Y < 0.56);
    gris[y * l + x] = allume ? 255 : 0;
  }
  return { l, h, gris };
}

/* Pose une image (continue) qui couvre toute la zone éclairée. */
function avecImage(p, img, mode = 'couvrir') {
  const s = calculerScene(p);
  const b = boite(s.panneaux.flatMap((P) => P.zones.flatMap((z) => z.poly)));
  const r = ajuster(b, img.l / img.h, mode);
  p.image.source = { id: 'test', nom: 'test', l: img.l, h: img.h };
  p.image.x = r.x0 + r.l / 2; p.image.y = r.y0 + r.h / 2; p.image.largeur = r.l;
  return calculerScene(p);
}

test('Contours : un disque de rayon 20 px donne une boucle d\'aire π·r² (à 0,5 % près), dans le sens direct', () => {
  const w = 64, h = 64, F = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) F[y * w + x] = 20 - Math.hypot(x - 31.5, y - 31.5);
  const b = contours(F, w, h);
  vrai(b.length === 1, `${b.length} boucles au lieu d'une`);
  const A = aireBoucle(b[0]);
  vrai(A > 0, 'la boucle extérieure doit tourner dans le sens direct');
  proche(A / (Math.PI * 400), 1, 0.005, 'aire relative');
  return `${b[0].length} points, aire ${A.toFixed(1)} px² (π·r² = ${(Math.PI * 400).toFixed(1)})`;
});

test('Contours : un anneau donne 2 boucles, l\'intérieure en sens inverse (îlot)', () => {
  const w = 80, h = 80, F = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 39.5, y - 39.5); F[y * w + x] = Math.min(30 - r, r - 12); }
  const b = contours(F, w, h).map(aireBoucle).sort((a, c) => c - a);
  vrai(b.length === 2 && b[0] > 0 && b[1] < 0, `aires : ${b.map((x) => x.toFixed(0)).join(', ')}`);
  proche(b[0] + b[1], Math.PI * (900 - 144), Math.PI * 756 * 0.01, 'aire de l\'anneau');
});

test('Pochoir à plat ×10 : un carré clair de 200 mm sur le mur → trou de 20 mm, à la place miroir, à 0,1 mm près', () => {
  // Géométrie pure : sans la correction d'épaisseur (testée à part).
  const p = projet({ prereglage: 'plat', 'mur.distance': 1000, 'image.lissage': 0, 'fabrication.tolerance': 0.01, 'fabrication.epaisseurCorrection': 'signaler' });
  // Image 100 × 100 px posée sur le mur de (−500 ; −500) à (500 ; 500) : 10 mm par pixel.
  const img = { l: 100, h: 100, gris: new Float32Array(100 * 100) };
  for (let y = 20; y < 40; y++) for (let x = 60; x < 80; x++) img.gris[y * 100 + x] = 255;
  p.image.source = { id: 'carre', nom: 'carré', l: 100, h: 100 };
  p.image.x = 0; p.image.y = 0; p.image.largeur = 1000;
  const s = calculerScene(p);
  const po = calculerPochoirs(s, new Map([['carre', preparerImage(img, p.image)]]));
  const face = po.find((x) => x.id === 'face');
  vrai(face.boucles.length === 1, `${face.boucles.length} trous au lieu d'un`);
  const b = boite(face.boucles[0]);
  // Sur le mur : s de 100 à 300, t de 100 à 300 → panneau vu de l'extérieur : u = −s / 10, v = t / 10.
  proche(b.x0, -30, 0.1, 'bord gauche (u)'); proche(b.x1, -10, 0.1, 'bord droit (u)');
  proche(b.y0, 10, 0.1, 'bas (v)'); proche(b.y1, 30, 0.1, 'haut (v)');
  return `trou de ${(b.x1 - b.x0).toFixed(3)} × ${(b.y1 - b.y0).toFixed(3)} mm, de u = ${b.x0.toFixed(3)} à ${b.x1.toFixed(3)} : à gauche du pochoir pour une image à droite du mur`;
});

test('Image toute claire : la découpe suit exactement la fenêtre (bord non découpé de 6 mm)', () => {
  const p = projet({ prereglage: 'plat', 'image.horsImage': 'lumiere', 'fabrication.tolerance': 0.01, 'fabrication.epaisseurCorrection': 'signaler' });
  const s = calculerScene(p);
  const face = calculerPochoirs(s, new Map()).find((x) => x.id === 'face');
  const fen = s.panneaux.find((x) => x.id === 'face').fenetre;
  vrai(face.boucles.length === 1, `${face.boucles.length} boucles`);
  const b = boite(face.boucles[0]), bf = boite(fen);
  for (const k of ['x0', 'x1', 'y0', 'y1']) proche(b[k], bf[k], 0.02, k);
  proche(Math.abs(aireBoucle(face.boucles[0])) / Math.abs(aire(fen)), 1, 0.001, 'aire relative');
  return `fenêtre ${bf.l.toFixed(2)} × ${bf.h.toFixed(2)} mm, découpe ${b.l.toFixed(3)} × ${b.h.toFixed(3)} mm`;
});

function iouBoutEnBout(reglages, minimum = 0.95) {
  const p = projet({ 'image.lissage': 0, ...reglages });
  const img = imageTest();
  const s = avecImage(p, img);
  const images = new Map([['test', preparerImage(img, p.image)]]);
  const po = calculerPochoirs(s, images);
  const sim = simuler(s, po, images, p, 200000);
  vrai(sim && sim.iou != null, 'pas de simulation');
  const det = Object.entries(sim.parPanneau).map(([id, x]) => `${id} ${(x.iou * 100).toFixed(1)} %`).join(', ');
  vrai(sim.iou > minimum, `IoU ${(sim.iou * 100).toFixed(2)} % (minimum ${minimum * 100} %) — ${det}`);
  const trous = po.reduce((a, x) => a + x.stats.trous, 0), ilots = po.reduce((a, x) => a + x.stats.ilots, 0);
  return `IoU ${(sim.iou * 100).toFixed(2)} % · ${trous} trous, ${ilots} îlots · ${det}`;
}

test('Bout en bout, pyramide de référence : image → pochoirs → lumière simulée, IoU > 0,95', () => iouBoutEnBout({ prereglage: 'pyramide' }));
test('Bout en bout, lampe tournée de 20° et inclinée de 10° : IoU > 0,95', () => iouBoutEnBout({ prereglage: 'pyramide', 'mur.lacet': 20, 'mur.tangage': 10 }));
test('Bout en bout, cube de 15 cm avec plafond : IoU > 0,95', () => iouBoutEnBout({ prereglage: 'cube150', 'mur.plafond': true, 'mur.distancePlafond': 900 }));
test('Bout en bout, face de la pyramide découpée aussi : IoU > 0,95', () => iouBoutEnBout({ prereglage: 'pyramide', 'boite.faceMode': 'pochoir' }));

test('Une image par panneau : chaque panneau reçoit son image ajustée à sa zone', () => {
  const p = projet({ prereglage: 'pyramide', 'image.mode': 'panneau', 'image.lissage': 0 });
  const img = imageTest();
  for (const id of ['haut', 'bas', 'gauche', 'droite']) p.image.parPanneau[id] = { source: { id: 'test', nom: 't', l: img.l, h: img.h }, ajustement: 'couvrir' };
  const s = calculerScene(p);
  const pl = placements(p, s);
  for (const id of ['haut', 'bas', 'gauche', 'droite']) {
    const z = boite(s.panneaux.find((x) => x.id === id).zones.flatMap((q) => q.poly));
    const r = pl[id].rect;
    vrai(r.x0 <= z.x0 + 1e-6 && r.y0 <= z.y0 + 1e-6 && r.x0 + r.l >= z.x1 - 1e-6 && r.y0 + r.h >= z.y1 - 1e-6, `${id} : l'image ne couvre pas la zone`);
  }
  const images = new Map([['test', preparerImage(img, p.image)]]);
  const sim = simuler(s, calculerPochoirs(s, images), images, p, 150000);
  vrai(sim.iou > 0.95, `IoU ${(sim.iou * 100).toFixed(2)} %`);
  return `IoU ${(sim.iou * 100).toFixed(2)} %`;
});

test('Testeur pair-impair : point dans un carré troué', () => {
  const t = creerTesteur([[[0, 0], [10, 0], [10, 10], [0, 10]], [[3, 3], [3, 7], [7, 7], [7, 3]]]);
  vrai(t(1, 1) && !t(5, 5) && !t(12, 5) && t(8.5, 9), 'résultats faux');
});
