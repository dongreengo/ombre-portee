/* Tests de l'export : dimensions réelles des SVG, calques LightBurn, miroir, planches, patron carton. */
import { test, vrai, proche } from './mini-test.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs } from '../src/geometrie/pochoir.js';
import { preparerImage } from '../src/image/traitement.js';
import { svgPanneau, planches, svgPlanche, CALQUES, transformationPiece } from '../src/export/svg.js';
import { aretesCommunes, patronCarton } from '../src/export/patron.js';
import { projet, imageTest } from './pochoir.test.js';

function pochoirsDe(reglages) {
  const p = projet({ 'image.lissage': 0, ...reglages });
  const img = imageTest();
  p.image.source = { id: 'test', nom: 'test', l: img.l, h: img.h };
  p.image.x = 0; p.image.y = 450; p.image.largeur = 4000;
  const s = calculerScene(p);
  return { s, p, po: calculerPochoirs(s, new Map([['test', preparerImage(img, p.image)]])) };
}

/* Lit un SVG : taille, viewBox, et boîte des coordonnées de chaque calque (par couleur). */
function lireSvg(texte) {
  const doc = new DOMParser().parseFromString(texte, 'image/svg+xml');
  vrai(!doc.querySelector('parsererror'), 'SVG illisible');
  const svg = doc.documentElement;
  const calques = {};
  for (const g of svg.querySelectorAll('g[stroke]')) {
    const nums = [...g.querySelectorAll('path')].flatMap((p) => (p.getAttribute('d').match(/-?\d+(\.\d+)?/g) || []).map(Number));
    const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
    calques[g.getAttribute('stroke').toUpperCase()] = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), n: g.querySelectorAll('path').length, d: [...g.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('') };
  }
  return { largeur: svg.getAttribute('width'), hauteur: svg.getAttribute('height'), viewBox: svg.getAttribute('viewBox'), calques };
}

test('SVG du panneau Haut de la pyramide : 150 × 109,659 mm (largeur arrière × pente), en mm réels', () => {
  const { po } = pochoirsDe({ prereglage: 'pyramide' });
  const haut = po.find((x) => x.id === 'haut');
  const L = lireSvg(svgPanneau(haut));
  const pente = Math.hypot(100, 45);
  vrai(L.largeur === '150mm', `largeur ${L.largeur}`);
  vrai(L.hauteur === `${Math.round(pente * 1000) / 1000}mm`, `hauteur ${L.hauteur} (attendu ${pente.toFixed(3)} mm)`);
  vrai(L.viewBox === `0 0 150 ${Math.round(pente * 1000) / 1000}`, `viewBox ${L.viewBox}`);
  const c = L.calques[CALQUES.exterieur.couleur];
  proche(c.x0, 0, 0.001, 'contour x0'); proche(c.x1, 150, 0.001, 'contour x1');
  proche(c.y0, 0, 0.001, 'contour y0'); proche(c.y1, pente, 0.001, 'contour y1');
  const t = L.calques[CALQUES.interieur.couleur];
  vrai(t && t.x0 >= 6 - 0.01 && t.x1 <= 144 + 0.01, 'les trous doivent rester dans le bord non découpé');
  vrai(L.calques[CALQUES.gravure.couleur], 'repères gravés absents');
  return `${L.largeur} × ${L.hauteur}, trous de x = ${t.x0.toFixed(2)} à ${t.x1.toFixed(2)} mm`;
});

test('SVG : panneau plat 200 × 200 → width="200mm" height="200mm"', () => {
  const { po } = pochoirsDe({ prereglage: 'plat' });
  const L = lireSvg(svgPanneau(po[0]));
  vrai(L.largeur === '200mm' && L.hauteur === '200mm' && L.viewBox === '0 0 200 200', `${L.largeur} × ${L.hauteur} · ${L.viewBox}`);
});

test('SVG face intérieure vers le laser : dessin retourné gauche ↔ droite', () => {
  const { po } = pochoirsDe({ prereglage: 'pyramide' });
  const g = po.find((x) => x.id === 'gauche');
  const A = lireSvg(svgPanneau(g, { face: 'exterieure' })).calques[CALQUES.interieur.couleur];
  const B = lireSvg(svgPanneau(g, { face: 'interieure' })).calques[CALQUES.interieur.couleur];
  const l = Number(lireSvg(svgPanneau(g)).largeur.replace('mm', ''));
  proche(B.x0, l - A.x1, 0.002, 'bord gauche retourné'); proche(B.x1, l - A.x0, 0.002, 'bord droit retourné');
  proche(B.y0, A.y0, 0.002, 'hauteur inchangée');
});

test('Planches 300 × 200 : toutes les pièces dans la plaque, sans chevauchement', () => {
  const { po } = pochoirsDe({ prereglage: 'pyramide' });
  const pl = planches(po, { plaque: { l: 300, h: 200 }, espacement: 4 });
  const n = pl.reduce((s, x) => s + x.pieces.length, 0);
  vrai(n === po.length, `${n} pièces rangées sur ${po.length}`);
  for (const x of pl) {
    for (const a of x.pieces) vrai(a.x >= 0 && a.y >= 0 && a.x + a.lp <= x.l + 1e-6 && a.y + a.hp <= x.h + 1e-6, `${a.po.nom} déborde`);
    // Les pièces peuvent s'emboîter (rectangles qui se recouvrent), mais leurs contours jamais.
    const formes = x.pieces.map((a) => a.g.contour.map(transformationPiece(a)));
    const dedans = (poly, [px, py]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    for (let i = 0; i < formes.length; i++) for (let j = 0; j < formes.length; j++) {
      if (i !== j) vrai(!formes[i].some((p) => dedans(formes[j], p)), `${x.pieces[i].po.nom} et ${x.pieces[j].po.nom} se chevauchent`);
    }
    const L = lireSvg(svgPlanche(x));
    vrai(L.largeur === '300mm' && L.hauteur === '200mm', `planche ${L.largeur} × ${L.hauteur}`);
    const c = L.calques[CALQUES.exterieur.couleur];
    vrai(c.x0 >= -1e-6 && c.x1 <= 300 + 1e-6 && c.y0 >= -1e-6 && c.y1 <= 200 + 1e-6, 'contour hors de la plaque');
  }
  return `${po.length} pièces sur ${pl.length} plaque(s)`;
});

test('Patron carton : arêtes communes (pyramide ouverte : 8, cube : 12) et pages A4', () => {
  const a = pochoirsDe({ prereglage: 'pyramide' }), b = pochoirsDe({ prereglage: 'cube150' });
  const na = aretesCommunes(a.s).length, nb = aretesCommunes(b.s).length;
  vrai(na === 8, `pyramide : ${na} arêtes communes`);
  vrai(nb === 12, `cube : ${nb} arêtes communes`);
  const html = patronCarton(b.s, b.po);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const pages = doc.querySelectorAll('.page svg');
  vrai(pages.length >= 2, `${pages.length} page(s)`);
  for (const sv of pages) vrai(sv.getAttribute('width') === '210mm' && sv.getAttribute('height') === '297mm', 'page pas en A4');
  return `cube : ${pages.length} pages A4`;
});
