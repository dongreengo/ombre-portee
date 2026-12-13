/* Tests de l'étape 3 : ponts automatiques et à la main, épaisseur (calcul à la main), parties fines,
   matière minimale, acrylique gravé, découpe en biais. */
import { test, vrai, proche } from './mini-test.js';
import { completer } from '../src/noyau/modele.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs, simuler } from '../src/geometrie/pochoir.js';
import { preparerImage } from '../src/image/traitement.js';
import { partiesFines, epaissirFins, masque } from '../src/geometrie/fabrication.js';
import { svgPanneau } from '../src/export/svg.js';
import { projet, imageTest } from './pochoir.test.js';

/* Panneau plat à 100 mm de la LED, mur à 1000 mm (×10) ; image carrée posée de (−500 ; −500) à (500 ; 500).
   Sur le panneau vu de l'extérieur : u = −s / 10, v = t / 10. */
function plat(reglages, dessiner, n = 400) {
  const p = projet({ prereglage: 'plat', 'mur.distance': 1000, 'image.lissage': 0, 'fabrication.epaisseurCorrection': 'signaler', ...reglages });
  const gris = new Float32Array(n * n), mmPx = 1000 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const s = -500 + (x + 0.5) * mmPx, t = 500 - (y + 0.5) * mmPx;
    gris[y * n + x] = dessiner(s, t) ? 255 : 0;
  }
  p.image.source = { id: 'img', nom: 'test', l: n, h: n };
  p.image.x = 0; p.image.y = 0; p.image.largeur = 1000;
  const s = calculerScene(p), img = preparerImage({ l: n, h: n, gris }, p.image), images = new Map([['img', img]]);
  const po = calculerPochoirs(s, images, p);
  return { p, s, po, face: po.find((x) => x.id === 'face'), images };
}
// Anneau excentré : disque extérieur de rayon 200 (centre 0), trou intérieur de rayon 120 décalé de +40 :
// l'anneau est le plus étroit (40 mm sur le mur, 4 mm sur le panneau) du côté s > 0, donc u < 0.
const anneau = (s, t) => Math.hypot(s, t) < 200 && Math.hypot(s - 40, t) > 120;
const milieu = (ch) => { const a = ch[0], b = ch.at(-1); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
const longueur = (ch) => ch.reduce((s, q, i) => i ? s + Math.hypot(q[0] - ch[i - 1][0], q[1] - ch[i - 1][1]) : 0, 0);

test('Ponts : l\'intérieur d\'un anneau est un îlot ; avec les ponts automatiques, il est relié et ne tombe plus', () => {
  const sans = plat({ 'fabrication.ponts': false }, anneau).face;
  vrai(sans.stats.ilots === 1, `sans ponts : ${sans.stats.ilots} îlot(s) au lieu d'un`);
  const avec = plat({}, anneau).face;
  vrai(avec.stats.ilots === 0, `avec ponts : encore ${avec.stats.ilots} îlot(s)`);
  vrai(avec.stats.ponts >= 1, 'aucun pont');
  return `sans ponts : 1 îlot · avec : ${avec.stats.ponts} pont, 0 îlot, ${avec.stats.trous} trou`;
});

test('Pont le moins visible : il traverse l\'anneau là où il est le plus étroit (4 mm, côté u < 0), droit', () => {
  const { face } = plat({}, anneau);
  const pt = face.ponts.find((x) => !x.manuel);
  vrai(!!pt, 'pas de pont automatique');
  const [u, v] = milieu(pt.chemin), L = longueur(pt.chemin);
  vrai(u < -14 && u > -22, `milieu du pont en u = ${u.toFixed(2)} (attendu vers −18)`);
  proche(v, 0, 5, 'milieu du pont (v)'); // l'anneau s'élargit lentement autour de v = 0 (4,1 mm à 15°)
  vrai(L > 3 && L < 6, `longueur ${L.toFixed(2)} mm (l'anneau fait 4 mm de large à cet endroit)`);
  return `pont de ${L.toFixed(2)} mm, milieu (${u.toFixed(2)} ; ${v.toFixed(2)})`;
});

test('Pont retiré à la main : un autre est trouvé, à plus de 4 mm de l\'endroit retiré, et l\'îlot reste tenu', () => {
  const m = milieu(plat({}, anneau).face.ponts[0].chemin);
  const { face } = plat({ 'fabrication.retires': { face: [m] } }, anneau);
  vrai(face.stats.ilots === 0, `${face.stats.ilots} îlot(s)`);
  const d = Math.min(...face.ponts.map((x) => Math.hypot(milieu(x.chemin)[0] - m[0], milieu(x.chemin)[1] - m[1])));
  vrai(d > 4, `nouveau pont à ${d.toFixed(2)} mm seulement`);
  return `nouveau pont à ${d.toFixed(1)} mm de l'ancien`;
});

test('Pont ajouté à la main : il suffit à tenir l\'îlot, aucun pont automatique en plus', () => {
  // De l'autre côté de l'anneau (côté u > 0) : l'îlot va jusqu'à u = 8, le bord extérieur est à u = 20.
  const { face } = plat({ 'fabrication.manuels': { face: [[5, 0, 23, 0]] } }, anneau);
  vrai(face.stats.ilots === 0, `${face.stats.ilots} îlot(s)`);
  vrai(face.ponts.length === 1 && face.ponts[0].manuel, `${face.ponts.length} pont(s) : ${face.ponts.map((x) => x.manuel ? 'manuel' : 'auto').join(', ')}`);
});

test('Épaisseur, calcul à la main : MDF 3 mm à 100 mm de la LED → décalage = 3 × u / 100 entre les faces', () => {
  // Deux fentes verticales de 1 mm (10 mm sur le mur) : en u = 40, décalage 1,2 mm > 1 mm → fente bouchée ;
  // en u = 10, décalage 0,3 mm → 70 % de la lumière passe. En tout : (0 + 0,7) / 2 = 35 %.
  const fentes = (s, t) => Math.abs(t) < 200 && (Math.abs(s + 400) < 5 || Math.abs(s + 100) < 5);
  const r = plat({ 'boite.epaisseur': 3, 'led.taille': 0 }, fentes, 500);
  proche(r.face.fab.decalageMax, 3 * Math.hypot(94, 94) / 100, 0.01, 'décalage maxi (coin de la fenêtre)');
  proche(r.face.stats.passe, 0.35, 0.08, 'part de la lumière qui passe');
  vrai(!!r.face.controles.bouche, 'la fente en u = 40 doit être signalée bouchée');
  const e = plat({ 'boite.epaisseur': 3, 'led.taille': 0, 'fabrication.epaisseurCorrection': 'elargir' }, fentes, 500);
  vrai(e.face.stats.passe > 0.95, `avec « Élargir » : ${(e.face.stats.passe * 100).toFixed(1)} % seulement`);
  vrai(!e.face.controles.bouche, 'plus de fente bouchée avec « Élargir »');
  return `découpe droite : ${(r.face.stats.passe * 100).toFixed(1)} % de la lumière passe (attendu 35 %) · élargie : ${(e.face.stats.passe * 100).toFixed(1)} %`;
});

test('Découpe en biais : contour de la face extérieure = contour intérieur agrandi de (1 + 3/100) autour du pied de la LED', () => {
  const { face } = plat({ 'boite.epaisseur': 3, 'fabrication.epaisseurCorrection': 'biais' }, anneau);
  vrai(face.biais && face.biais.length === face.boucles.length, 'repère de biais absent');
  const [px, py] = face.fab.pied, k = 0.03, a = face.boucles[0][0], b = face.biais[0][0];
  proche(b[0], px + (a[0] - px) * (1 + k), 1e-3, 'u'); proche(b[1], py + (a[1] - py) * (1 + k), 1e-3, 'v');
  const svg = svgPanneau(face, { face: 'exterieure', bord: 6 });
  vrai(svg.includes('calque-06-repere-biais') && svg.includes('#00E0E0'), 'calque 06 absent du SVG');
});

test('Parties fines : une bande de 6 px est trop fine pour un disque de rayon 4 px, une de 10 px non ; les angles droits ne comptent pas', () => {
  const w = 120, h = 80, m = new Uint8Array(w * h);
  for (let y = 10; y < 70; y++) { for (let x = 10; x < 16; x++) m[y * w + x] = 1; for (let x = 30; x < 40; x++) m[y * w + x] = 1; for (let x = 60; x < 110; x++) m[y * w + x] = 1; }
  const { fin } = partiesFines(m, w, h, 4);
  let a = 0, b = 0, c = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fin[y * w + x]) { if (x < 20) a++; else if (x < 50) b++; else c++; }
  vrai(a === 6 * 60, `bande de 6 px : ${a} pixels fins sur 360`);
  vrai(b === 0, `bande de 10 px : ${b} pixels fins`);
  vrai(c === 0, `grand rectangle (coins à angle droit) : ${c} pixels fins`);
});

test('Matière minimale : une barre de 4 px entre deux trous est renforcée jusqu\'à 2 × 4 px', () => {
  const w = 100, h = 60, F = new Float32Array(w * h).fill(-5), Z = new Float32Array(w * h).fill(50);
  for (let y = 10; y < 50; y++) for (let x = 10; x < 90; x++) if (x < 48 || x >= 52) F[y * w + x] = 5;
  epaissirFins(F, Z, w, h, 4, -1);
  const reste = partiesFines(masque(F, false), w, h, 4).n;
  let l = 0; for (let x = 0; x < w; x++) if (F[30 * w + x] <= 0 && x > 20 && x < 80) l++;
  vrai(reste === 0, `${reste} pixels encore trop fins`);
  vrai(l >= 8 && l <= 10, `barre de ${l} px (attendu 8 à 10)`);
  return `barre de 4 px → ${l} px`;
});

test('Acrylique gravé : pas de ponts, l\'îlot reste peint ; SVG avec le calque vert 03 (remplissage), sans découpe bleue', () => {
  const { face } = plat({ 'fabrication.mode': 'gravure' }, anneau);
  vrai(face.mode === 'gravure' && face.ponts.length === 0, `${face.ponts.length} pont(s)`);
  vrai(face.stats.ilots === 1 && face.stats.ilotsRestants === 0, 'en gravure, l\'îlot reste (peint) sans être un problème');
  const svg = svgPanneau(face, { face: 'exterieure', bord: 6 });
  vrai(svg.includes('calque-03-gravure-peinture') && svg.includes('fill-rule="evenodd"'), 'calque 03 absent');
  vrai(!svg.includes('calque-01'), 'pas de découpe intérieure en gravure');
});

test('Bout en bout avec l\'épaisseur (MDF 3 mm) : sans correction la ressemblance chute ; « Élargir » et « En biais » > 95 %', () => {
  const iou = (corr) => {
    const p = projet({ prereglage: 'pyramide', 'image.lissage': 0, 'fabrication.epaisseurCorrection': corr });
    const img = preparerImage(imageTest(), p.image);
    p.image.source = { id: 'test', nom: 'test', l: img.l, h: img.h };
    const s = calculerScene(p), images = new Map([['test', img]]);
    return simuler(s, calculerPochoirs(s, images, p), images, p, 150000).iou;
  };
  const [a, b, c] = ['signaler', 'elargir', 'biais'].map(iou);
  vrai(a < b - 0.05, `signaler ${(a * 100).toFixed(1)} % vs élargir ${(b * 100).toFixed(1)} %`);
  vrai(b > 0.95 && c > 0.95, `élargir ${(b * 100).toFixed(1)} %, biais ${(c * 100).toFixed(1)} %`);
  return `découpe droite non corrigée ${(a * 100).toFixed(1)} % · élargie ${(b * 100).toFixed(1)} % · en biais ${(c * 100).toFixed(1)} %`;
});

test('Projet : les retouches de ponts sont gardées (export / import), les valeurs invalides écartées', () => {
  const p = completer({ fabrication: { manuels: { haut: [[1, 2, 3, 4], [1, 'x', 3, 4]], bas: 'non' }, retires: { gauche: [[5, 6], [7]] } } });
  vrai(JSON.stringify(p.fabrication.manuels) === '{"haut":[[1,2,3,4]]}', JSON.stringify(p.fabrication.manuels));
  vrai(JSON.stringify(p.fabrication.retires) === '{"gauche":[[5,6]]}', JSON.stringify(p.fabrication.retires));
  vrai(p.fabrication.epaisseurCorrection === 'elargir' && p.fabrication.ponts === true, 'valeurs par défaut');
});
