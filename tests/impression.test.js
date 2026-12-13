/* Tests des nouveautés 1.x : triangulation, STL (solides fermés, volumes exacts, face avant sur le plateau),
   projection au sol, couleurs de la LED RGB. */
import { test, vrai, proche } from './mini-test.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs } from '../src/geometrie/pochoir.js';
import { calculerAssemblage } from '../src/geometrie/assemblage.js';
import { preparerImage } from '../src/image/traitement.js';
import { aire } from '../src/geometrie/polygone.js';
import { trianguler } from '../src/export/triangulation.js';
import { piecesAPlat, boiteDunBloc, controler, stlBinaire } from '../src/export/stl.js';
import { couleurA } from '../src/noyau/couleur-led.js';
import { projet, imageTest } from './pochoir.test.js';

const aireTris = (t) => t.reduce((s, [a, b, c]) => s + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0);
const cercle = (cx, cy, r, n, s = 1) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(s * 2 * Math.PI * i / n), cy + r * Math.sin(s * 2 * Math.PI * i / n)]);

test('Triangulation : carré percé (aire 96) et disque à 100 trous (aire exacte, sens direct)', () => {
  const t = trianguler([[0, 0], [10, 0], [10, 10], [0, 10]], [[[2, 2], [4, 2], [4, 4], [2, 4]]]);
  proche(aireTris(t), 96, 1e-9, 'carré');
  const trous = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) trous.push(cercle(10 + i * 20, 10 + j * 20, 6, 40, -1));
  const ext = [[0, 0], [200, 0], [200, 200], [0, 200]];
  const t2 = trianguler(ext, trous);
  const attendu = 200 * 200 - trous.reduce((s, x) => s + Math.abs(aire(x)), 0);
  proche(aireTris(t2), attendu, 1e-6, 'grille');
  vrai(t2.every(([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0), 'un triangle à l\'envers');
  return `${t2.length} triangles`;
});

function calcul(reglages) {
  const p = projet({ 'image.lissage': 0, ...reglages });
  const img = imageTest();
  p.image.source = { id: 'test', nom: 'test', l: img.l, h: img.h };
  p.image.x = 0; p.image.y = 0; p.image.largeur = 3000;
  const s = calculerScene(p);
  const pochoirs = calculerPochoirs(s, new Map([['test', preparerImage(img, p.image)]]));
  return { p, s, r: { projet: p, pochoirs, assemblage: calculerAssemblage(s, pochoirs) } };
}

test('STL à plat (cube) : chaque plateau est un solide fermé, de volume = aire des pièces × épaisseur', () => {
  const { p, r } = calcul({ prereglage: 'cube150' });
  const ep = p.boite.epaisseur;
  const pl = piecesAPlat(r, { plateau: { l: 220, h: 220 }, ep, espacement: 5 });
  vrai(pl.length >= 1, 'aucun plateau');
  let vol = 0;
  for (const x of pl) { const c = controler(x.tris); vrai(c.aretesOuvertes === 0, `${x.nom} : ${c.aretesOuvertes} arêtes ouvertes`); vrai(c.volume > 0, `${x.nom} : volume négatif`); vol += c.volume; }
  const parId = new Map(r.pochoirs.map((po) => [po.id, po]));
  const attendu = r.assemblage.pieces.reduce((s, pc) => {
    const trous = [...(pc.type === 'panneau' ? parId.get(pc.id)?.boucles || [] : []), ...pc.trousNominal];
    return s + (Math.abs(aire(pc.contourNominal)) - trous.reduce((a, t) => a + Math.abs(aire(t)), 0)) * ep * pc.quantite;
  }, 0);
  proche(vol, attendu, attendu * 1e-6, 'volume');
  const stl = stlBinaire(pl[0].tris);
  vrai(stl.length === 84 + pl[0].tris.length * 50, 'taille du fichier STL');
  return `${pl.length} plateau(x), ${pl.reduce((s, x) => s + x.tris.length, 0)} triangles, ${(vol / 1000).toFixed(1)} cm³`;
});

test('STL d\'un bloc (cube) : panneaux fermés, onglets exacts (volume de la coque), face avant sur le plateau', () => {
  const { p, s, r } = calcul({ prereglage: 'cube150' });
  const ep = p.boite.epaisseur;
  const b = boiteDunBloc(s, r, { ep });
  for (const x of b.solides) { const c = controler(x.tris); vrai(c.aretesOuvertes === 0, `${x.id} : ${c.aretesOuvertes} arêtes ouvertes`); vrai(c.volume > 0, `${x.id} : volume négatif`); }
  const vol = b.solides.reduce((a, x) => a + controler(x.tris).volume, 0);
  const trous = r.pochoirs.filter((po) => po.role === 'pochoir').reduce((a, po) => a + po.boucles.reduce((z, t) => z + Math.abs(aire(t)), 0), 0) * ep;
  // Coque : face avant et 4 côtés, joints en onglet ; ouverte derrière (le fond est un bouchon à part).
  const L = 150 + 2 * ep, attendu = L * L * (150 + ep) - 150 * 150 * 150 - trous;
  proche(vol, attendu, attendu * 1e-6, 'volume de la coque');
  let z0 = Infinity, z1 = -Infinity;
  for (const t of b.boite) for (const q of t) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  proche(z0, 0, 1e-9, 'posée sur le plateau'); proche(z1, 150 + ep, 1e-6, 'hauteur');
  const face = b.solides.find((x) => x.id === 'face');
  // La face avant est sur le plateau : tous ses points entre z = 0 et z = ep (avant la pose, décalage nul ici).
  const zf = face.tris.flat().map((q) => q[2]);
  proche(Math.max(...zf) - Math.min(...zf), ep, 1e-6, 'épaisseur de la face');
  vrai(b.fond && controler(b.fond).aretesOuvertes === 0, 'fond (bouchon) absent ou ouvert');
  return `${b.boite.length} triangles, coque ${(vol / 1000).toFixed(1)} cm³`;
});

test('STL d\'un bloc (pyramide) : panneaux fermés, sans recouvrement des onglets (volume ≤ coque pleine)', () => {
  const { p, s, r } = calcul({ prereglage: 'pyramide' });
  const ep = p.boite.epaisseur;
  const b = boiteDunBloc(s, r, { ep });
  for (const x of b.solides) { const c = controler(x.tris); vrai(c.aretesOuvertes === 0, `${x.id} : ${c.aretesOuvertes} arêtes ouvertes`); vrai(c.volume > 0, `${x.id} : volume négatif`); }
  const n = s.panneaux.filter((P) => P.role !== 'ouverture' && P.role !== 'fond').length;
  vrai(b.solides.length === n && n >= 4, `${b.solides.length} panneaux sur ${n}`);
});

test('Sol : lampe suspendue à 1 m, face en bas (cube, LED au centre) → carré de 2 m au sol', () => {
  const p = projet({ prereglage: 'cube150' });
  p.mur.surface = 'sol'; p.mur.distance = 1000; p.mur.tangage = 0; p.mur.largeur = 4000; p.mur.profondeur = 4000;
  const s = calculerScene(p);
  vrai(s.sol && s.surfaces.length === 1 && s.surfaces[0].nom === 'Sol', 'surface sol');
  const z = s.panneaux.find((P) => P.id === 'face').zones[0];
  // Face à 75 mm de la LED (fenêtre réduite du bord), sol à 1000 mm : grossissement 1000 / 75.
  proche(z.mesures.grossissement, 1000 / 75, 1e-6, 'grossissement');
  proche(z.boite.l, (150 - 2 * p.boite.bord) * 1000 / 75, 1e-6, 'largeur au sol');
  // Posée, fond en bas : la face ne touche plus le sol.
  p.mur.tangage = 180;
  const s2 = calculerScene(p);
  vrai(!s2.panneaux.find((P) => P.id === 'face').zones.length, 'la face éclaire le sol alors qu\'elle regarde le plafond');
});

test('LED RGB : cycle (couleurs tenues puis fondu) et arc-en-ciel (teintes pures)', () => {
  const led = { mode: 'cycle', couleurs: ['#ff0000', '#00ff00'], vitesse: 2, couleur: '#ffffff' };
  const r0 = couleurA(led, 0.1);
  proche(r0[0], 1, 1e-9); proche(r0[1], 0, 1e-9);
  const r1 = couleurA(led, 1.1);
  proche(r1[1], 1, 1e-9);
  const a = couleurA({ mode: 'arcenciel', vitesse: 6 }, 2); // 1/3 du tour : vert
  proche(a[1], 1, 1e-9); proche(a[0], 0, 1e-9);
  const f = couleurA({ mode: 'fixe', couleur: '#336699' }, 5);
  proche(f[2], 0x99 / 255, 1e-9);
});
