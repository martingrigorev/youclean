const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cleanYtDesktop', {
  platform: process.platform,
  isDesktop: true,
  setTheme: (theme) => {
    if (theme === 'dark' || theme === 'light') {
      ipcRenderer.send('window:setTheme', theme);
    }
  },
});
