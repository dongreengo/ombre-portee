/* Calcul complet d'une lampe : panneaux dans le repère monde (LED à l'origine), surfaces de
   projection, homographies, zones de mur couvertes par chaque panneau, mesures et alertes.
   Fonction pure : même projet → même résultat. Utilisée par l'interface et par les tests. */
import { RAD, ajouter, soustraire, fois, scalaire, vectoriel, norme, unitaire, moyenne, rotation, m3Vecteur, m3Transposee } from './vec.js';
import { homographie, inverser, projeterPoint, pointSurface, grossissement, etirements } from './homographie.js';
import { aire, centroide, boite, unionBoites, couperDemiEspace, intersectionConvexe, retrecirConvexe, retrecirCotes } from './polygone.js';
import { panneauxBoite, repereLocal } from './lampe.js';

/* Surfaces de projection, dans le repère monde.
   Mur : plan Z = D. Coordonnées (s, t) : s vers la droite, t vers le haut, origine en face de la LED.
   Plafond : plan Y = Hc, « déplié » au-dessus du mur : t continue de monter à partir du coin mur/plafond
   (t = Hc + distance au mur), pour que le mur et le plafond forment une seule feuille. */
export function surfaces(mur) {
  const D = mur.distance, Hc = mur.distancePlafond, W2 = mur.largeur / 2;
  const liste = [];
  if (mur.surface === 'sol') {
    const P2 = (mur.profondeur || 3000) / 2;
    liste.push({ id: 'mur', nom: 'Sol', sol: true, n: [0, 0, 1], d: D, O: [0, 0, D], es: [1, 0, 0], et: [0, 1, 0], cadre: [[-W2, -P2], [W2, -P2], [W2, P2], [-W2, P2]] });
  }
  const murS = mur.surface === 'sol' ? null : {
    id: 'mur', nom: 'Mur', n: [0, 0, 1], d: D, O: [0, 0, D], es: [1, 0, 0], et: [0, 1, 0],
    cadre: [[-W2, -mur.hauteurLed], [W2, -mur.hauteurLed], [W2, Hc], [-W2, Hc]],
  };
  if (murS) liste.push(murS);
  if (murS && mur.plafond) {
    liste.push({
      id: 'plafond', nom: 'Plafond', n: [0, 1, 0], d: Hc, O: [0, Hc, D + Hc], es: [1, 0, 0], et: [0, 0, -1],
      cadre: [[-W2, Hc], [W2, Hc], [W2, Hc + mur.profondeurPlafond], [-W2, Hc + mur.profondeurPlafond]],
    });
  }
  // « Pyramide de vision » de chaque cadre : 4 plans passant par la LED. Un rayon qui la traverse
  // touche la surface à l'intérieur du cadre ; on découpe les panneaux avec, pour éviter l'infini.
  for (const S of liste) {
    const coins = S.cadre.map((st) => pointSurface(S, st));
    const c = moyenne(coins);
    S.coins3 = coins;
    S.plans = coins.map((C, i) => {
      let m = vectoriel(C, coins[(i + 1) % coins.length]);
      if (scalaire(m, c) < 0) m = fois(m, -1);
      return m;
    });
  }
  return liste;
}

const PERTE_SIGNALEE = 0.02;

export function calculerScene(p) {
  // Applique : le mur est celui du cadre (distance déduite de la LED et du fond), la lampe le regarde de face.
  if (p.boite.type === 'applique') {
    const D = Math.max(1, Math.round((Math.max(0, +p.boite.epaisseur || 0) - p.led.z) * 1e4) / 1e4);
    if (p.mur.distance !== D || p.mur.lacet || p.mur.tangage) p = { ...p, mur: { ...p.mur, distance: D, lacet: 0, tangage: 0 } };
  }
  const R = rotation(p.mur.lacet, p.mur.tangage, 0), Rt = m3Transposee(R);
  const L = [p.led.x, p.led.y, p.led.z];
  const versMonde = (X) => m3Vecteur(R, soustraire(X, L));
  const versBoite = (X) => ajouter(m3Vecteur(Rt, X), L);
  const axe = m3Vecteur(R, [0, 0, 1]);
  const surf = surfaces(p.mur);
  const ep = Math.max(0, +p.boite.epaisseur || 0), taille = Math.max(0, +p.led.taille || 0);
  const alertes = [];

  const panneaux = panneauxBoite(p).map((pb) => {
    const coins = pb.coins.map(versMonde);
    const n = m3Vecteur(R, pb.normale), haut = m3Vecteur(R, pb.haut);
    const repere = repereLocal(moyenne(coins), n, haut);
    const { O, u, v } = repere;
    const versUV = (X) => { const d = soustraire(X, O); return [scalaire(d, u), scalaire(d, v)]; };
    const depuisUV = (q) => ajouter(O, ajouter(fois(u, q[0]), fois(v, q[1])));
    const contour = coins.map(versUV);
    // Bord libre (applique) : pas de marge de ce côté, la découpe peut l'ouvrir.
    const fenetre = pb.role === 'ouverture' ? contour.map((q) => [q[0], q[1]])
      : pb.bordLibre != null ? retrecirCotes(contour, contour.map((_, i) => (i === pb.bordLibre ? 0 : p.boite.bord)))
        : retrecirConvexe(contour, p.boite.bord);
    const P = {
      id: pb.id, nom: pb.nom, role: pb.role, couleur: pb.couleur,
      repere, repereExt: { O: ajouter(O, fois(n, ep)), u, v, n },
      coins, contour, fenetre, bordLibre: pb.bordLibre ?? null,
      coinsBoite: pb.coins,
      fenetreBoite: fenetre ? fenetre.map((q) => versBoite(depuisUV(q))) : null,
      distance: scalaire(n, O), // distance de la LED au plan intérieur du panneau
      taille: boite(contour),
      H: {}, Hinv: {}, Hext: {},
      zones: [], fraction: 0,
      ledDedans: scalaire(n, O) > 1e-6,
    };
    if (pb.role === 'fond' || pb.role === 'plein') return P;
    if (!P.ledDedans) {
      alertes.push({ niveau: 'erreur', texte: `${pb.nom} : la LED est du mauvais côté du panneau (elle doit être à l'intérieur de la boîte).` });
      return P;
    }
    if (!fenetre) {
      alertes.push({ niveau: 'erreur', texte: `${pb.nom} : le bord non découpé (${fmt(p.boite.bord)} mm) est plus large que le panneau.` });
      return P;
    }
    const aireFenetre = Math.abs(aire(fenetre));
    const fenetre3 = fenetre.map(depuisUV);
    for (const S of surf) {
      P.H[S.id] = homographie(S, repere);
      P.Hinv[S.id] = inverser(P.H[S.id]);
      P.Hext[S.id] = homographie(S, P.repereExt);
      let poly3 = fenetre3;
      for (const m of S.plans) { poly3 = couperDemiEspace(poly3, m); if (poly3.length < 3) break; }
      if (poly3.length < 3) continue;
      const uv = poly3.map(versUV);
      const aireUV = Math.abs(aire(uv));
      if (aireUV < 1e-6) continue;
      const poly = poly3.map((X) => projeterPoint(S, X));
      P.zones.push({ surface: S.id, panneau: pb.id, poly, uv, poly3, fraction: aireUV / aireFenetre, aire: Math.abs(aire(poly)), boite: boite(poly), mesures: mesurerZone(S, P.H[S.id], uv, depuisUV, taille) });
    }
    P.fraction = P.zones.reduce((a, z) => a + z.fraction, 0);
    const perte = 1 - P.fraction;
    if (perte > PERTE_SIGNALEE) {
      const ou = surf[0].sol ? 'le sol' : surf.length > 1 ? 'ni le mur ni le plafond' : 'le mur';
      alertes.push({
        niveau: perte > 0.5 ? 'attention' : 'info',
        texte: `${pb.nom} : ${pct(perte)} de la partie découpable n'atteint pas ${ou} (rayons rasants, vers l'arrière, ${surf[0].sol ? 'vers le haut ou hors de la zone du sol' : 'le sol ou hors du cadre du mur'}).`,
      });
    }
    return P;
  });

  // Recouvrements : deux panneaux qui éclairent le même endroit.
  const zones = panneaux.flatMap((P) => P.zones);
  const recouvrements = [];
  for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
    const a = zones[i], b = zones[j];
    if (a.surface !== b.surface || a.panneau === b.panneau) continue;
    const inter = intersectionConvexe(a.poly, b.poly);
    if (inter.length < 3) continue;
    const A = Math.abs(aire(inter));
    if (A > 1 + 1e-4 * Math.min(a.aire, b.aire)) {
      recouvrements.push({ surface: a.surface, panneaux: [a.panneau, b.panneau], poly: inter, aire: A });
      const na = panneaux.find((P) => P.id === a.panneau).nom, nb = panneaux.find((P) => P.id === b.panneau).nom;
      alertes.push({ niveau: 'attention', texte: `${na} et ${nb} éclairent la même zone (${fmt(A / 1e6, 3)} m²) : les deux pochoirs se superposeront.` });
    }
  }

  // Mesures générales
  const zonesMur = zones.filter((z) => z.surface === 'mur');
  const centrale = panneaux.find((P) => P.id === 'face' && P.zones.length) || null;
  const mesures = {
    imageMur: unionBoites(zonesMur.map((z) => z.boite)),
    imagePlafond: unionBoites(zones.filter((z) => z.surface === 'plafond').map((z) => z.boite)),
    centrale: centrale ? mesuresCentrale(centrale, p, L) : null,
    cone: angleCone(zones, axe),
    axeMur: axe[2] > 1e-9 ? [axe[0] * p.mur.distance / axe[2], axe[1] * p.mur.distance / axe[2]] : null,
    aireMur: zonesMur.reduce((a, z) => a + z.aire, 0),
  };
  // L'image touche-t-elle le bord du mur (sol, plafond, côtés) ? Elle est alors coupée par la pièce.
  const cm = boite(surf[0].cadre), tol = 1e-6 * Math.max(cm.l, cm.h);
  mesures.imageLimitee = zonesMur.some((z) => z.poly.some((q) => q[0] <= cm.x0 + tol || q[0] >= cm.x1 - tol || q[1] <= cm.y0 + tol || q[1] >= cm.y1 - tol));
  if (!zones.length) alertes.unshift({ niveau: 'erreur', texte: surf[0].sol ? 'Aucun panneau n\'éclaire le sol : vérifie l\'angle de la lampe (0° = suspendue, face vers le bas ; 180° = posée, fond en bas).' : 'Aucun panneau n\'éclaire le mur : vérifie la position de la LED et l\'angle de la lampe.' });

  return { projet: p, R, sol: !!surf[0].sol, led: { boite: L, taille, couleur: p.led.couleur }, axe, surfaces: surf, panneaux, recouvrements, mesures, alertes, versMonde, versBoite };
}

/* Grossissement, étirement, pénombre et plus petit détail net pour une zone. */
function mesurerZone(S, H, uv, depuisUV, taille) {
  const c = centroide(uv);
  const g = uv.map((q) => grossissement(H, q));
  const [e1, e2] = etirements(H, c);
  const X = depuisUV(c), den = scalaire(S.n, X), lambda = S.d / den, cos = den / norme(X);
  const penombre = taille * (lambda - 1) / Math.max(cos, 1e-6);
  const gc = grossissement(H, c);
  return {
    grossissement: gc, grossMin: Math.min(...g, gc), grossMax: Math.max(...g, gc), etirement: e2 > 0 ? e1 / e2 : Infinity,
    distanceSurface: norme(X) * lambda, penombre, detailMin: penombre / Math.max(gc, 1e-9),
  };
}

/* Carré central : taille, grossissement et angles d'ouverture (repère boîte, indépendant de l'orientation). */
function mesuresCentrale(P, p, L) {
  const z = P.zones.find((x) => x.surface === 'mur') || P.zones[0];
  const rel = P.fenetreBoite.map((X) => soustraire(X, L));
  const ah = rel.map((d) => Math.atan2(d[0], d[2])), av = rel.map((d) => Math.atan2(d[1], d[2]));
  return {
    boite: z.boite, surface: z.surface,
    grossissement: z.mesures.grossissement,
    angleH: (Math.max(...ah) - Math.min(...ah)) / RAD,
    angleV: (Math.max(...av) - Math.min(...av)) / RAD,
    penombre: z.mesures.penombre, detailMin: z.mesures.detailMin,
  };
}

/* Angle total du cône de lumière qui atteint les surfaces (autour de l'axe de la lampe). */
function angleCone(zones, axe) {
  let max = 0;
  for (const z of zones) for (const X of z.poly3) {
    const c = scalaire(unitaire(X), axe);
    max = Math.max(max, Math.acos(Math.max(-1, Math.min(1, c))));
  }
  return 2 * max / RAD;
}

export const fmt = (n, dec = 1) => (Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: dec }) : '—');
const pct = (f) => Math.round(f * 100) + ' %';
