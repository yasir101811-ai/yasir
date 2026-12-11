# Deployment & Cross-Platform Delivery Guide

## 1. Web & PWA Deployment

The web app and Express backend run together on port `3000`:

```bash
npm run build
NODE_ENV=production npm start
```

### PWA Installation
- Configured via `vite-plugin-pwa` in `vite.config.ts` with `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, and `public/apple-touch-icon.png`.
- Desktop Chrome/Edge and Android Chrome users can install directly via the **Install App** button in the studio toolbar.
- iOS Safari users receive guided **Share -> Add to Home Screen** instructions.

## 2. Android Client Packaging (Capacitor)

> Note: An APK has **not** been compiled in this Linux web container. Follow these steps on a workstation with Android SDK / Android Studio installed to package the exact same web client connected to your deployed backend:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Dastaan Studio" "com.dastaan.studio" --web-dir=dist
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

- Configure `server.url` in `capacitor.config.ts` to point to your deployed HTTPS Cloud Run URL so Google Sign-In (`authDomain` allowlist) and `/api/*` endpoints share the same origin/backend.

## 3. Windows Desktop Installer (Electron / Tauri)

> Note: A Windows `.exe` / `.msi` installer has **not** been built in this Linux web container. On a Windows build machine (or GitHub Actions Windows runner):

### Option A: Tauri v2 (Recommended Lightweight Wrapper)
1. Install Rust + Tauri CLI (`cargo install tauri-cli`) and WebView2.
2. Initialize `src-tauri` pointing `frontendDist` to `../dist` (or your deployed HTTPS URL for Google OAuth).
3. Run `cargo tauri build` to generate the `.msi` and NSIS `.exe` installer.

### Option B: Electron Builder
1. Add `electron` and `electron-builder` as devDependencies on your build workstation.
2. Load your deployed HTTPS URL in `BrowserWindow` so Firebase Auth and `/api/*` operate identically to the web studio.
3. Run `npx electron-builder --win nsis` to produce the Windows installer.
