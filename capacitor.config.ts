import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.geekyj160.multiverseai',
  appName: 'Multiverse AI',
  webDir: 'dist',
  android: {
    backgroundColor: '#07090E',
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#07090E',
      overlaysWebView: false,
    },
  },
};

export default config;
