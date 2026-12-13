/* Réglages généraux de l'appli.
   La version doit être la même que dans sw.js (VERSION) : c'est elle qui force la mise à jour du cache hors ligne. */
export const APP = {
  nom: 'Ombre Portée',
  version: '0.6.0',
  // Préfixe des clés localStorage. Ne jamais le changer : les projets de l'utilisateur sont dedans.
  cle: 'ombre-portee',
};

/* Largeur (en px) à partir de laquelle on passe en mise en page « PC » (panneaux sur les côtés). */
export const LARGEUR_PC = 900;
