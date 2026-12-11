# Deployment & Mobile Installation Guide

## 1. Desktop and laptop use

Dastaan Studio remains a web application. On Windows, macOS, Linux, desktops, and laptops, users open it in a supported browser through its HTTPS web address. A separate desktop installer is not required and is not part of the delivery target.

## 2. Mobile installation (PWA)

The existing Vite PWA configuration uses `vite-plugin-pwa`, a web app manifest, and the icons in `public/`.

- Android: open the deployed HTTPS app in Chrome and use the mobile **Install App** prompt (or Chrome menu -> **Install app / Add to Home screen**, depending on browser version).
- iPhone/iPad: open the deployed HTTPS app in Safari, tap **Share**, then **Add to Home Screen**.
- The in-app installation control is intentionally shown only on mobile devices. Desktop and laptop users continue using the browser without an installation prompt.
- PWA installation requires a secure HTTPS deployment (localhost is allowed for development) and a valid manifest/service worker. Actual installation must be verified on physical Android and iOS devices after deployment.

## 3. Native APK / desktop packaging

A native Android APK and Windows/macOS/Linux desktop installer are out of scope for the zero-cost delivery target. Do not add Capacitor, Electron, Tauri, Android SDK, or desktop packaging work unless the user explicitly changes this requirement. The mobile PWA is the intended installable version.

## 4. Deployment

The web app and Express backend run together on port `3000`:

```bash
npm run build
NODE_ENV=production npm start
```

The production host must support HTTPS, the Express API routes, and persistent storage appropriate for the selected deployment. A successful build alone does not prove PWA installation or backend durability; verify both on the deployed app.
