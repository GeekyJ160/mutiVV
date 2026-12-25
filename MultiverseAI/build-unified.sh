#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ -f app/src/main/assets/console/index.html ]] || { echo "Build console first: from repository root run npm ci && npm run android:assets" >&2; exit 2; }
: "${ANDROID_JAR:?Set path to Android 34 android.jar}"
: "${BUILD_TOOLS:?Set Android build-tools directory}"
: "${ECJ_JAR:?Set Eclipse Java compiler jar path}"
: "${MULTIVERSE_KEYSTORE:?Set a private debug keystore path outside source}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/test" dist
java -jar "$ECJ_JAR" -proc:none -8 -nowarn -d "$work/test" app/src/main/java/com/multiverse/connect/MeshProtocol.java tests/MeshProtocolTest.java
java -cp "$work/test" com.multiverse.connect.MeshProtocolTest
sed 's/<manifest xmlns:android=/<manifest package="com.multiverse.connect.unified" xmlns:android=/' app/src/main/AndroidManifest.xml > "$work/manifest.xml"
"$BUILD_TOOLS/aapt2" compile --dir app/src/main/res -o "$work/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$work/manifest.xml" --min-sdk-version 26 --target-sdk-version 34 --version-code 3 --version-name 0.3.0 -A app/src/main/assets -o "$work/unsigned.apk" "$work/res.zip"
java -jar "$ECJ_JAR" -proc:none -8 -nowarn -cp "$ANDROID_JAR" -d "$work/classes" app/src/main/java/com/multiverse/connect/*.java
mapfile -t files < <(find "$work/classes" -name '*.class' | sort)
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$work/dex" "${files[@]}"
zip -j -q "$work/unsigned.apk" "$work/dex/classes.dex"
"$BUILD_TOOLS/zipalign" -f -p 4 "$work/unsigned.apk" "$work/aligned.apk"
if [[ ! -f "$MULTIVERSE_KEYSTORE" ]]; then
  keytool -genkeypair -storetype JKS -keystore "$MULTIVERSE_KEYSTORE" -storepass android -keypass android -alias multiverseunified -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Multiverse AI Unified Development" -noprompt
fi
"$BUILD_TOOLS/apksigner" sign --ks "$MULTIVERSE_KEYSTORE" --ks-key-alias multiverseunified --ks-pass pass:android --key-pass pass:android --out dist/MultiverseAI-Unified-v0.3.0.apk "$work/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs dist/MultiverseAI-Unified-v0.3.0.apk
"$BUILD_TOOLS/zipalign" -c -p 4 dist/MultiverseAI-Unified-v0.3.0.apk
"$BUILD_TOOLS/aapt2" dump badging dist/MultiverseAI-Unified-v0.3.0.apk
