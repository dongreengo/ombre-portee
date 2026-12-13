/* Panneau « Image » : l'image voulue sur le mur (import, exemples), son placement, le noir et blanc. */
import { h, fmtNombre } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import * as images from '../noyau/images.js';
import { EXEMPLES, creerExemple } from '../image/exemples.js';
import { ajuster } from '../geometrie/pochoir.js';
import { boite } from '../geometrie/polygone.js';
import { creerLiaisons, champ, calcule, caseACocher, segmente, groupe } from '../ui/champs.js';
import { icone } from '../ui/icones.js';
import { toast } from '../ui/toast.js';
import { ouvrirRetouche } from './retouche.js';
import { ouvrirBibliotheque } from './bibliotheque.js';

let scene = null, calcul = null;
ecouter('scene:change', (s) => { scene = s; });

/* Zone éclairée par les pochoirs (union des zones des panneaux découpés), sur la feuille mur + plafond. */
function zoneEclairee(s, id) {
  const zs = (s?.panneaux || []).filter((P) => P.role === 'pochoir' && (!id || P.id === id)).flatMap((P) => P.zones.flatMap((z) => z.poly));
  return zs.length ? boite(zs) : null;
}

/* Place l'image continue : couvrir ou contenir la zone éclairée. */
function placer(p, mode) {
  const s = p.image.source, b = zoneEclairee(scene);
  if (!s || !b) return;
  const r = ajuster(b, s.l / s.h, mode);
  p.image.x = Math.round(r.x0 + r.l / 2); p.image.y = Math.round(r.y0 + r.h / 2); p.image.largeur = Math.round(r.l);
}

/* Demande un fichier image, l'enregistre sur l'appareil, renvoie sa référence (ou null). */
function choisirFichier() {
  return new Promise((ok) => {
    const f = h('input', { type: 'file', accept: 'image/*', hidden: true });
    f.addEventListener('change', async () => {
      const fichier = f.files[0];
      f.remove();
      if (!fichier) { ok(null); return; }
      try { ok(await images.ajouter(fichier, fichier.name)); }
      catch (e) { toast(e.message); ok(null); }
    });
    document.body.append(f);
    f.click();
  });
}

async function choisirExemple(id) {
  try { return await images.ajouter(await creerExemple(id), EXEMPLES[id] + '.png'); }
  catch (e) { toast(e.message); return null; }
}

/* Aperçu d'une image : vignette + nom + taille. */
function apercu(ref) {
  const img = h('img', { alt: '', class: 'vignette' });
  if (ref) images.vignette(ref.id).then((u) => { if (u) img.src = u; else img.replaceWith(h('div', { class: 'vignette manquante', title: 'Image absente de cet appareil' }, '?')); });
  return h('div', { class: 'apercu-image' }, ref ? img : h('div', { class: 'vignette vide', html: icone('image', 22) }),
    h('div', { class: 'apercu-texte' },
      h('b', {}, ref ? ref.nom : 'Aucune image'),
      h('span', { class: 'muet petit' }, ref ? `${ref.l} × ${ref.h} px` : 'Clair = lumière, foncé = ombre')));
}

/* Boutons « Choisir… », « Mes images » et « Exemple ». quand(ref) reçoit l'image choisie.
   ref : l'image en place (pour la retoucher ou la garder). */
function boutonsChoix(quand, ref) {
  const sel = h('select', { class: 'champ', 'aria-label': 'Image d\'exemple' },
    h('option', { value: '' }, 'Exemple…'), ...Object.entries(EXEMPLES).map(([id, nom]) => h('option', { value: id }, nom)));
  sel.addEventListener('change', async () => { const id = sel.value; sel.value = ''; if (id) { const r = await choisirExemple(id); if (r) quand(r); } });
  return h('div', { class: 'choix-image' },
    h('button', { class: 'btn', type: 'button', html: icone('image', 18) + ' Choisir une image…', onclick: async () => { const r = await choisirFichier(); if (r) quand(r); } }),
    h('button', { class: 'btn', type: 'button', html: icone('livres', 18) + ' Mes images', title: 'Choisir parmi les images gardées sur cet appareil', onclick: () => ouvrirBibliotheque({ choisir: quand }) }),
    sel,
    ref ? h('div', { class: 'actions' },
      h('button', { class: 'btn petit', type: 'button', html: icone('pinceau', 16) + ' Retoucher', title: 'Recadrer, régler le contraste, effacer un fond, peindre… (l\'originale est gardée)', onclick: () => ouvrirRetouche(ref, quand) }),
      h('button', { class: 'btn petit', type: 'button', html: icone('etoile', 16) + ' Garder', title: 'Garder cette image dans Mes images (Bibliothèque)', onclick: async () => { await images.garder(ref.id, true); toast('Image gardée dans Mes images'); } })) : null);
}

export function panneauImage() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  let cle = null, L = null;
  const seuilAuto = h('span', { class: 'muet petit' });

  function construire(p) {
    L = creerLiaisons();
    const im = p.image;
    const blocs = [
      groupe(null,
        segmente(L, { libelle: 'Mode', chemin: 'image.mode', options: [['continue', 'Une image pour tout'], ['panneau', 'Une par panneau']] })),
    ];
    if (im.mode === 'continue') {
      blocs.push(groupe(null,
        apercu(im.source),
        boutonsChoix((ref) => projet.modifier('Choisir l\'image', (q) => { q.image.source = ref; placer(q, 'couvrir'); }), im.source),
        im.source ? h('button', { class: 'btn danger petit', type: 'button', onclick: () => projet.modifier('Retirer l\'image', (q) => { q.image.source = null; }) }, 'Retirer l\'image') : null));
      if (im.source) {
        blocs.push(groupe('Place sur le mur',
          champ(L, { libelle: 'Centre : vers la droite', chemin: 'image.x', min: -1e5, max: 1e5, pas: 10, dec: 0 }),
          champ(L, { libelle: 'Centre : hauteur', chemin: 'image.y', min: -1e5, max: 1e5, pas: 10, dec: 0, titre: 'Par rapport à la hauteur de la LED (0 = en face de la LED). Au-dessus du plafond : sur le plafond déplié.' }),
          champ(L, { libelle: 'Largeur', chemin: 'image.largeur', min: 10, max: 1e5, pas: 10, dec: 0 }),
          calcule(L, { libelle: 'Hauteur', valeur: (q) => (q.image.source ? q.image.largeur * q.image.source.h / q.image.source.l : NaN), dec: 0 }),
          h('div', { class: 'actions' },
            h('button', { class: 'btn petit', type: 'button', title: 'L\'image remplit toute la zone éclairée (des bords peuvent être coupés)', onclick: () => projet.modifier('Couvrir la zone éclairée', (q) => placer(q, 'couvrir')) }, 'Couvrir la zone'),
            h('button', { class: 'btn petit', type: 'button', title: 'Toute l\'image tient dans la zone éclairée', onclick: () => projet.modifier('Faire tenir l\'image', (q) => placer(q, 'contenir')) }, 'Tout faire tenir')),
          caseACocher(L, { libelle: 'Retourner l\'image (miroir gauche ↔ droite)', chemin: 'image.miroir' }),
          h('p', { class: 'aide' }, 'Mesures sur le mur, en mm, depuis le point en face de la LED. Le miroir des pochoirs est déjà géré : l\'image apparaît sur le mur dans le bon sens.')));
      }
    } else {
      const panneaux = (scene?.panneaux || []).filter((P) => P.role === 'pochoir');
      blocs.push(groupe('Images des panneaux',
        ...panneaux.map((P) => {
          const pp = im.parPanneau[P.id] || { source: null, ajustement: 'couvrir' };
          const fixer = (fn, lib) => projet.modifier(lib, (q) => { const v = q.image.parPanneau[P.id] || (q.image.parPanneau[P.id] = { source: null, ajustement: 'couvrir' }); fn(v); });
          return h('div', { class: 'carte-libre' },
            h('div', { class: 'carte-libre-tete' }, h('span', { class: 'pastille', style: `background:${P.couleur}` }), h('b', { style: 'flex:1' }, P.nom),
              pp.source ? h('button', { class: 'btn-ico petit', type: 'button', title: 'Retirer l\'image', 'aria-label': `Retirer l'image de ${P.nom}`, html: icone('corbeille', 18), onclick: () => fixer((v) => { v.source = null; }, 'Retirer l\'image du panneau') }) : null),
            apercu(pp.source),
            boutonsChoix((ref) => fixer((v) => { v.source = ref; }, `Image du panneau ${P.nom}`), pp.source),
            pp.source ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Ajustement' },
              ...[['couvrir', 'Couvrir la zone'], ['contenir', 'Tout faire tenir']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(pp.ajustement === v), onclick: () => fixer((x) => { x.ajustement = v; }, 'Ajustement de l\'image') }, t))) : null);
        }),
        h('p', { class: 'aide' }, 'Chaque image est ajustée automatiquement à la zone éclairée par son panneau.')));
    }
    blocs.push(groupe('Noir et blanc',
      caseACocher(L, { libelle: 'Seuil automatique', chemin: 'image.seuilAuto' }),
      im.seuilAuto ? h('div', { class: 'ligne calcule' }, h('span', { class: 'etiquette-ligne' }, 'Seuil trouvé'), seuilAuto, h('span', { class: 'unite' }, '/ 255'))
        : champ(L, { libelle: 'Seuil', chemin: 'image.seuil', unite: '/ 255', min: 0, max: 255, pas: 5, dec: 0, titre: 'Plus il est haut, moins la lumière passe' }),
      champ(L, { libelle: 'Lissage', chemin: 'image.lissage', unite: 'px', min: 0, max: 20, pas: 0.5, titre: 'Adoucit les contours et enlève le grain de l\'image' }),
      caseACocher(L, { libelle: 'Inverser (le noir devient la lumière)', chemin: 'image.inverser' }),
      segmente(L, { libelle: 'Autour de l\'image', titre: 'Autour de l\'image', chemin: 'image.horsImage', options: [['ombre', 'Ombre'], ['lumiere', 'Lumière']] }),
      h('p', { class: 'aide' }, 'Clair : la lumière passe (trou dans le pochoir). Foncé : ombre (matière).')));
    corps.replaceChildren(...blocs);
    L.rafraichir(p);
    majSeuil(p);
  }

  function majSeuil(p) {
    const id = p.image.mode === 'continue' ? p.image.source?.id : null;
    const v = calcul?.seuils && (id ? calcul.seuils[id] : Object.values(calcul.seuils)[0]);
    seuilAuto.textContent = Number.isFinite(v) ? fmtNombre(v, 0) : '—';
  }

  const cleDe = (p) => {
    const im = p.image;
    const pan = (scene?.panneaux || []).filter((P) => P.role === 'pochoir').map((P) => P.id + ':' + P.nom).join(',');
    return [im.mode, im.seuilAuto, im.source?.id || '', im.mode === 'panneau' ? pan + '|' + JSON.stringify(im.parPanneau) : ''].join('|');
  };
  const maj = (p) => { const k = cleDe(p); if (k !== cle) { cle = k; construire(p); } else L.rafraichir(p); };
  ecouter('projet:change', maj);
  ecouter('scene:change', () => { const p = projet.courant(); if (p) maj(p); });
  ecouter('pochoirs:change', (r) => { calcul = r; const p = projet.courant(); if (p) majSeuil(p); });

  return { id: 'image', titre: 'Image', icone: 'image', zone: 'gauche', corps };
}
