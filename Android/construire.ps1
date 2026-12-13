# Construit Ombre Portée pour Android : APK à installer (et AAB pour Google Play).
# Utilisation : double-clic sur « Construire l'APK.cmd », ou dans PowerShell :  .\construire.ps1
# L'appli Android ouvre https://dongreengo.github.io/ombre-portee/ : une nouvelle version publiée sur GitHub
# arrive toute seule dans l'appli. Il ne faut reconstruire l'APK que si ce dossier Android change.
# Version de test :  .\construire.ps1 -Test  → APK « Ombre Portée (test) » qui ouvre le serveur du PC (lancer.ps1),
# relié à l'émulateur ou au téléphone (branché en USB) par :  adb reverse tcp:8771 tcp:8771
param([switch]$Test)
trap {
    Write-Host ''
    Write-Host "ERREUR : $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Fais une capture de cette fenetre et envoie-la.' -ForegroundColor Yellow
    exit 1
}
$ErrorActionPreference = 'Stop'
function Etape($texte) { Write-Host ''; Write-Host "==> $texte" -ForegroundColor Cyan }
Write-Host 'Construction de Ombre Portee pour Android' -ForegroundColor Green
Write-Host 'La premiere fois, ca peut prendre 3 a 10 minutes. Ne ferme pas cette fenetre.'
$debut = Get-Date
$ici     = Split-Path -Parent $MyInvocation.MyCommand.Path
$outils  = 'C:\Users\kriss\android-outils'
$appli   = Split-Path -Parent $ici
$projets = Split-Path -Parent $appli
$myfavs  = (Get-ChildItem $projets -Directory | Where-Object { $_.Name -like 'Myfav*' -and $_.Name -notlike '*sauvegarde*' } | Select-Object -First 1).FullName

# 1) Icônes Android (toutes les tailles) à partir des icônes de l'appli
Etape '1/4 Icones Android'
Add-Type -AssemblyName System.Drawing
function Save-Icon($source, $taille, $chemin) {
    $src = [System.Drawing.Image]::FromFile($source)
    New-Item -ItemType Directory -Force (Split-Path $chemin) | Out-Null
    $bmp = New-Object System.Drawing.Bitmap $taille, $taille
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'
    $g.DrawImage($src, 0, 0, $taille, $taille)
    $g.Dispose(); $bmp.Save($chemin, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $src.Dispose()
}
$icone   = Join-Path $appli 'icones\icon-512.png'
$iconeBg = Join-Path $appli 'icones\icon-maskable-512.png'    # pleine page : pour les icônes « adaptatives »
$res = Join-Path $ici 'app\src\main\res'
@{ 'mdpi' = 1; 'hdpi' = 1.5; 'xhdpi' = 2; 'xxhdpi' = 3; 'xxxhdpi' = 4 }.GetEnumerator() | ForEach-Object {
    Save-Icon $icone   ([int](48 * $_.Value))  (Join-Path $res "mipmap-$($_.Key)\ic_launcher.png")
    Save-Icon $iconeBg ([int](108 * $_.Value)) (Join-Path $res "mipmap-$($_.Key)\ic_launcher_fond.png")
}

# 2) Signature : la même clé que Myfav's (préparée par le construire.ps1 de Myfav's). La version de test n'en a pas besoin.
Etape '2/4 Signature (meme cle que Myfav''s)'
if (-not $Test) {
    $sigProps = Join-Path $myfavs 'Android - signature.properties'
    if (-not (Test-Path $sigProps)) { throw "Signature introuvable : lance d'abord une fois le construire.ps1 de Myfav's." }
    Copy-Item $sigProps (Join-Path $ici 'signature.properties') -Force
} else { Write-Host 'Version de test : signature de debogage.' }

# 3) Construction, dans une copie au chemin sans accent (Gradle refuse « Ombre Portée »)
Etape '3/4 Construction avec Gradle (les lignes « > Task » montrent que ca avance)'
$chantier = Join-Path $outils 'construction\ombre-portee'
New-Item -ItemType Directory -Force $chantier | Out-Null
robocopy $ici $chantier /MIR /XD build .gradle /XF derniere-construction.log local.properties /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copie vers $chantier impossible." }
if (Test-Path (Join-Path $ici 'signature.properties')) { Move-Item (Join-Path $ici 'signature.properties') (Join-Path $chantier 'signature.properties') -Force }
"sdk.dir=$($outils.Replace('\','/'))/sdk" | Set-Content -Encoding ASCII (Join-Path $chantier 'local.properties')
$env:JAVA_HOME = Join-Path $outils 'jdk'
$env:ANDROID_HOME = Join-Path $outils 'sdk'
# une construction précédente interrompue (fenêtre fermée) peut rester en mémoire et tout bloquer
$restes = Get-CimInstance Win32_Process -Filter "Name='java.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'gradle' }
if ($restes) { Write-Host "Arret de $(@($restes).Count) ancienne(s) construction(s) restee(s) en memoire..."; $restes | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } ; Start-Sleep 2 }
$journal = Join-Path $ici 'derniere-construction.log'
Write-Host "(Tout est aussi note dans $journal)"
[string[]]$taches = if ($Test) { 'assembleDebug' } else { 'assembleRelease', 'bundleRelease' }
Push-Location $chantier
try {
    $ErrorActionPreference = 'Continue'      # les simples remarques de Java ne sont pas des erreurs
    & (Join-Path $outils 'gradle-8.14.3\bin\gradle.bat') --no-daemon --console=plain --warning-mode none @taches 2>&1 |
        Where-Object { "$_" -notmatch 'deprecated API|Recompile with -Xlint|^\s*$' } | ForEach-Object { "$(Get-Date -Format HH:mm:ss) $_" } | Tee-Object -FilePath $journal
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { throw "La construction a échoué (code $LASTEXITCODE)." }
} finally {
    Pop-Location
    Remove-Item (Join-Path $chantier 'signature.properties'), (Join-Path $ici 'signature.properties') -Force -ErrorAction SilentlyContinue
}

# 4) Résultat rangé dans un dossier clair
Etape '4/4 Rangement des fichiers'
$sortie = Join-Path $appli 'Android - fichiers prêts'
New-Item -ItemType Directory -Force $sortie | Out-Null
$v = ([regex]::Match((Get-Content (Join-Path $ici 'app\build.gradle') -Raw), "(?m)^\s*versionName\s+'([^']+)'")).Groups[1].Value
if ($Test) {
    Copy-Item (Join-Path $chantier 'app\build\outputs\apk\debug\app-debug.apk') (Join-Path $sortie "OmbrePortee-v$v-TEST-serveur-du-PC.apk") -Force
} else {
    Copy-Item (Join-Path $chantier 'app\build\outputs\apk\release\app-release.apk') (Join-Path $sortie "OmbrePortee-v$v-a-installer.apk") -Force
    Copy-Item (Join-Path $chantier 'app\build\outputs\bundle\release\app-release.aab') (Join-Path $sortie "OmbrePortee-v$v-pour-Google-Play.aab") -Force
}
$duree = [int]((Get-Date) - $debut).TotalSeconds
Write-Host ''
Write-Host "TERMINE en $duree s. L'APK est dans : $sortie" -ForegroundColor Green
if (-not $Test) { Write-Host "Copie « OmbrePortee-v$v-a-installer.apk » sur ton telephone et ouvre-le pour l'installer." }
if (-not $env:OMBRE_SANS_EXPLORATEUR) { Start-Process explorer.exe $sortie }
