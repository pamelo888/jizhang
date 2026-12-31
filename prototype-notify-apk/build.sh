#!/bin/bash
# 准备：android-all-14-robolectric-10818077.jar（Maven Central）放在 ~/apk/lib/
# 测试：见 README
# 用法：KEYSTORE=密钥路径 KEYPASS=密码 ./build.sh [输出.apk]
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?}" "${KEYPASS:?}"
OUT=$(realpath -m "${1:-$HOME/apk/notify.apk}")
W=$HOME/apk/build; rm -rf "$W"; mkdir -p "$W/classes" "$W/gen"
SDK=$HOME/apk/lib/android-all-14-robolectric-10818077.jar
aapt package -f -M AndroidManifest.xml -S res -I "$SDK" -F "$W/app.apk"
javac -nowarn -encoding UTF-8 --release 8 -classpath "$SDK" -d "$W/classes" src/my/jizhang/notify/*.java
dalvik-exchange --dex --min-sdk-version=26 --output="$W/classes.dex" "$W/classes"
(cd "$W" && aapt add app.apk classes.dex)
zipalign -f 4 "$W/app.apk" "$W/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out "$OUT" "$W/aligned.apk"
apksigner verify --verbose "$OUT"
