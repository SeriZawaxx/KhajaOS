# KhajaOS Android App (APK wrapper)

Capacitor wrapper loading the live app at https://khajaos.vercel.app, so every
web version push updates the app instantly — no new APK needed for updates.

- App ID: com.designs8848.khajaos
- Build: GitHub Actions workflow "Build KhajaOS Android APK" (manual dispatch
  or push touching android/) produces a debug APK artifact.
- Local build: npm install && npm run build && npx cap sync android &&
  cd android && ./gradlew assembleDebug (needs JDK 17 + Android SDK).
- Play Store release needs a signed release build (keystore) — not yet set up.
