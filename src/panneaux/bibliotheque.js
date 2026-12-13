/* Bibliothèque : tous les travaux enregistrés sur l'appareil (avec une vignette du rendu), les modèles
   (préréglages et projets marqués « modèle »), « Mes images » (images gardées pour plus tard), et la
   sauvegarde complète (un seul fichier avec tous les projets et toutes les images).
   Remplace l'ancien dialogue « Projets » (même bouton, même nom de projet en haut). */
import { h, fmtDate, telecharger, differer } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import * as images from '../noyau/images.js';
import { BOITES } from '../noyau/prereglages.js';
import { appliquerPrereglageBoite } from '../noyau/modele.js';
import { rasterSimulation } from '../vues/rasters.js';
import { icone } from '../ui/icones.js';
import { toast } from '../ui/toast.js';
import { ouvrirRetouche } from './retouche.js';

let dlg = null, onglet = 'projets', recherche = '', tri = 'recent', choisir = null;

export function nomFichier(nom) {
  return (nom || 'projet').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'projet';
}
const TYPES = { pyramide: 'Pyramide', boite: 'Boîte', plat: 'Panneau plat', applique: 'Applique', libre: 'Panneaux libres' };
const octets = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1e3))} ko`);
const correspond = (txt) => !recherche || txt.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(recherche);
function trier(l, nom, date, cree) {
  const c = { recent: (a, b) => date(b) - date(a), nom: (a, b) => nom(a).localeCompare(nom(b), 'fr'), cree: (a, b) => (cree(b) || 0) - (cree(a) || 0) }[tri];
  return l.sort(c);
}

/* ---------- Vignettes : petite image du rendu, refaite quand le calcul change ---------- */
export function installerVignettes() {
  let dernier = null;
  const faire = differer(async () => {
    const p = projet.courant(), sim = dernier?.simulation;
    if (!p || !sim || projet.estMiroir()) return;
    try {
      const ra = rasterSimulation(sim, 'lumiere', p.led.couleur);
      if (!ra) return;
      const img = new Image();
      img.src = ra.url;
      await img.decode();
      const L = 240, H = 150, c = document.createElement('canvas');
      c.width = L; c.height = H;
      const x = c.getContext('2d');
      x.fillStyle = '#0e0c10'; x.fillRect(0, 0, L, H);
      // Cadre sur la partie éclairée (avec une marge), pour que la vignette montre le motif.
      let x0 = sim.l, y0 = sim.h, x1 = -1, y1 = -1;
      const e = sim.eclairement;
      if (e) for (let j = 0; j < sim.h; j++) for (let i = 0; i < sim.l; i++) if (e[j * sim.l + i] > 25) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = sim.l - 1; y1 = sim.h - 1; }
      let cl = (x1 - x0 + 1) * 1.15, ch = (y1 - y0 + 1) * 1.15;
      if (cl / ch > L / H) ch = cl * H / L; else cl = ch * L / H;
      const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, cx - cl / 2, cy - ch / 2, cl, ch, 0, 0, L, H);
      projet.enregistrerVignette(p.id, c.toDataURL('image/jpeg', 0.72));
    } catch (e) { console.warn('[vignette]', e); }
  }, 2500);
  ecouter('pochoirs:change', (c) => { dernier = c; faire(); });
}

/* ---------- Dialogue ---------- */
function fiche({ image, titre, lignes = [], actuel, boutons, etoile, titreEtoile, surClic }) {
  const vis = image ? h('img', { src: image, alt: '', loading: 'lazy' }) : h('div', { class: 'fiche-vide', html: icone('lampe', 28) });
  return h('li', { class: 'fiche', 'aria-current': String(!!actuel) },
    h('button', { class: 'fiche-image', type: 'button', title: surClic ? 'Ouvrir' : '', onclick: surClic, disabled: !surClic }, vis),
    etoile ? h('button', { class: 'fiche-etoile', type: 'button', 'aria-pressed': String(etoile.oui), title: titreEtoile, 'aria-label': titreEtoile, html: icone('etoile', 18), onclick: etoile.fn }) : null,
    h('div', { class: 'fiche-texte' }, h('b', { title: titre }, titre), ...lignes.map((l) => h('span', { class: 'muet petit' }, l))),
    h('div', { class: 'fiche-actions' }, boutons));
}

function ongletProjets(p) {
  const l = trier(projet.liste().filter((x) => correspond(x.nom)), (x) => x.nom, (x) => x.maj, (x) => x.cree);
  if (!l.length) return h('p', { class: 'aide' }, recherche ? 'Aucun projet ne correspond.' : 'Aucun projet enregistré.');
  return h('ul', { class: 'fiches' }, l.map((x) => {
    const r = projet.resume(x.id), ouvert = x.id === p.id;
    return fiche({
      image: projet.vignette(x.id), titre: x.nom, actuel: ouvert,
      lignes: [r ? `${TYPES[r.type] || ''}${r.surface === 'sol' ? ' · au sol' : ''}${r.image ? ' · ' + r.image : ''}` : '', `modifié ${fmtDate(x.maj)}`],
      etoile: { oui: !!x.modele, fn: () => { projet.marquerModele(x.id, !x.modele); remplir(); } }, titreEtoile: x.modele ? 'Ne plus en faire un modèle' : 'En faire un modèle (point de départ pour d\'autres)',
      surClic: ouvert ? null : () => { projet.ouvrir(x.id); dlg.close(); },
      boutons: [
        ouvert ? h('span', { class: 'petit muet' }, 'ouvert') : h('button', { class: 'btn petit', type: 'button', onclick: () => { projet.ouvrir(x.id); dlg.close(); } }, 'Ouvrir'),
        h('button', { class: 'btn-ico petit', type: 'button', title: 'Exporter ce projet (JSON, avec ses images)', 'aria-label': `Exporter ${x.nom}`, html: icone('telecharger', 18), onclick: async () => {
          if (!ouvert) projet.ouvrir(x.id);
          telecharger(nomFichier(x.nom) + '.ombre-portee.json', await projet.exporterJSON()); toast('Projet exporté'); if (!ouvert) remplir();
        } }),
        h('button', { class: 'btn-ico petit', type: 'button', title: 'Supprimer', 'aria-label': `Supprimer ${x.nom}`, html: icone('corbeille', 18),
          onclick: () => { if (confirm(`Supprimer définitivement le projet « ${x.nom} » de cet appareil ?\nPense à l'exporter avant si tu veux le garder.`)) { projet.supprimer(x.id); remplir(); } } }),
      ],
    });
  }));
}

function ongletModeles() {
  const integres = Object.entries(BOITES).filter(([, b]) => correspond(b.nom)).map(([id, b]) => fiche({
    titre: b.nom, lignes: ['préréglage de l\'appli'],
    surClic: () => partirDe(id),
    boutons: [h('button', { class: 'btn petit', type: 'button', onclick: () => partirDe(id) }, 'Nouveau projet')],
  }));
  const miens = trier(projet.liste().filter((x) => x.modele && correspond(x.nom)), (x) => x.nom, (x) => x.maj, (x) => x.cree).map((x) => fiche({
    image: projet.vignette(x.id), titre: x.nom, lignes: ['mon modèle', `modifié ${fmtDate(x.maj)}`],
    etoile: { oui: true, fn: () => { projet.marquerModele(x.id, false); remplir(); } }, titreEtoile: 'Ne plus en faire un modèle',
    surClic: () => { projet.depuisModele(x.id); dlg.close(); toast('Nouveau projet à partir du modèle'); },
    boutons: [h('button', { class: 'btn petit', type: 'button', onclick: () => { projet.depuisModele(x.id); dlg.close(); toast('Nouveau projet à partir du modèle'); } }, 'Nouveau à partir de ce modèle')],
  }));
  return h('div', { class: 'biblio-modeles' },
    h('div', { class: 'etiquette' }, 'Mes modèles'),
    miens.length ? h('ul', { class: 'fiches' }, miens) : h('p', { class: 'aide' }, 'Clique l\'étoile d\'un projet (onglet Projets) pour en faire un modèle : il servira de point de départ, sans être modifié.'),
    h('div', { class: 'etiquette' }, 'Lampes de départ'),
    h('ul', { class: 'fiches' }, integres));
}
function partirDe(id) {
  projet.nouveau();
  projet.modifier('Lampe de départ', (q) => appliquerPrereglageBoite(q, id));
  dlg.close();
  toast(`Nouveau projet : ${BOITES[id].nom}`);
}

async function ongletImages(p) {
  const zone = h('div', { class: 'biblio-images' }, h('p', { class: 'aide' }, 'Chargement…'));
  const ajout = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  ajout.addEventListener('change', async () => {
    let n = 0;
    for (const f of ajout.files) { try { const r = await images.ajouter(f, f.name); await images.garder(r.id, true); n++; } catch (e) { toast(e.message); } }
    if (n) { toast(`${n} image${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''} à Mes images`); remplir(); }
  });
  (async () => {
    const utilisees = new Set(projet.imagesDeTousLesProjets()), courantes = new Set([p.image?.source?.id, ...Object.values(p.image?.parPanneau || {}).map((v) => v?.source?.id)]);
    const l = trier((await images.liste()).filter((x) => (x.garder || utilisees.has(x.id)) && correspond(x.nom)), (x) => x.nom, (x) => x.date, (x) => x.date);
    const fiches = await Promise.all(l.map(async (x) => fiche({
      image: await images.vignette(x.id), titre: x.nom, actuel: courantes.has(x.id),
      lignes: [`${x.l} × ${x.h} px · ${octets(x.taille)}`, x.garder ? 'dans Mes images' : 'utilisée par un projet'],
      etoile: { oui: x.garder, fn: async () => { await images.garder(x.id, !x.garder); remplir(); } }, titreEtoile: x.garder ? 'Retirer de Mes images (elle sera effacée si aucun projet ne l\'utilise)' : 'Garder dans Mes images',
      surClic: () => utiliser(x),
      boutons: [
        h('button', { class: 'btn petit', type: 'button', onclick: () => utiliser(x) }, choisir ? 'Choisir' : 'Utiliser'),
        h('button', { class: 'btn-ico petit', type: 'button', title: 'Retoucher', 'aria-label': `Retoucher ${x.nom}`, html: icone('pinceau', 18), onclick: () => ouvrirRetouche(x, async (r) => { await images.garder(r.id, true); toast('Retouche gardée dans Mes images'); remplir(); }) }),
        utilisees.has(x.id) ? null : h('button', { class: 'btn-ico petit', type: 'button', title: 'Supprimer', 'aria-label': `Supprimer ${x.nom}`, html: icone('corbeille', 18),
          onclick: async () => { if (confirm(`Supprimer l'image « ${x.nom} » de cet appareil ?`)) { await images.supprimer(x.id); remplir(); } } }),
      ],
    })));
    zone.replaceChildren(
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', html: icone('plus', 18) + ' Ajouter des images…', onclick: () => ajout.click() }), ajout),
      fiches.length ? h('ul', { class: 'fiches' }, fiches) : h('p', { class: 'aide' }, recherche ? 'Aucune image ne correspond.' : 'Aucune image gardée. Ajoute ici les images que tu veux garder sous la main : elles restent même si aucun projet ne les utilise.'));
  })().catch((e) => { zone.replaceChildren(h('p', { class: 'aide' }, 'Images illisibles : ' + e.message)); });
  return zone;
}
function utiliser(x) {
  const ref = { id: x.id, nom: x.nom, l: x.l, h: x.h };
  if (choisir) { const f = choisir; dlg.close(); f(ref); return; }
  projet.modifier('Choisir l\'image', (q) => { q.image.mode = 'continue'; q.image.source = ref; });
  dlg.close();
  toast('Image utilisée pour le projet ouvert');
}

function remplir() {
  const p = projet.courant();
  const nom = h('input', { class: 'champ', value: p.nom, 'aria-label': 'Nom du projet', maxlength: 80 });
  nom.addEventListener('change', () => { projet.renommer(nom.value); remplir(); });
  const fichier = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fichier.addEventListener('change', async () => {
    const f = fichier.files[0];
    fichier.value = '';
    if (!f) return;
    try {
      const r = await projet.importerTout(await f.text());
      toast(r.nom ? `Projet importé : ${r.nom}` : `Sauvegarde restaurée : ${r.projets} projet${r.projets > 1 ? 's' : ''}, ${r.images} image${r.images > 1 ? 's' : ''}`);
      if (r.nom) dlg.close(); else remplir();
    } catch (e) { toast(e.message); }
  });
  const cherche = h('input', { class: 'champ', type: 'search', placeholder: 'Chercher…', value: recherche, 'aria-label': 'Chercher dans la bibliothèque' });
  cherche.addEventListener('input', differer(() => { recherche = cherche.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); majContenu(); }, 200));
  const triSel = h('select', { class: 'champ', 'aria-label': 'Trier' }, [['recent', 'Plus récents'], ['nom', 'Par nom'], ['cree', 'Date de création']].map(([v, t]) => h('option', { value: v, selected: v === tri }, t)));
  triSel.addEventListener('change', () => { tri = triSel.value; majContenu(); });
  const ONGLETS = [['projets', 'Projets'], ['modeles', 'Modèles'], ['images', 'Mes images']];
  const boutonsOnglets = ONGLETS.map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === onglet), onclick: () => { onglet = id; boutonsOnglets.forEach((b, i) => b.setAttribute('aria-pressed', String(ONGLETS[i][0] === id))); majContenu(); } }, t));
  const contenu = h('div', { class: 'biblio-contenu' });
  async function majContenu() {
    contenu.replaceChildren(onglet === 'projets' ? ongletProjets(p) : onglet === 'modeles' ? ongletModeles() : await ongletImages(p));
  }
  dlg.replaceChildren(h('div', { class: 'dialogue-corps' },
    h('div', { class: 'dialogue-tete' }, h('h2', {}, choisir ? 'Choisir une image' : 'Bibliothèque'), h('button', { class: 'btn-ico', type: 'button', 'aria-label': 'Fermer', html: icone('fermer'), onclick: () => dlg.close() })),
    choisir ? null : h('label', { class: 'etiquette' }, 'Nom du projet ouvert'), choisir ? null : nom,
    choisir ? null : h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', html: icone('plus', 18) + ' Nouveau', onclick: () => { projet.nouveau(); dlg.close(); toast('Nouveau projet'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('copier', 18) + ' Dupliquer', onclick: () => { projet.dupliquer(); dlg.close(); toast('Projet dupliqué'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('telecharger', 18) + ' Exporter (JSON)', title: 'Le projet ouvert et ses images, dans un fichier', onclick: async () => { telecharger(nomFichier(p.nom) + '.ombre-portee.json', await projet.exporterJSON()); toast('Fichier JSON exporté (avec les images)'); } }),
      h('button', { class: 'btn', type: 'button', html: icone('envoyer', 18) + ' Importer (JSON)', title: 'Un projet exporté ou une sauvegarde complète', onclick: () => fichier.click() }),
      fichier),
    h('div', { class: 'biblio-barre' },
      choisir ? null : h('div', { class: 'seg', role: 'group', 'aria-label': 'Rubrique' }, boutonsOnglets),
      h('span', { class: 'biblio-cherche', html: icone('chercher', 16) }, cherche), triSel),
    contenu,
    choisir ? null : h('div', { class: 'biblio-pied' },
      h('p', { class: 'aide' }, 'Tout est enregistré automatiquement dans ce navigateur. Fais de temps en temps une sauvegarde complète : un seul fichier avec tous tes projets et toutes tes images, à garder ou à passer sur un autre appareil.'),
      h('button', { class: 'btn', type: 'button', html: icone('telecharger', 18) + ' Tout sauvegarder', onclick: async () => {
        try { telecharger(`ombre-portee-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, await projet.exporterTout()); toast('Sauvegarde complète téléchargée'); }
        catch (e) { toast(e.message); }
      } }),
      h('button', { class: 'btn', type: 'button', html: icone('envoyer', 18) + ' Restaurer…', onclick: () => fichier.click() }))));
  majContenu();
}

/* options : { onglet: 'projets' | 'modeles' | 'images', choisir: fn(ref) pour choisir une image }. */
export function ouvrirBibliotheque(options = {}) {
  if (!dlg) {
    dlg = h('dialog', { class: 'dialogue large bibliotheque', 'aria-label': 'Bibliothèque' });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { choisir = null; });
    document.body.append(dlg);
  }
  choisir = options.choisir || null;
  onglet = choisir ? 'images' : options.onglet || onglet;
  remplir();
  if (!dlg.open) dlg.showModal();
}
export const ouvrirProjets = () => ouvrirBibliotheque({ onglet: 'projets' });
addEventListener('ombre:bibliotheque', () => ouvrirBibliotheque());
