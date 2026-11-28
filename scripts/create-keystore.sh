#!/usr/bin/env bash
# Crea (una sola vez) la llave de firma de Gol Duelo para Google Play.
# GUÁRDALA EN UN LUGAR SEGURO: si se pierde, no podrás publicar actualizaciones
# (salvo que uses "Play App Signing", que Google recomienda y activa por defecto).
#
# Uso: ./scripts/create-keystore.sh [ruta-salida]
# Requiere `keytool` (viene con Java).
set -euo pipefail

OUT="${1:-$HOME/gol-duelo-release.jks}"
ALIAS="golduelo"

if [ -e "$OUT" ]; then
  echo "Ya existe $OUT. No se sobrescribe." >&2
  exit 1
fi
command -v keytool >/dev/null || { echo "Falta keytool (instala un JDK)." >&2; exit 1; }

read -r -s -p "Contraseña para el keystore (mín. 6 caracteres): " PASS; echo
read -r -s -p "Repítela: " PASS2; echo
[ "$PASS" = "$PASS2" ] || { echo "No coinciden." >&2; exit 1; }
[ "${#PASS}" -ge 6 ] || { echo "Muy corta." >&2; exit 1; }

keytool -genkeypair -v \
  -keystore "$OUT" -storetype JKS \
  -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" \
  -dname "CN=Gol Duelo, O=AtaydeFab, C=MX"

chmod 600 "$OUT"
echo
echo "Listo: $OUT"
echo
echo "Ahora sube estos valores a GitHub → Settings → Secrets and variables → Actions:"
echo "  ANDROID_KEYSTORE_BASE64   = (contenido de: base64 -w0 \"$OUT\")"
echo "  ANDROID_KEYSTORE_PASSWORD = la contraseña que escribiste"
echo "  ANDROID_KEY_ALIAS         = $ALIAS"
echo "  ANDROID_KEY_PASSWORD      = la misma contraseña"
echo
echo "Con la CLI de GitHub (gh) puedes hacerlo así:"
echo "  base64 -w0 \"$OUT\" | gh secret set ANDROID_KEYSTORE_BASE64"
echo "  gh secret set ANDROID_KEYSTORE_PASSWORD"
echo "  gh secret set ANDROID_KEY_ALIAS --body $ALIAS"
echo "  gh secret set ANDROID_KEY_PASSWORD"
echo
echo "Para firmar en tu computadora crea apps/client/android/keystore.properties (no se sube a git):"
echo "  storeFile=$OUT"
echo "  storePassword=..."
echo "  keyAlias=$ALIAS"
echo "  keyPassword=..."
