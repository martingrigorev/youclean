# Сборка приложений YouTube Чистый

В проекте подготовлены **четыре раздельные сборки** с автоматическим выпуском в **GitHub Releases**:

1. **Android для смартфонов** — `youtube_clean_mobile-<версия>.apk` (`ru.cleanyoutube.app_mobile`, только мобильный интерфейс).
2. **Android TV (`_atv`)** — `youtube_clean_atv-<версия>.apk` (`ru.cleanyoutube.app_atv`, только интерфейс Android TV с управлением пультом).
3. **Windows (Electron)**:
   - установщик `YouTube-Clean-Setup-<версия>.exe` (NSIS);
   - портативная версия `YouTube-Clean-Portable-<версия>.exe`.
   Рамка окна автоматически сливается со светлой и тёмной темой (`titleBarOverlay`).
4. **Web / Server (Node.js + SQLite + PWA)** — `youtube-clean-web-<версия>.tar.gz`.

---

## 1. Автоматическая сборка на GitHub Releases (рекомендуется)

В репозитории настроен workflow `.github/workflows/release.yml`:

- При каждом `push` в `main` / `master`, при пуше тега `v*` (например `v1.0.0`) или ручном запуске (**Actions → Build & Publish Release → Run workflow**) GitHub автоматически собирает **все платформы параллельно** и сразу публикует готовые файлы + `SHA256SUMS.txt` в раздел **Releases**.
- **Необязательные переменные репозитория** (*Settings → Secrets and variables → Actions → Variables*):
  - `VITE_API_BASE_URL` — адрес вашего сервера (например `https://your-server.example.com`), чтобы приложения сразу подключались к базе SQLite и переводчику.
  - `CAPACITOR_SERVER_URL` — альтернативный удалённый URL для Android-оболочки (если не задан, используется встроенный бандл с `VITE_API_BASE_URL`).
- **Необязательные секреты подписи Android APK** (*Settings → Secrets and variables → Actions → Secrets*):
  - `ANDROID_KEYSTORE_BASE64` — keystore в формате base64;
  - `ANDROID_KEYSTORE_PASSWORD` — пароль keystore;
  - `ANDROID_KEY_ALIAS` — alias ключа;
  - `ANDROID_KEY_PASSWORD` — пароль ключа (если не задан, используется пароль keystore).
  Если секреты не заданы, APK автоматически собираются в устанавливаемом debug-подписанном виде (`*-debug.apk`).

---

## 2. Мгновенная установка (PWA)
Откройте приложение в Chrome/Edge на **Android** или **Windows** и нажмите **«Установить»**.

## 3. Локальная сборка (при необходимости)

### Windows (.exe установщик и portable)
```bash
npm install -D electron electron-builder
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run win:build
```
Файлы появятся в `release/`.

### Android для смартфонов (`android_mobile/`)
Требуются Android Studio + JDK 21:
```bash
npm install @capacitor/core@^7 @capacitor/cli@^7 @capacitor/android@^7
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_mobile:init
cd android_mobile/android && ./gradlew assembleDebug
```

### Android TV (`android_atv/`)
Требуются Android Studio + JDK 21:
```bash
npm install @capacitor/core@^7 @capacitor/cli@^7 @capacitor/android@^7
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_atv:init
cd android_atv/android && ./gradlew assembleDebug
```

Оба Android-пакета имеют разные Application ID и ставятся рядом на одном устройстве без конфликтов.
