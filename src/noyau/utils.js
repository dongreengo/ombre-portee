/* Petits outils partagés (repris de My Studio). */

/* Identifiant unique court, triable par date de création. */
export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* Création d'éléments DOM sans framework.
   h('button', {class: 'btn', onclick: fn}, 'Texte', autreElement) */
export function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // réservé à nos propres icônes SVG, jamais à du texte saisi
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const e of enfants.flat()) {
    if (e == null || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return el;
}

export const $ = (sel, racine = document) => racine.querySelector(sel);

export function differer(fn, ms = 400) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function fmtDate(ts) {
  try { return new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

/* Nombre au format français (virgule), avec au plus « dec » décimales. */
export function fmtNombre(n, dec = 1) {
  return Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: dec }) : '—';
}

/* Lecture d'un nombre saisi (accepte la virgule et les espaces). */
export function lireNombre(texte) {
  const t = String(texte).replace(/\s/g, '').replace(',', '.');
  if (t === '' || t === '-' || t === '.') return NaN;
  return Number(t);
}

export const cloner = (o) => (o == null ? o : structuredClone(o));

/* Téléchargement d'un fichier produit par l'appli. */
export function telecharger(nomFichier, contenu, type = 'application/json') {
  const blob = contenu instanceof Blob ? contenu : new Blob([contenu], { type });
  // Appli Android : la WebView ne sait pas télécharger, on passe le fichier à l'appli (Téléchargements/Ombre Portée).
  if (window.OmbrePorteeAndroid?.saveFile) {
    const lecteur = new FileReader();
    lecteur.onload = () => window.OmbrePorteeAndroid.saveFile(nomFichier, blob.type || type, String(lecteur.result).split(',')[1] || '');
    lecteur.readAsDataURL(blob);
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: nomFichier });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
