/* Service worker : garde une copie de l'appli sur l'appareil pour qu'elle marche hors ligne.
   À CHAQUE MISE À JOUR : augmenter VERSION (même numéro que src/config.js) et compléter FICHIERS si besoin. */
const VERSION = '1.1.0';
const CACHE = `ombre-portee-${VERSION}`;

const FICHIERS = [
  './', './index.html', './manifest.webmanifest',
  './css/base.css', './css/mise-en-page.css', './css/composants.css',
  './polices/inter.woff2', './polices/bricolage.woff2',
  './icones/icon-192.png', './icones/icon-512.png', './icones/icon-maskable-512.png', './icones/apple-touch-icon.png',
  './src/main.js', './src/config.js',
  './src/noyau/bus.js', './src/noyau/utils.js', './src/noyau/historique.js', './src/noyau/projet.js',
  './src/noyau/modele.js', './src/noyau/prereglages.js',
  './src/geometrie/vec.js', './src/geometrie/homographie.js', './src/geometrie/polygone.js',
  './src/geometrie/lampe.js', './src/geometrie/scene.js',
  './src/ui/icones.js', './src/ui/theme.js', './src/ui/toast.js', './src/ui/mise-en-page.js', './src/ui/champs.js',
  './src/vues/visionneuse.js', './src/vues/dessins.js', './src/vues/centre.js',
  './src/panneaux/lampe.js', './src/panneaux/led.js', './src/panneaux/mur.js', './src/panneaux/mesures.js', './src/panneaux/projets.js',
  './src/panneaux/image.js', './src/panneaux/export.js',
  './src/panneaux/fabrication.js', './src/panneaux/montage.js',
  './src/noyau/images.js', './src/image/traitement.js', './src/image/exemples.js', './src/geometrie/pochoir.js',
  './src/geometrie/fabrication.js', './src/geometrie/assemblage.js',
  './src/calcul/calcul.js', './src/calcul/calculateur.js', './src/calcul/travailleur.js',
  './src/export/svg.js', './src/export/patron.js', './src/export/png.js', './src/export/zip.js', './src/export/police-trait.js',
  './src/export/eclate.js', './src/export/notice.js',
  './src/vues/rasters.js',
  './src/vues/vue3d.js',
  './src/ui/parametres.js', './src/ui/aides.js', './src/ui/fenetre-rendu.js', './src/noyau/couleur-led.js',
  './src/panneaux/parametres.js', './src/panneaux/bibliotheque.js', './src/panneaux/retouche.js',
  './src/export/triangulation.js', './src/export/stl.js',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' : on prend les fichiers sur le réseau, pas une vieille copie du navigateur.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) if (nom.startsWith('ombre-portee-') && nom !== CACHE) await caches.delete(nom);
    await self.clients.claim();
  })());
});

/* L'appli demande d'activer la nouvelle version quand l'utilisateur clique « Mettre à jour ». */
self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/tests/')) return; // les tests prennent toujours la dernière version

  // Ouverture d'une page : toujours l'appli en cache (marche hors ligne, ignore ?parametres).
  if (req.mode === 'navigate') {
    e.respondWith((async () => (await caches.match('./index.html')) || fetch(req))());
    return;
  }
  // Fichiers de l'appli : copie locale d'abord, sinon réseau (et on garde une copie pour la prochaine fois).
  e.respondWith((async () => {
    // Fichiers demandés par la page de tests : toujours la dernière version.
    const client = e.clientId ? await self.clients.get(e.clientId) : null;
    if (client && new URL(client.url).pathname.includes('/tests/')) return fetch(req);
    const enCache = await caches.match(req, { ignoreSearch: true });
    if (enCache) return enCache;
    const rep = await fetch(req);
    if (rep.ok && rep.type === 'basic') (await caches.open(CACHE)).put(req, rep.clone());
    return rep;
  })());
});
