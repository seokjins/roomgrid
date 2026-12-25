import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kr.roomgrid.app',
  appName: 'RoomGrid',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 900,
      backgroundColor: '#0F172A',
    },
    SystemBars: {
      // index.html 의 viewport-fit=cover 를 미리 알려 첫 화면이 밀렸다 돌아오지 않게 함
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
