# Отдельное приложение Android TV (`_atv`)

- **Пакет (Application ID):** `ru.cleanyoutube.app_atv`
- **Название на ТВ:** `YouTube Чистый _atv`
- **Итоговый APK:** `youtube_clean_atv-debug.apk` / `youtube_clean_atv-release.apk`
- **Особенности:** полностью отдельный проект от смартфонной версии без кнопки выхода в обычный режим. Ставится рядом со смартфонным APK на одном устройстве и всегда открывает интерфейс Android TV с управлением стрелками, OK, Назад и медиа-кнопками пульта.

## Сборка в одну команду
Требуются Android Studio и JDK 17.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
VITE_API_BASE_URL="https://ВАШ_СЕРВЕР" npm run android_atv:init
```

Далее откройте `android_atv/android` в Android Studio (**Build → Build APK(s)**) или соберите через Gradle:

```bash
cd android_atv/android && ./gradlew assembleDebug
```
