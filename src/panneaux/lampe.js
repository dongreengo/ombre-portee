/* Panneau « Lampe » : type de boîte, dimensions, matériau. */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { BOITES, MATERIAUX, TYPES_BOITE } from '../noyau/prereglages.js';
import { appliquerPrereglageBoite, appliquerMateriau, panneauLibreParDefaut, changerType } from '../noyau/modele.js';
import { dimensionsArriere, anglesPyramide } from '../geometrie/lampe.js';
import { creerLiaisons, champ, calcule, choix, caseACocher, segmente, groupe, lies } from '../ui/champs.js';
import { icone } from '../ui/icones.js';

const cleStructure = (p) => [p.boite.type, p.boite.angleImpose, p.boite.libres.map((l) => l.id).join(',')].join('|');

export function panneauLampe() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null;

  function construire(p) {
    L = creerLiaisons();
    const b = p.boite;
    const blocs = [
      groupe(null,
        choix(L, {
          libelle: 'Préréglage de boîte', chemin: 'boite.prereglage',
          options: [['', '— personnalisée —'], ...Object.entries(BOITES).map(([id, x]) => [id, x.nom])],
          appliquer: (q, v) => appliquerPrereglageBoite(q, v),
        }),
        (() => { const s = segmente(L, { libelle: 'Type de boîte', chemin: 'boite.type', options: Object.entries(TYPES_BOITE), appliquer: (q, v) => changerType(q, v) }); (s.querySelector('.seg') || s).classList.add('seg-grille'); return s; })()),
    ];
    // Une dimension saisie à la main : la boîte n'est plus celle du préréglage.
    const perso = (chemin, o) => champ(L, { chemin, ...o, apres: (q) => { q.boite.prereglage = ''; } });
    // Dimensions liées (chaîne) : en changer une change les autres dans la même proportion.
    const lieesPerso = (cle, defs) => lies(L, { cle, defs: defs.map(([chemin, o]) => ({ chemin, ...o, apres: (q) => { q.boite.prereglage = ''; } })) });

    if (b.type === 'pyramide') {
      blocs.push(groupe('Ouverture de face',
        lieesPerso('pyramide-face', [['boite.face.l', { libelle: 'Largeur', min: 1, max: 2000 }], ['boite.face.h', { libelle: 'Hauteur', min: 1, max: 2000 }], ['boite.profondeur', { libelle: 'Profondeur (fond → face)', min: 1, max: 2000 }]]),
        segmente(L, { libelle: 'Face avant', titre: 'Face avant', chemin: 'boite.faceMode', options: [['ouverte', 'Ouverte'], ['pochoir', 'Découpée'], ['pleine', 'Pleine']] }),
        h('p', { class: 'aide' }, 'Ouverte : un carré de lumière au centre du mur. Découpée : l\'image continue au centre. Pleine : centre dans l\'ombre.')));
      blocs.push(groupe('Arrière et angle des panneaux',
        caseACocher(L, { libelle: 'Imposer l\'angle des panneaux', chemin: 'boite.angleImpose' }),
        ...(b.angleImpose ? [
          perso('boite.angle', { libelle: 'Angle (par rapport à l\'axe)', unite: '°', min: -60, max: 60, pas: 0.5 }),
          calcule(L, { libelle: 'Largeur arrière', valeur: (q) => dimensionsArriere(q.boite).l }),
          calcule(L, { libelle: 'Hauteur arrière', valeur: (q) => dimensionsArriere(q.boite).h }),
        ] : [
          lieesPerso('pyramide-arriere', [['boite.arriere.l', { libelle: 'Largeur', min: 1, max: 3000 }], ['boite.arriere.h', { libelle: 'Hauteur', min: 1, max: 3000 }]]),
          calcule(L, { libelle: 'Angle gauche / droite', unite: '°', valeur: (q) => anglesPyramide(q.boite).cotes }),
          calcule(L, { libelle: 'Angle haut / bas', unite: '°', valeur: (q) => anglesPyramide(q.boite).hautBas }),
        ]),
        h('p', { class: 'aide' }, 'Cotes intérieures (faces qui regardent la LED). Angle positif : la boîte s\'évase vers l\'arrière.')));
    } else if (b.type === 'boite') {
      blocs.push(groupe('Dimensions intérieures',
        lieesPerso('boite', [['boite.face.l', { libelle: 'Largeur', min: 1, max: 2000 }], ['boite.face.h', { libelle: 'Hauteur', min: 1, max: 2000 }], ['boite.profondeur', { libelle: 'Profondeur', min: 1, max: 2000 }]]),
        h('p', { class: 'aide' }, 'Les 5 faces (avant, haut, bas, gauche, droite) sont des pochoirs ; le fond porte la LED.')));
    } else if (b.type === 'applique') {
      blocs.push(groupe('Cadre (cotes intérieures)',
        lieesPerso('applique', [['boite.face.l', { libelle: 'Largeur', min: 10, max: 1000 }], ['boite.face.h', { libelle: 'Hauteur', min: 10, max: 1000 }], ['boite.profondeur', { libelle: 'Hauteur des côtés', min: 5, max: 500, titre: 'Du fond (contre le mur) au bord libre' }]]),
        h('p', { class: 'aide' }, 'Le fond est plaqué contre le mur et porte ton image. Les 4 côtés sont les pochoirs : leur bord libre est découpé, et leur ombre dessine la silhouette sur le mur, tout autour du cadre. La LED est au bout d\'une tige, devant le fond (panneau LED).')));
    } else if (b.type === 'plat') {
      blocs.push(groupe('Panneau',
        lieesPerso('plat', [['boite.plat.l', { libelle: 'Largeur', min: 1, max: 2000 }], ['boite.plat.h', { libelle: 'Hauteur', min: 1, max: 2000 }]]),
        perso('boite.distancePlat', { libelle: 'Distance LED → panneau', min: 1, max: 2000 })));
    } else {
      const cartes = b.libres.map((f, i) => {
        const base = `boite.libres.${i}.`;
        const nom = h('input', { class: 'champ', value: f.nom, 'aria-label': 'Nom du panneau' });
        nom.addEventListener('change', () => projet.modifier('Renommer le panneau', (q) => { q.boite.libres[i].nom = nom.value.trim() || `Panneau ${i + 1}`; }));
        return h('div', { class: 'carte-libre' },
          h('div', { class: 'carte-libre-tete' }, nom,
            h('button', {
              class: 'btn-ico petit', type: 'button', title: 'Supprimer ce panneau', 'aria-label': 'Supprimer ce panneau', html: icone('corbeille', 18),
              disabled: b.libres.length <= 1,
              onclick: () => projet.modifier('Supprimer un panneau', (q) => { q.boite.libres.splice(i, 1); }),
            })),
          h('div', { class: 'paire' },
            perso(base + 'x', { libelle: 'Centre X' }), perso(base + 'y', { libelle: 'Centre Y' }),
            perso(base + 'z', { libelle: 'Centre Z' }), h('span'),
            h('div', { style: 'grid-column:1/-1' }, lieesPerso('libre', [[base + 'l', { libelle: 'Largeur', min: 1, max: 3000 }], [base + 'h', { libelle: 'Hauteur', min: 1, max: 3000 }]])),
            perso(base + 'lacet', { libelle: 'Lacet', unite: '°', min: -180, max: 180 }), perso(base + 'tangage', { libelle: 'Tangage', unite: '°', min: -90, max: 90 }),
            perso(base + 'roulis', { libelle: 'Roulis', unite: '°', min: -180, max: 180 })));
      });
      blocs.push(groupe('Panneaux placés à la main', ...cartes,
        h('button', { class: 'btn large', type: 'button', html: icone('plus', 18) + ' Ajouter un panneau', onclick: () => projet.modifier('Ajouter un panneau', (q) => { q.boite.libres.push(panneauLibreParDefaut(q.boite.libres.length + 1)); }) }),
        h('p', { class: 'aide' }, 'Repère de la boîte : origine au centre du fond, X à droite, Y en haut, Z vers le mur. Lacet : tourne vers la droite ; tangage : penche vers le haut ; roulis : tourne dans son plan.')));
    }

    blocs.push(groupe('Matériau',
      choix(L, { libelle: 'Préréglage de matériau', chemin: 'boite.materiau', options: [['', '— personnalisé —'], ...Object.entries(MATERIAUX).map(([id, m]) => [id, m.nom])], appliquer: (q, v) => appliquerMateriau(q, v) }),
      champ(L, { libelle: 'Épaisseur', chemin: 'boite.epaisseur', min: 0, max: 20, pas: 0.1, dec: 2, apres: (q) => { if (MATERIAUX[q.boite.materiau]?.epaisseur !== q.boite.epaisseur) q.boite.materiau = ''; } }),
      champ(L, { libelle: 'Bord non découpé', chemin: 'boite.bord', min: 0, max: 200, pas: 0.5, titre: 'Marge pleine le long des arêtes (assemblage, solidité)' }),
      h('p', { class: 'aide' }, 'Le bord non découpé laisse une bande pleine le long des arêtes, pour l\'assemblage. Il crée un léger joint d\'ombre entre les panneaux.')));

    corps.replaceChildren(...blocs);
    L.rafraichir(p);
  }

  ecouter('projet:change', (p) => {
    const k = cleStructure(p);
    if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p);
  });

  return { id: 'lampe', titre: 'Lampe', icone: 'lampe', zone: 'gauche', corps };
}

