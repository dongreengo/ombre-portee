/* Champs de réglage liés au projet par un « chemin » (ex. 'boite.face.l').
   Chaque modification passe par projet.modifier : elle est enregistrée et annulable.
   Les frappes successives dans un même champ ne font qu'une seule annulation. */
import { h, fmtNombre, lireNombre } from '../noyau/utils.js';
import { lire, ecrire } from '../noyau/modele.js';
import * as projet from '../noyau/projet.js';

let compteur = 0;
const nouvelId = () => 'c' + (++compteur);

/* Regroupe les fonctions de mise à jour des champs d'un panneau. */
export function creerLiaisons() {
  const maj = [];
  return { maj, rafraichir: (p) => { for (const f of maj) f(p); } };
}

/* Champ numérique (texte + virgule acceptée, flèches haut / bas, Maj = ×10). */
/* apres(p) : retouche facultative du projet juste après l'écriture (ex. oublier le préréglage). */
/* versChamp / depuisChamp : valeur affichée ≠ valeur rangée (ex. hauteur au-dessus du fond = −Z). */
export function champ(L, { libelle, chemin, unite = 'mm', min = -1e9, max = 1e9, pas = 1, dec = 1, titre, apres, versChamp = (x) => x, depuisChamp = (x) => x }) {
  const id = nouvelId();
  const input = h('input', { class: 'champ', id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', title: titre || null });
  let moi = false;
  const borner = (v) => Math.min(max, Math.max(min, v));
  const envoyer = (v) => {
    moi = true;
    try { projet.modifier(libelle, (p) => { ecrire(p, chemin, depuisChamp(v)); apres?.(p); }, chemin); } finally { moi = false; }
  };
  input.addEventListener('input', () => {
    const v = lireNombre(input.value);
    if (!Number.isFinite(v) || v < min || v > max) {
      input.setAttribute('aria-invalid', 'true');
      input.title = `Valeur entre ${fmtNombre(min, 3)} et ${fmtNombre(max, 3)} ${unite}`;
      return;
    }
    input.removeAttribute('aria-invalid');
    input.title = titre || '';
    envoyer(v);
  });
  input.addEventListener('blur', () => { input.removeAttribute('aria-invalid'); input.value = fmtNombre(versChamp(lire(projet.courant(), chemin)), dec); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { input.blur(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const pasEff = pas * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    const v = borner(Math.round((versChamp(lire(projet.courant(), chemin)) + pasEff) * 1e6) / 1e6);
    envoyer(v);
    input.value = fmtNombre(v, dec);
  });
  L.maj.push((p) => {
    if (moi) return;
    const v = versChamp(lire(p, chemin));
    if (document.activeElement === input && lireNombre(input.value) === v) return;
    input.value = fmtNombre(v, dec);
  });
  return h('div', { class: 'ligne' }, h('label', { for: id }, libelle), input, h('span', { class: 'unite' }, unite));
}

/* Valeur calculée (non modifiable), affichée comme un champ. */
export function calcule(L, { libelle, valeur, unite = 'mm', dec = 1 }) {
  const v = h('span', { class: 'valeur' });
  L.maj.push((p) => { v.textContent = fmtNombre(valeur(p), dec); });
  return h('div', { class: 'ligne calcule' }, h('span', { class: 'etiquette-ligne' }, libelle), v, h('span', { class: 'unite' }, unite));
}

/* Liste déroulante. options : [[valeur, libellé], …]. appliquer(p, valeur) remplace l'écriture simple. */
export function choix(L, { libelle, chemin, options, appliquer }) {
  const id = nouvelId();
  const sel = h('select', { class: 'champ', id }, options.map(([v, t]) => h('option', { value: v }, t)));
  sel.addEventListener('change', () => {
    const v = sel.value;
    projet.modifier(libelle, (p) => (appliquer ? appliquer(p, v) : ecrire(p, chemin, v)));
  });
  L.maj.push((p) => { const v = lire(p, chemin); sel.value = options.some(([o]) => o === v) ? v : ''; });
  return h('div', { class: 'ligne-choix' }, h('label', { class: 'etiquette', for: id }, libelle), sel);
}

export function caseACocher(L, { libelle, chemin }) {
  const input = h('input', { type: 'checkbox' });
  input.addEventListener('change', () => projet.modifier(libelle, (p) => ecrire(p, chemin, input.checked)));
  L.maj.push((p) => { input.checked = !!lire(p, chemin); });
  return h('label', { class: 'case' }, input, libelle);
}

export function couleur(L, { libelle, chemin }) {
  const id = nouvelId();
  const input = h('input', { type: 'color', id });
  input.addEventListener('input', () => projet.modifier(libelle, (p) => ecrire(p, chemin, input.value), chemin));
  L.maj.push((p) => { input.value = lire(p, chemin); });
  return h('div', { class: 'ligne-couleur' }, h('label', { for: id }, libelle), input);
}

/* Boutons segmentés. options : [[valeur, libellé], …]. */
export function segmente(L, { libelle, chemin, options, appliquer }) {
  const boutons = options.map(([v, t]) => h('button', {
    type: 'button', 'aria-pressed': 'false',
    onclick: () => projet.modifier(libelle, (p) => (appliquer ? appliquer(p, v) : ecrire(p, chemin, v))),
  }, t));
  L.maj.push((p) => { const v = lire(p, chemin); boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); });
  return h('div', { class: 'seg', role: 'group', 'aria-label': libelle }, boutons);
}

export function groupe(titre, ...enfants) {
  return h('div', { class: 'groupe' }, titre ? h('div', { class: 'groupe-titre' }, titre) : null, ...enfants);
}
