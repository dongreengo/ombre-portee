/* Préréglages : LED, matériaux, boîtes. Ajouter un préréglage = ajouter une ligne ici. */

/* Taille de la zone qui éclaire (puce nue, sans lentille ni diffuseur). */
export const LEDS = {
  cms1: { nom: 'LED CMS nue 1 mm', taille: 1, couleur: '#fff1d6' },
  puce1w: { nom: 'Puce 1 W (≈ 2 mm)', taille: 2, couleur: '#fff1d6' },
  telephone: { nom: 'Lampe de téléphone (test carton, ≈ 3 mm)', taille: 3, couleur: '#ffffff' },
};

export const MATERIAUX = {
  mdf3: { nom: 'MDF 3 mm', epaisseur: 3 },
  mdf2: { nom: 'MDF 2 mm', epaisseur: 2 },
  carton15: { nom: 'Carton 1,5 mm', epaisseur: 1.5 },
  acrylique3: { nom: 'Acrylique 3 mm (peint et gravé)', epaisseur: 3, gravure: true },
};

/* Les valeurs de la pyramide sont un point de départ : ajuste-les à ta boîte de référence. */
export const BOITES = {
  pyramide: {
    nom: 'Pyramide tronquée (référence)',
    boite: { type: 'pyramide', face: { l: 60, h: 60 }, arriere: { l: 150, h: 150 }, profondeur: 100, angleImpose: false, angle: 24.2 },
    led: { x: 0, y: 0, z: 20 },
  },
  cube150: {
    nom: 'Cube de 15 cm',
    boite: { type: 'boite', face: { l: 150, h: 150 }, profondeur: 150 },
    led: { x: 0, y: 0, z: 75 },
  },
  plat: {
    nom: 'Panneau plat',
    boite: { type: 'plat', plat: { l: 200, h: 200 }, distancePlat: 100 },
    led: { x: 0, y: 0, z: 0 },
  },
  /* Applique : cadre fixé au mur, LED sur une tige devant le fond ; l'image se forme sur ce même mur,
     autour du cadre. Cotes d'exemple (cadre de 10 × 13 cm, côtés de 4 cm, LED à 5 cm du fond). */
  applique: {
    nom: 'Applique (cadre au mur)',
    boite: { type: 'applique', face: { l: 100, h: 130 }, profondeur: 40 },
    led: { x: 0, y: 0, z: -50 },
  },
};

export const TYPES_BOITE = {
  pyramide: 'Pyramide',
  boite: 'Boîte droite',
  plat: 'Panneau plat',
  libre: 'Libre',
  applique: 'Applique',
};

/* Type de boîte de départ quand on change de type (applique ↔ les autres : la LED change de côté). */
export const PREREGLAGE_DU_TYPE = { pyramide: 'pyramide', boite: 'cube150', plat: 'plat', applique: 'applique' };
