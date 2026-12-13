package io.github.dongreengo.ombreportee;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.OutputStream;

/**
 * Ombre Portée pour Android : une fenêtre (WebView) sur l'appli publiée sur GitHub Pages.
 * Après le premier lancement, l'appli marche hors ligne (son « service worker » garde une copie)
 * et se met à jour toute seule quand une nouvelle version est publiée.
 * Ce fichier ajoute ce qu'une WebView ne sait pas faire seule : enregistrer les fichiers exportés
 * (SVG, ZIP, PNG, notice) dans Téléchargements, choisir une image, le bouton retour, la couleur des barres.
 */
public class MainActivity extends Activity {

    static final String ADRESSE = BuildConfig.ADRESSE;
    private static final int REQ_CHOISIR = 1, REQ_ENREGISTRER = 2;

    private WebView web;
    private FrameLayout racine;
    private ValueCallback<Uri[]> choixFichier;
    private byte[] aEnregistrer;
    private boolean sombre;
    private Uri base;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        base = Uri.parse(ADRESSE);
        // Version de test seulement : la page peut être inspectée depuis le PC (Edge/Chrome, « inspect »)
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        // Affichage bord à bord, avec des marges pour la barre d'état, la barre du bas et le clavier
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        racine = new FrameLayout(this);
        web = new WebView(this);
        racine.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(racine);
        ViewCompat.setOnApplyWindowInsetsListener(racine, (v, ins) -> {
            Insets b = ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        sombre = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        appliquerApparence();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        web.addJavascriptInterface(new Pont(), "OmbrePorteeAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (dansLAppli(req.getUrl())) return false;
                ouvrirAilleurs(req.getUrl());       // liens externes : dans le navigateur
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                // Tout premier lancement sans internet : petite page d'explication avec « Réessayer »
                if (req.isForMainFrame()) view.loadDataWithBaseURL(null, pageHorsLigne(), "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (choixFichier != null) choixFichier.onReceiveValue(null);
                choixFichier = cb;
                boolean images = false, autres = false;
                String[] acc = p.getAcceptTypes();
                if (acc != null) for (String a : acc) {
                    if (a == null || a.isEmpty()) continue;
                    if (a.startsWith("image/")) images = true; else autres = true;
                }
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(images && !autres ? "image/*" : "*/*");
                    startActivityForResult(Intent.createChooser(i, "Choisir"), REQ_CHOISIR);
                } catch (Exception e) {
                    choixFichier = null;
                    return false;
                }
                return true;
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::retour);
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        if (web.getUrl() == null) web.loadUrl(ADRESSE);
    }

    private boolean dansLAppli(Uri u) {
        return u != null && base.getHost() != null && base.getHost().equals(u.getHost()) && base.getPort() == u.getPort()
                && u.getPath() != null && u.getPath().startsWith(base.getPath());
    }

    private void ouvrirAilleurs(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucune appli ne peut ouvrir ce lien.", Toast.LENGTH_SHORT).show();
        }
    }

    private String pageHorsLigne() {
        String fond = sombre ? "#121014" : "#F4F2EE", texte = sombre ? "#F1EDE6" : "#1B1916";
        return "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<body style='font-family:sans-serif;background:" + fond + ";color:" + texte + ";display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px'>"
                + "<div><h2>Connexion nécessaire</h2><p>Au tout premier lancement, Ombre Portée a besoin d'internet pour s'installer.<br>Ensuite, il marche aussi hors ligne.</p>"
                + "<p><button style='font-size:1.1em;padding:12px 22px;border-radius:12px;border:0;background:#C2410C;color:#fff' onclick=\"location.href='" + ADRESSE + "'\">Réessayer</button></p></div>";
    }

    /** Retour : la page ferme d'abord son tiroir ou son dialogue ouvert ; sinon on quitte. */
    private void retour() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("(window.ombrePorteeRetour && window.ombrePorteeRetour()) ? 'oui' : 'non'", (r) -> {
            if (r == null || !r.contains("oui")) {
                if (web.canGoBack()) web.goBack(); else finish();
            }
        });
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        retour();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CHOISIR) {
            if (choixFichier == null) return;
            Uri[] res = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) res = new Uri[]{data.getData()};
            choixFichier.onReceiveValue(res);
            choixFichier = null;
        } else if (requestCode == REQ_ENREGISTRER) {
            boolean ok = false;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && aEnregistrer != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    if (out != null) {
                        out.write(aEnregistrer);
                        ok = true;
                    }
                } catch (Exception ignored) {
                }
            }
            aEnregistrer = null;
            Toast.makeText(this, ok ? "Fichier enregistré" : "Fichier non enregistré", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void appliquerApparence() {
        racine.setBackgroundColor(sombre ? 0xFF121014 : 0xFFF4F2EE);
        WindowInsetsControllerCompat barres = WindowCompat.getInsetsController(getWindow(), racine);
        barres.setAppearanceLightStatusBars(!sombre);
        barres.setAppearanceLightNavigationBars(!sombre);
    }

    /** Enregistre un fichier exporté dans Téléchargements/Ombre Portée (Android 10 et plus). */
    private boolean enregistrer(String nom, String type, byte[] octets) throws Exception {
        ContentResolver cr = getContentResolver();
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Ombre Portée");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri dest = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (dest == null) return false;
            try (OutputStream out = cr.openOutputStream(dest)) {
                if (out == null) return false;
                out.write(octets);
            }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(dest, v, null, null);
            return true;
        }
        // Android 8 et 9 : l'utilisateur choisit où enregistrer
        aEnregistrer = octets;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type).putExtra(Intent.EXTRA_TITLE, nom);
        startActivityForResult(i, REQ_ENREGISTRER);
        return true;
    }

    /** Fonctions appelées par la page (window.OmbrePorteeAndroid). */
    private class Pont {
        private final Handler ui = new Handler(Looper.getMainLooper());

        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

        /** Le thème de la page : couleurs des barres du téléphone. */
        @JavascriptInterface
        public void setDark(boolean nuit) {
            ui.post(() -> {
                sombre = nuit;
                appliquerApparence();
            });
        }

        /** Enregistre un fichier (données en base64). Renvoie false en cas d'échec. */
        @JavascriptInterface
        public boolean saveFile(String nom, String type, String base64) {
            try {
                byte[] octets = Base64.decode(base64, Base64.DEFAULT);
                final String n = nom.replaceAll("[\\\\/:*?\"<>|]", "_");
                ui.post(() -> {
                    try {
                        boolean ok = enregistrer(n, type == null || type.isEmpty() ? "application/octet-stream" : type, octets);
                        if (ok && Build.VERSION.SDK_INT >= 29) Toast.makeText(MainActivity.this, "Enregistré dans Téléchargements/Ombre Portée : " + n, Toast.LENGTH_LONG).show();
                        if (!ok) Toast.makeText(MainActivity.this, "Fichier non enregistré", Toast.LENGTH_LONG).show();
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Fichier non enregistré : " + e.getMessage(), Toast.LENGTH_LONG).show();
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
