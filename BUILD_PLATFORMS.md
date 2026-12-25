# Сборка приложений YouTube Чистый

В проекте подготовлены **три полностью раздельные нативные сборки** и мгновенная **PWA-версия**:

1. **Android для смартфонов** — `android_mobile/` → `youtube_clean_mobile.apk` (только мобильный интерфейс, без переключения на ТВ).
2. **Android TV (`_atv`)** — `android_atv/` → `youtube_clean_atv.apk` (только интерфейс Android TV с управлением пультом, без выхода в обычный режим).
3. **Windows (Electron)** — установщик `YouTube-Clean-Setup-*.exe` и портативный `YouTube-Clean-Portable-*.exe` с бесшовной рамкой окна, автоматически сливающейся со светлой и тёмной темой.

> Укажите адрес вашего сервера в `VITE_API_BASE_URL`, чтобы нативные приложения подключались к базе SQLite и переводчику Gemini.

## 1. Мгновенная установка (PWA)
Откройте приложение в Chrome/Edge на **Android** или **Windows** и нажмите **«Установить»**.

## 2. Windows (.exe установщик и portable)
```bash
npm install -D electron electron-builder
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run win:build
```
Готовые файлы появятся в папке `release/`:
- `YouTube-Clean-Setup-<версия>.exe` (установщик NSIS)
- `YouTube-Clean-Portable-<версия>.exe` (портативная версия)

Рамка окна использует `titleBarOverlay` и синхронизируется с активной темой приложения (`#0f0f0f` тёмная / `#ffffff` светлая), включая сохранение темы между запусками.

## 3. Android для смартфонов (`android_mobile/`, `ru.cleanyoutube.app_mobile`)
Требуются Android Studio + JDK 17.
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_mobile:init
```
Откройте `android_mobile/android` в Android Studio (**Build → Build APK(s)**) или выполните:
```bash
cd android_mobile/android && ./gradlew assembleDebug
```
Итоговый APK: `android_mobile/android/app/build/outputs/apk/debug/youtube_clean_mobile-debug.apk`.

## 4. Android TV (`android_atv/`, `ru.cleanyoutube.app_atv`)
Требуются Android Studio + JDK 17.
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_atv:init
```
Откройте `android_atv/android` в Android Studio или выполните:
```bash
cd android_atv/android && ./gradlew assembleDebug
```
Итоговый APK: `android_atv/android/app/build/outputs/apk/debug/youtube_clean_atv-debug.apk`.

Оба Android-пакета имеют разные Application ID и ставятся рядом на одном устройстве без конфликтов.
