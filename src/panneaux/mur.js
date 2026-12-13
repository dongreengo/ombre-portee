/* Panneau « Mur » : distance, orientation de la lampe, pièce (sol, plafond, largeur). */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import { creerLiaisons, champ, calcule, caseACocher, groupe } from '../ui/champs.js';

export function panneauMur() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null;
  function construire(p) {
    L = creerLiaisons();
    const app = p.boite.type === 'applique';
    corps.replaceChildren(
      ...(app ? [groupe('Applique',
        calcule(L, { libelle: 'Distance LED → mur', valeur: (q) => q.mur.distance }),
        h('p', { class: 'aide' }, 'Le cadre est fixé sur le mur qui reçoit l\'image : la distance vient de la hauteur de la LED au-dessus du fond (panneau LED) et de l\'épaisseur du fond. La lampe regarde le mur de face.'))] : [
        groupe(null,
          champ(L, { libelle: 'Distance LED → mur', chemin: 'mur.distance', min: 10, max: 20000, pas: 10 })),
        groupe('Angle de la lampe',
          champ(L, { libelle: 'Tournée vers la droite', chemin: 'mur.lacet', unite: '°', min: -80, max: 80, pas: 1 }),
          champ(L, { libelle: 'Inclinée vers le haut', chemin: 'mur.tangage', unite: '°', min: -80, max: 80, pas: 1 }),
          h('p', { class: 'aide' }, '0° et 0° : la lampe regarde le mur de face. Valeurs négatives : vers la gauche, vers le bas.'))]),
      groupe('Pièce',
        champ(L, { libelle: 'Hauteur de la LED au-dessus du sol', chemin: 'mur.hauteurLed', min: 0, max: 10000, pas: 10 }),
        champ(L, { libelle: 'Distance LED → plafond', chemin: 'mur.distancePlafond', min: 10, max: 10000, pas: 10 }),
        champ(L, { libelle: 'Largeur du mur', chemin: 'mur.largeur', min: 100, max: 50000, pas: 100 }),
        caseACocher(L, { libelle: 'Projeter aussi au plafond', chemin: 'mur.plafond' }),
        ...(p.mur.plafond ? [champ(L, { libelle: 'Profondeur du plafond (depuis le mur)', chemin: 'mur.profondeurPlafond', min: 100, max: 50000, pas: 100 })] : []),
        h('p', { class: 'aide' }, 'Le sol, le plafond et la largeur du mur limitent la zone projetable.')));
    L.rafraichir(p);
  }
  ecouter('projet:change', (p) => { const k = String(p.mur.plafond) + p.boite.type; if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p); });
  return { id: 'mur', titre: 'Mur', icone: 'mur', zone: 'droite', corps };
}
