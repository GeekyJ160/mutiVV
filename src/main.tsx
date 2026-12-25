import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import App from './App.tsx';
import './index.css';

if (Capacitor.isNativePlatform()) {
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  void StatusBar.setBackgroundColor({ color: '#07090E' }).catch(() => {});
  void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});

  void CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      void CapApp.minimizeApp().catch(() => {
        void CapApp.exitApp();
      });
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
