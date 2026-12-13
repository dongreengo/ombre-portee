/* Géométrie de la lampe dans le repère de la boîte (origine au centre du fond, Z vers la face).
   Chaque panneau est décrit par les coins de sa face intérieure (celle qui regarde la LED),
   sa normale vers l'extérieur et une direction « haut » pour orienter son dessin. */
import { RAD, soustraire, vectoriel, unitaire, scalaire, moyenne, fois, rotation, m3Vecteur, ajouter } from './vec.js';

export const COULEURS = {
  face: '#f2c14e', haut: '#4ea8de', bas: '#9b5de5', gauche: '#2ec4b6', droite: '#f15bb5', fond: '#8d8d8d',
};
const COULEURS_LIBRES = ['#f2c14e', '#4ea8de', '#f15bb5', '#2ec4b6', '#9b5de5', '#ff8c42', '#7bd389', '#e56b6f'];

/* Dimensions arrière d'une pyramide : saisies, ou déduites de l'angle imposé. */
export function dimensionsArriere(b) {
  if (b.type === 'boite') return { l: b.face.l, h: b.face.h };
  if (b.angleImpose) {
    const e = 2 * b.profondeur * Math.tan(b.angle * RAD);
    return { l: b.face.l + e, h: b.face.h + e };
  }
  return { l: b.arriere.l, h: b.arriere.h };
}

/* Angle des panneaux d'une pyramide par rapport à l'axe de la lampe (positif : la boîte s'évase vers l'arrière). */
export function anglesPyramide(b) {
  const arr = dimensionsArriere(b);
  return {
    cotes: Math.atan2((arr.l - b.face.l) / 2, b.profondeur) / RAD,
    hautBas: Math.atan2((arr.h - b.face.h) / 2, b.profondeur) / RAD,
  };
}

function normaleNewell(coins) {
  const n = [0, 0, 0];
  for (let i = 0; i < coins.length; i++) {
    const p = coins[i], q = coins[(i + 1) % coins.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return unitaire(n);
}

/* Normale orientée à l'opposé d'un point intérieur. */
function normaleExterieure(coins, interieur) {
  let n = normaleNewell(coins);
  if (scalaire(n, soustraire(moyenne(coins), interieur)) < 0) n = fois(n, -1);
  return n;
}

function panneau(id, nom, role, coins, interieur, haut, couleur, bordLibre = null) {
  return { id, nom, role, coins, normale: normaleExterieure(coins, interieur), haut, couleur: couleur || COULEURS[id], bordLibre };
}

/* Liste des panneaux, dans le repère de la boîte.
   role : 'pochoir' (découpé), 'ouverture' (trou de face de la pyramide), 'fond' et 'plein' (ne projettent rien).
   bordLibre : n° du côté du contour qui n'est relié à rien (applique) : la découpe peut l'ouvrir. */
export const estOpaque = (P) => P.role === 'fond' || P.role === 'plein';
export function panneauxBoite(p) {
  const b = p.boite, L = [p.led.x, p.led.y, p.led.z];
  const Y = [0, 1, 0], Z = [0, 0, 1];

  if (b.type === 'plat') {
    const z = p.led.z + b.distancePlat, l = b.plat.l / 2, h = b.plat.h / 2;
    const coins = [[-l, h, z], [l, h, z], [l, -h, z], [-l, -h, z]];
    return [panneau('face', 'Panneau', 'pochoir', coins, L, Y)];
  }

  if (b.type === 'libre') {
    return b.libres.map((f, i) => {
      const R = rotation(f.lacet, f.tangage, f.roulis);
      const U = m3Vecteur(R, [1, 0, 0]), V = m3Vecteur(R, [0, 1, 0]);
      const c = [f.x, f.y, f.z], l = f.l / 2, h = f.h / 2;
      const coin = (a, bb) => ajouter(c, ajouter(fois(U, a), fois(V, bb)));
      const coins = [coin(-l, h), coin(l, h), coin(l, -h), coin(-l, -h)];
      return panneau(f.id, f.nom || 'Panneau ' + (i + 1), 'pochoir', coins, L, V, COULEURS_LIBRES[i % COULEURS_LIBRES.length]);
    });
  }

  if (b.type === 'applique') {
    // Cadre plaqué contre le mur : fond en Z = 0 (face intérieure), côtés jusqu'au bord libre en Z = −profondeur.
    // Chaque côté est dessiné vu de dehors, bord libre en haut (v vers la pièce) ; son côté n° 2 est le bord libre.
    const P = Math.max(1, b.profondeur), l = b.face.l / 2, h = b.face.h / 2, V = [0, 0, -1];
    const FHG = [-l, h, 0], FHD = [l, h, 0], FBD = [l, -h, 0], FBG = [-l, -h, 0];
    const RHG = [-l, h, -P], RHD = [l, h, -P], RBD = [l, -h, -P], RBG = [-l, -h, -P];
    const centre = [0, 0, -P / 2];
    return [
      panneau('haut', 'Haut', 'pochoir', [FHG, FHD, RHD, RHG], centre, V, null, 2),
      panneau('bas', 'Bas', 'pochoir', [FBG, FBD, RBD, RBG], centre, V, null, 2),
      panneau('gauche', 'Gauche', 'pochoir', [FHG, FBG, RBG, RHG], centre, V, null, 2),
      panneau('droite', 'Droite', 'pochoir', [FHD, FBD, RBD, RHD], centre, V, null, 2),
      panneau('fond', 'Fond', 'fond', [FHG, FHD, FBD, FBG], centre, Y),
    ];
  }

  // pyramide tronquée ou boîte droite
  const P = b.profondeur, arr = dimensionsArriere(b);
  const lf = b.face.l / 2, hf = b.face.h / 2, lb = arr.l / 2, hb = arr.h / 2;
  const FHG = [-lf, hf, P], FHD = [lf, hf, P], FBD = [lf, -hf, P], FBG = [-lf, -hf, P];
  const AHG = [-lb, hb, 0], AHD = [lb, hb, 0], ABD = [lb, -hb, 0], ABG = [-lb, -hb, 0];
  const centre = [0, 0, P / 2];
  // Face de la pyramide : ouverte (carré de lumière), découpée comme les autres, ou pleine.
  const [nomFace, roleFace] = b.type !== 'pyramide' || b.faceMode === 'pochoir' ? ['Face', 'pochoir']
    : b.faceMode === 'pleine' ? ['Face pleine', 'plein'] : ['Ouverture de face', 'ouverture'];
  return [
    panneau('face', nomFace, roleFace, [FHG, FHD, FBD, FBG], centre, Y),
    panneau('haut', 'Haut', 'pochoir', [AHG, AHD, FHD, FHG], centre, Z),
    panneau('bas', 'Bas', 'pochoir', [ABG, ABD, FBD, FBG], centre, Z),
    panneau('gauche', 'Gauche', 'pochoir', [AHG, FHG, FBG, ABG], centre, Y),
    panneau('droite', 'Droite', 'pochoir', [AHD, FHD, FBD, ABD], centre, Y),
    panneau('fond', 'Fond', 'fond', [AHG, AHD, ABD, ABG], centre, Y),
  ];
}

/* Repère local d'un panneau, vu de sa face extérieure : u vers la droite, v vers le haut.
   C'est dans ce repère que les pochoirs seront dessinés, donc dans le bon sens pour la face extérieure. */
export function repereLocal(O, n, haut) {
  let h = soustraire(haut, fois(n, scalaire(haut, n)));
  if (Math.hypot(...h) < 1e-6) h = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const v = unitaire(soustraire(h, fois(n, scalaire(h, n))));
  const u = vectoriel(n, v);
  return { O, u, v, n };
}
