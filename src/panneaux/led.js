/* Panneau « LED » : préréglage, taille de la zone qui éclaire, position, couleur. */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import { LEDS } from '../noyau/prereglages.js';
import { appliquerPrereglageLed } from '../noyau/modele.js';
import { creerLiaisons, champ, calcule, choix, couleur, segmente, groupe, boutonAide } from '../ui/champs.js';
import * as projet from '../noyau/projet.js';
import { TEINTES, PALETTE_RGB } from '../noyau/couleur-led.js';
import { icone } from '../ui/icones.js';

export function panneauLed() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null;
  function construire(p) {
    L = creerLiaisons();
    const app = p.boite.type === 'applique';
    const position = app ? groupe('Position (applique)',
      champ(L, { libelle: 'Hauteur au-dessus du fond', chemin: 'led.z', min: 1, max: 1000, versChamp: (z) => -z, depuisChamp: (v) => -v, titre: 'Du fond (contre le mur) au point lumineux de la LED' }),
      champ(L, { libelle: 'Décalage X (vers la droite)', chemin: 'led.x', min: -500, max: 500 }),
      champ(L, { libelle: 'Décalage Y (vers le haut)', chemin: 'led.y', min: -500, max: 500 }),
      calcule(L, { libelle: 'Dépasse du bord libre de', valeur: (q) => -q.led.z - q.boite.profondeur }),
      h('p', { class: 'aide' }, 'La LED est au bout d\'une tige plantée dans le fond, tournée vers le fond. Plus elle dépasse du bord des côtés, plus la silhouette est grande sur le mur ; si elle reste dans le cadre, l\'ombre des côtés est plus courte et plus serrée. Si près du mur, la lumière baisse vite en s\'éloignant du cadre : les pointes de la silhouette sont moins éclairées que le centre (vue 3D, simulation fidèle).'))
      : groupe('Position dans la boîte',
        champ(L, { libelle: 'X (vers la droite)', chemin: 'led.x', min: -2000, max: 2000 }),
        champ(L, { libelle: 'Y (vers le haut)', chemin: 'led.y', min: -2000, max: 2000 }),
        champ(L, { libelle: 'Z (depuis le fond, vers le mur)', chemin: 'led.z', min: -2000, max: 2000 }),
        h('p', { class: 'aide' }, 'Origine au centre du fond de la boîte.'));
    corps.replaceChildren(
    groupe(null,
      choix(L, { libelle: 'Préréglage de LED', chemin: 'led.prereglage', options: [['', '— personnalisée —'], ...Object.entries(LEDS).map(([id, x]) => [id, x.nom])], appliquer: (q, v) => appliquerPrereglageLed(q, v) }),
      champ(L, { libelle: 'Taille de la zone qui éclaire', chemin: 'led.taille', min: 0, max: 50, pas: 0.1, dec: 2, apres: (q) => { if (LEDS[q.led.prereglage]?.taille !== q.led.taille) q.led.prereglage = ''; } }),
      h('p', { class: 'aide' }, 'Plus la LED est petite, plus l\'ombre est nette. Pas de diffuseur ni de lentille.')),
    position,
    groupeCouleur(L, p));
    L.rafraichir(p);
  }
  ecouter('projet:change', (p) => { const k = [p.boite.type === 'applique', p.led.mode, p.led.couleurs.join()].join('|'); if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p); });
  return { id: 'led', titre: 'LED', icone: 'led', zone: 'gauche', corps };
}

/* Couleur : fixe (pastilles + nuancier), cycle de couleurs (LED RGB) ou arc-en-ciel. Pour voir le rendu :
   les pochoirs ne changent pas. */
function groupeCouleur(L, p) {
  const led = p.led;
  const pastilles = h('div', { class: 'pastilles', role: 'group', 'aria-label': 'Couleurs prêtes' }, TEINTES.map(([c, nom]) => h('button', {
    type: 'button', class: 'pastille-choix petite', title: nom, 'aria-label': nom, 'aria-pressed': String(led.mode === 'fixe' && led.couleur.toLowerCase() === c), style: `background:${c}`,
    onclick: () => projet.modifier('Couleur de la LED', (q) => { q.led.couleur = c; q.led.mode = 'fixe'; }),
  })));
  L.maj.push((q) => [...pastilles.children].forEach((b, i) => b.setAttribute('aria-pressed', String(q.led.mode === 'fixe' && String(q.led.couleur).toLowerCase() === TEINTES[i][0]))));
  const blocs = [
    segmente(L, { libelle: 'Mode de couleur', titre: 'Mode', chemin: 'led.mode', options: [['fixe', 'Fixe'], ['cycle', 'LED RGB'], ['arcenciel', 'Arc-en-ciel']] }),
  ];
  if (led.mode === 'fixe') blocs.push(pastilles, couleur(L, { libelle: 'Couleur de la lumière', chemin: 'led.couleur' }));
  if (led.mode === 'cycle') {
    const fixer = (fn, lib) => projet.modifier(lib, (q) => { fn(q.led.couleurs); if (!q.led.couleurs.length) q.led.couleurs.push(...PALETTE_RGB); });
    const ajout = h('input', { type: 'color', value: '#ffffff', 'aria-label': 'Ajouter une couleur', title: 'Ajouter une couleur', class: 'ajout-couleur' });
    ajout.addEventListener('change', () => fixer((l) => l.push(ajout.value), 'Ajouter une couleur'));
    blocs.push(h('div', { class: 'ligne-choix' }, h('span', { class: 'avec-aide' }, h('span', { class: 'etiquette' }, 'Couleurs enchaînées'), boutonAide('Couleurs que la LED RGB enchaîne, dans l\'ordre. Clique une couleur pour la retirer, + pour en ajouter.', 'Couleurs enchaînées')),
      h('div', { class: 'pastilles' },
        ...led.couleurs.map((c, i) => h('button', { type: 'button', class: 'pastille-choix petite', title: 'Retirer cette couleur', 'aria-label': `Retirer la couleur ${i + 1}`, style: `background:${c}`, onclick: () => fixer((l) => l.splice(i, 1), 'Retirer une couleur') })),
        h('label', { class: 'pastille-choix petite pastille-plus', title: 'Ajouter une couleur', html: icone('plus', 16) }, ajout))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn petit', type: 'button', onclick: () => fixer((l) => l.splice(0, l.length, ...PALETTE_RGB), 'Couleurs RGB') }, 'Arc-en-ciel en 6 couleurs'),
        h('button', { class: 'btn petit', type: 'button', onclick: () => fixer((l) => l.splice(0, l.length, '#ff3b30', '#34c759', '#0a84ff'), 'Couleurs RGB') }, 'Rouge, vert, bleu'),
        h('button', { class: 'btn petit', type: 'button', onclick: () => fixer((l) => l.splice(0, l.length, '#ff9500', '#ff2d92', '#bf5af2'), 'Couleurs RGB') }, 'Coucher de soleil')));
  }
  if (led.mode !== 'fixe') blocs.push(champ(L, { libelle: 'Durée d\'un tour', chemin: 'led.vitesse', unite: 's', min: 0.5, max: 120, pas: 0.5, curseur: [1, 30] }),
    h('p', { class: 'aide' }, 'Seulement pour voir le rendu (mur et 3D) : les pochoirs sont les mêmes quelle que soit la couleur. Si les animations sont coupées (Paramètres), la couleur reste figée.'));
  return groupe('Couleur', ...blocs);
}