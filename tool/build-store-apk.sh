#!/usr/bin/env bash
# Builds the PhonePe Appstore APK on the owner's computer, signed with a
# private key that is never in this repository.
#
#   ./tool/build-store-apk.sh ~/.pahadigear/store.jks <version code> [output folder]
#
# First time only, create the key and back it up somewhere safe:
#   mkdir -p ~/.pahadigear && keytool -genkeypair -v -keystore ~/.pahadigear/store.jks \
#     -alias pahadigear -keyalg RSA -keysize 2048 -validity 10000
#
# Do not use android/pahadigear-test.jks: its password is public, so anyone
# could sign an "update" to the game.

set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${1:?path to the private keystore}"
CODE="${2:?version code, higher than the last upload}"
OUT="${3:-$HOME/Desktop/PhonePe-APKs}"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_HOME="$SDK"
TOOLS=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
TEST_CERT=5497a3e7

ASSETS=android/app/src/main/assets
rm -rf "$ASSETS/game"
mkdir -p "$ASSETS"
cp -R site "$ASSETS/game"
rm -rf "$ASSETS/game/index.html" "$ASSETS/game/site" "$ASSETS/game/sw.js"
# As in the website build: only the starter map travels with the app.
for d in "$ASSETS"/game/maps/*/; do
  [[ "$(basename "$d")" == rohtang ]] || (cd "$d" && rm -f map.json names.json sat.jpg ./*.bin)
done

python3 tool/store-bundle.py "$ASSETS/game"

(cd android && ./gradlew assembleRelease -Pstore -PversionCode="$CODE")

mkdir -p "$OUT"
DEST="$OUT/PahadiGear-build$CODE.apk"
ALIGNED=$(mktemp)
"$TOOLS/zipalign" -f -p 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$ALIGNED"
# Asks for the password, unless KS_PASS_FILE names a private file that holds it.
"$TOOLS/apksigner" sign --ks "$KEY" ${KS_PASS_FILE:+--ks-pass "file:$KS_PASS_FILE"} --out "$DEST" "$ALIGNED"
rm -f "$ALIGNED"

CERT=$("$TOOLS/apksigner" verify --print-certs "$DEST")
echo "$CERT" | grep -E 'DN|SHA-256' || true
if echo "$CERT" | grep -qi "$TEST_CERT"; then
  rm -f "$DEST"
  echo "FAIL  that is the public test key."
  exit 1
fi
ls -lh "$DEST"
