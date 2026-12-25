#!/usr/bin/env bash
set -euo pipefail

# Scaffold & sync separate Android TV app (ru.cleanyoutube.app_atv)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ATV_DIR="$ROOT_DIR/android_atv"
TMP_CAP_CONFIG="$ROOT_DIR/capacitor.config.json"

cleanup() {
  rm -f "$TMP_CAP_CONFIG"
}
trap cleanup EXIT

cd "$ROOT_DIR"

echo "Сборка Android TV фронтенда (VITE_APP_TARGET=atv → dist-atv)..."
VITE_APP_TARGET=atv VITE_OUT_DIR=dist-atv npx vite build

# Generate temporary root capacitor.config.json with paths relative to repo root
# so Capacitor CLI 6/7/8 resolves dist-atv and android_atv/android reliably.
node --input-type=module -e '
  import { writeFileSync } from "node:fs";
  const baseUrl = (process.env.CAPACITOR_SERVER_URL || "").replace(/\/+$/, "");
  const cfg = {
    appId: "ru.cleanyoutube.app_atv",
    appName: "YouTube Чистый _atv",
    webDir: "dist-atv",
    server: {
      ...(baseUrl ? { url: `${baseUrl}/?mode=tv` } : {}),
      androidScheme: "https",
      cleartext: false,
    },
    android: {
      path: "android_atv/android",
      backgroundColor: "#0f0f0f",
      appendUserAgent: "CleanYTTV Leanback AndroidTV _atv",
      allowMixedContent: false,
      captureInput: true,
      webContentsDebuggingEnabled: false,
    },
    plugins: {
      SplashScreen: {
        launchShowDuration: 800,
        backgroundColor: "#0f0f0f",
        showSpinner: false,
      },
    },
  };
  writeFileSync("capacitor.config.json", JSON.stringify(cfg, null, 2) + "\n");
'

if [ ! -d "$ATV_DIR/android" ]; then
  echo "Инициализация отдельного Android TV проекта (android_atv/android)..."
  npx cap add android
fi

# Copy Leanback manifest, banner, strings, MainActivity
cp "$ATV_DIR/AndroidManifest.xml" "$ATV_DIR/android/app/src/main/AndroidManifest.xml"
mkdir -p "$ATV_DIR/android/app/src/main/res/drawable"
mkdir -p "$ATV_DIR/android/app/src/main/res/values"
mkdir -p "$ATV_DIR/android/app/src/main/java/ru/cleanyoutube/app_atv"

cp "$ROOT_DIR/public/tv-banner-320x180.png" "$ATV_DIR/android/app/src/main/res/drawable/tv_banner.png"
cp "$ATV_DIR/res/values/strings.xml" "$ATV_DIR/android/app/src/main/res/values/strings.xml"
cp "$ATV_DIR/MainActivity.java" "$ATV_DIR/android/app/src/main/java/ru/cleanyoutube/app_atv/MainActivity.java"

# Apply APK output name youtube_clean_atv-*.apk if not already included
GRADLE_FILE="$ATV_DIR/android/app/build.gradle"
if [ -f "$GRADLE_FILE" ] && ! grep -q "apk-naming.gradle" "$GRADLE_FILE"; then
  echo "" >> "$GRADLE_FILE"
  echo "apply from: '../../apk-naming.gradle'" >> "$GRADLE_FILE"
fi

npx cap sync android

echo "Готово! Отдельный проект Android TV подготовлен в android_atv/android"
echo "APK: android_atv/android/app/build/outputs/apk/debug/youtube_clean_atv-debug.apk"
