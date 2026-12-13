// Tests de l'interface d'Ombre Portée, sur un écran de PC et un écran de téléphone.
// Lancement : double-clic sur « Lancer les tests d'interface.cmd » (dans ce dossier), ou : npx playwright test
// Le navigateur utilisé est Edge, déjà installé sur le PC (aucun navigateur à télécharger).
const { defineConfig } = require('@playwright/test');
const path = require('path');

const PORT = 8772;
module.exports = defineConfig({
  testDir: '.',
  timeout: 120000,
  expect: { timeout: 30000 },
  fullyParallel: false,
  workers: 1, // le petit serveur local répond à une requête à la fois
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'rapport' }]],
  outputDir: 'resultats',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    channel: 'msedge',
    locale: 'fr-FR',
    acceptDownloads: true,
    serviceWorkers: 'block', // toujours les fichiers du dossier, jamais une copie hors ligne
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'pc', use: { viewport: { width: 1366, height: 820 } } },
    { name: 'telephone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: `powershell -NoProfile -ExecutionPolicy Bypass -File "${path.join(__dirname, '..', '..', 'lancer.ps1')}" -Port ${PORT} -SansNavigateur`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
    timeout: 30000,
  },
});
