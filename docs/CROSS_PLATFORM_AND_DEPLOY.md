# Browser-Only Deployment Guide

## 1. Supported use

Dastaan Studio is delivered as a normal web application. Open its HTTPS website in Google Chrome on Android phones, iPhones, Windows, macOS, Linux, desktops, and laptops. No app installation is required.

## 2. No installation packages

The delivery target intentionally excludes:
- Progressive Web App installation prompts and installable manifests/service workers.
- Android APK or native mobile packages.
- Windows, macOS, or Linux desktop installers.

Users simply open Google Chrome and visit the deployed website. Keep the app usable in a normal browser tab; do not require standalone display mode or home-screen installation.

## 3. Deployment

The web app and Express backend run together on port `3000` by default. Hosting platforms can provide their assigned port through the validated `PORT` environment variable:

```bash
npm run build
NODE_ENV=production PORT=3000 npm start
```


The server rejects invalid `PORT` values and accepts only integers from 1 through 65535. If `PORT` is omitted, it uses 3000. Set `DASTAAN_DATA_DIR` to an absolute path on a persistent mounted volume to keep local jobs, quota records, and uploaded media together across restarts.

The production host must support HTTPS, the Express API routes, authentication callback origins, and persistent storage appropriate for the selected deployment. A successful build alone does not prove the deployed app works; verify login, story upload, project persistence, generation jobs, and downloads in Chrome on both mobile and desktop.
