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

## 4. Container deployment package

A Dockerfile is included so a compatible host can build the browser app and Express API together:

```bash
docker build -t dastaan-studio .
docker run --rm -p 3000:3000 \
  -e PORT=3000 \
  -e DASTAAN_DATA_DIR=/app/data \
  -v dastaan-data:/app/data \
  dastaan-studio
```

The named volume keeps the app's local job, quota, and media files when the container is replaced. The server now acquires an exclusive `.dastaan-server.lock` in the data directory before job recovery; a second process using that directory fails closed. Keep this service to a single running instance while JSON-file storage is in use. A forced kill or machine crash can leave a stale lock: after confirming the old process is gone, an operator must remove that lock file manually before restart. The current backend uses Firebase Admin only for ID-token verification and explicitly supplies the Firebase project ID; do not create or mount a long-lived service-account private key solely for this verification path. If privileged Admin APIs are added later, configure their credentials through the host's secret manager and never copy service-account JSON files or `.env` secrets into the image or repository. Configure the Firebase Authentication authorized domain for the final HTTPS hostname.

The Dockerfile is a deployment package, not a deployed website. Select a host only if its free allowance, persistent-volume availability, HTTPS, and Firebase authentication requirements are confirmed without enabling billing or paid services. Some free hosts do not provide persistent disks; do not use them for real user data.
