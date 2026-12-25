const baseUrl = (process.env.CAPACITOR_SERVER_URL || '').replace(/\/+$/, '');

const config = {
  appId: 'ru.cleanyoutube.app_mobile',
  appName: 'YouTube Чистый',
  webDir: '../dist-mobile',
  server: {
    // Prefer local locked dist-mobile bundle talking to VITE_API_BASE_URL.
    // Optional remote override stays locked to mobile mode.
    url: baseUrl ? `${baseUrl}/?mode=mobile` : undefined,
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    path: 'android',
    backgroundColor: '#0f0f0f',
    appendUserAgent: 'CleanYTMobile Smartphone',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 700,
      backgroundColor: '#0f0f0f',
      showSpinner: false,
    },
  },
};

export default config;
