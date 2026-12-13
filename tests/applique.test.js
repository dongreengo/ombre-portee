/* Tests de l'étape 6 : applique (cadre fixé au mur). Le mur de projection est celui du cadre ; les 4 côtés
   sont les pochoirs, leur bord libre peut être découpé (profil) ; le fond, plein, porte l'image, la tige de
   la LED et les trous de suspension. */
import { test, vrai, proche } from './mini-test.js';
import { projet } from './pochoir.test.js';
import { completer, appliquerPrereglageBoite, changerType, harmoniser } from '../src/noyau/modele.js';
import { calculerScene } from '../src/geometrie/scene.js';
import { calculerPochoirs, simuler } from '../src/geometrie/pochoir.js';
import { calculerAssemblage } from '../src/geometrie/assemblage.js';
import { appliquer as appliquerH } from '../src/geometrie/homographie.js';
import { preparerImage } from '../src/image/traitement.js';
import { noticeMontage } from '../src/export/notice.js';

/* Image continue de l x l mm centrée sur le mur, n × n pixels ; clair(X, Y) en mm sur le mur. */
function imageMur(p, l, n, clair) {
  const gris = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = ((x + 0.5) / n - 0.5) * l, Y = (0.5 - (y + 0.5) / n) * l;
    gris[y * n + x] = clair(X, Y) ? 255 : 0;
  }
  p.image.source = { id: 'mur', nom: 'mur', l: n, h: n }; p.image.x = 0; p.image.y = 0; p.image.largeur = l;
  return new Map([['mur', preparerImage({ l: n, h: n, gris }, p.image)]]);
}
/* Silhouette d'exemple : sombre près du cadre, couronne de pointes, clair au-delà ; deux « étoiles » claires. */
const couronne = (X, Y) => {
  const th = Math.atan2(Y, X), r = Math.max(Math.abs(X) / 50, Math.abs(Y) / 65);
  return r > 1.6 + 1.2 * Math.abs(Math.sin(th * 9)) || Math.hypot(X, Y - 120) < 10 || Math.hypot(X + 100, Y) < 9;
};
function dans(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

test('Applique : mur = celui du cadre (distance = hauteur de la LED + épaisseur du fond), coins du bord libre projetés au mm près (< 0,01 mm)', () => {
  const p = projet({ prereglage: 'applique' });
  vrai(p.boite.type === 'applique', 'type applique');
  proche(p.mur.distance, 50 + p.boite.epaisseur, 1e-9, 'distance LED → mur');
  const s = calculerScene(p);
  vrai(!s.alertes.some((a) => a.niveau === 'erreur'), s.alertes.map((a) => a.texte).join(' / '));
  vrai(s.panneaux.filter((P) => P.role === 'pochoir').length === 4 && s.panneaux.some((P) => P.role === 'fond'), '4 côtés + 1 fond');
  let ecart = 0;
  const D = p.mur.distance;
  for (const P of s.panneaux.filter((x) => x.role === 'pochoir')) {
    vrai(P.bordLibre === 2, `${P.nom} : bord libre`);
    // Fenêtre : aucune marge sur le bord libre, le bord plein ailleurs.
    const a = P.contour[2], b = P.contour[3];
    const surBord = P.fenetre.filter((q) => Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) < 1e-6);
    vrai(surBord.length === 2, `${P.nom} : la fenêtre touche le bord libre`);
    // Coins du bord libre : rayon LED → coin, prolongé jusqu'au mur (z = D), comparé à l'homographie.
    for (const k of [2, 3]) {
      const X = P.coins[k], attendu = [X[0] * D / X[2], X[1] * D / X[2]];
      const obtenu = appliquerH(P.H.mur, P.contour[k]);
      ecart = Math.max(ecart, Math.hypot(obtenu[0] - attendu[0], obtenu[1] - attendu[1]));
    }
  }
  vrai(ecart < 0.01, `écart ${ecart} mm`);
  const haut = s.panneaux.find((P) => P.id === 'haut');
  return `mur à ${D} mm de la LED ; bord libre du côté haut projeté à y = ${(65 * D / 10).toFixed(1)} mm sur le mur ; écart maxi ${ecart.toExponential(1)} mm ; zone ${haut.zones.length}`;
});

test('Applique : bord libre découpé à la bonne cote (lumière au-dessus de y = 200 mm → profil droit à 7,225 mm du bord, < 0,1 mm)', () => {
  const p = projet({ prereglage: 'applique', 'image.lissage': 0, 'fabrication.epaisseurCorrection': 'signaler' });
  const images = imageMur(p, 2000, 2000, (X, Y) => Y > 200);
  const s = calculerScene(p), po = calculerPochoirs(s, images);
  const h = po.find((x) => x.id === 'haut');
  vrai(h.profil && h.ouvert, 'profil ouvert');
  // Plan y = 65 (monde), rayon vers (x, 200, D) : coupe le plan à z = D·65/200 ; le bord libre est à z = 10.
  const D = p.mur.distance, zMonde = D * 65 / 200, vAttendu = (zMonde - 10) * -1 + 20; // v = 20 au bord libre, vers le fond quand z grandit
  // Avec la correction d'épaisseur (« élargir », 3 mm) : l'entaille descend jusqu'où le rayon sort par la face extérieure (y = 68).
  const p2 = projet({ prereglage: 'applique', 'image.lissage': 0 }), im2 = imageMur(p2, 2000, 2000, (X, Y) => Y > 200);
  const h2 = calculerPochoirs(calculerScene(p2), im2).find((x) => x.id === 'haut');
  const vExt = 20 - (D * (65 + p2.boite.epaisseur) / 200 - 10), vMin2 = Math.min(...h2.profil.map((q) => q[1]));
  vrai(Math.abs(vMin2 - vExt) < 0.1, `épaisseur : entaille à v = ${vMin2.toFixed(3)}, attendu ${vExt.toFixed(3)}`);
  // Le fond de l'entaille (points les plus bas du profil, un trait droit : ses deux bouts) est à la cote voulue,
  // d'un bord plein à l'autre (fenêtre : |u| ≤ 50 − 6).
  const bas = h.profil.filter((q) => q[1] < vAttendu + 0.5);
  vrai(bas.length >= 2, `fond de l'entaille : ${bas.length} point(s)`);
  const ecart = Math.max(...bas.map((q) => Math.abs(q[1] - vAttendu)));
  vrai(ecart < 0.1, `écart ${ecart.toFixed(3)} mm (attendu v = ${vAttendu.toFixed(3)})`);
  const us = bas.map((q) => q[0]);
  vrai(Math.min(...us) < -43 && Math.max(...us) > 43, `entaille de u = ${Math.min(...us).toFixed(2)} à ${Math.max(...us).toFixed(2)}`);
  // La pièce suit ce profil, et rien d'autre n'est découpé.
  vrai(h.boucles.length === 0 && h.ponts.length === 0, `${h.boucles.length} trous, ${h.ponts.length} ponts`);
  const a = calculerAssemblage(s, po, p), pc = a.pieces.find((x) => x.id === 'haut');
  vrai(pc.contourNominal.filter((q) => Math.abs(q[1] - vAttendu) < 0.1).length >= 2, 'contour de la pièce au profil');
  return `entaille à v = ${vAttendu.toFixed(3)} mm (${(20 - vAttendu).toFixed(3)} mm sous le bord libre), de u = ${Math.min(...us).toFixed(2)} à ${Math.max(...us).toFixed(2)} mm ; écart maxi ${ecart.toFixed(3)} mm`;
});

test('Applique : pièces à créneaux sans chevauchement (contrôle en 3D), cadre fermé près du fond, fond avec tige et 2 trous de suspension', () => {
  const p = projet({ prereglage: 'applique', 'image.lissage': 0, 'assemblage.kerf': 0 });
  const images = imageMur(p, 700, 600, couronne);
  const s = calculerScene(p), po = calculerPochoirs(s, images), a = calculerAssemblage(s, po, p);
  const ep = p.boite.epaisseur;
  vrai(a.aretes.length === 8, `${a.aretes.length} arêtes (4 coins + 4 avec le fond)`);
  vrai(a.fond?.tige && a.fond.fixations.length === 2, 'tige et deux trous de suspension');
  const fond = a.pieces.find((x) => x.role === 'fond');
  vrai(fond.trousNominal.length === 3, `${fond.trousNominal.length} trous dans le fond`);
  proche(fond.taille.l, p.boite.face.l + 2 * ep, 1e-6, 'largeur du fond (créneaux compris)');
  // Points au hasard : jamais dans deux pièces ; dans la bande pleine près du fond, toujours dans une pièce.
  const prismes = s.panneaux.map((P) => ({ P, pc: a.pieces.find((x) => x.id === P.id) }));
  const ids = (X) => {
    const W = s.versMonde(X), r = [];
    for (const { P, pc } of prismes) {
      const R = P.repere, d = [W[0] - R.O[0], W[1] - R.O[1], W[2] - R.O[2]];
      const z = d[0] * R.n[0] + d[1] * R.n[1] + d[2] * R.n[2];
      if (z < 0 || z > ep) continue;
      const u = d[0] * R.u[0] + d[1] * R.u[1] + d[2] * R.u[2], v = d[0] * R.v[0] + d[1] * R.v[1] + d[2] * R.v[2];
      if (dans(pc.contourNominal, u, v) && !pc.trousNominal.some((t) => dans(t, u, v))) r.push(P.id);
    }
    return r;
  };
  const l = p.boite.face.l / 2, hh = p.boite.face.h / 2;
  let graine = 11, doubles = 0, trous = 0, n = 0;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let it = 0; it < 60000; it++) {
    const X = [(hasard() * 2 - 1) * (l + 6), (hasard() * 2 - 1) * (hh + 6), -45 + hasard() * 50];
    const r = ids(X);
    if (r.length > 1) doubles++;
    const dehorsInt = Math.abs(X[0]) > l || Math.abs(X[1]) > hh, dansExt = Math.abs(X[0]) < l + ep && Math.abs(X[1]) < hh + ep;
    const bande = dansExt && ((X[2] > -5.5 && X[2] < 0 && dehorsInt) || (X[2] > 0 && X[2] < ep && (Math.abs(X[0]) > l - 5 || Math.abs(X[1]) > hh - 5)));
    if (bande) { n++; if (!r.length) trous++; }
  }
  vrai(doubles === 0, `${doubles} points dans deux pièces`);
  vrai(trous === 0, `${trous} points de la bande pleine sans matière, sur ${n}`);
  return `${a.pieces.length} pièces, ${n} points de la bande pleine tous dans une pièce, aucun chevauchement ; trous de suspension entraxe ${Math.abs(a.fond.fixations[1][0] - a.fond.fixations[0][0])} mm`;
});

test('Applique de bout en bout : silhouette en couronne → pochoirs → simulation, ressemblance (IoU) > 0,95 ; le fond cache le mur derrière lui', () => {
  const p = projet({ prereglage: 'applique', 'image.lissage': 0 });
  const images = imageMur(p, 700, 600, couronne);
  const s = calculerScene(p), po = calculerPochoirs(s, images);
  vrai(po.filter((x) => x.ouvert).length === 4, 'les 4 bords libres sont découpés');
  const sim = simuler(s, po, images, p, 150000);
  vrai(sim.iou > 0.95, `IoU ${sim.iou}`);
  vrai(sim.iouPenombre > 0.95, `IoU avec pénombre ${sim.iouPenombre}`);
  // Le mur derrière le fond est dans l'ombre du fond ; loin du cadre, la lumière passe au-dessus des côtés.
  const lire = (x, y) => sim.lumiere[Math.floor((sim.y1 - y) / sim.py) * sim.l + Math.floor((x - sim.x0) / sim.px)];
  vrai(lire(0, 0) === 0 && lire(20, -30) === 0, 'derrière le fond : ombre');
  vrai(lire(0, 340) === 1 && lire(-300, 0) === 1, 'loin du cadre : lumière');
  return `IoU ${(sim.iou * 100).toFixed(1)} % (pénombre ${(sim.iouPenombre * 100).toFixed(1)} %) ; ${po.filter((x) => x.role === 'pochoir').map((x) => `${x.nom} ${x.profil.length} points`).join(', ')}`;
});

test('Applique, réglages : la distance au mur suit la LED et l\'épaisseur ; changer de type remet la LED et le mur d\'une lampe posée', () => {
  const p = completer({});
  appliquerPrereglageBoite(p, 'applique');
  p.led.z = -80; harmoniser(p);
  proche(p.mur.distance, 80 + p.boite.epaisseur, 1e-9, 'LED à 80 mm du fond');
  p.boite.epaisseur = 4; p.mur.lacet = 20; harmoniser(p);
  vrai(p.mur.distance === 84 && p.mur.lacet === 0, 'épaisseur 4 mm, lampe de face');
  changerType(p, 'pyramide');
  vrai(p.boite.type === 'pyramide' && p.led.z > 0 && p.mur.distance === completer({}).mur.distance, `pyramide : LED z = ${p.led.z}, mur à ${p.mur.distance}`);
  changerType(p, 'applique');
  vrai(p.led.z < 0 && p.mur.distance === p.boite.epaisseur - p.led.z, 'retour à l\'applique');
  // Projet enregistré : relu tel quel.
  const q = completer(JSON.parse(JSON.stringify(p)));
  vrai(q.boite.type === 'applique' && q.mur.distance === p.mur.distance, 'projet relu');
});

test('Applique, notice : image du fond à la taille intérieure, tige, entraxe des vis, pas d\'interrupteur dans le fond', () => {
  const p = projet({ prereglage: 'applique', 'image.lissage': 0 });
  const images = imageMur(p, 700, 300, couronne);
  const s = calculerScene(p), a = calculerAssemblage(s, calculerPochoirs(s, images), p);
  vrai(!a.fond.interrupteur && !a.fond.trappe, 'ni interrupteur ni trappe');
  const html = noticeMontage(s, a);
  for (const t of ['100 × 130 mm', 'tige', 'vis à tête', 'bord libre']) vrai(html.includes(t), `la notice doit contenir « ${t} »`);
  vrai(!html.includes('face au mur, à'), 'pas de distance au mur à régler');
});
