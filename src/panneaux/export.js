/* Panneau « Export » : fichiers pour la découpe laser (SVG en mm, calques LightBurn), PNG, patron carton,
   notice de montage. Les pièces exportées sont complètes : créneaux, fond équipé, support, kerf compensé. */
import { h, fmtNombre, telecharger } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import * as projet from '../noyau/projet.js';
import { calculerScene } from '../geometrie/scene.js';
import { attendreResultat } from '../calcul/calculateur.js';
import { svgPanneau, planches, svgPlanche, longueurCoupe, CALQUES } from '../export/svg.js';
import { patronCarton } from '../export/patron.js';
import { noticeMontage } from '../export/notice.js';
import { pngPanneau } from '../export/png.js';
import { pngSimulation } from '../vues/rasters.js';
import { creerZip } from '../export/zip.js';
import { piecesAPlat, boiteDunBloc, stlBinaire } from '../export/stl.js';
import { nomFichier } from './projets.js';
import { creerLiaisons, champ, calcule, segmente, groupe, lies } from '../ui/champs.js';
import { icone } from '../ui/icones.js';
import { toast } from '../ui/toast.js';


/* Résultat à jour : on attend la fin du calcul si besoin. */
async function preparer() {
  const r = await attendreResultat();
  if (!r) { toast('Le calcul des pochoirs a échoué : vérifie les réglages.'); return null; }
  const p = r.projet, scene = calculerScene(p);
  const opts = { face: p.export.face, bord: p.boite.bord };
  const pieces = r.assemblage?.pieces || r.pochoirs;
  return { r, p, scene, opts, pieces, nom: nomFichier(p.nom) };
}

function nomPiece(po) {
  const n = nomFichier(po.nom) || po.id;
  return (po.numero ? String(po.numero).padStart(2, '0') + '-' : '') + n + (po.quantite > 1 ? `-x${po.quantite}` : '');
}

async function fichiersSvgPanneaux(x) {
  return x.pieces.map((po) => ({ nom: `panneaux/${nomPiece(po)}.svg`, contenu: svgPanneau(po, x.opts) }));
}
const rangement = (x) => planches(x.pieces, { plaque: x.p.export.plaque, espacement: x.p.export.espacement, face: x.opts.face });
function notice(x, pl = rangement(x)) {
  if (!x.r.assemblage) return null;
  return noticeMontage(x.scene, x.r.assemblage, { titre: x.p.nom, plaques: { nombre: pl.length, l: x.p.export.plaque.l, h: x.p.export.plaque.h } });
}
function fichiersPlanches(x, pl = rangement(x)) {
  return pl.map((p, i) => ({ nom: `planche-${i + 1}${p.trop ? '-hors-format' : ''}.svg`, contenu: svgPlanche(p, { ...x.opts, titre: `${x.p.nom} · plaque ${i + 1} / ${pl.length}` }) }));
}
async function fichiersPng(x) {
  const res = [];
  for (const po of x.pieces) res.push({ nom: `png/${nomPiece(po)}.png`, contenu: await pngPanneau(po, { face: x.opts.face, pxParMm: 10 }) });
  return res;
}

/* Fichiers STL (impression 3D) selon le mode choisi. */
function fichiersStl(x) {
  const ep = Math.max(0.4, +x.p.boite.epaisseur || 3), I = x.p.impression;
  if (I.mode === 'bloc') {
    if (x.p.boite.type === 'applique') throw new Error('la boîte d\'un bloc n\'est pas prévue pour l\'applique : choisis « Pièces à plat ».');
    const b = boiteDunBloc(x.scene, x.r, { ep, jeu: I.jeu });
    for (const a of b.alertes) toast(a);
    return [{ nom: 'stl/boite-d-un-bloc.stl', contenu: stlBinaire(b.boite, x.p.nom) },
      ...(b.fond ? [{ nom: 'stl/fond-bouchon.stl', contenu: stlBinaire(b.fond, x.p.nom + ' fond') }] : [])];
  }
  return piecesAPlat(x.r, { plateau: I.plateau, ep, espacement: Math.max(3, x.p.export.espacement) })
    .map((pl) => ({ nom: `stl/${pl.nom}.stl`, contenu: stlBinaire(pl.tris, x.p.nom + ' ' + pl.nom) }));
}

function lisezMoi(x) {
  const fab = x.p.fabrication, gravure = fab.mode === 'gravure';
  const lignes = [
    `${x.p.nom} — fichiers de découpe Ombre Portée`, '',
    'Unités : millimètres réels (ouvrir dans LightBurn : Fichier > Importer, taille conservée).',
    `Face posée vers le laser : face ${x.opts.face === 'interieure' ? 'INTÉRIEURE (dessin retourné)' : 'EXTÉRIEURE'} vers le haut.`,
    gravure ? 'Fabrication : acrylique peint, la peinture est gravée là où la lumière doit passer.' : 'Fabrication : découpe.', '',
    'Calques (couleurs LightBurn) :',
    `  ${CALQUES.gravure.couleur} noir  — ${CALQUES.gravure.nom} : gravure légère (nom du panneau, face, repère LED sur le fond)`,
    gravure
      ? `  ${CALQUES.peinture.couleur} vert  — ${CALQUES.peinture.nom} : remplissage, enlever la peinture (essayer d'abord sur une chute)`
      : `  ${CALQUES.interieur.couleur} bleu  — ${CALQUES.interieur.nom} : à couper en premier`,
    ...(!gravure && fab.epaisseurCorrection === 'biais' ? [`  ${CALQUES.biais.couleur} cyan  — ${CALQUES.biais.nom} : repère seulement, NE PAS COUPER (sortie désactivée dans LightBurn)`] : []),
    `  ${CALQUES.exterieur.couleur} rouge — ${CALQUES.exterieur.nom} : à couper en dernier`, '',
    'Dossiers :',
    '  planche-N.svg : les panneaux rangés sur la plaque (' + `${fmtNombre(x.p.export.plaque.l, 0)} × ${fmtNombre(x.p.export.plaque.h, 0)} mm)`,
    '  panneaux/     : un fichier par panneau',
    '  png/          : images à 10 px/mm (noir = matière, blanc = trou)',
    '  patron-carton.html : à imprimer à 100 % pour un prototype en carton',
    '  simulation.png : rendu prévu sur le mur (pénombre de la LED, épaisseur, couleur)',
    '  notice-montage.html : pièces numérotées, arêtes, vue éclatée et étapes',
    `  stl/          : impression 3D (${x.p.impression.mode === 'bloc' ? 'boîte d\'un bloc posée sur sa face avant + fond à part' : 'pièces à plat, face extérieure en haut, un fichier par plateau'}), en mm`, '',
    'À savoir :',
  ];
  const asm = x.r.assemblage;
  if (asm) {
    const A = asm.reglages;
    lignes.push(`  - assemblage : ${{ creneaux: 'créneaux', biseau: 'biseaux (pièces à la cote extérieure, chants à poncer en biais)', droit: 'bords droits' }[A.joint]} ; numéros et lettres d'arêtes gravés (calque noir) ;`);
    lignes.push(`  - trait laser (kerf) compensé : ${fmtNombre(A.kerf, 2)} mm (contours agrandis, trous réduits de ${fmtNombre(A.kerf / 2, 3)} mm) ;`);
    const q = asm.pieces.filter((pc) => pc.quantite > 1);
    if (q.length) lignes.push(`  - ${q.map((pc) => `${pc.nom} : ${pc.quantite} exemplaires, tous déjà sur les planches`).join(' ; ')} ;`);
  }
  if (!gravure) {
    lignes.push(`  - épaisseur ${fmtNombre(x.p.boite.epaisseur, 1)} mm : ${({ signaler: 'trous non corrigés (découpe droite)', elargir: 'trous élargis pour la découpe droite', biais: 'trous prévus pour une découpe en biais' })[fab.epaisseurCorrection] || ''} ;`);
    const ponts = x.r.pochoirs.reduce((s, po) => s + (po.stats.ponts || 0), 0);
    lignes.push(`  - ${ponts} pont${ponts > 1 ? 's' : ''} tiennent les îlots de matière (largeur ${fmtNombre(fab.largeurPont, 1)} mm).`);
    const ilots = x.r.pochoirs.filter((po) => po.stats.ilots).map((po) => `${po.nom} : ${po.stats.ilots}`);
    if (ilots.length) lignes.push('', 'ATTENTION, îlots sans pont (ils tomberont) : ' + ilots.join(', '));
  }
  return lignes.join('\r\n') + '\r\n';
}
function ouvrirHtml(html, nom) {
  // Appli Android : pas de nouvelle fenêtre, on enregistre le fichier (Téléchargements).
  if (window.OmbrePorteeAndroid) { telecharger(nom, html, 'text/html'); return null; }
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) telecharger(nom, html, 'text/html');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return w;
}
export async function exporter(type) {
  const x = await preparer();
  if (!x) return;
  try {
    if (type === 'tout') {
      const pl = rangement(x), nt = notice(x, pl);
      const f = [...fichiersPlanches(x, pl), ...await fichiersSvgPanneaux(x), ...await fichiersPng(x),
        { nom: 'patron-carton.html', contenu: patronCarton(x.scene, x.r.pochoirs, { titre: x.p.nom }) },
        ...(x.r.simulation ? [{ nom: 'simulation.png', contenu: await pngSimulation(x.r.simulation, x.p.led.couleur) }] : []),
        ...(nt ? [{ nom: 'notice-montage.html', contenu: nt }] : []),
        ...(() => { try { return fichiersStl(x); } catch (e) { toast('STL non inclus : ' + e.message); return []; } })(),
        { nom: `${x.nom}.ombre-portee.json`, contenu: await projet.exporterJSON() },
        { nom: 'LISEZMOI.txt', contenu: lisezMoi(x) }];
      telecharger(`${x.nom}-decoupe.zip`, await creerZip(f.map((y) => ({ ...y, nom: `${x.nom}/${y.nom}` }))));
      toast(`ZIP prêt : ${f.length} fichiers`);
    } else if (type === 'planches') {
      const f = fichiersPlanches(x);
      if (f.length === 1) telecharger(`${x.nom}-${f[0].nom}`, f[0].contenu, 'image/svg+xml');
      else telecharger(`${x.nom}-planches.zip`, await creerZip(f));
      toast(f.length === 1 ? 'Planche SVG téléchargée' : `${f.length} planches SVG (ZIP)`);
    } else if (type === 'panneaux') {
      telecharger(`${x.nom}-panneaux-svg.zip`, await creerZip(await fichiersSvgPanneaux(x)));
      toast('SVG des panneaux téléchargés (ZIP)');
    } else if (type === 'png') {
      telecharger(`${x.nom}-png.zip`, await creerZip(await fichiersPng(x)));
      toast('PNG téléchargés (ZIP)');
    } else if (type === 'simulation') {
      if (!x.r.simulation) { toast('Pas encore de simulation : choisis une image.'); return; }
      telecharger(`${x.nom}-simulation.png`, await pngSimulation(x.r.simulation, x.p.led.couleur), 'image/png');
      toast('Image de la simulation téléchargée');
    } else if (type === 'patron') {
      const w = ouvrirHtml(patronCarton(x.scene, x.r.pochoirs, { titre: x.p.nom }), `${x.nom}-patron-carton.html`);
      toast(w ? 'Patron ouvert : imprime-le à 100 %' : 'Patron téléchargé : ouvre-le et imprime-le à 100 %');
    } else if (type === 'stl') {
      const f = fichiersStl(x);
      if (f.length === 1) telecharger(`${x.nom}-${f[0].nom.replace('stl/', '')}`, new Blob([f[0].contenu], { type: 'model/stl' }));
      else telecharger(`${x.nom}-stl.zip`, await creerZip(f.map((y) => ({ ...y, nom: y.nom.replace('stl/', '') }))));
      toast(f.length === 1 ? 'Fichier STL téléchargé' : `${f.length} fichiers STL (ZIP)`);
    } else if (type === 'notice') {
      const nt = notice(x);
      if (!nt) { toast('Notice indisponible : le calcul de l\'assemblage a échoué.'); return; }
      const w = ouvrirHtml(nt, `${x.nom}-notice-montage.html`);
      toast(w ? 'Notice de montage ouverte' : 'Notice de montage téléchargée');
    }
  } catch (e) {
    console.error(e);
    toast('Export impossible : ' + e.message);
  }
}

export function panneauExport() {
  const corps = h('div', { style: 'display:grid;gap:12px' });
  const resume = h('div', { class: 'chiffres' });
  const L = creerLiaisons();
  const aideCalques = h('p', { class: 'aide' });
  const bt = (ico, texte, type, principal) => h('button', { class: 'btn large' + (principal ? ' principal' : ''), type: 'button', html: icone(ico, 18) + ' ' + texte, onclick: () => exporter(type) });
  corps.append(
    groupe(null,
      segmente(L, { libelle: 'Face posée vers le laser', titre: 'Face posée vers le laser', chemin: 'export.face', options: [['exterieure', 'Extérieure'], ['interieure', 'Intérieure']] }),
      bt('telecharger', 'Tout télécharger (ZIP)', 'tout', true),
      bt('pochoir', 'Planches SVG (LightBurn)', 'planches'),
      bt('telecharger', 'Un SVG par panneau', 'panneaux'),
      bt('image', 'PNG des pièces (10 px/mm)', 'png'),
      bt('image', 'Image de la simulation (PNG)', 'simulation'),
      bt('imprimer', 'Patron carton à imprimer', 'patron'),
      bt('montage', 'Notice de montage', 'notice'),
      aideCalques),
    groupe('Résumé', resume),
    groupe('Impression 3D',
      segmente(L, { libelle: 'Impression 3D', titre: 'Pièces', chemin: 'impression.mode', options: [['plat', 'À plat'], ['bloc', 'Boîte d\'un bloc']] }),
      lies(L, { cle: 'plateau', libelle: 'Plateau carré', defs: [{ libelle: 'Plateau : largeur', chemin: 'impression.plateau.l', min: 50, max: 2000, pas: 5, dec: 0 }, { libelle: 'Plateau : profondeur', chemin: 'impression.plateau.h', min: 50, max: 2000, pas: 5, dec: 0 }] }),
      champ(L, { libelle: 'Jeu du fond (bouchon)', chemin: 'impression.jeu', min: 0, max: 2, pas: 0.05, dec: 2, curseur: [0, 1] }),
      bt('cube', 'Fichiers STL (impression 3D)', 'stl'),
      h('p', { class: 'aide' }, 'À plat : chaque pièce (créneaux compris) rangée sur les plateaux, face extérieure en haut. D\'un bloc : la boîte entière, coins en onglet, posée sur sa face avant ; le fond est un bouchon à part, pour mettre la LED. Imprime en matière opaque (noir de préférence) ; les ponts restent nécessaires.')),
    groupe('Plaque',
      lies(L, { cle: 'plaque', defs: [{ libelle: 'Largeur', chemin: 'export.plaque.l', min: 20, max: 5000, pas: 10, dec: 0 }, { libelle: 'Hauteur', chemin: 'export.plaque.h', min: 20, max: 5000, pas: 10, dec: 0 }] }),
      champ(L, { libelle: 'Espace entre pièces', chemin: 'export.espacement', min: 0, max: 100, pas: 1 }),
      calcule(L, { libelle: 'Plaques nécessaires', unite: '', dec: 0, valeur: () => nbPlaques })));
  let nbPlaques = NaN, dernier = null;
  const majResume = () => {
    if (!dernier) return;
    const po = dernier.pochoirs, p = projet.courant(), pieces = dernier.assemblage?.pieces || po;
    nbPlaques = planches(pieces, { plaque: p.export.plaque, espacement: p.export.espacement, face: p.export.face }).length;
    const coupe = pieces.reduce((s, x) => s + longueurCoupe(x), 0), nPieces = pieces.reduce((s, x) => s + (x.quantite || 1), 0);
    const trous = po.reduce((s, x) => s + x.stats.trous, 0), ponts = po.reduce((s, x) => s + (x.stats.ponts || 0), 0);
    const gravure = p.fabrication.mode === 'gravure', ilots = gravure ? 0 : po.reduce((s, x) => s + x.stats.ilots, 0);
    aideCalques.textContent = gravure
      ? 'Calques LightBurn : noir = gravure des repères, vert = peinture à graver (remplissage), rouge = contour (en dernier).'
      : 'Calques LightBurn : noir = gravure des repères, bleu = trous (couper en premier), rouge = contour (en dernier).' + (p.fabrication.epaisseurCorrection === 'biais' ? ' Cyan = repère de biais, à ne pas couper.' : '');
    resume.replaceChildren(
      h('div', { class: 'chiffre' }, h('b', {}, String(nPieces)), h('span', {}, 'pièces à découper')),
      h('div', { class: 'chiffre' }, h('b', {}, `${fmtNombre(coupe / 1000, 2)} m`), h('span', {}, 'longueur de coupe')),
      h('div', { class: 'chiffre' }, h('b', {}, String(trous)), h('span', {}, gravure ? 'zones à graver' : 'trous')),
      ...(gravure ? [] : [h('div', { class: 'chiffre' }, h('b', {}, String(ponts)), h('span', {}, ponts > 1 ? 'ponts' : 'pont'))]),
      h('div', { class: 'chiffre' + (ilots ? ' alerte' : '') }, h('b', {}, String(ilots)), h('span', {}, ilots ? 'îlots sans pont (tomberont)' : 'îlot sans pont')));
    L.rafraichir(p);
  };
  ecouter('projet:change', (p) => { L.rafraichir(p); if (dernier) majResume(); });
  ecouter('pochoirs:change', (r) => { dernier = r; majResume(); });
  return { id: 'export', titre: 'Export', icone: 'telecharger', zone: 'droite', corps };
}
