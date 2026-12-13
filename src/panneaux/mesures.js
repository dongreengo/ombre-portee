/* Panneau « Mesures » : chiffres clés en direct, tableau par panneau, alertes. */
import { h, fmtNombre } from '../noyau/utils.js';
import { ecouter } from '../noyau/bus.js';
import { icone } from '../ui/icones.js';

const f = (n, d = 1) => fmtNombre(n, d);
const mm = (n) => fmtNombre(n, 0);

function chiffre(valeur, libelle, large) {
  return h('div', { class: 'chiffre' + (large ? ' large' : '') }, h('b', {}, valeur), h('span', {}, libelle));
}

export function panneauMesures() {
  const corps = h('div', { style: 'display:grid;gap:14px' });

  let s = null, calcul = null;
  const rendre = () => {
    if (!s) return;
    const m = s.mesures, c = m.centrale;
    const blocs = [];
    const ch = [];
    if (m.imageMur) ch.push(chiffre(`${mm(m.imageMur.l)} × ${mm(m.imageMur.h)}`, (s.sol ? (m.imageLimitee ? 'image au sol (mm), coupée par le bord de la zone' : 'image au sol (mm)') : m.imageLimitee ? 'image sur le mur (mm), coupée par le sol, le plafond ou les bords du mur' : 'image sur le mur (mm)'), true));
    if (m.imagePlafond) ch.push(chiffre(`${mm(m.imagePlafond.l)} × ${mm(m.imagePlafond.h)}`, 'image au plafond (mm)', true));
    if (c) {
      ch.push(chiffre(`${mm(c.boite.l)} × ${mm(c.boite.h)}`, s.projet.boite.type === 'pyramide' ? 'carré central (mm)' : 'face avant (mm)'));
      ch.push(chiffre(`×${f(c.grossissement)}`, 'grossissement au centre'));
      ch.push(chiffre(`${f(c.angleH)}° × ${f(c.angleV)}°`, 'ouverture de face'));
    }
    ch.push(chiffre(`${f(m.cone)}°`, 'cône de lumière total'));
    if (c) {
      ch.push(chiffre(`${f(c.penombre)} mm`, 'flou des bords au centre'));
      ch.push(chiffre(`${f(c.detailMin, 2)} mm`, 'détail mini net sur la face'));
    }
    blocs.push(h('div', { class: 'chiffres' }, ch));

    const lignes = s.panneaux.filter((P) => P.role !== 'fond').map((P) => {
      const zs = P.zones;
      const g = zs.length ? zs.map((z) => z.mesures) : null;
      const gmin = g ? Math.min(...g.map((x) => x.grossMin)) : NaN, gmax = g ? Math.max(...g.map((x) => x.grossMax)) : NaN;
      const flou = g ? Math.max(...g.map((x) => x.penombre)) : NaN, detail = g ? Math.max(...g.map((x) => x.detailMin)) : NaN;
      const ou = zs.map((z) => (z.surface === 'mur' ? 'mur' : 'plafond')).join(' + ') || '—';
      return h('tr', {},
        h('td', {}, h('span', { class: 'nom' }, h('span', { class: 'pastille', style: `background:${P.couleur}` }), P.nom), h('span', { class: 'muet petit' }, `${mm(P.taille.l)} × ${mm(P.taille.h)} · ${ou}`)),
        h('td', { class: 'n' }, zs.length ? Math.round(P.fraction * 100) + ' %' : '—'),
        h('td', { class: 'n' }, g ? (Math.abs(gmax - gmin) < 0.05 ? `×${f(gmin)}` : `×${f(gmin)} à ${f(gmax)}`) : '—'),
        h('td', { class: 'n' }, g ? `${f(flou)} · ${f(detail, 2)}` : '—'));
    });
    blocs.push(h('div', {},
      h('table', { class: 'tableau' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Panneau'), h('th', { class: 'n', title: 'Part de la zone découpable qui atteint le mur ou le plafond' }, 'Projeté'), h('th', { class: 'n' }, 'Grossiss.'), h('th', { class: 'n', title: 'Flou des bords sur le mur · plus petit détail net sur le panneau (mm)' }, 'Flou · détail'))),
        h('tbody', {}, lignes)),
      h('p', { class: 'aide', style: 'margin-top:6px' }, 'Flou : largeur de la pénombre sur le mur, due à la taille de la LED. Détail : plus petit trait du pochoir qui reste net, ramené sur le panneau. Valeurs au plus défavorable.')));

    // Découpe : bilan des pochoirs et ressemblance avec l'image (simulation, LED ponctuelle)
    const alertes = [...s.alertes];
    if (calcul) {
      const sim = calcul.simulation, po = calcul.pochoirs.filter((x) => x.role === 'pochoir');
      const avecImage = s.projet.image.mode === 'continue' ? !!s.projet.image.source : Object.values(s.projet.image.parPanneau).some((v) => v.source);
      if (!avecImage) alertes.unshift({ niveau: 'info', texte: 'Aucune image : choisis-en une dans le panneau Image (ou un exemple) pour calculer les pochoirs.' });
      if (calcul.manquantes?.length) alertes.unshift({ niveau: 'erreur', texte: 'Une image du projet n\'est plus sur cet appareil : choisis-la à nouveau dans le panneau Image.' });
      const gravure = s.projet.fabrication.mode === 'gravure';
      const aireTxt = (a) => a >= 10 ? `${f(a, 0)} mm²` : `${f(a, 1)} mm²`;
      for (const x of po) {
        const st = x.stats, c = x.controles || {};
        if (!gravure && st.ilots) alertes.push({ niveau: 'attention', texte: `${x.nom} : ${st.ilots} îlot${st.ilots > 1 ? 's' : ''} sans pont : ${st.ilots > 1 ? 'ils tomberont' : 'il tombera'} à la découpe (contour rouge dans la vue Pochoirs). Active les ponts automatiques, ou ajoutes-en à la main.` });
        if (c.bouche) alertes.push({ niveau: 'attention', texte: `${x.nom} : l'épaisseur referme des trous (${aireTxt(c.bouche.aire)}, rouge dans la vue Pochoirs). Choisis « Élargir » ou « En biais » dans Fabrication.` });
        else if (!gravure && st.passe < 0.9) alertes.push({ niveau: 'info', texte: `${x.nom} : avec l'épaisseur, ${f(st.passe * 100, 0)} % de la lumière voulue passe.` });
        if (c.casse) alertes.push({ niveau: 'attention', texte: `${x.nom} : matière plus fine que ${f(s.projet.fabrication.matiereMin, 1)} mm (${aireTxt(c.casse.aire)}, violet) : risque de casse. « Renforcer automatiquement » dans Fabrication.` });
        if (c.flou) alertes.push({ niveau: 'info', texte: `${x.nom} : détails plus fins que le flou de la LED (${f(x.fab?.detailMin || 0, 2)} mm sur ce panneau, orange) : ils seront gris et flous sur le mur.` });
      }
      for (const a of calcul.assemblage?.alertes || []) alertes.push(a);
      if (avecImage && po.length) {
        const lignesD = po.map((x) => {
          const pp = sim?.parPanneau?.[x.id], il = gravure ? 0 : x.stats.ilots;
          return h('tr', {},
            h('td', {}, h('span', { class: 'nom' }, h('span', { class: 'pastille', style: `background:${x.couleur}` }), x.nom)),
            h('td', { class: 'n' }, String(x.stats.trous)),
            h('td', { class: 'n' }, gravure ? '—' : String(x.stats.ponts || 0)),
            h('td', { class: 'n' + (il ? ' alerte' : '') }, gravure ? '—' : String(il)),
            h('td', { class: 'n' }, gravure ? '—' : `${f(x.stats.longueur / 1000, 2)} m`),
            h('td', { class: 'n' }, pp ? `${f(pp.iou * 100, 1)} %` : '—'));
        });
        blocs.splice(1, 0, h('div', {},
          h('div', { class: 'chiffres', style: 'margin-bottom:8px' },
            chiffre(sim?.iou != null ? `${f(sim.iou * 100, 1)} %` : '—', 'ressemblance image ↔ lumière simulée' + (gravure ? '' : ', épaisseur comprise')),
            chiffre(gravure ? `${f(po.reduce((a, x) => a + x.stats.aire, 0) / 100, 0)} cm²` : `${f(po.reduce((a, x) => a + x.stats.longueur, 0) / 1000, 2)} m`, gravure ? 'peinture à graver' : 'longueur des découpes intérieures')),
          h('table', { class: 'tableau' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Pochoir'), h('th', { class: 'n' }, gravure ? 'Zones' : 'Trous'), h('th', { class: 'n', title: 'Ponts qui tiennent les îlots' }, 'Ponts'), h('th', { class: 'n', title: 'Îlots sans pont, qui tomberaient' }, 'Îlots'), h('th', { class: 'n', title: 'Longueur des découpes intérieures' }, 'Coupe'), h('th', { class: 'n', title: 'Ressemblance entre l\'image et la lumière simulée sur la zone de ce panneau' }, 'Ress.'))),
            h('tbody', {}, lignesD))));
      }
    }    if (alertes.length) {
      blocs.push(h('ul', { class: 'alertes' }, alertes.map((a) => h('li', { 'data-niveau': a.niveau },
        h('span', { html: icone(a.niveau === 'info' ? 'info' : a.niveau === 'erreur' ? 'erreur' : 'attention', 16) }), h('span', {}, a.texte)))));
    } else {
      blocs.push(h('p', { class: 'tout-va-bien' }, 'Toutes les zones découpables atteignent le mur, sans recouvrement.'));
    }
    corps.replaceChildren(...blocs);
  };
  ecouter('scene:change', (x) => { s = x; rendre(); });
  ecouter('pochoirs:change', (r) => { calcul = r; rendre(); });

  return { id: 'mesures', titre: 'Mesures', court: 'Mesure', icone: 'regle', zone: 'droite', corps };
}
