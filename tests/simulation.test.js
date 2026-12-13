/* Tests de l'étape 5 : simulation fidèle (LED échantillonnée sur sa surface, épaisseur traversée, éclairement)
   et texture des découpes de la vue 3D. */
import { test, vrai, proche } from './mini-test.js';
import { projet, imageTest } from './pochoir.test.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs, simuler, pointsLed, ajuster, HORS_SURFACE } from '../src/geometrie/pochoir.js';
import { preparerImage } from '../src/image/traitement.js';
import { boite } from '../src/geometrie/polygone.js';
import { atlasDecoupes } from '../src/vues/vue3d.js';

/* Panneau plat à 100 mm de la LED, mur à 1000 mm ; image : moitié gauche claire (bord vertical en s = 0). */
function demiPlan(reglages = {}) {
  const p = projet({ prereglage: 'plat', 'mur.distance': 1000, 'image.lissage': 0, 'fabrication.mode': 'gravure', ...reglages });
  const img = { l: 100, h: 100, gris: new Float32Array(100 * 100) };
  for (let y = 0; y < 100; y++) for (let x = 0; x < 50; x++) img.gris[y * 100 + x] = 255;
  p.image.source = { id: 'demi', nom: 'demi', l: 100, h: 100 };
  p.image.x = 0; p.image.y = 0; p.image.largeur = 1000;
  const s = calculerScene(p), images = new Map([['demi', preparerImage(img, p.image)]]);
  const po = calculerPochoirs(s, images);
  return { p, s, po, sim: simuler(s, po, images, p, 600000) };
}
/* Profil de la ligne de la simulation la plus proche de t, en fonction de s. */
function profil(sim, t, cle = 'visibilite') {
  const j = Math.round((sim.y1 - t) / sim.py - 0.5), L = sim.l, res = [];
  for (let i = 0; i < L; i++) res.push({ s: sim.x0 + (i + 0.5) * sim.px, v: sim[cle][j * L + i] });
  return res;
}
/* Abscisse où le profil (décroissant vers la droite autour de s = 0) passe le niveau f (0 à 1), interpolée. */
function passage(pr, f) {
  const n = f * 255;
  for (let i = 1; i < pr.length; i++) {
    const a = pr[i - 1], b = pr[i];
    if (a.s > -200 && a.s < 200 && a.v >= n && b.v < n) return a.s + (b.s - a.s) * (a.v - n) / (a.v - b.v);
  }
  return NaN;
}

test('Pénombre : un bord net du pochoir donne sur le mur un dégradé de la largeur prévue (LED de 4 mm, ×9)', () => {
  const { s, sim } = demiPlan({ 'led.taille': 4 });
  const P = s.panneaux.find((x) => x.id === 'face');
  const w = 4 * (1000 - P.distance) / P.distance; // ombre de la LED vue à travers le bord : taille × (λ − 1)
  vrai(sim.echantillons > 1, 'la LED doit être échantillonnée');
  const pr = profil(sim, 0);
  const x10 = passage(pr, 0.9), x90 = passage(pr, 0.1), x50 = passage(pr, 0.5);
  // Disque uniforme : entre 10 % et 90 %, le bord d'ombre s'étale sur 0,687 × la largeur totale.
  proche(x90 - x10, 0.687 * w, Math.max(0.15 * 0.687 * w, 1.5 * sim.px), 'largeur 10-90 %');
  proche(x50, 0, 1.2 * sim.px, 'milieu du dégradé sur le bord géométrique');
  return `pénombre totale prévue ${w.toFixed(1)} mm ; 10-90 % mesuré ${(x90 - x10).toFixed(1)} mm (prévu ${(0.687 * w).toFixed(1)}) ; milieu à s = ${x50.toFixed(2)} mm ; ${sim.echantillons} points de LED, pixel ${sim.px.toFixed(2)} mm`;
});

test('LED de taille nulle : la simulation fidèle redonne exactement la LED ponctuelle (pyramide, MDF 3 mm, découpe)', () => {
  const p = projet({ prereglage: 'pyramide', 'image.lissage': 0, 'led.taille': 0, 'fabrication.epaisseurCorrection': 'signaler' });
  const img = imageTest();
  const s0 = calculerScene(p), b = boite(s0.panneaux.flatMap((P) => P.zones.flatMap((z) => z.poly))), r = ajuster(b, img.l / img.h);
  p.image.source = { id: 'test', nom: 'test', l: img.l, h: img.h }; p.image.x = r.x0 + r.l / 2; p.image.y = r.y0 + r.h / 2; p.image.largeur = r.l;
  const s = calculerScene(p), images = new Map([['test', preparerImage(img, p.image)]]);
  const sim = simuler(s, calculerPochoirs(s, images), images, p, 120000);
  vrai(sim.echantillons === 1, `${sim.echantillons} points de LED`);
  let diff = 0, n = 0;
  for (let k = 0; k < sim.lumiere.length; k++) { if (sim.lumiere[k] === HORS_SURFACE) continue; n++; if ((sim.visibilite[k] > 127) !== (sim.lumiere[k] === 1)) diff++; }
  vrai(diff === 0, `${diff} pixels différents sur ${n}`);
  return `${n} pixels identiques (épaisseur suivie par les deux faces du panneau = correction par le pied de la LED)`;
});

test('Pénombre avec l\'épaisseur : une LED plus grosse ne rend jamais plus de lumière qu\'une petite, et garde la ressemblance', () => {
  const a = demiPlan({ 'led.taille': 1, 'fabrication.mode': 'decoupe' }).sim, b = demiPlan({ 'led.taille': 6, 'fabrication.mode': 'decoupe' }).sim;
  const somme = (x) => x.visibilite.reduce((s, v) => s + v, 0);
  // Même lumière au total (à 1 % près) : la pénombre déplace la lumière, elle n'en crée pas.
  proche(somme(b) / somme(a), 1, 0.03, 'lumière totale');
  vrai(b.iouPenombre > 0.9, `ressemblance avec une LED de 6 mm : ${(b.iouPenombre * 100).toFixed(1)} %`);
  return `lumière totale 6 mm / 1 mm : ${(somme(b) / somme(a)).toFixed(4)} ; ressemblance ${(a.iouPenombre * 100).toFixed(1)} % → ${(b.iouPenombre * 100).toFixed(1)} %`;
});

test('Éclairement : LED lambertienne face au mur, baisse en cos⁴ de l\'angle (cos à la LED × cos au mur × 1/r²)', () => {
  const { sim } = demiPlan({ 'led.taille': 0, 'image.horsImage': 'lumiere' });
  // Points éclairés loin des bords d'ombre : s = −250 mm, à t = 0 et t = −400 mm.
  const lire = (s, t) => { const i = Math.round((s - sim.x0) / sim.px - 0.5), j = Math.round((sim.y1 - t) / sim.py - 0.5); return { k: j * sim.l + i, s: sim.x0 + (i + 0.5) * sim.px, t: sim.y1 - (j + 0.5) * sim.py }; };
  for (const [s, t] of [[-250, 0], [-250, -400], [-420, 300]]) {
    const q = lire(s, t), r2 = q.s * q.s + q.t * q.t + 1e6, cos = 1000 / Math.sqrt(r2);
    const G = cos * cos / r2, attendu = 255 * Math.pow(Math.min(1, G / sim.reference), 1 / 2.2);
    vrai(sim.visibilite[q.k] === 255, `point (${s} ; ${t}) dans l'ombre`);
    proche(sim.eclairement[q.k], attendu, 1.01, `éclairement en (${s} ; ${t})`);
  }
});

test('Points de la LED : disque de diamètre « taille », perpendiculaire à l\'axe, centré', () => {
  const axe = [0.3, -0.2, Math.sqrt(1 - 0.13)], pts = pointsLed(axe, 4, 32);
  vrai(pts.length === 32, 'nombre de points');
  const m = [0, 1, 2].map((k) => pts.reduce((s, q) => s + q[k], 0) / pts.length);
  vrai(Math.hypot(...m) < 0.12, `centre décalé de ${Math.hypot(...m).toFixed(3)} mm`);
  for (const q of pts) { vrai(Math.abs(q[0] * axe[0] + q[1] * axe[1] + q[2] * axe[2]) < 1e-9, 'point hors du plan'); vrai(Math.hypot(...q) <= 2 + 1e-9, 'point hors du disque'); }
});

test('Vue 3D : la texture des découpes donne la matière, les trous et le contour de chaque panneau', () => {
  const { s, po } = demiPlan({ 'led.taille': 1 });
  const P = s.panneaux.find((x) => x.id === 'face'), { canvas, cases } = atlasDecoupes([P], po, 512);
  const x = canvas.getContext('2d'), A = cases[0].A;
  const lire = (u, v) => { const d = x.getImageData(Math.floor((u * A[0] + A[2]) * 512), Math.floor((v * A[1] + A[3]) * 512), 1, 1).data; return [d[0], d[1]]; };
  // Pochoir vu de l'extérieur : l'image claire à gauche du mur → trou à droite du panneau (u > 0).
  const trou = lire(40, 0), matiere = lire(-40, 0), bord = lire(97, 0);
  vrai(trou[0] > 200 && trou[1] > 200, `trou : ${trou}`);
  vrai(matiere[0] < 50 && matiere[1] > 200, `matière : ${matiere}`);
  vrai(bord[0] < 50 && bord[1] > 200, `bord non découpé : ${bord}`);
  const hors = x.getImageData(0, 0, 1, 1).data;
  vrai(hors[1] < 50, 'hors du panneau');
});
