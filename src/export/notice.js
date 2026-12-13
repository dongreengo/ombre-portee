/* Notice de montage : page HTML à imprimer ou à garder sur le téléphone. Matériel, vue éclatée numérotée,
   liste des pièces, arêtes (lettres gravées sur les deux pièces qui se touchent, angle, assemblage) et étapes.
   Fonction pure (texte HTML). */
import { vueEclatee } from './eclate.js';

const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = (n, d = 1) => (Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: d }) : '—');
const r2 = (n) => Math.round(n * 100) / 100;

/* Vue éclatée en SVG autonome (couleurs fixes, pour l'impression). */
export function svgEclate(assemblage, largeurMm = 170) {
  const v = vueEclatee(assemblage);
  if (!v) return '';
  const b = v.boite, m = v.taille * 0.06, l = b.l + 2 * m, h = b.h + 2 * m;
  const k = l / largeurMm; // unités du dessin par mm imprimé
  let s = '';
  for (const fo of v.formes) {
    const pts = fo.pts.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' ');
    s += `<polygon points="${pts}" fill="${fo.couleur}" fill-opacity="${fo.dos ? 0.3 : 0.5}" stroke="#222" stroke-width="${r2(0.3 * k)}" stroke-linejoin="round"/>`;
  }
  for (const fo of v.formes) {
    const [x, y] = fo.centre;
    s += `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(3.2 * k)}" fill="#fff" stroke="#222" stroke-width="${r2(0.35 * k)}"/>`;
    s += `<text x="${r2(x)}" y="${r2(y)}" font-size="${r2(3.6 * k)}" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="sans-serif">${fo.numero}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largeurMm}mm" height="${r2(h / k)}mm" viewBox="${r2(b.x0 - m)} ${r2(b.y0 - m)} ${r2(l)} ${r2(h)}">${s}</svg>`;
}

/* Applique : cadre plaqué contre le mur, LED au bout d'une tige, image collée sur le fond. */
function etapesApplique(p, a) {
  const A = a.reglages, fond = a.pieces.find((x) => x.role === 'fond'), F = a.fond || {}, L = [];
  const cotes = a.pieces.filter((x) => x.type === 'panneau' && x.role !== 'fond').map((x) => `${x.numero} (${x.nom})`);
  L.push('Découpe toutes les pièces (les trous bleus d\'abord, le contour rouge en dernier). Le bord découpé des 4 côtés est le bord libre : il dessine la silhouette sur le mur.');
  if (a.aretes.length && A.joint === 'creneaux') L.push('Assemble tout <b>à blanc</b> (sans colle) : les lettres gravées près des arêtes vont par deux. Trop serré : baisse un peu le kerf ; trop lâche : augmente-le.');
  L.push(`Image du fond : imprime-la (ou grave-la) à <b>${f(p.boite.face.l)} × ${f(p.boite.face.h)} mm</b>, la taille intérieure du cadre, et colle-la sur la face intérieure du fond (${fond ? fond.numero : '—'}). Perce-la au droit du trou de la tige${F.fixations?.length ? ' (les trous de suspension restent derrière l\'image : ne les bouche pas)' : ''}.`);
  L.push('Peins en <b>noir mat</b> la face intérieure des 4 côtés : un reflet éclairerait les ombres.');
  L.push(`Colle les côtés ${cotes.join(', ')} sur le fond en suivant les lettres, puis entre eux. Maintiens avec du ruban adhésif le temps du séchage.`);
  if (F.tige) L.push(`Tige : un tube rigide (laiton, par exemple) de Ø ${f(F.tige.d)} mm et ${f(F.tige.longueur)} mm de long, enfoncé à fond dans le trou du fond et collé, bien perpendiculaire. Colle la LED au bout, la face qui éclaire tournée vers le fond : son point lumineux doit être à <b>${f(F.zLed)} mm</b> de la face intérieure du fond.`);
  else L.push(`LED : tiens-la à ${f(F.zLed)} mm du fond, centrée, par une tige ou un fil rigide.`);
  L.push('Câble : passe les fils fins de la LED dans la tige, ressors-les derrière le fond et fais-les descendre dans une petite saignée ou sous un adhésif plat jusqu\'au bas du cadre. L\'interrupteur se met sur le câble.');
  if (F.fixations?.length === 2) L.push(`Au mur : deux vis à tête (tête Ø 8 mm au plus) à l'horizontale, à <b>${f(Math.abs(F.fixations[1][0] - F.fixations[0][0]))} mm</b> l'une de l'autre, qui dépassent de ${f(Math.max(2, +p.boite.epaisseur || 0))} mm. Présente le cadre, têtes dans les grands trous, et fais-le glisser vers le bas.`);
  else if (F.fixations?.length === 1) L.push(`Au mur : une vis à tête (Ø 8 mm au plus) qui dépasse de ${f(Math.max(2, +p.boite.epaisseur || 0))} mm ; tête dans le grand trou, fais glisser le cadre vers le bas.`);
  else L.push('Au mur : fixe le cadre avec de l\'adhésif double face épais ou des pastilles de fixation.');
  L.push('Allume dans le noir : le fond et ton image s\'éclairent, et la silhouette se dessine sur le mur tout autour du cadre.');
  return L;
}

function etapes(p, a) {
  if (p.boite.type === 'applique') return etapesApplique(p, a);
  const A = a.reglages, fond = a.pieces.find((x) => x.role === 'fond'), num = (id) => a.pieces.find((x) => x.id === id)?.numero;
  const sp = a.fond?.support, L = [];
  L.push('Découpe toutes les pièces (les trous bleus d\'abord, le contour rouge en dernier). Vérifie le numéro gravé sur chacune : il correspond à la liste ci-dessous.');
  if (a.aretes.length && A.joint === 'creneaux') L.push('Assemble tout <b>à blanc</b> (sans colle) pour vérifier que les créneaux s\'emboîtent : les lettres gravées près des arêtes vont par deux (la lettre A d\'une pièce contre la lettre A d\'une autre). Si c\'est trop serré, baisse un peu le kerf et redécoupe ; trop lâche, augmente-le.');
  if (a.aretes.length && A.joint === 'biseau') L.push('Ponce (ou scie) le chant de chaque arête marquée d\'une lettre en biais, de l\'arête extérieure jusqu\'au trait intérieur, à l\'angle indiqué dans le tableau des arêtes.');
  L.push('Peins l\'intérieur des panneaux en <b>noir mat</b> (sans boucher les trous) : les reflets éclaireraient les ombres.');
  if (sp?.type === 'croix') L.push(`Support de LED : emboîte les plaques ${num('support-a')} et ${num('support-b')} en croix par leurs fentes, puis enfonce leurs tenons dans les mortaises ${a.fond.trappe ? `de la trappe (${num('trappe')})` : `du fond (${num(fond?.id)})`} et colle. Colle la LED au sommet de la croix, câble par le trou voisin.`);
  if (sp?.type === 'pile') L.push(`Support de LED : colle les ${sp.n} cale${sp.n > 1 ? 's' : ''} (${num('cale')}) en pile au repère ${a.fond.trappe ? 'de la trappe' : 'du fond'}, le trou au centre, puis la LED dessus (câble par le trou).`);
  if (!sp || sp.type === 'aucun') L.push('Colle la LED au repère gravé sur le fond (la croix), le point qui éclaire bien au centre.');
  if (a.fond?.interrupteur) L.push('Monte l\'interrupteur dans son trou du fond et câble-le entre l\'alimentation et la LED.');
  const ordre = a.pieces.filter((x) => x.type === 'panneau' && x.role !== 'fond').map((x) => `${x.numero} (${x.nom})`);
  if (fond && A.acces !== 'couvercle') L.push(`Colle les panneaux sur le fond (${fond.numero}) dans l'ordre ${ordre.join(', ')}, en suivant les lettres. Maintiens avec du ruban adhésif le temps du séchage.`);
  else if (ordre.length > 1) L.push(`Colle les panneaux ${ordre.join(', ')} entre eux en suivant les lettres, ${fond ? 'en t\'aidant du fond posé à blanc pour garder l\'équerre (ne le colle pas)' : 'puis laisse sécher'}.`);
  if (fond && A.acces === 'couvercle') L.push(`Le fond (${fond.numero}) s'emboîte sans colle : il s'enlève pour accéder à la LED.`);
  if (a.fond?.trappe) L.push(`Visse la trappe (${num('trappe')}) sur le fond avec 4 vis à bois de 2 mm : les avant-trous sont déjà percés.`);
  if (a.aretes.some((x) => x.depasse > 0.05)) L.push('Ponce à ras les créneaux qui dépassent un peu sur les arêtes en biais.');
  if (p.mur.surface === 'sol' && p.boite.type !== 'applique') L.push(`Allume dans le noir, la LED à ${f(p.mur.distance, 0)} mm au-dessus du sol (ou de la table), la lampe ${Math.abs(Math.abs(p.mur.tangage) - 180) < 0.01 ? `posée fond en bas${p.mur.tour > 0 ? `, sur une tour de ${f(p.mur.tour, 0)} mm` : ''}` : Math.abs(p.mur.tangage) < 0.01 ? 'suspendue, la face vers le bas' : `inclinée de ${f(p.mur.tangage)}°`}.`);
  else L.push(`Allume dans le noir face au mur, à ${f(p.mur.distance, 0)} mm, la lampe ${p.mur.lacet || p.mur.tangage ? `tournée de ${f(p.mur.lacet)}° et inclinée de ${f(p.mur.tangage)}°` : 'bien en face du mur'}.`);
  return L;
}

export function noticeMontage(scene, assemblage, { titre = 'Ombre Portée', plaques = null } = {}) {
  const p = scene.projet, a = assemblage, A = a.reglages;
  const parId = new Map(a.pieces.map((x) => [x.id, x]));
  const total = a.pieces.reduce((s, x) => s + x.quantite, 0);
  const role = (x) => ({ pochoir: p.boite.type === 'applique' ? 'côté, bord libre découpé' : 'pochoir', fond: p.boite.type === 'applique' ? 'fond (image, tige, suspension)' : 'fond' + (a.fond?.interrupteur ? ', interrupteur' : '') + (a.fond?.trappe ? ', ouverture de trappe' : ''), plein: 'panneau plein', trappe: 'trappe vissée', support: 'support de LED' })[x.role] || '';
  const lignesPieces = a.pieces.map((x) => `<tr><td class="n"><b>${x.numero}</b></td><td>${echapper(x.nom)}</td><td>${f(x.taille.l)} × ${f(x.taille.h)}</td><td class="n">${x.quantite}</td><td>${role(x)}</td></tr>`).join('');
  const lignesAretes = a.aretes.map((x) => {
    const pa = parId.get(x.a.id), pb = parId.get(x.b.id);
    const jt = x.joint === 'creneaux' ? `créneaux : ${x.n} segments de ${f(x.largeur)} mm${x.depasse > 0.05 ? `, dépassent de ${f(x.depasse)} mm` : ''}`
      : x.joint === 'biseau' ? `biseau à ${f(x.biseau)}° de la verticale, retrait ${f(x.retrait, 2)} mm` : 'bords droits';
    return `<tr><td class="n"><b>${x.lettre}</b></td><td>${pa.numero} ${echapper(pa.nom)} + ${pb.numero} ${echapper(pb.nom)}</td><td class="n">${f(x.angle)}°</td><td class="n">${f(x.longueur)}</td><td>${jt}</td></tr>`;
  }).join('');
  const app = p.boite.type === 'applique';
  const materiel = [
    `${plaques ? `${plaques.nombre} plaque${plaques.nombre > 1 ? 's' : ''} de ${f(plaques.l, 0)} × ${f(plaques.h, 0)} mm` : 'Plaques'} de ${echapper(p.boite.materiau.startsWith('mdf') ? 'MDF' : p.boite.materiau.startsWith('carton') ? 'carton' : 'acrylique')} ${f(p.boite.epaisseur)} mm`,
    'Colle à bois (ou colle forte), ruban adhésif de masquage, papier de verre fin',
    'Peinture noire mate pour l\'intérieur',
    `Une LED ${f(p.led.taille)} mm sans lentille ni diffuseur, son alimentation et du câble fin`,
    ...(app && a.fond?.tige ? [`Un tube rigide de Ø ${f(a.fond.tige.d)} mm, ${f(a.fond.tige.longueur)} mm de long (tige de la LED)`] : []),
    ...(app ? [`L'image du fond, imprimée à ${f(p.boite.face.l)} × ${f(p.boite.face.h)} mm`, 'Un interrupteur à mettre sur le câble'] : []),
    ...(app && a.fond?.fixations?.length ? [`${a.fond.fixations.length} vis à tête (tête Ø 8 mm au plus) et chevilles`] : []),
    ...(a.fond?.interrupteur ? [`Un interrupteur ${a.fond.interrupteur.rond ? `rond Ø ${f(a.fond.interrupteur.l)} mm` : `rectangulaire ${f(a.fond.interrupteur.l)} × ${f(a.fond.interrupteur.h)} mm`}`] : []),
    ...(a.fond?.trappe ? ['4 vis à bois de 2 mm (longueur 6 à 8 mm)'] : []),
  ];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${echapper(titre)} · notice de montage</title>
<style>body { font: 11pt/1.45 system-ui, sans-serif; color: #111; max-width: 190mm; margin: 0 auto; padding: 8mm } h1 { font-size: 18pt; margin: 0 0 2mm } h2 { font-size: 13pt; margin: 7mm 0 2mm }
table { border-collapse: collapse; width: 100%; font-size: 10pt } td, th { border-bottom: 1px solid #ccc; padding: 1.5mm 2mm; text-align: left; vertical-align: top } th { background: #f2f2f2 } .n { text-align: right; white-space: nowrap }
.muet { color: #555 } .eclate { text-align: center; margin: 4mm 0 } .eclate svg { max-width: 100%; height: auto } ol li { margin: 1.5mm 0 }
@media print { body { padding: 0 } h2 { break-after: avoid } table, .eclate { break-inside: avoid } }</style></head><body>
<h1>${echapper(titre)} : notice de montage</h1>
<p class="muet">${total} pièce${total > 1 ? 's' : ''} · ${a.aretes.length} arête${a.aretes.length > 1 ? 's' : ''} ${{ creneaux: 'à créneaux', biseau: 'en biseau', droit: 'à bords droits' }[A.joint]} · trait laser compensé : ${f(A.kerf, 2)} mm · cotes en mm. Le numéro de chaque pièce est gravé dans son bord, avec le nom et la face (EXT = extérieur).</p>
<h2>Matériel</h2><ul>${materiel.map((x) => `<li>${x}</li>`).join('')}</ul>
<h2>Vue éclatée</h2><div class="eclate">${svgEclate(a)}</div><p class="muet">${p.boite.type === 'applique' ? 'Pièces écartées : le fond (contre le mur) montre sa face intérieure, qui porte l\'image.' : 'Vue de l\'avant (côté mur) et d\'en haut, pièces écartées : le fond montre sa face intérieure, avec le support de LED.'}</p>
<h2>Pièces</h2><table><thead><tr><th class="n">N°</th><th>Pièce</th><th>Taille (mm)</th><th class="n">Qté</th><th>Rôle</th></tr></thead><tbody>${lignesPieces}</tbody></table>
${a.aretes.length ? `<h2>Arêtes</h2><p class="muet">La même lettre est gravée sur les deux pièces qui se touchent, près de l'arête.</p><table><thead><tr><th class="n">Lettre</th><th>Pièces</th><th class="n">Angle</th><th class="n">Longueur</th><th>Assemblage</th></tr></thead><tbody>${lignesAretes}</tbody></table>` : ''}
<h2>Étapes</h2><ol>${etapes(p, a).map((x) => `<li>${x}</li>`).join('')}</ol>
${a.alertes.length ? `<h2>À vérifier</h2><ul>${a.alertes.map((x) => `<li>${echapper(x.texte)}</li>`).join('')}</ul>` : ''}
</body></html>`;
}
