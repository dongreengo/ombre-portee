/* Panneau « LED » : préréglage, taille de la zone qui éclaire, position, couleur. */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import { LEDS } from '../noyau/prereglages.js';
import { appliquerPrereglageLed } from '../noyau/modele.js';
import { creerLiaisons, champ, calcule, choix, couleur, groupe } from '../ui/champs.js';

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
    groupe('Couleur', couleur(L, { libelle: 'Couleur de la lumière', chemin: 'led.couleur' })));
    L.rafraichir(p);
  }
  ecouter('projet:change', (p) => { const k = p.boite.type === 'applique'; if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p); });
  return { id: 'led', titre: 'LED', icone: 'led', zone: 'gauche', corps };
}
