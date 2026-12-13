/* Panneau « Mur » (ou « Sol ») : où se forme l'image (un mur, ou le sol / une table sous la lampe),
   distance, orientation de la lampe, pièce (sol, plafond, largeur). */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { creerLiaisons, champ, calcule, caseACocher, segmente, groupe, lies, boutonAide } from '../ui/champs.js';

export function panneauMur() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null;
  function construire(p) {
    L = creerLiaisons();
    const app = p.boite.type === 'applique', sol = p.mur.surface === 'sol';
    const surface = app ? null : groupe(null,
      segmente(L, { libelle: 'L\'image se forme sur', titre: 'L\'image se forme sur', chemin: 'mur.surface', options: [['mur', 'Un mur'], ['sol', 'Le sol, une table']],
        appliquer: (q, v) => {
          q.mur.surface = v;
          // Au sol : on part d'une lampe suspendue, face vers le bas, à 80 cm.
          if (v === 'sol') { q.mur.lacet = 0; q.mur.tangage = 0; if (q.mur.distance > 3000) q.mur.distance = 800; }
          else { q.mur.lacet = 0; q.mur.tangage = 0; }
        } }));
    if (app) {
      corps.replaceChildren(groupe('Applique',
        calcule(L, { libelle: 'Distance LED → mur', valeur: (q) => q.mur.distance }),
        h('p', { class: 'aide' }, 'Le cadre est fixé sur le mur qui reçoit l\'image : la distance vient de la hauteur de la LED au-dessus du fond (panneau LED) et de l\'épaisseur du fond. La lampe regarde le mur de face.')),
      piece(p));
    } else if (sol) {
      const pose = (tangage, tour, lib) => projet.modifier(lib, (q) => { q.mur.tangage = tangage; q.mur.lacet = 0; q.mur.tour = tour; });
      const estPosee = Math.abs(Math.abs(p.mur.tangage) - 180) < 0.01, estSuspendue = Math.abs(p.mur.tangage) < 0.01;
      corps.replaceChildren(surface,
        groupe('Lampe au-dessus du sol',
          champ(L, { libelle: 'Hauteur de la LED au-dessus du sol', chemin: 'mur.distance', min: 10, max: 20000, pas: 10 }),
          h('div', { class: 'ligne-choix' }, h('span', { class: 'avec-aide' }, h('span', { class: 'etiquette' }, 'Pose'), boutonAide('Suspendue : la lampe pend au-dessus du sol, la face (le grand pochoir) vers le bas. Posée : la boîte est posée sur une tour ou un pied, le fond en bas ; la lumière sort par les côtés et descend vers le sol tout autour.', 'Pose')),
            h('div', { class: 'seg', role: 'group', 'aria-label': 'Pose de la lampe' },
              h('button', { type: 'button', 'aria-pressed': String(estSuspendue), onclick: () => pose(0, 0, 'Lampe suspendue') }, 'Suspendue, face en bas'),
              h('button', { type: 'button', 'aria-pressed': String(estPosee), onclick: () => pose(180, p.mur.tour || 60, 'Lampe posée sur une tour') }, 'Posée sur une tour'))),
          champ(L, { libelle: 'Tournée (autour de la verticale)', chemin: 'mur.lacet', unite: '°', min: -180, max: 180, pas: 1 }),
          champ(L, { libelle: 'Inclinaison', chemin: 'mur.tangage', unite: '°', min: -180, max: 180, pas: 1 }),
          estPosee || p.mur.tour > 0 ? champ(L, { libelle: 'Largeur de la tour (pied)', chemin: 'mur.tour', min: 0, max: 2000, pas: 5, titre: '0 = pas de pied' }) : null,
          h('p', { class: 'aide' }, '0° : face vers le sol. 180° : fond vers le sol (posée). Posée, la lumière ne descend que par les côtés, sous la hauteur de la LED : prends plutôt une boîte droite (cube) avec la LED haute dans la boîte. La tour n\'est dessinée qu\'en 3D : son ombre n\'est pas comptée.')),
        groupe('Zone du sol (ou de la table)',
          lies(L, { cle: 'sol', libelle: 'Zone du sol', defs: [
            { libelle: 'Largeur', chemin: 'mur.largeur', min: 100, max: 50000, pas: 100 },
            { libelle: 'Profondeur', chemin: 'mur.profondeur', min: 100, max: 50000, pas: 100 }] }),
          h('p', { class: 'aide' }, 'Centrée sous la LED. Au-delà, la lumière est perdue (bord de la table, murs).')));
    } else {
      corps.replaceChildren(surface,
        groupe(null,
          champ(L, { libelle: 'Distance LED → mur', chemin: 'mur.distance', min: 10, max: 20000, pas: 10 })),
        groupe('Angle de la lampe',
          champ(L, { libelle: 'Tournée vers la droite', chemin: 'mur.lacet', unite: '°', min: -80, max: 80, pas: 1 }),
          champ(L, { libelle: 'Inclinée vers le haut', chemin: 'mur.tangage', unite: '°', min: -80, max: 80, pas: 1 }),
          h('p', { class: 'aide' }, '0° et 0° : la lampe regarde le mur de face. Valeurs négatives : vers la gauche, vers le bas.')),
        piece(p));
    }
    L.rafraichir(p);
  }
  function piece(p) {
    return groupe('Pièce',
      champ(L, { libelle: 'Hauteur de la LED au-dessus du sol', chemin: 'mur.hauteurLed', min: 0, max: 10000, pas: 10 }),
      champ(L, { libelle: 'Distance LED → plafond', chemin: 'mur.distancePlafond', min: 10, max: 10000, pas: 10 }),
      champ(L, { libelle: 'Largeur du mur', chemin: 'mur.largeur', min: 100, max: 50000, pas: 100 }),
      caseACocher(L, { libelle: 'Projeter aussi au plafond', chemin: 'mur.plafond' }),
      ...(p.mur.plafond ? [champ(L, { libelle: 'Profondeur du plafond (depuis le mur)', chemin: 'mur.profondeurPlafond', min: 100, max: 50000, pas: 100 })] : []),
      h('p', { class: 'aide' }, 'Le sol, le plafond et la largeur du mur limitent la zone projetable.'));
  }
  const titre = (p) => (p.mur.surface === 'sol' && p.boite.type !== 'applique' ? 'Sol' : 'Mur');
  ecouter('projet:change', (p) => {
    const posee = Math.abs(Math.abs(p.mur.tangage) - 180) < 0.01, susp = Math.abs(p.mur.tangage) < 0.01;
    const k = [p.mur.plafond, p.boite.type, p.mur.surface, posee, susp, p.mur.tour > 0].join('|');
    if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p);
    // Le titre du panneau suit la surface.
    const t = corps.closest('.panneau')?.querySelector('.panneau-tete h2');
    if (t && t.textContent !== titre(p)) t.textContent = titre(p);
  });
  return { id: 'mur', titre: 'Mur', icone: 'mur', zone: 'droite', corps, court: 'Mur' };
}
