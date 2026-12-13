# Ombre Portée

Générateur de pochoirs pour lampes à projection d'ombre. On donne l'image voulue sur le mur, l'appli calcule les panneaux à découper au laser.
Appli web installable (PWA), qui marche hors ligne, sur PC et sur téléphone Android. Les projets restent sur l'appareil.

> **État : version 1.1.1.** Les 11 étapes du plan sont faites (1.1.1 : sur PC, chaque colonne de réglages défile avec une barre visible ; plus aucun panneau coupé en bas). Nouveautés depuis la 0.6.0 : menu **Paramètres** et bulles d'aide, curseurs et valeurs liées (proportions gardées), **panneaux détachables** et rendu dans une **autre fenêtre** (2ᵉ écran), **bibliothèque** (projets, modèles, images gardées, sauvegarde complète) et **retouche d'image**, projection **au sol ou sur une table** (lampe suspendue ou posée sur une tour), **LED RGB** et arc-en-ciel, export **STL** pour l'impression 3D. On dimensionne la lampe, on choisit l'image voulue sur le mur, et l'appli calcule des pochoirs **fabricables** (ponts, épaisseur, netteté, matière minimale, ou acrylique gravé) et toutes les pièces de la boîte (créneaux ou biseaux, kerf, fond équipé, notice). Elle simule fidèlement la lumière sur le mur (pénombre de la LED, couleur), la montre en **3D** et en **avant / après**, et exporte les fichiers de découpe (SVG en mm pour LightBurn, PNG, patron carton). Il existe aussi un APK Android.

## Principe

La lampe est une boîte avec une seule LED à l'intérieur. Ses panneaux sont découpés comme des pochoirs : leur ombre dessine l'image sur le mur.

- La LED, un point d'un panneau et le point correspondant du mur sont alignés.
- Chaque panneau est plat, donc le passage panneau ↔ mur est une **homographie** exacte (une matrice 3×3), pas une simple déformation en trapèze. Une droite reste une droite. Seules les courbes devront être subdivisées.
- Chaque pochoir est calculé **vu de sa face extérieure**, donc l'effet miroir est réglé d'avance. Exemple : un trait à droite sur le pochoir (vu de dehors) tombe à gauche sur le mur.
- Deux panneaux voisins partagent une arête, qui tombe sur la même ligne du mur : les images se raccordent. Seul le « bord non découpé » laisse un fin joint d'ombre entre les zones.
- Pour chaque panneau, l'appli parcourt une grille fine (0,125 mm par défaut) et lit l'image à l'endroit exact du mur où tombe chaque point. Elle trace ensuite le contour, plus finement que la grille, puis le simplifie. La déformation (trapèze, étirement, plafond) est donc compensée : un carré de l'image reste carré sur le mur.
- La « lumière simulée » refait le chemin inverse, du mur vers la LED, à travers les découpes réelles. Le pourcentage de **ressemblance** compare cette lumière à l'image voulue (IoU : part commune des zones claires).
- **Applique** (cadre au mur) : le fond du cadre est plaqué contre le mur et porte une image ; la LED est au bout d'une tige, devant le fond, tournée vers lui. Les 4 côtés, perpendiculaires au mur, sont les pochoirs : leur ombre dessine la silhouette **sur le même mur, tout autour du cadre**. Leur bord libre (côté pièce) peut être découpé : l'appli calcule ce **profil** (comme les pointes d'une silhouette de sapins) en plus des trous. La distance LED → mur se déduit de la hauteur de la LED et de l'épaisseur du fond.
- La simulation est **fidèle** : la LED n'est pas un point mais un disque de la taille réglée, échantillonné en 32 points. Chaque point du mur reçoit la part de ces rayons qui passe à travers les deux faces de chaque panneau : on voit la **pénombre** (bords flous) et la couleur de la LED. L'éclairement baisse vers les bords (loi en cos⁴). La légende donne la ressemblance avec et sans pénombre.

## Lancer sur le PC

1. Double-clic sur **Lancer Ombre Portée.cmd**. Si Windows affiche « Windows a protégé votre ordinateur », cliquer sur « Informations complémentaires », puis sur « Exécuter quand même ».
2. L'appli s'ouvre dans le navigateur (adresse `http://localhost:8771`).
3. Pour l'installer comme une vraie appli : dans Chrome ou Edge, cliquer sur l'icône « Installer » au bout de la barre d'adresse.
4. Les tests (géométrie, pochoirs, export, fabrication, assemblage, simulation) sont à l'adresse `http://localhost:8771/tests/`.
5. Les tests d'interface (PC et téléphone, avec Playwright et Edge) : double-clic sur **tests\e2e\Lancer les tests d'interface.cmd**. Ils demandent Node.js, installé dans `C:\Users\kriss\outils-node` ; la première fois, lancer `npm install` dans `tests\e2e`. Les captures d'écran vont dans `tests\e2e\captures`.

Ouvrir `index.html` par double-clic ne marche pas : le navigateur bloque les modules JavaScript en `file://`.

## Sur le téléphone

- Version en ligne : https://dongreengo.github.io/ombre-portee/, puis Chrome → ⋮ → « Ajouter à l'écran d'accueil ».
- Version APK : le dossier **Android - fichiers prêts** contient `OmbrePortee-v0.5.0-a-installer.apk` (à copier sur le téléphone et ouvrir) et le `.aab` pour Google Play. Même modèle que My Studio : l'appli ouvre la version en ligne, garde une copie hors ligne et se met à jour toute seule à chaque publication (l'APK 0.5.0 reçoit donc la version 1.1.0 sans être reconstruit).
- Dans l'APK, les exports (ZIP, SVG, PNG, notice) sont enregistrés dans **Téléchargements/Ombre Portée**. Le bouton retour ferme d'abord le tiroir ou le dialogue ouvert.
- Reconstruire l'APK : double-clic sur **Android\Construire l'APK.cmd** (même clé de signature que Myfav's ; à refaire seulement si le dossier Android change, en augmentant `versionCode` dans `Android\app\build.gradle`). Pour essayer l'appli Android avec la version du PC avant publication : `Android\construire.ps1 -Test`, puis `adb reverse tcp:8771 tcp:8771` avec le téléphone branché en USB (ou l'émulateur) et Lancer Ombre Portée en route.

## Réglages

| Panneau | Contenu |
|---|---|
| **Image** | Image voulue sur le mur : une image pour tout le mur, ou une par panneau. Choisir un fichier ou un exemple (couronne de sapins pour l'applique, ciel étoilé, forêt, anneaux et lettres, grille de contrôle). Position et largeur sur le mur, miroir, seuil noir et blanc (automatique ou réglé), lissage, inversion, ombre ou lumière autour de l'image |
| **Lampe** | Préréglage (pyramide de référence, cube 15 cm, panneau plat, applique), type de boîte (pyramide tronquée, boîte droite, panneau plat, libre, applique), dimensions intérieures (applique : largeur et hauteur du cadre, hauteur des côtés), angle des panneaux (calculé ou imposé), face avant de la pyramide (ouverte, découpée ou pleine), matériau et épaisseur, bord non découpé |
| **LED** | Préréglage (CMS 1 mm, puce 1 W, lampe de téléphone), taille de la zone qui éclaire, position X/Y/Z (applique : hauteur au-dessus du fond, décalage X/Y, dépassement du bord libre), couleur : fixe (13 teintes ou au choix), **LED RGB** (cycle de couleurs modifiable, fondu entre elles) ou **arc-en-ciel**, durée d'un tour. La simulation et la 3D montrent l'animation |
| **Fabrication** | Découpe (MDF, carton) ou acrylique peint et gravé. Ponts automatiques (largeur, 1 ou 2 par îlot) et retouches à la main ; épaisseur du matériau (signaler, élargir les trous, découpe en biais) ; matière minimale entre deux découpes (signaler ou renforcer) ; netteté (détail mini par panneau, épaissir les détails trop fins) ; précision du calcul |
| **Montage** | Assemblage des panneaux : créneaux (largeur, nombre imposé), biseaux (angle de coupe donné pour chaque arête) ou bords droits ; kerf (largeur du trait laser) ; fond : collé, amovible (créneaux avec 0,15 mm de jeu) ou trappe vissée, support de LED (croix ou cales, à la hauteur exacte de la LED), passage de câble, interrupteur rond ou rectangulaire ; applique : diamètre de la tige, trous de suspension ; notice de montage |
| **Mur / Sol** | L'image se forme sur **un mur** ou **le sol / une table**. Mur : distance LED → mur (applique : calculée), lampe tournée ou inclinée, hauteur de la LED, distance au plafond, largeur du mur, plafond comme 2ᵉ surface. Sol : hauteur de la LED, pose **suspendue face en bas** ou **posée sur une tour** (largeur de la tour), orientation, taille de la zone au sol |
| **Mesures** | Taille de l'image, carré central, grossissement, ouverture, cône total, flou des bords, plus petit détail net ; tableau par panneau ; ressemblance image ↔ lumière ; trous, ponts, îlots et longueur de coupe par pochoir ; alertes (zones perdues, recouvrements, LED mal placée, îlots sans pont, trous refermés par l'épaisseur, matière trop fine, détails flous) |
| **Export** | Face posée vers le laser (extérieure, ou intérieure avec dessin retourné), ZIP complet, planches SVG (pièces imbriquées sur la plaque), un SVG par pièce, PNG à 10 px/mm, image de la simulation (PNG), patron carton à imprimer, notice de montage. Taille de la plaque, écart entre pièces, plaques nécessaires. **Impression 3D** : fichiers STL, pièces à plat ou boîte d'un bloc, taille du plateau, jeu du fond |

**Repère de la boîte :**
- origine au centre du fond (applique : face intérieure du fond, contre le mur ; la LED est en Z négatif) ;
- X vers la droite (pour quelqu'un qui regarde le mur) ;
- Y vers le haut ;
- Z vers le mur.

Toutes les cotes sont en mm et les angles en degrés.

**Vues du centre :**
- **Mur** : au choix la **lumière** simulée, l'**image** voulue, **comparer** (un curseur glisse entre l'image voulue et la simulation, avec la ressemblance), ou les **zones** éclairées par chaque panneau (avec le plafond déplié au-dessus) ;
- **Pochoirs** : les pièces à plat (avec leurs créneaux, le bord intérieur en pointillé, et les pièces du fond), vues de l'extérieur, avec leurs cotes. En vert les ponts automatiques, en orange les ponts ajoutés à la main ; zones colorées : orange = détail plus fin que le flou de la LED, violet = matière trop fine, rouge = trou refermé par l'épaisseur ; contour rouge = îlot sans pont. Boutons « + Pont » (deux clics) et « − Pont » (un clic ; un clic sur la croix le remet) ;
- **Boîte** : trois vues avec les rayons qui sortent, ou **vue éclatée** des pièces numérotées ;
- **Ensemble** : la lampe et la pièce, vues de dessus et de côté ;
- **3D** : la pièce (mur, sol, plafond), la boîte, la LED et les rayons. On tourne autour en glissant, on zoome à la molette ou au pincement, on déplace avec le clic droit (ou deux doigts). Points de vue Pièce, Lampe, Mur ; bouton Rayons. Les ombres sont calculées par la carte graphique, rayon par rayon, depuis plusieurs points de la LED et à travers les deux faces de chaque panneau.

Molette ou pincement pour zoomer, double-clic pour tout revoir.

**Raccourcis :** Ctrl+Z pour annuler ; Ctrl+Y ou Ctrl+Maj+Z pour rétablir. Dans un champ : flèches haut et bas (avec Maj, pas × 10), virgule acceptée.

**Bibliothèque :** bouton avec le nom du projet en haut. Onglets **Projets** (vignettes, recherche, tri ; créer, dupliquer, ouvrir, renommer, supprimer, exporter ou importer en JSON), **Modèles** (préréglages de l'appli et tes projets marqués d'une étoile : « Nouveau projet » repart d'une copie) et **Mes images** (images gardées sur l'appareil, à réutiliser ou retoucher). « Tout sauvegarder » met tous les projets et leurs images dans un seul fichier ; « Restaurer » le relit. L'enregistrement se fait automatiquement dans le navigateur.

**Retouche d'image :** bouton « Retoucher » du panneau Image. Recadrer, pinceau noir ou blanc, remplissage, rotation, miroir ; luminosité, contraste, gamma, flou, netteté ; niveaux automatiques, noir et blanc, inverser, seuil, épaissir le noir ou le blanc, contours seulement. Aperçu « comme le pochoir ». L'original est gardé : la retouche est enregistrée comme une nouvelle image.

**Paramètres** (roue dentée) : thème, taille du texte, animations, curseurs sous les valeurs, bulles d'aide, lampe et matériau des nouveaux projets, « Remettre les panneaux en place ». Les petites bulles ⓘ expliquent chaque réglage. Une chaîne entre deux valeurs les **lie** : changer l'une change les autres dans la même proportion.

**Disposition (PC) :** chaque panneau peut être replié, passé de l'autre côté, **détaché** (fenêtre flottante, déplaçable par son titre, redimensionnable par le coin) ou ouvert dans **une fenêtre à part** (pour un 2ᵉ écran). Les colonnes s'élargissent en glissant leur bord. Le bouton « Rendu dans une autre fenêtre » (en haut) envoie les vues du centre dans une fenêtre à part, plein écran possible ; les deux fenêtres restent liées (un réglage changé d'un côté se voit de l'autre). La disposition est gardée.

**Installer sur le PC sans retaper l'adresse :** ouvrir l'appli une fois (en ligne ou avec « Lancer Ombre Portée.cmd »), puis dans Edge ou Chrome : ⋯ → Applications → « Installer Ombre Portée ». Elle a alors son icône dans le menu Démarrer et marche hors ligne.

## Conseils de fabrication

- **La LED la plus petite possible, sans diffuseur ni lentille.** La netteté dépend directement de sa taille. La colonne « Flou · détail » des Mesures donne le plus petit trait qui restera net.
- **Peindre l'intérieur de la boîte en noir mat** : les reflets sur les parois éclairent les ombres et brouillent l'image.
- **Faire d'abord un prototype en carton**, avec la lampe du téléphone (préréglage « Lampe de téléphone »), avant de découper le MDF.
- Un panneau très incliné par rapport aux rayons donne une zone très étirée sur le mur. Regarde le grossissement de chaque panneau dans le tableau.
- Si la LED est près du fond, une partie des panneaux latéraux envoie la lumière vers l'arrière ou vers le sol. L'appli le signale en pourcentage.

## Rendre le pochoir fabricable

- **Ponts.** Un îlot (l'intérieur d'un O, par exemple) tomberait à la découpe. L'appli le relie au reste par un pont, placé là où son ombre sur le mur sera la plus petite : elle cherche le chemin le moins coûteux à travers les trous, en comptant pour chaque point l'aire qu'il couvre sur le mur, puis l'ensemble de ponts le moins coûteux qui relie tout. « 2 par îlot » ajoute un second pont, à l'opposé, aux grands îlots. Un pont retiré à la main écarte les suivants de quelques mm ; un pont ajouté à la main remplace les automatiques de cet îlot.
- **Épaisseur.** Les rayons traversent la matière en biais : un rayon qui entre au point p de la face intérieure ressort décalé de *épaisseur × (distance au pied de la LED) / (distance LED → panneau)*. Avec 3 mm de MDF à 60 mm de la LED, le décalage atteint 4 mm au bord des panneaux : une fente fine se ferme. « Élargir » agrandit chaque trou du côté où sortent les rayons (découpe droite) ; « En biais » garde la forme intérieure et ajoute le contour de la face extérieure en repère. La ressemblance des Mesures tient compte de l'épaisseur.
- **Netteté.** Un détail plus fin que le flou de la LED ramené sur le panneau (colonne « Flou · détail ») devient gris sur le mur. Ces détails sont colorés ; « Épaissir les détails trop fins » les élargit.
- **Matière minimale.** Entre deux découpes, la matière doit garder une largeur mini (1,2 mm par défaut) pour ne pas casser ni brûler. « Renforcer » l'épaissit automatiquement (au prix d'un peu de lumière).
- **Acrylique peint et gravé.** On peint l'acrylique en noir et on grave la peinture là où la lumière doit passer : pas de ponts ni de souci d'épaisseur. Le choix du matériau « Acrylique 3 mm » active ce mode.
## Fichiers de découpe (LightBurn)

- Les SVG sont en **millimètres réels** : dans LightBurn, Fichier > Importer, la taille est conservée.
- Une couleur = un calque :
  - noir `#000000` = gravure légère des repères : nom du panneau, face, et position de la LED sur le fond ;
  - bleu `#0000FF` = découpes intérieures (les trous), à couper **en premier** ;
  - rouge `#FF0000` = contour du panneau, à couper **en dernier** ;
  - vert `#00E000` (acrylique) = peinture à graver, en remplissage (faire un essai de puissance sur une chute) ;
  - cyan `#00E0E0` (découpe en biais) = contour des trous sur la face extérieure, **repère à ne pas couper** (désactiver la sortie de ce calque).
- Par défaut, on pose la plaque **face extérieure vers le haut**. Le texte gravé se lit à l'endroit quand le panneau est dans le bon sens, vu de l'extérieur. Pour graver ou fumer l'autre face, choisis « Intérieure » : le dessin est retourné.
- **Kerf** : les contours sont agrandis et les trous réduits de la moitié du trait laser (réglage dans Montage). Pour le mesurer : découpe un carré de 20 mm, mesure-le ; kerf = 20 − mesure.
- Chaque pièce porte son **numéro** gravé, et chaque arête une **lettre**, gravée sur les deux pièces qui se touchent : on assemble A avec A, B avec B…
- **Planches** : les pièces sont imbriquées (rotations par quart de tour, trapèzes tête-bêche) sur la plaque choisie dans Export, avec l'écart réglé entre elles.
- **Patron carton** : à imprimer à 100 % (vérifie la règle de 100 mm). Découpe les zones grises, plie les languettes, colle, et mets la lampe du téléphone au repère rouge du fond.

## Impression 3D (STL)

- Panneau **Export → Impression 3D**. Deux façons :
  - **À plat** : chaque pièce (créneaux et trous compris) est rangée sur le plateau choisi, face extérieure en haut ; un fichier STL par plateau. On assemble ensuite comme les pièces découpées au laser.
  - **Boîte d'un bloc** : toute la boîte déjà montée, coins en onglet, posée sur sa face avant ; le **fond** est un bouchon à part (réduit du jeu réglé, 0,2 mm par défaut) pour pouvoir mettre la LED. Pas pour l'applique.
- Fichiers en mm, solides fermés (vérifiés par les tests). Ils sont aussi dans le ZIP complet, dossier `stl/`.
- Imprimer en matière **opaque**, noire de préférence, assez épaisse pour que la lumière ne traverse pas. Les ponts restent nécessaires ; le mode acrylique gravé n'a pas de sens en impression.

## Assemblage

- **Créneaux.** Le long de chaque arête, un nombre impair de segments ; une pièce a les créneaux aux deux bouts, l'autre les encoches. Quand l'angle entre deux panneaux n'est pas droit (pyramide), les créneaux sont allongés pour que les panneaux se touchent sur toute l'épaisseur : ils dépassent un peu à l'extérieur, on les ponce à ras. Au-delà de 55–125°, préférer les biseaux.
- **Biseaux.** Chaque bord est coupé en biais (laser incliné, ou ponçage) : l'angle de coupe est gravé dans la notice pour chaque arête. Les pièces se touchent sur leur face extérieure.
- **Fond.** Le support de LED place la puce exactement à la hauteur réglée dans LED : croix de deux plaques emboîtées (tenons dans le fond) ou pile de cales si la LED est basse. Le passage de câble est sous la LED, l'interrupteur à la première place libre du bord.
- **Applique.** Le fond est collé aux 4 côtés (créneaux) et reste plein : il est exporté à ses cotes exactes pour coller ou graver l'image (la notice donne sa taille intérieure). Il porte le trou de la tige (tube rigide, les fils passent dedans) et deux trous de suspension en trou de serrure pour deux vis à tête. L'interrupteur se met sur le câble. Le bord libre des côtés n'a pas de créneau : il suit le profil découpé.
- **Notice.** Bouton dans Montage ou Export (et dans le ZIP) : matériaux, vue éclatée, tableau des pièces, tableau des arêtes (angle, joint, coupe), étapes. À imprimer ou à garder sur le téléphone.

## Organisation du code

```
index.html            page unique
manifest.webmanifest  fiche d'installation
sw.js                 copie hors ligne (augmenter VERSION à chaque mise à jour, même numéro que src/config.js)
lancer.ps1            petit serveur local pour le PC
css/                  base (couleurs, boutons), mise-en-page (colonnes, tiroirs), composants
polices/, icones/     Inter + Bricolage Grotesque (licence OFL), icônes de l'appli
src/
  main.js             démarrage, barre du haut, raccourcis, calcul de la scène à chaque changement
  config.js           version et réglages généraux
  noyau/              données sans affichage
    modele.js           forme d'un projet, valeurs par défaut, préréglages appliqués
    prereglages.js      LED, matériaux, boîtes (ajouter une ligne = ajouter un préréglage)
    projet.js           projet ouvert, localStorage, export / import JSON (avec les images)
    images.js           images sources gardées sur l'appareil (IndexedDB), niveaux de gris
    historique.js       annuler / rétablir (repris de My Studio)
  geometrie/          LE CŒUR, sans affichage, testé
    vec.js              vecteurs et matrices 3×3, rotations
    homographie.js      panneau ↔ surface : homographie exacte, grossissement, projection directe
    polygone.js         aires, découpes, rétrécissement des fenêtres
    lampe.js            panneaux de chaque type de boîte (repère boîte)
    scene.js            calcul complet : surfaces, zones, mesures, alertes
    pochoir.js          image → découpes de chaque panneau ; simulation de la lumière et ressemblance
    fabrication.js      ponts, épaisseur (balayage, lumière effective), parties fines, renforcement
    assemblage.js       pièces complètes : créneaux, biseaux, kerf, fond équipé (support, câble, interrupteur, trappe)
  image/              traitement d'image (flou, seuil, contours, nettoyage), exemples
  calcul/             calcul des pochoirs en arrière-plan (Web Worker), un seul à la fois, le plus récent gagne
  export/             SVG LightBurn, imbrication sur plaque, PNG, patron carton, vue éclatée, notice de montage, ZIP, police à un trait, STL (triangulation, pièces à plat ou boîte d'un bloc)
  ui/                 mise en page PC / téléphone (panneaux détachables, fenêtres), fenêtre de rendu, champs liés au projet, paramètres, bulles d'aide, thème, toast, icônes
  panneaux/           Image, Lampe, LED, Fabrication, Montage, Mur, Mesures, Export, Paramètres, Bibliothèque, Retouche d'image
  vues/               visionneuse SVG zoomable, dessins des vues, images de la simulation, vue 3D (WebGL, sans bibliothèque)
tests/                tests de la géométrie, des pochoirs, de l'export, de la fabrication, de l'assemblage et de la simulation (page web, sans dépendance)
  e2e/                tests d'interface Playwright (PC et téléphone, avec Edge)
Android/              coquille Android (WebView) qui ouvre la version en ligne, et son script de construction
```

## Publier une nouvelle version

1. Augmenter la version dans `src/config.js` **et** dans `sw.js` (même numéro).
2. Ajouter tout nouveau fichier à la liste `FICHIERS` de `sw.js`.
3. Passer les tests (`/tests/` et les tests d'interface).
4. Envoyer sur GitHub (dépôt `ombre-portee`, GitHub Pages sur la branche principale). À la prochaine ouverture, l'appli propose « Mettre à jour », y compris dans l'APK.

## Feuille de route

1. ✅ Géométrie et tests
2. ✅ Image du mur (import, noir et blanc, placement), pochoirs par panneau, simulation et ressemblance, export SVG en mm avec calques LightBurn, PNG, patron carton
3. ✅ Ponts automatiques et à la main, épaisseur (élargir, biais), contrôles de netteté et de matière minimale, mode acrylique gravé
4. ✅ Assemblage (créneaux, biseaux, kerf, fond équipé, couvercle ou trappe), numéros et lettres gravés, notice avec vue éclatée, imbrication sur plaque
5. ✅ Vue 3D, simulation fidèle avec pénombre et couleur de la LED, comparaison avant / après, image de la simulation, tests Playwright (PC et téléphone), APK
6. ✅ Applique (cadre au mur) : nouveau type de lampe, bord libre des côtés découpé en profil, fond plein (image, tige, suspension), vues et 3D du cadre au mur, notice
7. ✅ Bulles d'aide, curseurs, valeurs liées, menu Paramètres
8. ✅ Panneaux détachables, flottants et redimensionnables ; rendu dans une autre fenêtre (2ᵉ écran)
9. ✅ Bibliothèque (projets, modèles, images gardées, sauvegarde complète) et retouche d'image
10. ✅ Projection au sol ou sur une table (lampe suspendue ou posée sur une tour) ; LED RGB, arc-en-ciel et couleurs en plus
11. ✅ Export STL pour l'impression 3D (pièces à plat ou boîte d'un bloc)

Pas prévu : détourage automatique par IA ; pochoirs calculés pour plusieurs LED.
