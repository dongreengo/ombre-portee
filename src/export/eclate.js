/* Vue éclatée de la boîte : chaque pièce est écartée le long de sa normale (le support et la trappe suivent
   le fond), puis vue de trois quarts avant, d'en haut (projection orthogonale). Données pures, dessinées
   par la vue « Boîte » de l'appli et par la notice de montage. */
import { ajouter, fois, scalaire, unitaire, vectoriel, moyenne } from '../geometrie/vec.js';
import { boite } from '../geometrie/polygone.js';

export function vueEclatee(assemblage, { ecart = 0.42 } = {}) {
  const F = assemblage?.formes3D || [];
  if (!F.length) return null;
  const tous = F.flatMap((f) => f.poly);
  const taille = Math.max(...[0, 1, 2].map((k) => Math.max(...tous.map((p) => p[k])) - Math.min(...tous.map((p) => p[k]))), 1);
  const E = taille * ecart, fond = F.find((f) => f.role === 'fond');
  // Caméra : devant la boîte (côté mur), en haut, à droite : les panneaux inclinés d'une pyramide ne sont vus
  // par la tranche sous aucun angle, et le fond montre sa face intérieure, avec le support de LED.
  const c = unitaire([0.64, 0.64, 0.43]), droite = unitaire(vectoriel([0, 1, 0], c)), haut = vectoriel(c, droite);
  const ecran = (X) => [scalaire(X, droite), -scalaire(X, haut)];
  const deplacement = (f) => (f.suit === 'fond' ? fois(fond.n, E * 1.75) : f.suit === 'support' ? fois(fond.n, E * 0.45) : fois(f.n, f.role === 'fond' ? E * 1.15 : E));
  const formes = F.map((f) => {
    const d = deplacement(f), p3 = f.poly.map((X) => ajouter(X, d)), m = moyenne(p3);
    const dos = scalaire(f.n, c) < 0 && f.role !== 'support'; // face intérieure tournée vers nous
    return { id: f.id, numero: f.numero, couleur: f.couleur, role: f.role, quantite: f.quantite || 1, pts: p3.map(ecran), centre: ecran(m), prof: scalaire(m, c), dos };
  }).sort((a, b) => a.prof - b.prof);
  return { formes, boite: boite(formes.flatMap((f) => f.pts)), taille };
}
