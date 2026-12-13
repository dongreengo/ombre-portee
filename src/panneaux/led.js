/* Panneau « LED » : préréglage, taille de la zone qui éclaire, position, couleur. */
import { h } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import { LEDS } from '../noyau/prereglages.js';
import { appliquerPrereglageLed } from '../noyau/modele.js';
import { creerLiaisons, champ, choix, couleur, groupe } from '../ui/champs.js';

export function panneauLed() {
  const L = creerLiaisons();
  const corps = h('div', { style: 'display:grid;gap:12px' },
    groupe(null,
      choix(L, { libelle: 'Préréglage de LED', chemin: 'led.prereglage', options: [['', '— personnalisée —'], ...Object.entries(LEDS).map(([id, x]) => [id, x.nom])], appliquer: (q, v) => appliquerPrereglageLed(q, v) }),
      champ(L, { libelle: 'Taille de la zone qui éclaire', chemin: 'led.taille', min: 0, max: 50, pas: 0.1, dec: 2, apres: (q) => { if (LEDS[q.led.prereglage]?.taille !== q.led.taille) q.led.prereglage = ''; } }),
      h('p', { class: 'aide' }, 'Plus la LED est petite, plus l\'ombre est nette. Pas de diffuseur ni de lentille.')),
    groupe('Position dans la boîte',
      champ(L, { libelle: 'X (vers la droite)', chemin: 'led.x', min: -2000, max: 2000 }),
      champ(L, { libelle: 'Y (vers le haut)', chemin: 'led.y', min: -2000, max: 2000 }),
      champ(L, { libelle: 'Z (depuis le fond, vers le mur)', chemin: 'led.z', min: -2000, max: 2000 }),
      h('p', { class: 'aide' }, 'Origine au centre du fond de la boîte.')),
    groupe('Couleur', couleur(L, { libelle: 'Couleur de la lumière', chemin: 'led.couleur' })));
  ecouter('projet:change', (p) => L.rafraichir(p));
  return { id: 'led', titre: 'LED', icone: 'led', zone: 'gauche', corps };
}
