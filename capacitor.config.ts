import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.designs8848.khajaos",
  appName: "KhajaOS",
  webDir: "dist",
  server: {
    // Load the live app so every web version push updates the APK instantly.
    url: "https://khajaos.vercel.app",
    cleartext: false,
  },
  android: {
    backgroundColor: "#20B486",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#20B486",
      showSpinner: false,
    },
    StatusBar: {
      style: "LIGHT",
      backgroundColor: "#20B486",
    },
  },
};

export default config;
