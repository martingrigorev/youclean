# Отдельное приложение Android для смартфонов

- **Пакет (Application ID):** `ru.cleanyoutube.app_mobile`
- **Название приложения:** `YouTube Чистый`
- **Итоговый APK:** `youtube_clean_mobile-debug.apk` / `youtube_clean_mobile-release.apk`
- **Особенности:** полностью отдельный смартфонный интерфейс без переключения на Android TV. Можно устанавливать на одном устройстве рядом с версией `_atv`.

## Сборка в одну команду
Требуются Android Studio и JDK 17.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_mobile:init
```

Далее откройте `android_mobile/android` в Android Studio (**Build → Build APK(s)**) или соберите через Gradle:

```bash
cd android_mobile/android && ./gradlew assembleDebug
```
