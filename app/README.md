# Ridge Ride Android app

The game lives in the repo root (the same files that go to Spacefast). This folder packages it as
a native Android app with [Capacitor](https://capacitorjs.com).

**Install:** download `Ridge-Ride.apk` from the latest release:
https://github.com/slickysmason/Ridge-Ride/releases/latest/download/Ridge-Ride.apk

**Website:** each release also has `Ridge-Ride-Website.zip`, the files to upload to Spacefast
(game + server functions, without this folder or the signing key). Don't upload the whole repo.

Every push to `main` builds a new APK (GitHub Actions, `.github/workflows/android.yml`). The build
result and the end of its log are written to the `ci-status` branch.

## How it differs from the website

`src/native-bridge.js` runs first in the app (and does nothing on the website):

- **Bluetooth** – implements Chrome's Web Bluetooth (`navigator.bluetooth`) on Android's native
  Bluetooth, with a device chooser like Chrome's. Trainer (FTMS), power, cadence, heart rate and
  Zwift Play/Ride controllers use it unchanged.
- **Server** – `/api/...` calls (account, Intervals.icu, coach) go natively to
  `https://fresh-terrace.space.fast`, with cookies kept by Android. Change `SERVER` there if the
  Spacefast address changes.
- **Saving files** – download links open Android's share sheet.

The app also locks to landscape, keeps the screen on, and hides the system bars.

## Build locally

Needs Node 24, JDK 21 and the Android SDK.

```
cd app
npm ci
npm run sync          # copies the game into www/, builds the bridge, syncs Android
cd android && ./gradlew assembleRelease
```

## Signing

`android/ridge-ride.keystore` (password `ridge-ride-key`, alias `ridge-ride`) signs every build,
so new APKs install over old ones and keep your data. It's only for this private repo; make a new
key before publishing anywhere public.
