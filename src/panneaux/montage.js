/* Panneau « Montage » : assemblage des panneaux (créneaux, biseaux ou bords droits), trait laser (kerf),
   fond équipé (accès, support de LED, câble, interrupteur), notice de montage. Ces réglages ne changent pas
   les pochoirs : seul l'assemblage est recalculé, tout de suite. */
import { h, fmtNombre } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { creerLiaisons, champ, caseACocher, segmente, groupe } from '../ui/champs.js';
import { icone } from '../ui/icones.js';
import { exporter } from './export.js';

const f1 = (n, d = 1) => fmtNombre(n, d);
const AIDE_JOINT = {
  creneaux: 'Créneaux : les panneaux s\'emboîtent comme des doigts croisés, puis se collent. Quand l\'angle entre deux panneaux n\'est pas droit, les créneaux dépassent un peu : on les ponce à ras.',
  biseau: 'Biseaux : chaque pièce est découpée à la taille de sa face extérieure, puis son chant est poncé (ou scié) en biais jusqu\'au trait intérieur. Angles indiqués par arête dans la notice.',
  droit: 'Bords droits : pièces à la taille intérieure, à coller bord à bord (carton, prototype) ou à tenir par un cadre.',
};
const AIDE_ACCES = {
  colle: 'Tout est collé : la LED est posée avant de fermer la boîte.',
  couvercle: 'Fond amovible : ses créneaux ont 0,15 mm de jeu en plus ; on l\'emboîte sans colle pour accéder à la LED.',
  trappe: 'Trappe : une ouverture dans le fond, fermée par une plaque vissée (4 vis de 2 mm) qui porte le support de LED.',
};
const cle = (p, s) => [p.boite.type === 'applique', p.assemblage.fixation, p.assemblage.joint, p.assemblage.acces, p.assemblage.interrupteur, p.assemblage.support, s?.panneaux.some((P) => P.role === 'fond')].join('|');

export function panneauMontage() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let k = null, L = null, asm = null, scene = null;
  const infoAretes = h('p', { class: 'aide' }), infoSupport = h('p', { class: 'aide' });

  function majInfos() {
    const a = asm, p = projet.courant();
    if (!a) { infoAretes.textContent = ''; infoSupport.textContent = ''; return; }
    const ar = a.aretes;
    if (!ar.length) infoAretes.textContent = 'Pas d\'arête commune entre les panneaux (panneau plat ou libre).';
    else {
      const angles = ar.map((x) => x.angle), amin = Math.min(...angles), amax = Math.max(...angles);
      const plage = (x, y, d = 1) => (Math.abs(x - y) < 0.05 ? f1(x, d) : `${f1(x, d)} à ${f1(y, d)}`);
      let t = `${ar.length} arêtes, angles entre panneaux : ${plage(amin, amax)}°.`;
      const cr = ar.filter((x) => x.joint === 'creneaux');
      if (p.assemblage.joint === 'creneaux' && cr.length) {
        const ns = cr.map((x) => x.n), dep = Math.max(...cr.map((x) => x.depasse));
        t += ` ${plage(Math.min(...ns), Math.max(...ns), 0)} segments par arête (créneaux de ${plage(Math.min(...cr.map((x) => x.largeur)), Math.max(...cr.map((x) => x.largeur)))} mm).`;
        if (dep > 0.05) t += ` Les créneaux dépassent jusqu'à ${f1(dep, 1)} mm (à poncer).`;
      }
      const bi = ar.filter((x) => x.joint === 'biseau');
      if (bi.length) t += ` Biseaux : coupe inclinée de ${plage(Math.min(...bi.map((x) => x.biseau)), Math.max(...bi.map((x) => x.biseau)))}° par rapport à la verticale, arête intérieure en retrait de ${plage(Math.min(...bi.map((x) => x.retrait)), Math.max(...bi.map((x) => x.retrait)), 2)} mm.`;
      infoAretes.textContent = t;
    }
    const sp = a.fond?.support;
    infoSupport.textContent = !a.fond ? '' : sp?.type === 'tige' ? `Tige : Ø ${f1(a.fond.tige?.d || 0, 1)} mm, ${f1(a.fond.tige?.longueur || 0, 1)} mm de long (fond compris). LED à ${f1(a.fond.zLed, 1)} mm du fond.${a.fond.fixations?.length ? ` ${a.fond.fixations.length} trou${a.fond.fixations.length > 1 ? 's' : ''} de suspension${a.fond.fixations.length === 2 ? `, entraxe ${f1(Math.abs(a.fond.fixations[1][0] - a.fond.fixations[0][0]), 1)} mm` : ''}.` : ''}`
      : !sp || sp.type === 'aucun' ? 'Pas de support : la LED se colle au repère gravé.'
      : sp.type === 'croix' ? `Support en croix : 2 plaques de ${f1(sp.largeur, 0)} × ${f1(sp.hauteur, 1)} mm, emboîtées à mi-hauteur, tenons dans ${a.fond.trappe ? 'la trappe' : 'le fond'}. LED à ${f1(sp.zObtenu, 1)} mm du fond.`
        : `Support en cales : ${sp.n} carré${sp.n > 1 ? 's' : ''} de ${f1(sp.largeur, 0)} mm collé${sp.n > 1 ? 's' : ''} en pile. LED à ${f1(sp.zObtenu, 1)} mm du fond${Math.abs(sp.ecart) > 0.05 ? ` (${sp.ecart > 0 ? '+' : ''}${f1(sp.ecart, 1)} mm)` : ''}.`;
  }

  function construire(p) {
    L = creerLiaisons();
    const A = p.assemblage, aFond = scene ? scene.panneaux.some((P) => P.role === 'fond') : true;
    const blocs = [groupe('Assemblage des panneaux',
      segmente(L, { libelle: 'Assemblage', chemin: 'assemblage.joint', options: [['creneaux', 'Créneaux'], ['biseau', 'Biseaux'], ['droit', 'Bords droits']] }),
      ...(A.joint === 'creneaux' ? [
        champ(L, { libelle: 'Largeur des créneaux', chemin: 'assemblage.largeurCreneau', min: 3, max: 200, pas: 1, dec: 1, titre: 'Largeur visée : le nombre de créneaux de chaque arête en découle' }),
        champ(L, { libelle: 'Nombre imposé', chemin: 'assemblage.nombreCreneaux', unite: 'segm.', min: 0, max: 99, pas: 2, dec: 0, titre: '0 : selon la largeur. Sinon, nombre de segments par arête (impair : 3, 5, 7…)' }),
      ] : []),
      infoAretes,
      h('p', { class: 'aide' }, AIDE_JOINT[A.joint] || ''))];
    blocs.push(groupe('Trait laser',
      champ(L, { libelle: 'Kerf (largeur du trait)', chemin: 'assemblage.kerf', min: 0, max: 1, pas: 0.01, dec: 2 }),
      h('p', { class: 'aide' }, 'Le laser enlève un peu de matière : les contours sont agrandis et les trous réduits de la moitié du kerf, pour des créneaux bien serrés et des trous à la bonne taille. Pour le mesurer : découpe un carré de 20 mm et mesure-le (kerf = 20 − mesure). Souvent 0,1 à 0,2 mm.')));
    if (aFond && p.boite.type === 'applique') {
      blocs.push(groupe('Fond (contre le mur)',
        champ(L, { libelle: 'Diamètre de la tige', chemin: 'assemblage.tige', min: 0, max: 20, pas: 0.5, dec: 1, titre: 'Tube rigide qui porte la LED (les fils passent dedans). 0 : pas de trou' }),
        champ(L, { libelle: 'Hauteur de la puce', chemin: 'assemblage.hauteurPuce', min: 0, max: 50, pas: 0.1, dec: 2, titre: 'Du bout de la tige jusqu\'au point qui éclaire' }),
        caseACocher(L, { libelle: 'Trous de suspension (vis)', chemin: 'assemblage.fixation' }),
        infoSupport,
        h('p', { class: 'aide' }, 'Le fond est collé aux côtés. Les trous de suspension, en trou de serrure, s\'accrochent sur deux vis à tête. L\'interrupteur se met sur le câble.')));
    } else if (aFond) {
      blocs.push(groupe('Fond',
        h('div', { class: 'ligne-choix' }, h('span', { class: 'etiquette' }, 'Accès à la LED'),
          segmente(L, { libelle: 'Accès à la LED', chemin: 'assemblage.acces', options: [['colle', 'Collé'], ['couvercle', 'Amovible'], ['trappe', 'Trappe']] })),
        h('p', { class: 'aide' }, AIDE_ACCES[A.acces] || ''),
        caseACocher(L, { libelle: 'Support de LED', chemin: 'assemblage.support' }),
        ...(A.support ? [
          champ(L, { libelle: 'Largeur du support', chemin: 'assemblage.largeurSupport', min: 8, max: 100, pas: 1, dec: 0 }),
          champ(L, { libelle: 'Hauteur de la puce', chemin: 'assemblage.hauteurPuce', min: 0, max: 50, pas: 0.1, dec: 2, titre: 'Du dessous du circuit de la LED jusqu\'au point qui éclaire' }),
        ] : []),
        infoSupport,
        champ(L, { libelle: 'Passage de câble (Ø)', chemin: 'assemblage.cable', min: 0, max: 30, pas: 0.5, dec: 1, titre: '0 : pas de trou' }),
        h('div', { class: 'ligne-choix' }, h('span', { class: 'etiquette' }, 'Interrupteur'),
          segmente(L, { libelle: 'Interrupteur', chemin: 'assemblage.interrupteur', options: [['aucun', 'Aucun'], ['rond', 'Rond'], ['rect', 'Rectangle']] })),
        ...(A.interrupteur === 'rond' ? [champ(L, { libelle: 'Diamètre', chemin: 'assemblage.inter.d', min: 3, max: 40, pas: 0.5, dec: 1 })] : []),
        ...(A.interrupteur === 'rect' ? [
          champ(L, { libelle: 'Largeur', chemin: 'assemblage.inter.l', min: 3, max: 60, pas: 0.5, dec: 1 }),
          champ(L, { libelle: 'Hauteur', chemin: 'assemblage.inter.h', min: 3, max: 60, pas: 0.5, dec: 1 }),
        ] : []),
        h('p', { class: 'aide' }, 'Le support, le passage de câble et l\'interrupteur sont découpés dans le fond ; l\'interrupteur est placé à la première place libre.')));
    }
    blocs.push(groupe('Notice',
      h('button', { class: 'btn large', type: 'button', html: icone('imprimer', 18) + ' Notice de montage', onclick: () => exporter('notice') }),
      h('p', { class: 'aide' }, 'Pièces numérotées, lettres des arêtes (gravées sur les deux pièces qui se touchent), vue éclatée et étapes. Vue éclatée aussi dans la vue Boîte.')));
    corps.replaceChildren(...blocs);
    L.rafraichir(p);
    majInfos();
  }

  const maj = (p) => { const n = cle(p, scene); if (n !== k) { k = n; construire(p); } else { L.rafraichir(p); majInfos(); } };
  ecouter('projet:change', maj);
  ecouter('scene:change', (s) => { scene = s; maj(s.projet); });
  ecouter('pochoirs:change', (r) => { asm = r.assemblage; majInfos(); });
  return { id: 'montage', titre: 'Montage', icone: 'montage', zone: 'gauche', corps };
}
