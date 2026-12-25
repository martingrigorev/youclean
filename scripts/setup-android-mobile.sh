#!/usr/bin/env bash
set -euo pipefail

# Build & scaffold standalone smartphone-only Android app (ru.cleanyoutube.app_mobile)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
MOBILE_DIR="$ROOT_DIR/android_mobile"
TMP_CAP_CONFIG="$ROOT_DIR/capacitor.config.json"

cleanup() {
  rm -f "$TMP_CAP_CONFIG"
}
trap cleanup EXIT

cd "$ROOT_DIR"

echo "Сборка смартфонного фронтенда (VITE_APP_TARGET=mobile → dist-mobile)..."
VITE_APP_TARGET=mobile VITE_OUT_DIR=dist-mobile npx vite build

# Generate temporary root capacitor.config.json from android_mobile/capacitor.config.ts
# with paths relative to repo root so Capacitor CLI 6/7/8 resolves dist-mobile and android_mobile/android reliably.
node --input-type=module -e '
  import { writeFileSync } from "node:fs";
  const baseUrl = (process.env.CAPACITOR_SERVER_URL || "").replace(/\/+$/, "");
  const cfg = {
    appId: "ru.cleanyoutube.app_mobile",
    appName: "YouTube Чистый",
    webDir: "dist-mobile",
    server: {
      ...(baseUrl ? { url: `${baseUrl}/?mode=mobile` } : {}),
      androidScheme: "https",
      cleartext: false,
    },
    android: {
      path: "android_mobile/android",
      backgroundColor: "#0f0f0f",
      appendUserAgent: "CleanYTMobile Smartphone",
      allowMixedContent: false,
      captureInput: true,
      webContentsDebuggingEnabled: false,
    },
    plugins: {
      SplashScreen: {
        launchShowDuration: 700,
        backgroundColor: "#0f0f0f",
        showSpinner: false,
      },
    },
  };
  writeFileSync("capacitor.config.json", JSON.stringify(cfg, null, 2) + "\n");
'

if [ ! -d "$MOBILE_DIR/android" ]; then
  echo "Инициализация отдельного проекта смартфонов (android_mobile/android)..."
  npx cap add android
fi

# Copy smartphone manifest, strings, MainActivity
cp "$MOBILE_DIR/AndroidManifest.xml" "$MOBILE_DIR/android/app/src/main/AndroidManifest.xml"
mkdir -p "$MOBILE_DIR/android/app/src/main/res/values"
mkdir -p "$MOBILE_DIR/android/app/src/main/java/ru/cleanyoutube/app_mobile"

cp "$MOBILE_DIR/res/values/strings.xml" "$MOBILE_DIR/android/app/src/main/res/values/strings.xml"
cp "$MOBILE_DIR/MainActivity.java" "$MOBILE_DIR/android/app/src/main/java/ru/cleanyoutube/app_mobile/MainActivity.java"

# Apply APK output name youtube_clean_mobile-*.apk if not already included
GRADLE_FILE="$MOBILE_DIR/android/app/build.gradle"
if [ -f "$GRADLE_FILE" ] && ! grep -q "apk-naming.gradle" "$GRADLE_FILE"; then
  echo "" >> "$GRADLE_FILE"
  echo "apply from: '../../apk-naming.gradle'" >> "$GRADLE_FILE"
fi

npx cap sync android

echo "Готово! Отдельный проект для смартфонов подготовлен в android_mobile/android"
echo "APK: android_mobile/android/app/build/outputs/apk/debug/youtube_clean_mobile-debug.apk"
