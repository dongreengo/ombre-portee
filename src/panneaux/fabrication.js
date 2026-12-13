/* Panneau « Fabrication » : découpe ou acrylique gravé, ponts, épaisseur, matière minimale, netteté,
   précision du calcul. Les réglages agissent sur le calcul des pochoirs (en arrière-plan). */
import { h, fmtNombre } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { creerLiaisons, champ, choix, caseACocher, segmente, groupe } from '../ui/champs.js';
import { icone } from '../ui/icones.js';

const PAS = [['0.25', 'Rapide (0,25 mm)'], ['0.125', 'Normal (0,125 mm)'], ['0.0625', 'Fin (0,0625 mm)']];
const AIDE_EPAISSEUR = {
  signaler: 'Les rayons traversent la matière en biais : une découpe droite laisse passer moins de lumière que prévu. Signaler : rien n\'est corrigé, les trous refermés sont en rouge dans la vue Pochoirs.',
  elargir: 'Élargir : chaque trou est agrandi du côté où sortent les rayons, pour que la lumière voulue passe malgré l\'épaisseur, avec une découpe droite.',
  biais: 'En biais : les trous gardent leur forme sur la face intérieure, et le contour sur la face extérieure est ajouté en cyan (calque 06, à ne pas couper), pour une découpe inclinée ou un ébavurage à la lime.',
};
const cleStructure = (p) => [p.fabrication.mode, p.fabrication.epaisseurCorrection].join('|');
const f1 = (n, d = 1) => fmtNombre(n, d);

export function panneauFabrication() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null, dernier = null;
  const infoEpaisseur = h('p', { class: 'aide' });
  const infoNettete = h('p', { class: 'aide' });
  const retouches = h('div', { class: 'ligne-retouches' });

  function majInfos() {
    const p = projet.courant(), po = (dernier?.pochoirs || []).filter((x) => x.fab);
    if (!po.length) { infoEpaisseur.textContent = ''; infoNettete.textContent = 'Le détail mini dépend de la taille de la LED et des distances.'; }
    else {
      const ang = Math.max(...po.map((x) => x.fab.angleMax)), dec = Math.max(...po.map((x) => x.fab.decalageMax));
      infoEpaisseur.textContent = p.fabrication.mode === 'gravure' ? ''
        : `Épaisseur ${f1(p.boite.epaisseur, 2)} mm (panneau Lampe) · rayons jusqu'à ${f1(ang, 0)}° · décalage entre les deux faces jusqu'à ${f1(dec, 2)} mm.`;
      infoNettete.textContent = 'Détail mini net : ' + po.map((x) => `${x.nom} ${f1(x.fab.detailMin, 2)} mm`).join(' · ') + '. En dessous, le détail devient gris et flou sur le mur (orange dans la vue Pochoirs).';
    }
    const m = p.fabrication.manuels, r = p.fabrication.retires;
    const na = Object.values(m).reduce((s, l) => s + l.length, 0), nr = Object.values(r).reduce((s, l) => s + l.length, 0);
    retouches.replaceChildren(
      h('span', { class: 'muet petit' }, na || nr ? `Retouches à la main : ${na} pont${na > 1 ? 's' : ''} ajouté${na > 1 ? 's' : ''}, ${nr} retiré${nr > 1 ? 's' : ''}` : 'Aucune retouche à la main'),
      h('button', {
        class: 'btn petit', type: 'button', disabled: !(na || nr), html: icone('corbeille', 16) + ' Effacer',
        onclick: () => projet.modifier('Effacer les retouches de ponts', (q) => { q.fabrication.manuels = {}; q.fabrication.retires = {}; }),
      }));
  }

  function construire(p) {
    L = creerLiaisons();
    const fab = p.fabrication, decoupe = fab.mode !== 'gravure';
    const blocs = [groupe(null,
      h('div', { class: 'ligne-choix' }, h('span', { class: 'etiquette' }, 'Fabrication'),
        segmente(L, { libelle: 'Fabrication', chemin: 'fabrication.mode', options: [['decoupe', 'Découpe'], ['gravure', 'Acrylique gravé']] })),
      h('p', { class: 'aide' }, decoupe
        ? 'Découpe (MDF, carton) : la lumière passe par les trous. Les îlots de matière doivent tenir par des ponts.'
        : 'Acrylique peint (en noir) : on grave la peinture là où la lumière doit passer. Pas de ponts, pas de souci d\'épaisseur ; calque vert 03 dans les SVG.'))];
    if (decoupe) {
      blocs.push(groupe('Ponts',
        caseACocher(L, { libelle: 'Ponts automatiques pour les îlots', chemin: 'fabrication.ponts' }),
        champ(L, { libelle: 'Largeur des ponts', chemin: 'fabrication.largeurPont', min: 0.3, max: 20, pas: 0.1, dec: 2 }),
        h('div', { class: 'ligne-choix' }, h('span', { class: 'etiquette' }, 'Ponts par îlot'),
          segmente(L, { libelle: 'Ponts par îlot', chemin: 'fabrication.pontsParIlot', options: [[1, '1'], [2, '2 (grands îlots)']] })),
        retouches,
        h('p', { class: 'aide' }, 'Les ponts sont placés là où leur ombre sur le mur est la plus petite. Vue Pochoirs : « + Pont » puis deux clics pour en ajouter un, « − Pont » puis un clic pour en retirer un (un autre est alors cherché ailleurs).')));
      blocs.push(groupe('Épaisseur du matériau',
        infoEpaisseur,
        segmente(L, { libelle: 'Correction de l\'épaisseur', chemin: 'fabrication.epaisseurCorrection', options: [['signaler', 'Signaler'], ['elargir', 'Élargir'], ['biais', 'En biais']] }),
        h('p', { class: 'aide' }, AIDE_EPAISSEUR[fab.epaisseurCorrection] || '')));
      blocs.push(groupe('Matière minimale',
        champ(L, { libelle: 'Largeur mini entre deux découpes', chemin: 'fabrication.matiereMin', min: 0, max: 20, pas: 0.1, dec: 2 }),
        caseACocher(L, { libelle: 'Renforcer automatiquement la matière trop fine', chemin: 'fabrication.renforcer' }),
        h('p', { class: 'aide' }, 'En violet dans la vue Pochoirs : matière plus fine que ce minimum, qui risque de casser ou de brûler.')));
    }
    blocs.push(groupe('Netteté',
      infoNettete,
      caseACocher(L, { libelle: 'Épaissir les détails trop fins', chemin: 'fabrication.epaissirDetails' })));
    blocs.push(groupe('Précision du calcul',
      choix(L, { libelle: 'Finesse du calcul', chemin: 'fabrication.pas', options: PAS, appliquer: (q, v) => { q.fabrication.pas = Number(v); } }),
      champ(L, { libelle: 'Tolérance du contour', chemin: 'fabrication.tolerance', min: 0, max: 1, pas: 0.01, dec: 3, titre: 'Écart maximal entre le contour simplifié et le calcul' }),
      champ(L, { libelle: 'Trou mini', chemin: 'fabrication.trouMin', unite: 'mm²', min: 0, max: 1000, pas: 0.1, dec: 2, titre: 'Les trous plus petits sont supprimés' }),
      champ(L, { libelle: 'Îlot mini', chemin: 'fabrication.ilotMin', unite: 'mm²', min: 0, max: 1000, pas: 0.1, dec: 2, titre: 'Les îlots de matière plus petits sont enlevés (ils tomberaient)' })));
    corps.replaceChildren(...blocs);
    rafraichir(p);
  }
  // choix() compare des chaînes : la valeur numérique du pas est convertie à l'affichage.
  function rafraichir(p) {
    L.rafraichir(p);
    const sel = corps.querySelector('select');
    if (sel) sel.value = String(p.fabrication.pas);
    majInfos();
  }

  ecouter('projet:change', (p) => {
    const k = cleStructure(p);
    if (k !== cle) { cle = k; construire(p); } else rafraichir(p);
  });
  ecouter('pochoirs:change', (r) => { dernier = r; majInfos(); });
  return { id: 'fabrication', titre: 'Fabrication', court: 'Fabric.', icone: 'outil', zone: 'gauche', corps };
}
