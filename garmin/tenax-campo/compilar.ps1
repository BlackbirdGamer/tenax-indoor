# TENAX · campo de datos para Garmin — lo prepara todo en el PC con un solo comando.
# Uso (en PowerShell):
#   irm https://raw.githubusercontent.com/BlackbirdGamer/tenax-indoor/main/garmin/tenax-campo/compilar.ps1 | iex
#   Para el paquete de la tienda:  $env:TENAX_TIENDA='1'; irm .../compilar.ps1 | iex
# Qué hace: baja el código del campo, comprueba Java y el SDK de Garmin, crea tu clave de desarrollador si no la
# tienes (y te dice dónde guardarla), compila para Edge 530 y Fenix 6 Pro, abre el simulador y la carpeta con
# los archivos listos para copiar al aparato. Con TENAX_TIENDA=1 crea además TENAX.iq para subir a la tienda.
$ErrorActionPreference = 'Stop'
$Repo = 'https://raw.githubusercontent.com/BlackbirdGamer/tenax-indoor/main/garmin/tenax-campo'
$Base = Join-Path $env:USERPROFILE 'TENAX-campo'
$KeyDir = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'TENAX-clave-garmin'
$Key = Join-Path $KeyDir 'developer_key.der'
$Devices = @('edge530', 'fenix6pro')
function Paso($t) { Write-Host "`n== $t" -ForegroundColor Yellow }
function Bien($t) { Write-Host "   OK  $t" -ForegroundColor Green }
function Falta($t) { Write-Host "   FALTA  $t" -ForegroundColor Red }

Paso '1/6 Bajando el código del campo TENAX'
$files = 'manifest.xml', 'monkey.jungle', 'source/TenaxApp.mc', 'source/TenaxBackground.mc', 'source/TenaxField.mc',
  'resources/drawables/drawables.xml', 'resources/drawables/launcher_icon.png', 'resources/settings/properties.xml',
  'resources/settings/settings.xml', 'resources/strings/strings.xml'
foreach ($f in $files) {
  $dst = Join-Path $Base $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
  Invoke-WebRequest -UseBasicParsing -Uri "$Repo/$f" -OutFile $dst
}
Bien "Código en $Base"

$ErrorActionPreference = 'Continue'  # PowerShell 5.1 corta si java/monkeyc escriben avisos
Paso '2/6 Comprobando Java (hace falta 11 o más nuevo)'
function JavaBueno {
  # Busca primero un JDK de Adoptium/Microsoft/Oracle >= 11; si no, el java del PATH si es >= 11.
  $cands = @()
  foreach ($root in @("$env:ProgramFiles\Eclipse Adoptium", "$env:ProgramFiles\Microsoft", "$env:ProgramFiles\Java")) {
    if (Test-Path $root) { $cands += Get-ChildItem $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^jdk-?(1[1-9]|[2-9]\d)' } | ForEach-Object { Join-Path $_.FullName 'bin\java.exe' } }
  }
  $p = Get-Command java -ErrorAction SilentlyContinue; if ($p) { $cands += $p.Source }
  foreach ($j in $cands) {
    if (-not (Test-Path $j)) { continue }
    $v = (& $j -version 2>&1 | Out-String)
    if ($v -match 'version "(\d+)' -and [int]$Matches[1] -ge 11) { return $j }
  }
  return $null
}
$java = JavaBueno
if (-not $java) {
  Write-Host '   Tu Java es antiguo o no hay. Instalando Java 17 (Temurin JDK) con winget... (Windows puede pedir permiso)'
  try { winget install --id EclipseAdoptium.Temurin.17.JDK -e --source winget --silent --accept-package-agreements --accept-source-agreements | Out-Null } catch {}
  $java = JavaBueno
}
if (-not $java) { Falta 'Java 17. Instálalo desde https://adoptium.net (Temurin 17, JDK, Windows x64 .msi) y vuelve a lanzar este comando.'; Start-Process 'https://adoptium.net/temurin/releases/?version=17&os=windows&arch=x64&package=jdk'; return }
$env:JAVA_HOME = Split-Path (Split-Path $java)
$env:Path = (Split-Path $java) + ';' + $env:Path   # el SDK usará este Java y no el 8
Bien "Java: $java"

Paso '3/6 Buscando el SDK de Garmin (Connect IQ)'
$ciq = Join-Path $env:APPDATA 'Garmin\ConnectIQ'
$sdk = Get-ChildItem (Join-Path $ciq 'Sdks') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
if (-not $sdk) {
  Falta 'el SDK. Descarga el «SDK Manager» de https://developer.garmin.com/connect-iq/sdk/ , entra con tu cuenta de Garmin, descarga el SDK más nuevo y, en «Devices», Edge 530 y Fenix 6 Pro. Luego vuelve a lanzar este comando.'
  Start-Process 'https://developer.garmin.com/connect-iq/sdk/'; return
}
$bin = Join-Path $sdk.FullName 'bin'
$missing = $Devices | Where-Object { -not (Test-Path (Join-Path $ciq "Devices\$_")) }
if ($missing) { Falta ("en el SDK Manager, pestaña Devices, descarga: " + ($missing -join ', ') + '. Luego vuelve a lanzar este comando.'); return }
Bien "SDK $($sdk.Name) con Edge 530 y Fenix 6 Pro"

Paso '4/6 Tu clave de desarrollador'
if (-not (Test-Path $Key)) {
  New-Item -ItemType Directory -Force -Path $KeyDir | Out-Null
  $gen = Join-Path $env:TEMP 'TenaxGenKey.java'
  @'
import java.nio.file.*; import java.security.*;
public class TenaxGenKey { public static void main(String[] a) throws Exception {
  KeyPairGenerator g = KeyPairGenerator.getInstance("RSA"); g.initialize(4096);
  Files.write(Paths.get(a[0]), g.generateKeyPair().getPrivate().getEncoded()); } }
'@ | Set-Content -Encoding ASCII $gen
  & $java $gen $Key 2>&1 | Out-Null
  if (-not (Test-Path $Key)) { Falta 'no se pudo crear la clave (hace falta Java JDK 11 o más nuevo).'; return }
  Bien "Clave nueva creada en $Key"
  Write-Host '   IMPORTANTE: haz una copia de esa carpeta (pendrive o nube privada). Sin esta clave no se pueden publicar actualizaciones del campo.' -ForegroundColor Cyan
} else { Bien "Usando tu clave de $Key" }

Paso '5/6 Compilando'
New-Item -ItemType Directory -Force -Path (Join-Path $Base 'bin') | Out-Null
Push-Location $Base
$ok = $true
foreach ($d in $Devices) {
  $out = "bin\TENAX-$d.prg"
  & (Join-Path $bin 'monkeyc.bat') -f monkey.jungle -d $d -o $out -y $Key -r -w 2>&1 | Where-Object { $_ -match 'ERROR|BUILD' } | ForEach-Object { Write-Host "   $d · $_" }
  if (Test-Path $out) { Bien "$out" } else { Falta "no se pudo compilar para $d (copia el texto rojo de arriba y pásaselo a Claude)"; $ok = $false }
}
if ($env:TENAX_TIENDA -eq '1') {
  Write-Host '   Creando el paquete de la tienda (necesita TODOS los aparatos de la lista descargados en el SDK Manager)...'
  & (Join-Path $bin 'monkeyc.bat') -f monkey.jungle -e -o bin\TENAX.iq -y $Key -r -w 2>&1 | Where-Object { $_ -match 'ERROR|BUILD' } | ForEach-Object { Write-Host "   tienda · $_" }
  if (Test-Path 'bin\TENAX.iq') { Bien 'bin\TENAX.iq listo para subir'; Start-Process 'https://apps.garmin.com/developer/upload' } else { Falta 'TENAX.iq (mira el texto de arriba)' }
}
Pop-Location
if (-not $ok) { return }

Paso '6/6 Simulador y archivos para el aparato'
Start-Process (Join-Path $bin 'connectiq.bat')
Start-Sleep -Seconds 6
Start-Process (Join-Path $bin 'monkeydo.bat') -ArgumentList "`"$Base\bin\TENAX-edge530.prg`"", 'edge530'
explorer.exe (Join-Path $Base 'bin')
Write-Host "`nListo. En el simulador: menú Simulation > Activity Data y pulsa Play para ver datos moviéndose. Los ajustes del campo están en File > Edit Persistent Storage / App Settings." -ForegroundColor Green
Write-Host ('Para el Fenix 6 Pro en el simulador:  & "' + (Join-Path $bin 'monkeydo.bat') + '" "' + "$Base\bin\TENAX-fenix6pro.prg" + '" fenix6pro')
Write-Host 'Para el aparato de verdad: conéctalo por USB y arrastra TENAX-edge530.prg (o TENAX-fenix6pro.prg) a  Edge/Fenix > Internal Storage/Primary > GARMIN > Apps.'
