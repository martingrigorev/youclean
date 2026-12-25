const baseUrl = (process.env.CAPACITOR_SERVER_URL || '').replace(/\/+$/, '');

const config = {
  appId: 'ru.cleanyoutube.app_atv',
  appName: 'YouTube Чистый _atv',
  webDir: '../dist-atv',
  server: {
    // Prefer local locked dist-atv bundle talking to VITE_API_BASE_URL.
    // Optional remote override stays locked to Android TV mode.
    url: baseUrl ? `${baseUrl}/?mode=tv` : undefined,
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    path: 'android',
    backgroundColor: '#0f0f0f',
    // Forces authentic Android TV UI in src/hooks/usePWAInstall.ts
    appendUserAgent: 'CleanYTTV Leanback AndroidTV _atv',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      backgroundColor: '#0f0f0f',
      showSpinner: false,
    },
  },
};

export default config;
