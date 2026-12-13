# Publier Ombre Portée sur GitHub (version 0.5.0)

Le dossier **GitHub - à téléverser** contient exactement ce qui va dans le dépôt : 104 fichiers, 0,6 Mo. Il a été testé tel que GitHub Pages le servira (adresse `/ombre-portee/`), avec la copie hors ligne. Il ne contient aucune clé ni aucun mot de passe.

GitHub n'accepte que **100 fichiers par envoi** depuis le site : on fait donc deux envois.

## 1. Créer le dépôt

1. Sur github.com, connecté au compte **dongreengo** : bouton **+** en haut à droite, puis **New repository**.
2. Nom : `ombre-portee`. Choisir **Public** (obligatoire pour GitHub Pages gratuit). Ne rien cocher d'autre : pas de README, pas de .gitignore, pas de licence (ils sont déjà dans le dossier).
3. **Create repository**.

## 2. Premier envoi : l'appli (67 fichiers)

1. Sur la page du dépôt vide, cliquer sur le lien **uploading an existing file**.
2. Ouvrir le dossier **GitHub - à téléverser** dans l'Explorateur. Tout sélectionner (Ctrl+A), puis **désélectionner les dossiers `Android` et `tests`** (Ctrl+clic sur chacun).
3. Glisser la sélection dans la page GitHub. Vérifier que `.gitignore` et `.nojekyll` sont bien dans la liste.
4. En bas, message : `Ombre Portée 0.5.0`, puis **Commit changes**.

## 3. Deuxième envoi : Android et tests (37 fichiers)

1. Dans le dépôt : **Add file**, puis **Upload files**.
2. Glisser les deux dossiers **Android** et **tests** (GitHub garde les sous-dossiers).
3. Message : `Android et tests`, puis **Commit changes**.

## 4. Activer GitHub Pages

1. Dans le dépôt : **Settings**, puis **Pages** (menu de gauche).
2. Source : **Deploy from a branch**. Branch : **main**, dossier **/ (root)**. **Save**.
3. Attendre 1 à 2 minutes. L'appli est alors à l'adresse **https://dongreengo.github.io/ombre-portee/**.

## 5. Vérifier

- Ouvrir l'adresse sur le PC : l'appli s'affiche, choisir un exemple dans Image, la lumière apparaît sur le mur.
- Sur le téléphone : installer `Android - fichiers prêts\OmbrePortee-v0.5.0-a-installer.apk`. Il affichait « 404 » avant la publication ; maintenant il ouvre l'appli. Après une première ouverture avec internet, elle marche hors ligne.
- Facultatif : pour partager l'APK, **Releases** (colonne de droite du dépôt), puis **Create a new release**, tag `v0.5.0`, et joindre le fichier `.apk`.

## Les mises à jour suivantes

1. Augmenter la version dans `src/config.js` et `sw.js` (même numéro).
2. Sur GitHub, **Add file**, puis **Upload files**, et glisser seulement les fichiers modifiés, en gardant leur dossier. Un fichier du même nom est remplacé.
3. À la prochaine ouverture, l'appli propose « Mettre à jour », y compris dans l'APK. L'APK n'est à reconstruire que si le dossier `Android` change.

À savoir : trois fichiers (le README, `Android\construire.ps1` et le lanceur des tests d'interface) contiennent le chemin `C:\Users\kriss\…` des outils sur ce PC. Il sera visible dans le dépôt public, comme dans My Studio. Aucune autre donnée personnelle n'y figure.
