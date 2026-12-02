# MKX FPS Online — Android APK

This repository now includes a native Android WebView application under `app/`.

- Package: `com.maiconissoeoquee.mkxfpsonline`
- Minimum Android: 6.0 (API 23)
- Orientation: landscape
- Display: fullscreen / immersive
- Game URL: `https://mkx-fps-online.onrender.com`

The APK uses the hosted Node.js game server, so the browser and Android versions share the same multiplayer rooms. An internet connection is required. The app displays a retry screen if the service cannot be reached.

## Build

GitHub Actions builds the debug-signed APK on every push to `main` and on manual dispatch:

1. Open the repository's **Actions** tab.
2. Select **Build Android APK**.
3. Download the `MKX-FPS-Android-APK` artifact, or use the APK attached to the latest Android build release.

This debug APK is suitable for direct installation/testing. A Play Store release should use a separately managed release signing key.
