#!/usr/bin/env bash
# Prueba de humo en un emulador o dispositivo: instala el APK, abre la app
# y comprueba que siga viva y sin "FATAL EXCEPTION" tras unos segundos.
# Uso: ./scripts/android-smoke.sh ruta/al.apk [segundos]
set -euo pipefail
APK="$1"
WAIT="${2:-25}"
PKG="com.ataydefab.golduelo"

adb wait-for-device
adb install -r "$APK"
adb logcat -c
adb shell am start -W -n "$PKG/.MainActivity"
sleep "$WAIT"
mkdir -p android-smoke
adb exec-out screencap -p > android-smoke/screen.png || true
adb logcat -d > android-smoke/logcat.txt || true

if ! adb shell pidof "$PKG" >/dev/null; then
  echo "FALLO: la app no está en ejecución"
  grep -n -A20 "FATAL EXCEPTION" android-smoke/logcat.txt || true
  exit 1
fi
if grep -q "FATAL EXCEPTION" android-smoke/logcat.txt; then
  echo "FALLO: hubo una excepción fatal"
  grep -n -A20 "FATAL EXCEPTION" android-smoke/logcat.txt
  exit 1
fi
if grep -E "chromium.*Uncaught" android-smoke/logcat.txt; then
  echo "AVISO: errores de JavaScript en la consola (ver android-smoke/logcat.txt)"
fi
echo "OK: la app abrió y sigue en ejecución tras ${WAIT}s"
