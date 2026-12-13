/* Dialogue « Paramètres » : apparence, réglages (curseurs, bulles), disposition des fenêtres, nouveaux projets,
   données de l'appareil. Ces choix concernent l'appli sur cet appareil, pas le projet. */
import { h, fmtNombre } from '../noyau/utils.js';
import { APP } from '../config.js';
import { BOITES, MATERIAUX } from '../noyau/prereglages.js';
import * as parametres from '../ui/parametres.js';
import * as theme from '../ui/theme.js';
import * as miseEnPage from '../ui/mise-en-page.js';
import { icone } from '../ui/icones.js';
import { boutonAide } from '../ui/champs.js';
import { toast } from '../ui/toast.js';

let dlg = null;

function segment(options, actuelle, fn, libelle) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': libelle }, options.map(([v, t]) => h('button', {
    type: 'button', 'aria-pressed': String(v === actuelle), onclick: () => { fn(v); remplir(); },
  }, t)));
}
function caseParam(libelle, cle, aide) {
  const p = parametres.lire();
  const input = h('input', { type: 'checkbox', checked: p[cle] });
  input.addEventListener('change', () => parametres.regler(cle, input.checked));
  return h('div', { class: 'case-ligne' }, h('label', { class: 'case' }, input, libelle), boutonAide(aide, libelle));
}
function liste(libelle, cle, options, aide) {
  const p = parametres.lire(), v = cle.startsWith('nouveau.') ? p.nouveau[cle.slice(8)] : p[cle];
  const sel = h('select', { class: 'champ', 'aria-label': libelle }, options.map(([o, t]) => h('option', { value: o, selected: o === v }, t)));
  sel.addEventListener('change', () => parametres.regler(cle, sel.value));
  return h('div', { class: 'ligne-choix' }, h('span', { class: 'avec-aide' }, h('span', { class: 'etiquette' }, libelle), boutonAide(aide, libelle)), sel);
}

async function espace() {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e) return 'inconnu';
    return `${fmtNombre((e.usage || 0) / 1e6, 1)} Mo utilisés${e.quota ? ` sur ${fmtNombre(e.quota / 1e9, 1)} Go disponibles` : ''}`;
  } catch { return 'inconnu'; }
}

function remplir() {
  const p = parametres.lire();
  const infoEspace = h('span', { class: 'muet petit' }, '…');
  espace().then((t) => { infoEspace.textContent = 'Espace : ' + t; });
  const pc = miseEnPage.modeActuel() === 'pc';
  dlg.replaceChildren(h('div', { class: 'dialogue-corps' },
    h('div', { class: 'dialogue-tete' }, h('h2', {}, 'Paramètres'), h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Fermer', html: icone('fermer'), onclick: () => dlg.close() })),
    h('div', { class: 'dialogue-defile' },
      h('section', { class: 'param' }, h('h3', {}, 'Apparence'),
        h('span', { class: 'etiquette' }, 'Thème'),
        segment([['auto', 'Automatique'], ['clair', 'Clair'], ['sombre', 'Sombre']], theme.themeActuel(), (v) => theme.choisir(v), 'Thème'),
        h('span', { class: 'etiquette' }, 'Couleur des boutons et repères'),
        h('div', { class: 'pastilles', role: 'group', 'aria-label': 'Couleur d\'accent' }, Object.entries(parametres.ACCENTS).map(([id, a]) => h('button', {
          type: 'button', class: 'pastille-choix', title: a.nom, 'aria-label': a.nom, 'aria-pressed': String(p.accent === id),
          style: `background:${a.clair}`, onclick: () => { parametres.regler('accent', id); remplir(); },
        }))),
        h('span', { class: 'etiquette' }, 'Taille du texte'),
        segment(parametres.TAILLES_TEXTE, p.texte, (v) => parametres.regler('texte', v), 'Taille du texte'),
        caseParam('Animations (LED RGB, tiroirs)', 'animations', 'Décoché : rien ne bouge tout seul à l\'écran (plus calme, et plus économe sur un vieux téléphone).')),
      h('section', { class: 'param' }, h('h3', {}, 'Réglages'),
        caseParam('Curseurs sous les valeurs', 'curseurs', 'Un curseur sous chaque valeur, pour la faire glisser. La case reste là pour taper un nombre exact.'),
        caseParam('Bulles d\'aide (bouton « i »)', 'bulles', 'Un petit « i » à côté des réglages : il explique à quoi ils servent.'),
        h('p', { class: 'aide' }, 'Chaîne à droite de deux ou trois valeurs (largeur, hauteur, profondeur) : liées, elles bougent ensemble et la forme est gardée.')),
      h('section', { class: 'param' }, h('h3', {}, 'Fenêtres'),
        pc ? h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', html: icone('ecran', 18) + ' Rendu dans une autre fenêtre', onclick: () => { dlg.close(); miseEnPage.ouvrirRendu(); } }),
          h('button', { class: 'btn', type: 'button', html: icone('tourner', 18) + ' Remettre les panneaux en place', onclick: () => { miseEnPage.reinitialiserDisposition(); toast('Disposition remise à zéro'); } }))
          : h('p', { class: 'aide' }, 'Sur un écran de PC, les panneaux se détachent, se déplacent et s\'élargissent, et le rendu peut partir sur un deuxième écran.'),
        h('p', { class: 'aide' }, 'Dans l\'en-tête de chaque panneau : détacher (il flotte au-dessus du rendu, on le déplace par son titre et on l\'agrandit par son coin), ouvrir dans une fenêtre (pour un 2ᵉ écran), changer de côté. Le bord entre une colonne et le rendu se tire pour l\'élargir.')),
      h('section', { class: 'param' }, h('h3', {}, 'Nouveaux projets'),
        liste('Lampe de départ', 'nouveau.boite', [['', 'Pyramide de référence (par défaut)'], ...Object.entries(BOITES).filter(([id]) => id !== 'pyramide').map(([id, b]) => [id, b.nom])], 'La lampe d\'un nouveau projet.'),
        liste('Matériau de départ', 'nouveau.materiau', [['', 'MDF 3 mm (par défaut)'], ...Object.entries(MATERIAUX).filter(([id]) => id !== 'mdf3').map(([id, m]) => [id, m.nom])], 'Le matériau d\'un nouveau projet.')),
      h('section', { class: 'param' }, h('h3', {}, 'Données'),
        infoEspace,
        h('p', { class: 'aide' }, 'Projets, images et modèles restent dans ce navigateur. Pour les sauvegarder ou les passer sur un autre appareil : Bibliothèque → Tout sauvegarder.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', html: icone('livres', 18) + ' Bibliothèque', onclick: () => { dlg.close(); window.dispatchEvent(new CustomEvent('ombre:bibliotheque')); } }),
          h('button', { class: 'btn danger', type: 'button', onclick: () => { parametres.reinitialiser(); remplir(); toast('Paramètres remis par défaut'); } }, 'Paramètres par défaut'))),
      h('p', { class: 'aide' }, `${APP.nom} ${APP.version} · fonctionne hors ligne · rien ne quitte cet appareil.`))));
}

export function ouvrirParametres() {
  if (!dlg) {
    dlg = h('dialog', { class: 'dialogue large', 'aria-label': 'Paramètres' });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
  }
  remplir();
  dlg.showModal();
}
