/* Forme d'un projet (ce qui est enregistré et exporté en JSON). Aucun affichage ici :
   ce fichier sert aussi aux tests.
   Repère de la boîte : origine au centre du fond (face arrière), X vers la droite, Y vers le haut,
   Z vers la face avant (vers le mur). Toutes les longueurs en mm, les angles en degrés.
   Applique : origine au centre de la face intérieure du fond (le fond est plaqué contre le mur), Z vers le
   mur ; les côtés vont de Z = −profondeur (bord libre) à 0, la LED est devant le fond (Z négatif). */
import { BOITES, LEDS, MATERIAUX, PREREGLAGE_DU_TYPE } from './prereglages.js';
import { PALETTE_RGB } from './couleur-led.js';

export const VERSION_MODELE = 1;

export function projetParDefaut() {
  const pyr = BOITES.pyramide;
  return {
    version: VERSION_MODELE,
    id: '',
    nom: 'Ma lampe',
    boite: {
      prereglage: 'pyramide',
      type: 'pyramide',
      face: { ...pyr.boite.face },
      arriere: { ...pyr.boite.arriere },
      profondeur: pyr.boite.profondeur,
      angleImpose: false,
      angle: pyr.boite.angle,
      plat: { l: 200, h: 200 },
      distancePlat: 100,
      libres: [panneauLibreParDefaut(1)],
      materiau: 'mdf3',
      epaisseur: MATERIAUX.mdf3.epaisseur,
      bord: 6,
      faceMode: 'ouverte', // pyramide : face 'ouverte' (carré de lumière), 'pochoir' (découpée) ou 'pleine'
    },
    /* Image voulue sur le mur. Coordonnées de la « feuille » mur + plafond déplié (mm), origine en face de la LED. */
    image: {
      mode: 'continue',      // 'continue' : une image pour tout le mur ; 'panneau' : une image par panneau
      source: null,          // { id, nom, l, h } : image gardée sur l'appareil (IndexedDB)
      x: 0, y: 0,            // centre de l'image sur le mur
      largeur: 2000,         // la hauteur suit les proportions de l'image
      miroir: false,         // retourne l'image gauche ↔ droite sur le mur
      parPanneau: {},        // { idPanneau: { source, ajustement: 'couvrir' | 'contenir' } }
      seuilAuto: true, seuil: 128, inverser: false, lissage: 1,
      horsImage: 'ombre',    // en dehors de l'image : 'ombre' ou 'lumiere'
    },
    fabrication: {
      mode: 'decoupe',       // 'decoupe' (MDF, carton) ou 'gravure' (acrylique peint, la peinture est gravée)
      pas: 0.125,            // taille d'un point de calcul sur le panneau (mm)
      tolerance: 0.03,       // écart maxi entre le contour vectoriel et le calcul (mm)
      trouMin: 0.5,          // trous plus petits (mm²) : supprimés
      ilotMin: 0.5,          // îlots de matière plus petits (mm²) : enlevés (ils tomberaient)
      ponts: true,           // ponts automatiques pour les îlots (découpe)
      largeurPont: 1.5,      // largeur des ponts (mm)
      pontsParIlot: 1,       // 1, ou 2 pour les grands îlots
      manuels: {},           // ponts ajoutés à la main : { idPanneau: [[u1, v1, u2, v2], …] } (mm, face extérieure)
      retires: {},           // ponts retirés à la main : { idPanneau: [[u, v], …] } (aucun pont près de ces points)
      epaissirDetails: false, // élargit les détails plus fins que le flou de la LED
      epaisseurCorrection: 'elargir', // 'signaler', 'elargir' (découpe droite élargie) ou 'biais' (découpe inclinée)
      matiereMin: 1.2,       // largeur minimale de matière entre deux découpes (mm)
      renforcer: false,      // renforce automatiquement la matière trop fine
    },
    /* Assemblage de la boîte et fond équipé (n'agit pas sur les pochoirs). */
    assemblage: {
      joint: 'creneaux',     // 'creneaux', 'biseau' ou 'droit' (bords droits, à coller)
      largeurCreneau: 12,    // largeur visée d'un créneau (mm)
      nombreCreneaux: 0,     // 0 : selon la largeur ; sinon nombre de segments par arête (impair)
      kerf: 0.1,             // largeur du trait laser (mm) : contours agrandis, trous réduits de kerf / 2
      acces: 'couvercle',    // 'colle' (tout collé), 'couvercle' (fond emboîté sans colle) ou 'trappe' (vissée)
      support: true,         // support de LED sur le fond
      largeurSupport: 20,    // largeur du support (mm)
      hauteurPuce: 1.5,      // hauteur du point qui éclaire au-dessus de la face d'appui de la LED (circuit + puce)
      cable: 5,              // diamètre du passage de câble (mm, 0 : aucun)
      interrupteur: 'rond',  // 'aucun', 'rond' ou 'rect'
      inter: { d: 12, l: 19, h: 13 },
      tige: 4,               // applique : diamètre de la tige qui porte la LED (trou dans le fond)
      fixation: true,        // applique : deux trous de suspension (vis) dans le fond
    },
    export: {
      face: 'exterieure',    // face posée vers le laser : 'exterieure' ou 'interieure' (dessin retourné)
      plaque: { l: 600, h: 400 },
      espacement: 4,
    },
    /* Impression 3D (STL) : pièces à plat sur le plateau, ou boîte d'un seul bloc (joints en onglet). */
    impression: { mode: 'plat', plateau: { l: 220, h: 220 }, jeu: 0.2 },
    led: {
      prereglage: 'cms1', x: pyr.led.x, y: pyr.led.y, z: pyr.led.z, taille: LEDS.cms1.taille, couleur: LEDS.cms1.couleur,
      mode: 'fixe',          // 'fixe', 'cycle' (LED RGB : suite de couleurs) ou 'arcenciel' (fondu continu)
      couleurs: [...PALETTE_RGB],
      vitesse: 6,            // secondes pour un tour complet des couleurs
    },
    mur: {
      distance: 800,
      lacet: 0,
      tangage: 0,
      hauteurLed: 800,
      distancePlafond: 1700,
      largeur: 4000,
      plafond: false,
      profondeurPlafond: 3000,
      surface: 'mur',        // 'mur' ou 'sol' (sol ou table : la lampe est au-dessus, suspendue ou posée sur une tour)
      profondeur: 3000,      // sol : profondeur de la zone (la largeur est mur.largeur)
      tour: 0,               // sol : largeur du pied ou de la tour sous la lampe (0 = suspendue)
    },
  };
}

export function panneauLibreParDefaut(n) {
  return { id: 'libre-' + n + '-' + Math.random().toString(36).slice(2, 6), nom: 'Panneau ' + n, x: 0, y: 0, z: 100, l: 150, h: 150, lacet: 0, tangage: 0, roulis: 0 };
}

/* Complète un projet (lu sur l'appareil ou importé) avec les valeurs par défaut manquantes. */
export function completer(obj) {
  const base = projetParDefaut();
  const fusion = (b, o) => {
    if (b === null) return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
    if (o == null || typeof o !== typeof b || Array.isArray(b) !== Array.isArray(o)) return b;
    if (Array.isArray(b)) return o;
    if (typeof b !== 'object') return (typeof b === 'number' && !Number.isFinite(o)) ? b : o;
    const r = {};
    for (const k of Object.keys(b)) r[k] = fusion(b[k], o[k]);
    return r;
  };
  const p = fusion(base, obj || {});
  p.boite.libres = (Array.isArray(obj?.boite?.libres) ? obj.boite.libres : base.boite.libres)
    .map((l, i) => fusion(panneauLibreParDefaut(i + 1), l));
  const pp = obj?.image?.parPanneau;
  p.image.parPanneau = {};
  if (pp && typeof pp === 'object') {
    for (const [id, v] of Object.entries(pp)) {
      if (v && typeof v === 'object') p.image.parPanneau[id] = { source: v.source && typeof v.source === 'object' ? v.source : null, ajustement: v.ajustement === 'contenir' ? 'contenir' : 'couvrir' };
    }
  }
  // Retouches de ponts : listes de nombres par panneau.
  const liste = (o, n) => {
    const r = {};
    if (o && typeof o === 'object') for (const [id, v] of Object.entries(o)) {
      if (Array.isArray(v)) { const l = v.filter((s) => Array.isArray(s) && s.length === n && s.every(Number.isFinite)).map((s) => s.map(Number)); if (l.length) r[id] = l; }
    }
    return r;
  };
  p.fabrication.manuels = liste(obj?.fabrication?.manuels, 4);
  p.fabrication.retires = liste(obj?.fabrication?.retires, 2);
  if (![1, 2].includes(p.fabrication.pontsParIlot)) p.fabrication.pontsParIlot = 1;
  const a = p.assemblage, def = base.assemblage;
  if (!['creneaux', 'biseau', 'droit'].includes(a.joint)) a.joint = def.joint;
  if (!['colle', 'couvercle', 'trappe'].includes(a.acces)) a.acces = def.acces;
  if (!['aucun', 'rond', 'rect'].includes(a.interrupteur)) a.interrupteur = def.interrupteur;
  if (!['mur', 'sol'].includes(p.mur.surface)) p.mur.surface = 'mur';
  if (!['plat', 'bloc'].includes(p.impression.mode)) p.impression.mode = 'plat';
  if (!(p.mur.tour >= 0)) p.mur.tour = 0;
  if (!['fixe', 'cycle', 'arcenciel'].includes(p.led.mode)) p.led.mode = 'fixe';
  p.led.couleurs = p.led.couleurs.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 12);
  if (!p.led.couleurs.length) p.led.couleurs = [...PALETTE_RGB];
  if (!(p.led.vitesse > 0)) p.led.vitesse = 6;
  harmoniser(p);
  return p;
}

/* Applique : le mur de projection est celui où le cadre est fixé. La distance LED → mur se déduit donc de la
   position de la LED (devant le fond) et de l'épaisseur du fond, et la lampe regarde le mur de face. */
export const estApplique = (p) => p.boite.type === 'applique';
export function distanceApplique(p) {
  return Math.round((Math.max(0, +p.boite.epaisseur || 0) - p.led.z) * 1e4) / 1e4;
}
export function harmoniser(p) {
  if (!estApplique(p)) return p;
  p.mur.surface = 'mur'; // l'applique éclaire le mur où elle est fixée
  p.mur.distance = Math.max(1, distanceApplique(p));
  p.mur.lacet = 0; p.mur.tangage = 0;
  return p;
}

/* Change le type de boîte. Entre l'applique et les autres types, la LED change de côté du fond :
   on repart alors du préréglage du nouveau type. */
export function changerType(p, type) {
  const avant = p.boite.type;
  if ((avant === 'applique') !== (type === 'applique') && PREREGLAGE_DU_TYPE[type]) appliquerPrereglageBoite(p, PREREGLAGE_DU_TYPE[type]);
  else { p.boite.type = type; p.boite.prereglage = ''; }
  harmoniser(p);
}

/* Applique un préréglage de boîte (ne touche pas au mur ni à la taille de la LED). */
export function appliquerPrereglageBoite(p, id) {
  const pr = BOITES[id];
  if (!pr) return;
  p.boite.prereglage = id;
  const b = pr.boite;
  // On quitte l'applique : le mur n'est plus collé à la lampe, on reprend la distance par défaut.
  if (p.boite.type === 'applique' && b.type !== 'applique') p.mur.distance = projetParDefaut().mur.distance;
  p.boite.type = b.type;
  if (b.face) p.boite.face = { ...b.face };
  if (b.arriere) p.boite.arriere = { ...b.arriere };
  if (b.profondeur != null) p.boite.profondeur = b.profondeur;
  if (b.angleImpose != null) p.boite.angleImpose = b.angleImpose;
  if (b.angle != null) p.boite.angle = b.angle;
  if (b.plat) p.boite.plat = { ...b.plat };
  if (b.distancePlat != null) p.boite.distancePlat = b.distancePlat;
  Object.assign(p.led, pr.led);
  // Une applique éclaire le mur autour d'elle sur quelques dizaines de cm : image recentrée, moins large.
  if (b.type === 'applique' && p.image && !(p.image.largeur <= 1000)) { p.image.x = 0; p.image.y = 0; p.image.largeur = 700; }
  harmoniser(p);
}

export function appliquerPrereglageLed(p, id) {
  const pr = LEDS[id];
  if (!pr) return;
  p.led.prereglage = id;
  p.led.taille = pr.taille;
  p.led.couleur = pr.couleur;
}

export function appliquerMateriau(p, id) {
  const pr = MATERIAUX[id];
  if (!pr) return;
  p.boite.materiau = id;
  p.boite.epaisseur = pr.epaisseur;
  // L'acrylique se peint et se grave (la lumière traverse) ; le reste se découpe.
  p.fabrication.mode = pr.gravure ? 'gravure' : 'decoupe';
}

/* Identifiants des images utilisées par le projet (selon le mode : une image ou une par panneau). */
export function imagesUtilisees(p) {
  const ids = new Set();
  if (p.image.mode === 'continue') { if (p.image.source) ids.add(p.image.source.id); }
  else for (const v of Object.values(p.image.parPanneau)) if (v.source) ids.add(v.source.id);
  return [...ids];
}

/* Lecture / écriture par chemin : lire(p, 'boite.face.l'). */
export function lire(obj, chemin) {
  return chemin.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function ecrire(obj, chemin, valeur) {
  const cles = chemin.split('.');
  const dernier = cles.pop();
  const cible = cles.reduce((o, k) => o[k], obj);
  cible[dernier] = valeur;
}
